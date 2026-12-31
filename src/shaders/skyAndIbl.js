// BSL / SEUS-inspired procedural HDRI Sky Dome + PMREMGenerator Neon IBL + HDRLoader upgrade
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, vec2, vec3, vec4, float, positionLocal, normalize, dot, max, min,
  pow, clamp, smoothstep, sin, cos, fract, floor, mix, abs, length
} from 'three/tsl';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

export function createSkyAndIBL(renderer, scene, initialWeather) {
  const uniforms = {
    uTime: uniform(0),
    uSunDir: uniform(new THREE.Vector3(0.4, 0.42, 0.82).normalize()),
    uSkyTop: uniform(new THREE.Color(initialWeather.skyTop)),
    uSkyHorizon: uniform(new THREE.Color(initialWeather.skyHorizon)),
    uSkyGlow: uniform(new THREE.Color(initialWeather.skyGlow)),
    uSunColor: uniform(new THREE.Color(initialWeather.sunColor)),
    uCloudCover: uniform(initialWeather.cloudCover),
    uStarVis: uniform(initialWeather.starVisibility),
    uLightning: uniform(0.0),
    uWindSpeed: uniform(initialWeather.windSpeed),
  };

  // Procedural hash/noise in TSL (pure math, WGSL + GLSL safe)
  const hash21 = Fn(([p]) => {
    const q = fract(p.mul(vec2(123.34, 456.21)));
    const q2 = q.add(dot(q, q.add(45.32)));
    return fract(q2.x.mul(q2.y));
  });

  const noise2 = Fn(([p]) => {
    const i = floor(p);
    const f = fract(p);
    const u = f.mul(f).mul(float(3.0).sub(f.mul(2.0)));
    const a = hash21(i);
    const b = hash21(i.add(vec2(1.0, 0.0)));
    const c = hash21(i.add(vec2(0.0, 1.0)));
    const d = hash21(i.add(vec2(1.0, 1.0)));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  });

  const fbm4 = Fn(([p_in]) => {
    const p = p_in.toVar();
    const val = float(0.0).toVar();
    const amp = float(0.5).toVar();
    val.addAssign(noise2(p).mul(amp));
    p.mulAssign(2.03); amp.mulAssign(0.5);
    val.addAssign(noise2(p).mul(amp));
    p.mulAssign(2.07); amp.mulAssign(0.5);
    val.addAssign(noise2(p).mul(amp));
    p.mulAssign(2.02); amp.mulAssign(0.5);
    val.addAssign(noise2(p).mul(amp));
    return val;
  });

  const skyColorNode = Fn(() => {
    const dir = normalize(positionLocal);
    const elev = clamp(dir.y, -0.2, 1.0);
    const up = clamp(dir.y, 0.0, 1.0);

    // Rayleigh / horizon gradient
    const horizonMix = pow(float(1.0).sub(up), 2.4);
    const sky = mix(uniforms.uSkyTop, uniforms.uSkyHorizon, horizonMix).toVar();

    // City neon pollution dome glow near horizon
    const cityBand = pow(float(1.0).sub(abs(elev)), 5.5);
    const azimWave = float(0.65).add(float(0.35).mul(sin(dir.x.mul(3.1).add(dir.z.mul(1.7)))));
    sky.addAssign(uniforms.uSkyGlow.mul(cityBand.mul(azimWave).mul(0.85)));

    // Subtle directional Mie forward scattering around sun/moon
    const sunDot = max(dot(dir, uniforms.uSunDir), 0.0);
    const mie = pow(sunDot, 10.0).mul(0.38).add(pow(sunDot, 64.0).mul(0.7));
    const disc = smoothstep(0.9985, 0.9996, sunDot).mul(6.5);
    const corona = pow(sunDot, 220.0).mul(1.8);
    sky.addAssign(uniforms.uSunColor.mul(mie.add(disc).add(corona)));

    // High-altitude twinkling starfield
    const starUV = dir.xz.div(max(up.add(0.18), 0.18)).mul(52.0);
    const starCell = floor(starUV);
    const starRnd = hash21(starCell);
    const starLocal = fract(starUV).sub(0.5);
    const starShape = smoothstep(0.16, 0.02, length(starLocal));
    const twinkle = float(0.65).add(float(0.35).mul(sin(uniforms.uTime.mul(2.4).add(starRnd.mul(40.0)))));
    const starMask = smoothstep(0.976, 0.998, starRnd).mul(starShape).mul(twinkle)
      .mul(smoothstep(0.06, 0.35, up)).mul(uniforms.uStarVis);
    sky.addAssign(vec3(0.88, 0.93, 1.0).mul(starMask.mul(2.2)));

    // Drifting multi-layer volumetric-looking clouds underlit by city neon
    const cloudPlane = dir.xz.div(max(up.add(0.22), 0.22));
    const drift1 = cloudPlane.mul(0.62).add(vec2(uniforms.uTime.mul(0.012).mul(uniforms.uWindSpeed), uniforms.uTime.mul(0.005).mul(uniforms.uWindSpeed)));
    const drift2 = cloudPlane.mul(1.35).add(vec2(uniforms.uTime.mul(-0.008).mul(uniforms.uWindSpeed), uniforms.uTime.mul(0.014).mul(uniforms.uWindSpeed)));
    const c1 = fbm4(drift1);
    const c2 = fbm4(drift2);
    const cloudDensity = smoothstep(float(0.76).sub(uniforms.uCloudCover.mul(0.45)), 0.88, c1.mul(0.68).add(c2.mul(0.32)));
    const cloudFade = smoothstep(0.02, 0.25, up);
    const cloudMask = cloudDensity.mul(cloudFade);

    // Cloud base underlit by magenta/cyan/amber neon city haze + moonlight rim
    const neonUnder = mix(vec3(0.08, 0.28, 0.55), vec3(0.55, 0.14, 0.42), smoothstep(-0.6, 0.6, dir.x));
    const cloudLit = neonUnder.mul(0.52).add(uniforms.uSunColor.mul(pow(sunDot, 4.0).mul(0.95).add(0.18)));
    const cloudColor = cloudLit.add(vec3(0.85, 0.92, 1.0).mul(uniforms.uLightning.mul(1.9)));
    sky.assign(mix(sky, cloudColor, cloudMask.mul(0.84)));

    // Sheet lightning flash in sky during Monsoon Storm
    sky.addAssign(vec3(0.55, 0.72, 1.0).mul(uniforms.uLightning.mul(0.55).mul(horizonMix.add(0.35))));

    // Below horizon dark ground bounce
    const below = smoothstep(0.0, -0.15, dir.y);
    sky.assign(mix(sky, vec3(0.02, 0.03, 0.06), below));

    return vec4(sky, 1.0);
  })();

  const skyMat = new THREE.MeshBasicNodeMaterial();
  skyMat.colorNode = skyColorNode;
  skyMat.side = THREE.BackSide;
  skyMat.depthWrite = false;
  skyMat.fog = false;

  const skyGeo = new THREE.SphereGeometry(780, 32, 20);
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.name = 'HDRI_SkyDome';
  skyDome.frustumCulled = false;
  scene.add(skyDome);

  // Cube-based PMREMGenerator HDRI environment scene with vivid neon light cards
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envRT = null;

  function buildPMREM(weather) {
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(weather.skyTop).lerp(new THREE.Color(weather.skyHorizon), 0.35);

    // Horizon band sphere gradient
    const domeGeo = new THREE.SphereGeometry(30, 16, 12);
    const domeMat = new THREE.MeshBasicMaterial({
      color: weather.isNight ? weather.skyHorizon : 0xffa66e,
      side: THREE.BackSide,
    });
    envScene.add(new THREE.Mesh(domeGeo, domeMat));

    // HDR Neon reflection light-cards (magenta, cyan, sodium amber, cool white)
    const cards = weather.isNight
      ? [
          { pos: [14, 5, 10], scale: [12, 3.2], col: 0x00f0ff, intensity: 4.5 },
          { pos: [-14, 6, 8], scale: [11, 3.0], col: 0xff2fa8, intensity: 4.2 },
          { pos: [0, 8, -16], scale: [18, 2.5], col: 0xffa838, intensity: 3.4 },
          { pos: [0, 14, 6], scale: [16, 4.0], col: 0xdbeeff, intensity: 3.0 },
          { pos: [10, 2.5, -12], scale: [10, 2.2], col: 0xff4878, intensity: 3.6 },
          { pos: [-10, 3.0, -10], scale: [10, 2.2], col: 0x20d8ff, intensity: 3.6 },
          { pos: [0, 18, 0], scale: [20, 20], col: 0x162448, intensity: 1.8 },
        ]
      : [
          { pos: [12, 6, 12], scale: [10, 10], col: 0xffcc88, intensity: 6.0 },
          { pos: [-14, 8, 6], scale: [14, 4.0], col: 0xff8040, intensity: 3.2 },
          { pos: [0, 16, 0], scale: [20, 20], col: 0x4b689c, intensity: 2.2 },
          { pos: [0, 4, -14], scale: [16, 3.0], col: 0xffb366, intensity: 2.5 },
        ];

    const disposables = [domeGeo, domeMat];
    for (const c of cards) {
      const g = new THREE.PlaneGeometry(c.scale[0], c.scale[1]);
      const col = new THREE.Color(c.col).multiplyScalar(c.intensity);
      const m = new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(c.pos[0], c.pos[1], c.pos[2]);
      mesh.lookAt(0, 0, 0);
      envScene.add(mesh);
      disposables.push(g, m);
    }

    // Subtle ground bounce plane
    const gGeo = new THREE.PlaneGeometry(60, 60);
    const gMat = new THREE.MeshBasicMaterial({ color: weather.isNight ? 0x0a101e : 0x3b2c26 });
    const gMesh = new THREE.Mesh(gGeo, gMat);
    gMesh.rotation.x = -Math.PI / 2;
    gMesh.position.y = -4;
    envScene.add(gMesh);
    disposables.push(gGeo, gMat);

    const prevEnv = envRT;
    envRT = pmrem.fromScene(envScene, 0.03);
    scene.environment = envRT.texture;
    if (prevEnv) prevEnv.dispose();
    for (const d of disposables) d.dispose();
  }

  buildPMREM(initialWeather);

  // Automatic upgrade to any ./assets/hdri/environment.hdr if present (silent skip if missing)
  let customHDRLoaded = false;
  async function tryLoadCustomHDR(url = './assets/hdri/environment.hdr') {
    try {
      const hdrTex = await new HDRLoader().loadAsync(url);
      hdrTex.mapping = THREE.EquirectangularReflectionMapping;
      const rt = pmrem.fromEquirectangular(hdrTex);
      if (envRT) envRT.dispose();
      envRT = rt;
      scene.environment = envRT.texture;
      hdrTex.dispose();
      customHDRLoaded = true;
      return true;
    } catch {
      return false;
    }
  }
  const hdrParam = new URLSearchParams(window.location.search).get('hdr');
  if (hdrParam) tryLoadCustomHDR(hdrParam);

  function applyWeather(w) {
    uniforms.uSkyTop.value.setHex(w.skyTop);
    uniforms.uSkyHorizon.value.setHex(w.skyHorizon);
    uniforms.uSkyGlow.value.setHex(w.skyGlow);
    uniforms.uSunColor.value.setHex(w.sunColor);
    uniforms.uCloudCover.value = w.cloudCover;
    uniforms.uStarVis.value = w.starVisibility;
    uniforms.uWindSpeed.value = w.windSpeed;

    const dir = new THREE.Vector3(
      Math.cos(w.sunElev) * Math.sin(w.sunAzim),
      Math.sin(w.sunElev),
      Math.cos(w.sunElev) * Math.cos(w.sunAzim)
    ).normalize();
    uniforms.uSunDir.value.copy(dir);

    if (!customHDRLoaded) {
      buildPMREM(w);
    }
  }

  function update(dt, elapsed, playerPos, weather) {
    uniforms.uTime.value = elapsed;
    skyDome.position.set(playerPos.x, 0, playerPos.z);

    if (weather.lightning > 0.01) {
      // Occasional organic sheet-lightning flashes during Monsoon Storm
      const phase = Math.sin(elapsed * 0.43) * Math.sin(elapsed * 1.97 + 1.2) * Math.sin(elapsed * 5.7);
      const spike = phase > 0.86 ? (phase - 0.86) * 7.2 : 0.0;
      uniforms.uLightning.value = THREE.MathUtils.lerp(uniforms.uLightning.value, spike, Math.min(1, dt * 18));
    } else {
      uniforms.uLightning.value = THREE.MathUtils.lerp(uniforms.uLightning.value, 0.0, Math.min(1, dt * 8));
    }
    return uniforms.uLightning.value;
  }

  function dispose() {
    if (envRT) envRT.dispose();
    pmrem.dispose();
    skyGeo.dispose();
    skyMat.dispose();
  }

  return { skyDome, uniforms, applyWeather, update, tryLoadCustomHDR, dispose };
}
