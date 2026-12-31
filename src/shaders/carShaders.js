// Automotive PBR Shaders for 2024 Hyundai Kona Essential:
// - Dual-Layer Clear Coat + metallic flake micro-normals + rain-wet water beading
// - Matte black SUV cladding
// - Thermal brake disc orange-red kinetic heat glow
// - Refractive wet windshield with synchronized polar UV wipe-mask DataTexture
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, vec2, vec3, vec4, float, uv, positionLocal, positionWorld,
  normalWorld, positionViewDirection, texture, mix, clamp, smoothstep, pow, abs,
  sin, cos, fract, floor, length, dot, max, color, normalize
} from 'three/tsl';

export function createCarPaintMaterial(textures, paintHex = 0x16243d) {
  const uWetness = uniform(0.85);
  const uTime = uniform(0);

  const mat = new THREE.MeshPhysicalNodeMaterial({
    color: paintHex,
    metalness: 0.68,
    roughness: 0.24,
    clearcoat: 1.0,
    clearcoatRoughness: 0.032,
    envMapIntensity: 2.15,
  });

  // Base-coat metallic paint flake micro-normals (distance-faded)
  if (textures.paintFlakeNormal) {
    const flakeUV = positionWorld.xz.add(positionWorld.y.mul(0.8)).mul(5.5);
    const flakeN = texture(textures.paintFlakeNormal, flakeUV).rgb.mul(2.0).sub(1.0);
    const camDist = length(positionViewDirection);
    const fade = smoothstep(22.0, 2.5, camDist);
    // Keep outer clearcoat smooth, subtly sparkle base-coat metallic normal
    mat.normalMap = textures.paintFlakeNormal;
    mat.normalScale = new THREE.Vector2(0.18, 0.18);
    // Subtle shimmer in roughness from paint flakes
    mat.roughnessNode = clamp(float(0.26).add(flakeN.x.mul(0.06).mul(fade)), 0.18, 0.36);
  }

  // Animated rain-beading sheen on outer clearcoat during rain/storm
  const dropP = positionWorld.xz.mul(16.0);
  const cell = floor(dropP);
  const lc = fract(dropP).sub(0.5);
  const rnd = fract(sin(dot(cell, vec2(12.9898, 78.233))).mul(43758.5453));
  const dropR = smoothstep(0.24, 0.08, length(lc)).mul(smoothstep(0.62, 0.92, rnd));
  const wetGloss = mix(float(0.042), float(0.015), uWetness);
  mat.clearcoatRoughnessNode = clamp(wetGloss.add(dropR.mul(0.01).mul(uWetness)), 0.012, 0.08);

  mat.userData.uWetness = uWetness;
  mat.userData.uTime = uTime;
  return mat;
}

export function createSUVCladdingMaterial(textures) {
  const mat = new THREE.MeshStandardNodeMaterial({
    color: 0x16181c,
    roughness: 0.86,
    metalness: 0.06,
    envMapIntensity: 0.55,
  });
  if (textures.claddingRoughness) {
    mat.roughnessMap = textures.claddingRoughness;
  }
  if (textures.claddingBump) {
    mat.bumpMap = textures.claddingBump;
    mat.bumpScale = 0.012;
  }
  return mat;
}

export function createCabinLeatherMaterial(textures, hexColor = 0x1b1f26, roughBase = 0.68) {
  const mat = new THREE.MeshStandardNodeMaterial({
    color: hexColor,
    roughness: roughBase,
    metalness: 0.05,
    envMapIntensity: 0.65,
  });
  if (textures.leatherNormal) {
    mat.normalMap = textures.leatherNormal;
    mat.normalScale = new THREE.Vector2(0.45, 0.45);
  }
  if (textures.leatherRoughness) {
    mat.roughnessMap = textures.leatherRoughness;
  }
  return mat;
}

export function createBrakeRotorMaterial(textures) {
  const uHeat = uniform(0.0);
  const mat = new THREE.MeshStandardNodeMaterial({
    color: 0xa4acb5,
    metalness: 0.92,
    roughness: 0.34,
    envMapIntensity: 1.3,
  });
  if (textures.brakeRotorAlbedo) {
    mat.map = textures.brakeRotorAlbedo;
  }

  // Outer friction band glows bright orange-red under sustained heavy braking
  const cUV = uv().sub(0.5).mul(2.0);
  const r = length(cUV);
  const band = smoothstep(0.42, 0.56, r).mul(smoothstep(0.98, 0.88, r));
  const hotCol = mix(vec3(1.0, 0.16, 0.01), vec3(1.0, 0.56, 0.12), clamp(uHeat.sub(0.35), 0.0, 1.0));
  mat.emissiveNode = hotCol.mul(uHeat.mul(uHeat).mul(band).mul(4.8));
  mat.userData.uHeat = uHeat;
  return mat;
}

// Refractive wet windshield with multi-layer raindrops + upward wind streaks + UV wipe-mask DataTexture
export function createWindshieldMaterial(wipeMaskTex) {
  const uRain = uniform(0.78);
  const uSpeed = uniform(0.0); // km/h
  const uTime = uniform(0.0);

  const mat = new THREE.MeshPhysicalNodeMaterial({
    color: 0x101c2c,
    transparent: true,
    opacity: 0.28,
    roughness: 0.04,
    metalness: 0.06,
    ior: 1.5,
    reflectivity: 0.92,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    envMapIntensity: 1.85,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const baseUV = uv();
  // Wetness mask: 1.0 = covered with raindrops, 0.0 = cleanly wiped by curved blade
  const maskVal = texture(wipeMaskTex, baseUV).r;

  // Static/slow-dripping beaded droplets at low speeds
  const gridS = baseUV.mul(vec2(26.0, 16.0));
  const idS = floor(gridS);
  const lcS = fract(gridS).sub(0.5);
  const rndS = fract(sin(dot(idS, vec2(41.7, 289.1))).mul(43758.5453));
  const dripY = fract(rndS.add(uTime.mul(0.08).mul(float(0.3).add(rndS)))).sub(0.5);
  const beadDist = length(vec2(lcS.x, lcS.y.add(dripY.mul(0.35))));
  const bead = smoothstep(0.19, 0.05, beadDist).mul(smoothstep(0.45, 0.85, rndS));

  // Fast upward aerodynamic wind streaks above ~50 km/h
  const aeroBlend = smoothstep(35.0, 110.0, uSpeed);
  const streakUV = vec2(baseUV.x.mul(36.0), baseUV.y.mul(5.5).sub(uTime.mul(float(1.4).add(aeroBlend.mul(2.8)))));
  const sId = floor(streakUV);
  const sLc = fract(streakUV).sub(0.5);
  const sRnd = fract(sin(dot(sId, vec2(17.3, 197.9))).mul(43758.5453));
  const streak = smoothstep(0.14, 0.02, abs(sLc.x)).mul(smoothstep(0.5, 0.1, abs(sLc.y))).mul(smoothstep(0.66, 0.92, sRnd));

  const dropCombined = mix(bead, streak.mul(1.15).add(bead.mul(0.3)), aeroBlend).mul(maskVal).mul(uRain);

  // Subtle exterior neon Fresnel + beaded droplet specular glint
  const viewDir = normalize(positionViewDirection);
  const fresnel = pow(float(1.0).sub(abs(dot(viewDir, normalize(normalWorld)))), 3.0);
  const dropGlint = vec3(0.75, 0.90, 1.0).mul(dropCombined.mul(0.85));
  const neonEdge = mix(vec3(0.12, 0.35, 0.65), vec3(0.45, 0.15, 0.45), baseUV.x).mul(fresnel.mul(0.26));

  mat.opacityNode = clamp(float(0.16).add(fresnel.mul(0.28)).add(dropCombined.mul(0.52)), 0.14, 0.82);
  mat.roughnessNode = clamp(float(0.03).add(dropCombined.mul(0.16)), 0.02, 0.25);
  mat.emissiveNode = dropGlint.add(neonEdge);

  mat.userData.uRain = uRain;
  mat.userData.uSpeed = uSpeed;
  mat.userData.uTime = uTime;
  return mat;
}
