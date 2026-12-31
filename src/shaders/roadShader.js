// Photorealistic Wet Asphalt & Concrete Shaders:
// - Real-time Planar Mirror Reflection via TSL reflector()
// - Animated concentric raindrop ripple normal distortion
// - Mobile-safe 16-step Parallax Occlusion Mapping (POM) using explicit textureLevel()
// - Height-masked puddle pooling (valleys flood first -> mirror roughness 0.025)
// - Dynamic rain reflection amplifier + live Kona Underglow pool reflection
// - Volumetric light cones (Fresnel edge-softened + distance attenuated)
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, vec2, vec3, vec4, float, uv, positionWorld, positionViewDirection,
  cameraPosition, normalWorld, texture, textureLevel, mix, clamp, smoothstep, pow, abs, sin, cos,
  fract, floor, length, dot, max, min, Loop, reflector, screenUV, normalize, color
} from 'three/tsl';

export function createRoadShaderSystem(textures, initialWeather, initialQuality) {
  const uniforms = {
    uTime: uniform(0),
    uWetness: uniform(initialWeather.wetness),
    uPuddleLevel: uniform(initialWeather.puddleLevel),
    uRippleStrength: uniform(initialWeather.rippleStrength),
    uAlbedoDarken: uniform(initialWeather.albedoWetDarken),
    uReflectionBoost: uniform(initialWeather.reflectionBoost),
    uPomSteps: uniform(initialQuality.usePOM ? initialQuality.pomSteps : 0),
    uUsePlanar: uniform(initialQuality.usePlanar ? 1.0 : 0.0),
    uUnderglowPos: uniform(new THREE.Vector3(0, 0.2, 0)),
    uUnderglowColor: uniform(new THREE.Color(0x000000)),
    uUnderglowIntensity: uniform(0.0),
    uHeadlightColor: uniform(new THREE.Color(0xdff4ff)),
    uCarPos: uniform(new THREE.Vector3(0, 0, 0)),
    uCarFwd: uniform(new THREE.Vector3(0, 0, 1)),
    uHeadlightBoost: uniform(0.5),
  };

  // Create shared horizontal planar reflector aligned to ground Y = 0
  let planarReflector = null;
  const reflectorGroup = new THREE.Group();
  reflectorGroup.name = 'PlanarReflectorRig';

  // Rain ripple normal perturbation helper (pure TSL math, zero texture fetches)
  const computeRainRipple = Fn(([worldXZ, time, strength]) => {
    const p1 = worldXZ.mul(0.85);
    const cell1 = floor(p1);
    const local1 = fract(p1).sub(0.5);
    const rnd1 = fract(sin(dot(cell1, vec2(127.1, 311.7))).mul(43758.5453));
    const phase1 = fract(time.mul(1.15).add(rnd1));
    const dist1 = length(local1);
    const ring1 = sin(dist1.sub(phase1.mul(0.48)).mul(52.0)).mul(smoothstep(0.48, 0.05, abs(dist1.sub(phase1.mul(0.48))))).mul(float(1.0).sub(phase1));
    const n1 = local1.div(max(dist1, 0.001)).mul(ring1);

    const p2 = worldXZ.mul(1.42).add(vec2(13.7, 7.3));
    const cell2 = floor(p2);
    const local2 = fract(p2).sub(0.5);
    const rnd2 = fract(sin(dot(cell2, vec2(269.5, 183.3))).mul(43758.5453));
    const phase2 = fract(time.mul(1.45).add(rnd2));
    const dist2 = length(local2);
    const ring2 = sin(dist2.sub(phase2.mul(0.46)).mul(48.0)).mul(smoothstep(0.46, 0.05, abs(dist2.sub(phase2.mul(0.46))))).mul(float(1.0).sub(phase2));
    const n2 = local2.div(max(dist2, 0.001)).mul(ring2);

    return n1.add(n2.mul(0.75)).mul(strength).mul(0.055);
  });

  // Meshes that sample the planar reflector (hidden during reflector capture -> ZERO feedback loops!)
  const planarMeshes = new Set();
  function registerPlanarMesh(mesh) {
    if (mesh) planarMeshes.add(mesh);
  }

  // Initialize planar reflector cleanly (called inside try/catch by engine)
  function initPlanarReflector(resolutionScale = 1.0) {
    if (planarReflector) return planarReflector;
    const scale = Math.max(0.25, Math.min(1.0, resolutionScale || 0.75));
    planarReflector = reflector({ resolutionScale: scale, bounces: false });
    planarReflector.target.rotation.x = -Math.PI / 2;
    planarReflector.target.position.set(0, 0.01, 0);
    reflectorGroup.add(planarReflector.target);

    // Prevent WebGL framebuffer feedback loop by temporarily hiding floor meshes reading this RT
    const baseNode = planarReflector.reflector;
    const origUpdateBefore = baseNode.updateBefore.bind(baseNode);
    baseNode.updateBefore = (frame) => {
      const hidden = [];
      for (const m of planarMeshes) {
        if (m.visible) { m.visible = false; hidden.push(m); }
      }
      let res;
      try {
        res = origUpdateBefore(frame);
      } finally {
        for (const m of hidden) m.visible = true;
      }
      return res;
    };

    // Perturb reflector UV with animated concentric ripples + micro surface tilt
    const wp = positionWorld.xz;
    const rip = computeRainRipple(wp, uniforms.uTime, uniforms.uRippleStrength);
    const nMacro = texture(textures.asphaltNormal, wp.mul(0.095)).xy.sub(0.5).mul(0.022);
    const perturbedUV = planarReflector.uvNode.add(rip.add(nMacro).mul(uniforms.uWetness.mul(0.65).add(0.35)));
    planarReflector.uvNode = clamp(perturbedUV, vec2(0.002), vec2(0.998));
    return planarReflector;
  }

  // Mobile-safe POM helper using explicit mip level 0 (WGSL non-uniform control-flow safe!)
  function makePOMUV(dispTex, baseUV, maxSteps = 16, depthScale = 0.028) {
    return Fn(() => {
      const steps = float(maxSteps);
      const stepSize = float(1.0).div(steps);
      const viewDir = normalize(cameraPosition.sub(positionWorld));
      const pDir = viewDir.xz.div(max(abs(viewDir.y).add(0.35), 0.35)).mul(depthScale);
      const curUV = baseUV.toVar();
      const curLayer = float(0.0).toVar();
      const prevUV = baseUV.toVar();

      Loop(maxSteps, () => {
        const h = float(1.0).sub(textureLevel(dispTex, curUV, float(0)).r);
        const inside = h.greaterThan(curLayer).toFloat();
        prevUV.assign(mix(prevUV, curUV, inside));
        curUV.subAssign(pDir.mul(stepSize).mul(inside));
        curLayer.addAssign(stepSize.mul(inside));
      });

      return curUV;
    })();
  }

  // Shared surface material builder for asphalt boulevards, skidpad, and concrete forecourts
  function createWetSurfaceMaterial({
    albedoTex,
    normalTex,
    roughTex,
    dispTex,
    aoTex = null,
    puddleTex = textures.puddleMask,
    uvScale = 0.085,
    pomSteps = 16,
    usePlanar = true,
    isConcrete = false,
  }) {
    const mat = new THREE.MeshStandardNodeMaterial();
    mat.metalness = 0.04;
    mat.envMapIntensity = isConcrete ? 1.15 : 1.35;

    const worldUV = positionWorld.xz.mul(uvScale);
    const activeUV = pomSteps > 0 ? makePOMUV(dispTex, worldUV, pomSteps, isConcrete ? 0.018 : 0.032) : worldUV;

    const rawAlbedo = texture(albedoTex, activeUV).rgb;
    const rawDisp = texture(dispTex, activeUV).r;
    const rawRough = texture(roughTex, activeUV).r;
    const rawPuddle = texture(puddleTex, worldUV.mul(0.55)).r;
    const aoVal = aoTex ? texture(aoTex, activeUV).r : float(1.0);

    // Height-masked puddle pooling: water fills lowest valleys first!
    const lowValley = float(1.0).sub(rawDisp);
    const poolScore = rawPuddle.mul(0.58).add(lowValley.mul(0.56));
    const puddleEdge = float(1.0).sub(uniforms.uPuddleLevel.mul(0.88)).add(0.18);
    const puddleFactor = smoothstep(puddleEdge.sub(0.16), puddleEdge.add(0.16), poolScore).mul(uniforms.uWetness);

    // Water absorption darkening on wet tarmac & deep puddles
    const wetBase = mix(rawAlbedo, rawAlbedo.mul(uniforms.uAlbedoDarken), clamp(uniforms.uWetness.mul(0.75).add(puddleFactor.mul(0.5)), 0.0, 1.0));
    mat.colorNode = wetBase.mul(mix(float(1.0), aoVal, float(0.65)));

    // Roughness contrast: coarse aggregate stays rough, puddles drop to mirror-smooth 0.025!
    const dampRough = mix(rawRough, rawRough.mul(isConcrete ? 0.56 : 0.44), uniforms.uWetness);
    mat.roughnessNode = clamp(mix(dampRough, float(0.025), puddleFactor), 0.025, 0.96);

    // Surface normal with ripple perturbation inside puddles
    const baseN = texture(normalTex, activeUV).rgb.mul(2.0).sub(1.0);
    const rip = computeRainRipple(positionWorld.xz, uniforms.uTime, uniforms.uRippleStrength);
    const puddleN = normalize(vec3(rip.x.mul(10.0), float(1.0), rip.y.mul(10.0)));
    const flatN = normalize(mix(normalize(vec3(baseN.x.mul(0.85), float(1.0), baseN.y.mul(0.85))), puddleN, puddleFactor));
    mat.normalNode = flatN;

    // Live Underglow + Headlight puddle reflection pool (emissive boost on wet tarmac)
    const dUG = positionWorld.xz.sub(uniforms.uUnderglowPos.xz);
    const ugDist2 = dot(dUG, dUG);
    const ugFalloff = float(1.0).div(ugDist2.mul(0.14).add(1.0)).mul(smoothstep(10.0, 0.8, length(dUG)));
    const ugGlow = uniforms.uUnderglowColor.mul(uniforms.uUnderglowIntensity.mul(ugFalloff).mul(float(0.32).add(puddleFactor.mul(0.85))));

    // Crisp Fresnel planar mirror reflection blend
    const viewN = normalize(positionViewDirection);
    const ndv = clamp(abs(dot(viewN, vec3(0.0, 1.0, 0.0))), 0.0, 1.0);
    const fresnel = pow(float(1.0).sub(ndv), 3.6).mul(0.82).add(0.18);

    if (usePlanar && planarReflector) {
      const reflCol = planarReflector.rgb;
      const reflStrength = puddleFactor.mul(fresnel).mul(uniforms.uReflectionBoost).mul(uniforms.uUsePlanar).mul(isConcrete ? 0.62 : 0.88);
      const sheen = uniforms.uWetness.mul(fresnel).mul(0.12).mul(uniforms.uReflectionBoost);
      mat.emissiveNode = reflCol.mul(clamp(reflStrength.add(sheen), 0.0, 1.25)).add(ugGlow);
    } else {
      // Smooth preset: crisp wet Fresnel specular sheen from sky/environment without planar pass
      const wetSkyTint = color(0x1e335c).mul(fresnel.mul(puddleFactor).mul(0.35));
      mat.emissiveNode = wetSkyTint.add(ugGlow);
    }

    return mat;
  }

  function applyWeather(w) {
    uniforms.uWetness.value = w.wetness;
    uniforms.uPuddleLevel.value = w.puddleLevel;
    uniforms.uRippleStrength.value = w.rippleStrength;
    uniforms.uAlbedoDarken.value = w.albedoWetDarken;
    uniforms.uReflectionBoost.value = w.reflectionBoost;
  }

  function update(elapsed, carState, underglowColor, underglowIntensity, headlightMode) {
    uniforms.uTime.value = elapsed;
    uniforms.uUnderglowPos.value.set(carState.x, carState.y, carState.z);
    uniforms.uUnderglowColor.value.setHex(underglowColor);
    uniforms.uUnderglowIntensity.value = underglowIntensity;
    uniforms.uCarPos.value.set(carState.x, carState.y, carState.z);
    uniforms.uHeadlightBoost.value = headlightMode === 2 ? 1.0 : headlightMode === 1 ? 0.55 : 0.0;
    if (planarReflector) {
      planarReflector.target.position.set(carState.x, 0.01, carState.z);
    }
  }

  function setQuality(quality) {
    uniforms.uUsePlanar.value = quality.usePlanar ? 1.0 : 0.0;
    uniforms.uPomSteps.value = quality.usePOM ? quality.pomSteps : 0;
    if (planarReflector && quality.planarScale > 0) {
      planarReflector.reflector.resolutionScale = quality.planarScale;
    }
  }

  function dispose() {
    if (planarReflector && planarReflector.dispose) {
      planarReflector.dispose();
    }
  }

  return {
    uniforms,
    reflectorGroup,
    initPlanarReflector,
    registerPlanarMesh,
    createWetSurfaceMaterial,
    applyWeather,
    update,
    setQuality,
    dispose,
    getReflector: () => planarReflector,
  };
}

// Additive Fresnel-softened volumetric light cone material (silky atmospheric shaft)
export function createVolumetricConeMaterial(hexColor, opacity = 0.065) {
  const mat = new THREE.MeshBasicNodeMaterial();
  const uColor = uniform(new THREE.Color(hexColor));
  const uOpacity = uniform(opacity);

  const v = uv();
  const viewDir = normalize(positionViewDirection);
  const edge = pow(abs(dot(viewDir, normalize(normalWorld))), 3.1);
  const lengthFade = smoothstep(0.0, 0.85, v.y).mul(smoothstep(1.0, 0.55, v.y));

  mat.colorNode = uColor.mul(edge.mul(lengthFade).mul(uOpacity).mul(1.8));
  mat.transparent = true;
  mat.depthWrite = false;
  mat.fog = false;
  mat.blending = THREE.AdditiveBlending;
  mat.side = THREE.DoubleSide;
  mat.userData = { uColor, uOpacity };
  return mat;
}
