// KONA DRIFT: BEYOND CARX STREET ULTRA — Main Orchestrator (Three.js r188)
import * as THREE from 'three/webgpu';
import {
  QUALITY_PRESETS, WEATHER_PRESETS, COLOR_GRADE_PRESETS,
  UNDERGLOW_MODES, DOME_LIGHT_MODES, WIPER_MODES, HEADLIGHT_MODES,
  OIL_PUMPS, TUNNELS, REFINERY_ZONE, ROOFTOP_DECK
} from './core/constants.js';
import { errorOverlay } from './core/errorOverlay.js';
import { loadPBRTextures } from './core/textures.js';
import { createRenderEngine } from './core/engine.js';
import { createSkyAndIBL } from './shaders/skyAndIbl.js';
import { createRoadShaderSystem } from './shaders/roadShader.js';
import { createParticleSystem } from './shaders/particles.js';
import { createOpenWorld } from './world/worldBuilder.js';
import { createKonaVehicle } from './vehicle/konaBuilder.js';
import { createCockpitSystem } from './vehicle/cockpitSystem.js';
import { createVehiclePhysics } from './vehicle/physics.js';
import { createSkidmarkSystem } from './vehicle/skidmarks.js';
import { createAudioEngine } from './audio/audioEngine.js';
import { createHUD } from './ui/hud.js';

errorOverlay.mount();

const CAMERA_MODES = ['chase', 'cockpit', 'bumper', 'orbit'];
const STEER_MODES = ['btn', 'wheel', 'gyro'];

const appState = {
  started: false,
  qualityIdx: 0, // Beyond-CarX Ultra (Default)
  weatherIdx: 0, // Midnight Neon Rain (Default)
  gradeIdx: 0,   // Cyber Night (Default)
  camMode: 'chase',
  wiperMode: 0,
  headlightMode: 1, // LOW beam on at night start
  domeMode: 0,
  underglowMode: 1, // Electric Cyan default on at night!
  turnLeft: false,
  turnRight: false,
  hazard: false,
  infiniteFuel: false,
  soundOn: true,
  steerMode: 'btn',
  photoMode: false,
  photoParams: { focus: 10, bokeh: 1.5, exposure: 1.08, fov: 54 },
  underglowColorHex: UNDERGLOW_MODES[1].color,
};

// Check query string for starting quality/weather overrides (handy for testing)
const urlParams = new URLSearchParams(window.location.search);
if (urlParams.get('quality')) {
  const qi = QUALITY_PRESETS.findIndex((q) => q.id === urlParams.get('quality'));
  if (qi >= 0) appState.qualityIdx = qi;
}
if (urlParams.get('weather')) {
  const wi = WEATHER_PRESETS.findIndex((w) => w.id === urlParams.get('weather'));
  if (wi >= 0) appState.weatherIdx = wi;
}

const input = {
  keys: new Set(),
  touch: {},
  analogSteer: 0,
  gyroSteer: 0,
  orbitYaw: 0.65,
  orbitPitch: 0.24,
  orbitDist: 7.4,
};

async function boot() {
  const canvas = document.getElementById('game-canvas');
  const initialQuality = QUALITY_PRESETS[appState.qualityIdx];
  const initialWeather = WEATHER_PRESETS[appState.weatherIdx];
  const initialGrade = COLOR_GRADE_PRESETS[appState.gradeIdx];

  const hud = createHUD({
    onStart: () => {
      appState.started = true;
      audio.unlock();
      // Request landscape fullscreen on mobile gracefully
      try {
        if (document.documentElement.requestFullscreen && /Mobi|Android/i.test(navigator.userAgent)) {
          document.documentElement.requestFullscreen().catch(() => {});
        }
        if (screen.orientation?.lock) {
          screen.orientation.lock('landscape').catch(() => {});
        }
      } catch {}
    },
    onLoadGLB: async (file) => {
      const ok = await vehicle.loadFromFile(file);
      if (ok) hud.setPartsList(vehicle.partsReport);
    },
    onCycleCamera: () => cycleCamera(),
    onCycleWiper: () => cycleWiper(),
    onCycleLights: () => cycleLights(),
    onCycleDome: () => cycleDome(),
    onCycleUnderglow: () => cycleUnderglow(),
    onToggleSignal: (which) => toggleSignal(which),
    onCycleWeather: () => cycleWeather(),
    onCycleQuality: () => cycleQuality(),
    onCycleGrade: () => cycleGrade(),
    onToggleFuelMode: () => {
      appState.infiniteFuel = !appState.infiniteFuel;
      physics.state.infiniteFuel = appState.infiniteFuel;
      hud.setLabels(appState);
    },
    onCycleSteerMode: () => {
      const i = (STEER_MODES.indexOf(appState.steerMode) + 1) % STEER_MODES.length;
      appState.steerMode = STEER_MODES[i];
      if (appState.steerMode === 'gyro') enableGyro();
      hud.setLabels(appState);
    },
    onTogglePhoto: () => togglePhotoMode(),
    onPhotoParam: (p) => { appState.photoParams = p; },
    onSavePNG: () => savePhotoPNG(),
    onToggleSound: () => {
      appState.soundOn = !appState.soundOn;
      audio.setEnabled(appState.soundOn);
      hud.setLabels(appState);
    },
    onRefreshParts: () => hud.setPartsList(vehicle.partsReport),
    onReset: () => { physics.reset(0, 0, 0); skidmarks.resetTrail(0); skidmarks.resetTrail(1); skidmarks.resetTrail(2); skidmarks.resetTrail(3); },
    onTouchInput: (k, active) => { input.touch[k] = active; audio.unlock(); },
    onAnalogSteer: (v) => { input.analogSteer = v; },
  });

  // 1. Initialize WebGPU / WebGL2 Render Engine (r188)
  const engine = await createRenderEngine(canvas, initialQuality, initialWeather, initialGrade);
  const { renderer, scene, camera } = engine;

  // 2. Load PBR Textures
  const textures = await loadPBRTextures(engine.maxAniso);

  // 3. Sky Dome + Cube-based PMREMGenerator Neon IBL
  const sky = createSkyAndIBL(renderer, scene, initialWeather);

  // 4. Wet Asphalt / Concrete Shaders + Planar Mirror Reflector
  const roadShaders = createRoadShaderSystem(textures, initialWeather, initialQuality);
  if (initialQuality.usePlanar) {
    try {
      roadShaders.initPlanarReflector(initialQuality.planarScale);
    } catch (e) {
      console.warn('[PLANAR] Reflector disabled safely:', e.message);
      roadShaders.setQuality({ ...initialQuality, usePlanar: false });
    }
  }

  // 5. Build 7-Zone Open World
  const world = createOpenWorld(scene, textures, roadShaders, initialQuality);

  // 6. Shared Polar UV Wipe-Mask DataTexture + 2024 Hyundai Kona Essential
  const MW = 128, MH = 64;
  const maskData = new Uint8Array(MW * MH * 4).fill(255);
  const wipeMaskTex = new THREE.DataTexture(maskData, MW, MH, THREE.RGBAFormat);
  wipeMaskTex.colorSpace = THREE.NoColorSpace;
  wipeMaskTex.magFilter = THREE.LinearFilter;
  wipeMaskTex.minFilter = THREE.LinearFilter;
  wipeMaskTex.needsUpdate = true;

  const vehicle = createKonaVehicle(scene, textures, wipeMaskTex);
  const carParam = urlParams.get('car');
  if (carParam) vehicle.tryAutoLoadGLB(carParam);

  // 7. Cockpit System, 600Hz Drift Physics, Skidmarks, Particles, Audio
  const cockpit = createCockpitSystem(vehicle, renderer, scene, camera, initialQuality, {
    tex: wipeMaskTex, data: maskData, width: MW, height: MH,
  });
  const physics = createVehiclePhysics();
  const skidmarks = createSkidmarkSystem(scene);
  const particles = createParticleSystem(scene, initialQuality);
  const audio = createAudioEngine();

  // 8. Build RenderPipeline
  const pipeInfo = engine.buildPipeline(initialQuality);
  hud.setBackendInfo(engine.backendName, pipeInfo.mode, pipeInfo.features);
  hud.setLabels(appState);

  // Action helpers
  function cycleCamera() {
    appState.camMode = CAMERA_MODES[(CAMERA_MODES.indexOf(appState.camMode) + 1) % CAMERA_MODES.length];
    hud.setLabels(appState);
  }
  function cycleWiper() {
    appState.wiperMode = (appState.wiperMode + 1) % WIPER_MODES.length;
    audio.playClick(720, 0.03, 0.14);
    hud.setLabels(appState);
  }
  function cycleLights() {
    appState.headlightMode = (appState.headlightMode + 1) % HEADLIGHT_MODES.length;
    audio.playClick(680, 0.03, 0.14);
    hud.setLabels(appState);
  }
  function cycleDome() {
    appState.domeMode = (appState.domeMode + 1) % DOME_LIGHT_MODES.length;
    audio.playClick(820, 0.025, 0.14);
    hud.setLabels(appState);
  }
  function cycleUnderglow() {
    appState.underglowMode = (appState.underglowMode + 1) % UNDERGLOW_MODES.length;
    audio.playClick(540, 0.03, 0.14);
    hud.setLabels(appState);
  }
  function toggleSignal(which) {
    if (which === 'hazard') {
      appState.hazard = !appState.hazard;
    } else if (which === 'left') {
      appState.turnLeft = !appState.turnLeft;
      if (appState.turnLeft) appState.turnRight = false;
    } else {
      appState.turnRight = !appState.turnRight;
      if (appState.turnRight) appState.turnLeft = false;
    }
    hud.setLabels(appState);
  }
  function cycleWeather() {
    appState.weatherIdx = (appState.weatherIdx + 1) % WEATHER_PRESETS.length;
    const w = WEATHER_PRESETS[appState.weatherIdx];
    sky.applyWeather(w);
    world.applyWeather(w);
    engine.applyWeather(w);
    vehicle.paintMat.userData.uWetness.value = w.wetness;
    hud.setLabels(appState);
  }
  let prevQualityBeforePhoto = 0;
  function cycleQuality(forcedIdx = null) {
    appState.qualityIdx = forcedIdx !== null ? forcedIdx : (appState.qualityIdx + 1) % QUALITY_PRESETS.length;
    const q = QUALITY_PRESETS[appState.qualityIdx];
    roadShaders.setQuality(q);
    cockpit.setupMirrorRT(q.mirrorRes);
    const info = engine.buildPipeline(q);
    hud.setBackendInfo(engine.backendName, info.mode, info.features);
    hud.setLabels(appState);
  }
  function cycleGrade() {
    appState.gradeIdx = (appState.gradeIdx + 1) % COLOR_GRADE_PRESETS.length;
    engine.applyColorGrade(COLOR_GRADE_PRESETS[appState.gradeIdx]);
    hud.setLabels(appState);
  }
  function togglePhotoMode() {
    appState.photoMode = !appState.photoMode;
    hud.setPhotoMode(appState.photoMode);
    if (appState.photoMode) {
      prevQualityBeforePhoto = appState.qualityIdx;
      const photoIdx = QUALITY_PRESETS.findIndex((q) => q.id === 'photo');
      if (photoIdx >= 0) cycleQuality(photoIdx);
      appState.photoParams.exposure = WEATHER_PRESETS[appState.weatherIdx].exposure;
    } else {
      cycleQuality(prevQualityBeforePhoto);
    }
  }
  function savePhotoPNG() {
    try {
      const a = document.createElement('a');
      a.download = `kona-drift-photo-${Date.now()}.png`;
      a.href = canvas.toDataURL('image/png');
      a.click();
    } catch (e) {
      errorOverlay.report('PHOTO', 'Failed to export PNG', e.message);
    }
  }
  function enableGyro() {
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      DeviceOrientationEvent.requestPermission().catch(() => {});
    }
    window.addEventListener('deviceorientation', (e) => {
      if (appState.steerMode !== 'gyro') return;
      input.gyroSteer = THREE.MathUtils.clamp((e.gamma || 0) / 30, -1, 1);
    });
  }

  // Orbit pointer drag support (for Orbit camera & Photo Mode)
  let orbitDragging = false, lastPX = 0, lastPY = 0;
  canvas.addEventListener('pointerdown', (e) => {
    if (appState.camMode === 'orbit' || appState.photoMode) {
      orbitDragging = true; lastPX = e.clientX; lastPY = e.clientY;
    }
  });
  window.addEventListener('pointermove', (e) => {
    if (!orbitDragging) return;
    input.orbitYaw -= (e.clientX - lastPX) * 0.006;
    input.orbitPitch = THREE.MathUtils.clamp(input.orbitPitch + (e.clientY - lastPY) * 0.004, 0.04, 1.15);
    lastPX = e.clientX; lastPY = e.clientY;
  });
  window.addEventListener('pointerup', () => { orbitDragging = false; });
  canvas.addEventListener('wheel', (e) => {
    if (appState.camMode === 'orbit' || appState.photoMode) {
      input.orbitDist = THREE.MathUtils.clamp(input.orbitDist + e.deltaY * 0.008, 3.2, 22);
    }
  }, { passive: true });

  // Full desktop keyboard parity
  window.addEventListener('keydown', (e) => {
    if (e.repeat) {
      input.keys.add(e.code);
      return;
    }
    input.keys.add(e.code);
    audio.unlock();
    if (e.code === 'KeyC') cycleCamera();
    else if (e.code === 'KeyW') cycleWiper();
    else if (e.code === 'KeyL') cycleLights();
    else if (e.code === 'KeyI') cycleDome();
    else if (e.code === 'KeyU') cycleUnderglow();
    else if (e.code === 'KeyQ') toggleSignal('left');
    else if (e.code === 'KeyE') toggleSignal('right');
    else if (e.code === 'KeyH') toggleSignal('hazard');
    else if (e.code === 'KeyG') cycleGrade();
  });
  window.addEventListener('keyup', (e) => {
    input.keys.delete(e.code);
  });

  window.addEventListener('resize', () => engine.applyResize());

  // THREE.Timer (r188 replacement for removed THREE.Clock)
  const timer = new THREE.Timer();
  let fpsAccum = 0, fpsFrames = 0, fpsDisplay = 24;
  let elapsed = 0;

  function sampleControls() {
    const left = input.keys.has('ArrowLeft') || input.keys.has('KeyA') || !!input.touch.left;
    const right = input.keys.has('ArrowRight') || input.keys.has('KeyD') || !!input.touch.right;
    const throttle = (input.keys.has('ArrowUp') || !!input.touch.throttle) ? 1 : 0;
    const brake = (input.keys.has('ArrowDown') || input.keys.has('KeyS') || !!input.touch.brake) ? 1 : 0;
    const handbrake = input.keys.has('Space') || !!input.touch.handbrake;
    const nitro = input.keys.has('KeyN') || !!input.touch.nitro;
    const clutchKick = input.keys.has('KeyX') || !!input.touch.clutchKick;

    let steer = (right ? 1 : 0) - (left ? 1 : 0);
    if (appState.steerMode === 'wheel' && Math.abs(input.analogSteer) > 0.02) steer = input.analogSteer;
    if (appState.steerMode === 'gyro' && Math.abs(input.gyroSteer) > 0.04) steer = input.gyroSteer;

    return {
      steer,
      throttle,
      brake,
      handbrake,
      nitro,
      clutchKick,
      domeMode: appState.domeMode,
      wiperMode: appState.wiperMode,
      headlightMode: appState.headlightMode,
      underglowMode: appState.underglowMode,
      underglowColorHex: appState.underglowColorHex,
      turnLeft: appState.turnLeft,
      turnRight: appState.turnRight,
      hazard: appState.hazard,
    };
  }

  function updateVehicleVisuals(phys, controls, weather) {
    vehicle.root.position.set(phys.x, phys.y, phys.z);
    vehicle.root.rotation.y = phys.yaw;
    vehicle.chassisPivot.rotation.set(phys.pitch, 0, phys.roll);

    // Independent FL/FR/RL/RR steering & spinning
    const keys = ['FL', 'FR', 'RL', 'RR'];
    keys.forEach((k, i) => {
      const isFront = i < 2;
      vehicle.wheelPivots[k].rotation.y = isFront ? phys.steerAngle : 0;
      vehicle.wheelSpins[k].rotation.x = phys.wheelSpinAngle[i];
    });

    // Thermal brake disc glow (max of 4 wheels)
    const maxBHeat = Math.max(...phys.brakeHeats);
    vehicle.rotorMat.userData.uHeat.value = maxBHeat;

    // Exterior Headlights + Volumetric Cones
    const hl = HEADLIGHT_MODES[controls.headlightMode];
    vehicle.headlightSpotL.intensity = hl.intensity;
    vehicle.headlightSpotR.intensity = hl.intensity;
    vehicle.headlightSpotL.distance = hl.range;
    vehicle.headlightSpotR.distance = hl.range;
    vehicle.hlConeL.visible = hl.intensity > 0;
    vehicle.hlConeR.visible = hl.intensity > 0;
    vehicle.coneMatL.userData.uOpacity.value = hl.cone * (weather.fogDensity > 0.007 ? 1.25 : 0.72);
    vehicle.coneMatR.userData.uOpacity.value = hl.cone * (weather.fogDensity > 0.007 ? 1.25 : 0.72);
    vehicle.headlightLensMat.color.setHex(hl.intensity > 0 ? 0xf0fcff : 0x1a1e24);

    // Brake & Reverse Lamps
    const braking = controls.brake > 0.1 && phys.gear >= 1;
    vehicle.brakeMat.color.setHex(braking ? 0xff1e38 : 0x550008);
    const reversing = phys.gear === -1;
    vehicle.reverseMat.color.setHex(reversing ? 0xffffff : 0x22262b);
    vehicle.reverseLight.intensity = reversing ? 18 : 0;

    // Turn Signals & Hazards
    const blinkOn = Math.floor(elapsed * 2.2) % 2 === 0;
    const lOn = (controls.turnLeft || controls.hazard) && blinkOn;
    const rOn = (controls.turnRight || controls.hazard) && blinkOn;
    vehicle.turnLMat.color.setHex(lOn ? 0xffa619 : 0x2a1d06);
    vehicle.turnRMat.color.setHex(rOn ? 0xffa619 : 0x2a1d06);

    // Neon Underglow (real PointLight + glowing tubes + planar road reflection pool!)
    const ug = UNDERGLOW_MODES[controls.underglowMode];
    let ugColor = ug.color;
    if (ug.pulse) {
      const h = (elapsed * 0.25) % 1.0;
      const tmp = new THREE.Color().setHSL(h, 1.0, 0.52);
      ugColor = tmp.getHex();
    }
    appState.underglowColorHex = ugColor;
    const ugActive = ug.id !== 'off';
    vehicle.underglowMat.color.setHex(ugActive ? ugColor : 0x050608);
    vehicle.underglowLight.color.setHex(ugColor);
    vehicle.underglowLight.intensity = ugActive ? 14 : 0;
  }

  function updateCamera(dt, phys) {
    if (appState.photoMode || appState.camMode === 'orbit') {
      const ox = phys.x + Math.sin(phys.yaw + input.orbitYaw) * Math.cos(input.orbitPitch) * input.orbitDist;
      const oz = phys.z + Math.cos(phys.yaw + input.orbitYaw) * Math.cos(input.orbitPitch) * input.orbitDist;
      const oy = phys.y + 1.1 + Math.sin(input.orbitPitch) * input.orbitDist;
      camera.position.lerp(new THREE.Vector3(ox, Math.max(0.65, oy), oz), Math.min(1, dt * 10));
      camera.lookAt(phys.x, phys.y + 1.0, phys.z);
      return;
    }

    if (!appState.started) {
      // Hero cinematic orbiting showcase on start screen
      const ang = 0.52 + Math.sin(elapsed * 0.22) * 0.35;
      camera.position.set(
        phys.x + Math.sin(ang) * 6.4,
        phys.y + 1.75,
        phys.z + Math.cos(ang) * 6.4
      );
      camera.lookAt(phys.x, phys.y + 0.85, phys.z + 0.5);
      camera.fov = 52;
      camera.updateProjectionMatrix();
      return;
    }

    const head = cockpit.getHeadOffset();
    if (appState.camMode === 'cockpit') {
      const localEye = new THREE.Vector3(-0.34 + head.x, 1.24 + head.y, -0.14 + head.z);
      const eyeWorld = localEye.applyMatrix4(vehicle.chassisPivot.matrixWorld);
      const targetLocal = new THREE.Vector3(-0.30 + Math.sin(head.apexYaw) * 8, 1.07, 16.0);
      const targetWorld = targetLocal.applyMatrix4(vehicle.chassisPivot.matrixWorld);
      camera.position.copy(eyeWorld);
      camera.lookAt(targetWorld);
      camera.rotateZ(head.roll);
      const tFov = 70 + Math.min(12, Math.abs(phys.speedKmh) * 0.05) + (phys.nitroActive ? 8 : 0);
      camera.fov = THREE.MathUtils.lerp(camera.fov, tFov, Math.min(1, dt * 8));
      camera.updateProjectionMatrix();
      return;
    }

    if (appState.camMode === 'bumper') {
      const bPos = new THREE.Vector3(0, 0.62, 2.28).applyMatrix4(vehicle.root.matrixWorld);
      const bLook = new THREE.Vector3(0, 0.58, 28).applyMatrix4(vehicle.root.matrixWorld);
      camera.position.copy(bPos);
      camera.lookAt(bLook);
      camera.fov = 72 + (phys.nitroActive ? 10 : 0);
      camera.updateProjectionMatrix();
      return;
    }

    // Drift Chase camera (smooth slip lag behind car + speed FOV kick)
    const chaseYaw = phys.yaw - phys.driftSlipRad * 0.25;
    const dist = 6.2 + Math.min(1.6, Math.abs(phys.speedKmh) * 0.008);
    const cx = phys.x - Math.sin(chaseYaw) * dist;
    const cz = phys.z - Math.cos(chaseYaw) * dist;
    const cy = phys.y + 2.35;
    camera.position.lerp(new THREE.Vector3(cx, cy, cz), Math.min(1, dt * 9.5));
    camera.lookAt(phys.x + Math.sin(phys.yaw) * 3.0, phys.y + 1.05, phys.z + Math.cos(phys.yaw) * 3.0);
    const tFov = 62 + Math.min(12, Math.abs(phys.speedKmh) * 0.05) + (phys.nitroActive ? 9 : 0);
    camera.fov = THREE.MathUtils.lerp(camera.fov, tFov, Math.min(1, dt * 6));
    camera.updateProjectionMatrix();
  }

  function tick(timestamp) {
    requestAnimationFrame(tick);
    timer.update(timestamp);
    const dt = Math.min(timer.getDelta(), 0.05);
    elapsed += dt;

    fpsAccum += dt; fpsFrames++;
    if (fpsAccum >= 0.4) {
      fpsDisplay = fpsFrames / fpsAccum;
      fpsAccum = 0; fpsFrames = 0;
    }

    const weather = WEATHER_PRESETS[appState.weatherIdx];
    const controls = sampleControls();

    // Update physics unless paused in Photo Mode or Start Screen
    const phys = appState.started && !appState.photoMode
      ? physics.step(dt, controls, weather, {
          onRefuelStart: () => audio.playClick(420, 0.06, 0.16),
          onRefuelDone: () => { audio.playRefuelChime(); cockpit.clearWindshield(); },
        })
      : physics.state;

    // Emit Skidmarks, Tire Drift Smoke, Water Spray, Exhaust Flames, Sparks & Pit Cooling Steam
    if (appState.started && !appState.photoMode) {
      const sinY = Math.sin(phys.yaw), cosY = Math.cos(phys.yaw);
      const wheelLocals = [
        [-0.86, 1.33], [0.86, 1.33], [-0.86, -1.33], [0.86, -1.33],
      ];
      wheelLocals.forEach(([lx, lz], i) => {
        const wx = phys.x + lx * cosY + lz * sinY;
        const wz = phys.z - lx * sinY + lz * cosY;
        const isRear = i >= 2;
        const slipAmt = isRear ? phys.slipRear : Math.abs(phys.driftSlipRad);

        if (slipAmt > 0.25 && phys.speedMs > 2.5) {
          skidmarks.addSegment(i, wx, phys.y, wz, cosY, -sinY, Math.min(1, slipAmt * 0.8));
          if (Math.random() < 0.45) {
            particles.emitSmoke(wx, phys.y, wz, -phys.vx * 0.1, 0, -phys.vz * 0.1, Math.min(1, (phys.tireTemps[i] - 50) / 80));
          }
        } else {
          skidmarks.resetTrail(i);
        }

        if (phys.onPuddle && phys.speedKmh > 25 && Math.random() < 0.5) {
          particles.emitSpray(wx, phys.y, wz, -phys.vx * 0.18, 0.4, -phys.vz * 0.18);
        }
        if (phys.refueling && Math.random() < 0.28) {
          particles.emitSteam(wx, phys.y, wz);
        }
      });

      if (phys.backfireEvent || phys.nitroActive) {
        const exX = phys.x - sinY * 2.25;
        const exZ = phys.z - cosY * 2.25;
        particles.emitBackfire(exX, phys.y + 0.30, exZ, -sinY, 0, -cosY, phys.nitroActive);
      }
      if (phys.lastHit) {
        particles.emitSparks(phys.lastHit.x, phys.lastHit.y, phys.lastHit.z, phys.lastHit.nx, phys.lastHit.nz, 16);
      }
    }

    updateVehicleVisuals(phys, controls, weather);
    cockpit.update(dt, elapsed, phys, controls, weather, phys.inTunnel, appState.camMode, (type) => audio.playWiperEvent(type));
    const lightning = sky.update(dt, elapsed, phys, weather);
    world.update(dt, elapsed, phys, lightning);
    roadShaders.update(elapsed, phys, appState.underglowColorHex, appState.underglowMode !== 0 ? 1.55 : 0.0, controls.headlightMode);
    particles.update(dt, elapsed, camera.position, { x: phys.vx, z: phys.vz }, weather, phys.inTunnel);
    engine.updateAtmosphere(dt, elapsed, phys.inTunnel, weather, Math.abs(phys.speedKmh), phys.nitroActive, appState.photoMode, appState.photoParams);
    audio.update(dt, elapsed, phys, controls, weather, appState.camMode);
    updateCamera(dt, phys);

    if (appState.started && !appState.photoMode) {
      hud.update(phys, fpsDisplay);
    }

    engine.render();
  }

  requestAnimationFrame(tick);

  // Verification / Debug Hook for Chrome DevTools
  window.__KONA_DEBUG__ = {
    getStatus: () => ({
      backend: engine.backendName,
      pipelineMode: engine.getPipelineMode(),
      features: engine.getActiveFeatures(),
      quality: QUALITY_PRESETS[appState.qualityIdx].id,
      weather: WEATHER_PRESETS[appState.weatherIdx].id,
      grade: COLOR_GRADE_PRESETS[appState.gradeIdx].id,
      camMode: appState.camMode,
      wiperMode: appState.wiperMode,
      domeMode: appState.domeMode,
      underglowMode: appState.underglowMode,
      chunks: world.getChunkCount(),
      fps: Math.round(fpsDisplay),
      errors: errorOverlay.getErrors(),
      pos: { x: +physics.state.x.toFixed(1), y: +physics.state.y.toFixed(1), z: +physics.state.z.toFixed(1) },
      speedKmh: Math.round(physics.state.speedKmh),
      fuel: Math.round(physics.state.fuel),
      inTunnel: physics.state.inTunnel,
      nearestPump: physics.state.nearestPump?.name,
      nearestPumpDist: Math.round(physics.state.nearestPumpDist),
    }),
    start: () => {
      document.getElementById('btn-drive-now')?.click();
    },
    teleport: (zone) => {
      if (zone === 'oil') physics.reset(OIL_PUMPS[0].x, OIL_PUMPS[0].z + 8, Math.PI);
      else if (zone === 'tunnel') physics.reset(TUNNELS[0].x, TUNNELS[0].z, 0);
      else if (zone === 'refinery') physics.reset(REFINERY_ZONE.skidpadX, REFINERY_ZONE.skidpadZ + 12, Math.PI);
      else if (zone === 'rooftop') { physics.reset(ROOFTOP_DECK.x, ROOFTOP_DECK.z, 0); physics.state.y = ROOFTOP_DECK.height; }
      else if (zone === 'coastal') physics.reset(238, -110, 0);
      else physics.reset(0, 0, 0);
    },
    setCamera: (mode) => { appState.camMode = mode; hud.setLabels(appState); },
    setWeather: (idx) => { appState.weatherIdx = idx - 1; cycleWeather(); },
    setQuality: (idx) => cycleQuality(idx),
    setWiper: (idx) => { appState.wiperMode = idx; hud.setLabels(appState); },
    setDome: (idx) => { appState.domeMode = idx; hud.setLabels(appState); },
    setGrade: (idx) => { appState.gradeIdx = idx - 1; cycleGrade(); },
  };
}

boot().catch((err) => {
  errorOverlay.report('BOOT', err.message || String(err), err.stack?.split('\n')[1] || '');
});
