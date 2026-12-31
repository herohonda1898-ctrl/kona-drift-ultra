// Unified GPU-Instanced Particle Engine (6 simultaneous effects):
// 1. 3D Falling Rain Volume (camera-attached, velocity-tilted, headlight/neon lit)
// 2. Volumetric Tire Drift Smoke
// 3. Wet Tire Water Spray & Mist
// 4. Turbo Exhaust Anti-Lag Backfire Flames
// 5. Guardrail & Barrier Collision Sparks
// 6. Oil Pump Pit-Bay Cooling Steam
import * as THREE from 'three/webgpu';
import { uniform, vec3, float, color, positionLocal, sin, cos, max } from 'three/tsl';

export function createParticleSystem(scene, quality) {
  const scale = quality.particleScale || 1.0;

  // --- 1. 3D Falling Rain Volume (GPU vertex-looped streaks) ---
  const rainCount = Math.floor(1800 * scale);
  const rainGeo = new THREE.BoxGeometry(0.018, 1.35, 0.018);
  const rainU = {
    uTime: uniform(0),
    uCamPos: uniform(new THREE.Vector3()),
    uTiltX: uniform(0),
    uTiltZ: uniform(0),
    uIntensity: uniform(0.78),
  };
  const rainMat = new THREE.MeshBasicNodeMaterial({
    color: 0xaedcff,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  rainMat.opacityNode = rainU.uIntensity.mul(0.38);
  const rainMesh = new THREE.InstancedMesh(rainGeo, rainMat, rainCount);
  rainMesh.name = 'GPU_RainVolume';
  rainMesh.frustumCulled = false;

  const rainSeeds = new Float32Array(rainCount * 4);
  for (let i = 0; i < rainCount; i++) {
    rainSeeds[i * 4 + 0] = (Math.random() - 0.5) * 44; // local X
    rainSeeds[i * 4 + 1] = Math.random() * 24;         // local Y
    rainSeeds[i * 4 + 2] = (Math.random() - 0.5) * 44; // local Z
    rainSeeds[i * 4 + 3] = 20 + Math.random() * 14;    // fall speed
  }

  // --- Pooled Sprite/Billboard Instanced Particle Banks ---
  function makeBank(count, geo, mat, name) {
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(mesh);

    const data = [];
    const dummy = new THREE.Object3D();
    dummy.position.set(0, -999, 0);
    dummy.scale.set(0.001, 0.001, 0.001);
    dummy.updateMatrix();
    for (let i = 0; i < count; i++) {
      mesh.setMatrixAt(i, dummy.matrix);
      data.push({ alive: false, age: 0, life: 1, px: 0, py: -999, pz: 0, vx: 0, vy: 0, vz: 0, size: 1, grow: 1 });
    }
    mesh.instanceMatrix.needsUpdate = true;
    return { mesh, data, cursor: 0, count };
  }

  const smokeGeo = new THREE.IcosahedronGeometry(0.45, 0);
  const smokeMat = new THREE.MeshBasicMaterial({
    color: 0xb8cad8,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  const smokeBank = makeBank(Math.floor(260 * scale), smokeGeo, smokeMat, 'SmokeBank');

  const sprayGeo = new THREE.IcosahedronGeometry(0.26, 0);
  const sprayMat = new THREE.MeshBasicMaterial({
    color: 0xcbeeff,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const sprayBank = makeBank(Math.floor(220 * scale), sprayGeo, sprayMat, 'SprayBank');

  const flameGeo = new THREE.ConeGeometry(0.11, 0.62, 6);
  flameGeo.rotateX(Math.PI / 2);
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0xff7722,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const flameBank = makeBank(Math.floor(42 * scale), flameGeo, flameMat, 'FlameBank');

  const sparkGeo = new THREE.BoxGeometry(0.04, 0.04, 0.34);
  const sparkMat = new THREE.MeshBasicMaterial({
    color: 0xffaa33,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const sparkBank = makeBank(Math.floor(140 * scale), sparkGeo, sparkMat, 'SparkBank');

  const steamGeo = new THREE.IcosahedronGeometry(0.32, 0);
  const steamMat = new THREE.MeshBasicMaterial({
    color: 0xe6f2ff,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });
  const steamBank = makeBank(Math.floor(120 * scale), steamGeo, steamMat, 'SteamBank');

  scene.add(rainMesh);

  const _dummy = new THREE.Object3D();
  const _col = new THREE.Color();

  function spawn(bank, px, py, pz, vx, vy, vz, life, size, grow = 1.6, hex = null) {
    const p = bank.data[bank.cursor];
    bank.cursor = (bank.cursor + 1) % bank.count;
    p.alive = true;
    p.age = 0;
    p.life = life;
    p.px = px; p.py = py; p.pz = pz;
    p.vx = vx; p.vy = vy; p.vz = vz;
    p.size = size;
    p.grow = grow;
    if (hex !== null) {
      _col.setHex(hex);
      bank.mesh.setColorAt(bank.cursor === 0 ? bank.count - 1 : bank.cursor - 1, _col);
      if (bank.mesh.instanceColor) bank.mesh.instanceColor.needsUpdate = true;
    }
  }

  function emitSmoke(x, y, z, vx, vy, vz, tempFactor = 0.5) {
    spawn(
      smokeBank,
      x + (Math.random() - 0.5) * 0.28,
      y + 0.14,
      z + (Math.random() - 0.5) * 0.28,
      vx + (Math.random() - 0.5) * 1.4,
      vy + 0.8 + Math.random() * 1.2,
      vz + (Math.random() - 0.5) * 1.4,
      1.1 + Math.random() * 0.7,
      0.55 + tempFactor * 0.55,
      2.6
    );
  }

  function emitSpray(x, y, z, vx, vy, vz) {
    spawn(
      sprayBank,
      x + (Math.random() - 0.5) * 0.22,
      y + 0.12,
      z + (Math.random() - 0.5) * 0.22,
      vx + (Math.random() - 0.5) * 1.8,
      vy + 1.2 + Math.random() * 1.8,
      vz + (Math.random() - 0.5) * 1.8,
      0.42 + Math.random() * 0.35,
      0.45 + Math.random() * 0.35,
      2.1
    );
  }

  function emitBackfire(x, y, z, dx, dy, dz, blueBoost = false) {
    for (let i = 0; i < 4; i++) {
      spawn(
        flameBank,
        x + (Math.random() - 0.5) * 0.06,
        y + (Math.random() - 0.5) * 0.06,
        z + (Math.random() - 0.5) * 0.06,
        dx * (5 + Math.random() * 4),
        dy * 2 + (Math.random() - 0.5) * 0.4,
        dz * (5 + Math.random() * 4),
        0.10 + Math.random() * 0.08,
        0.85 + Math.random() * 0.65,
        0.2,
        blueBoost || i === 0 ? 0x38d8ff : 0xff7b1f
      );
    }
  }

  function emitSparks(x, y, z, nx, nz, count = 14) {
    for (let i = 0; i < count; i++) {
      spawn(
        sparkBank,
        x + (Math.random() - 0.5) * 0.2,
        y + 0.35 + Math.random() * 0.35,
        z + (Math.random() - 0.5) * 0.2,
        nx * (4 + Math.random() * 7) + (Math.random() - 0.5) * 6,
        2.5 + Math.random() * 4.5,
        nz * (4 + Math.random() * 7) + (Math.random() - 0.5) * 6,
        0.35 + Math.random() * 0.4,
        0.75 + Math.random() * 0.6,
        0.25
      );
    }
  }

  function emitSteam(x, y, z) {
    spawn(
      steamBank,
      x + (Math.random() - 0.5) * 0.35,
      y + 0.2,
      z + (Math.random() - 0.5) * 0.35,
      (Math.random() - 0.5) * 0.45,
      1.1 + Math.random() * 0.9,
      (Math.random() - 0.5) * 0.45,
      1.2 + Math.random() * 0.8,
      0.42 + Math.random() * 0.25,
      2.2
    );
  }

  function updateBank(bank, dt, gravity = 0, drag = 0.98) {
    let dirty = false;
    for (let i = 0; i < bank.count; i++) {
      const p = bank.data[i];
      if (!p.alive) continue;
      dirty = true;
      p.age += dt;
      if (p.age >= p.life) {
        p.alive = false;
        _dummy.position.set(0, -999, 0);
        _dummy.scale.set(0.001, 0.001, 0.001);
        _dummy.rotation.set(0, 0, 0);
        _dummy.updateMatrix();
        bank.mesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      const t = p.age / p.life;
      p.vy += gravity * dt;
      p.vx *= Math.pow(drag, dt * 60);
      p.vz *= Math.pow(drag, dt * 60);
      p.px += p.vx * dt;
      p.py += p.vy * dt;
      p.pz += p.vz * dt;
      if (gravity < 0 && p.py < 0.04) {
        p.py = 0.04;
        p.vy *= -0.35;
      }
      const s = p.size * (1.0 + t * p.grow) * (1.0 - t * 0.55);
      _dummy.position.set(p.px, p.py, p.pz);
      _dummy.scale.set(Math.max(0.01, s), Math.max(0.01, s), Math.max(0.01, s));
      if (gravity < 0) {
        _dummy.lookAt(p.px + p.vx, p.py + p.vy, p.pz + p.vz);
      } else {
        _dummy.rotation.set(p.age * 1.1, p.age * 0.7, 0);
      }
      _dummy.updateMatrix();
      bank.mesh.setMatrixAt(i, _dummy.matrix);
    }
    if (dirty) bank.mesh.instanceMatrix.needsUpdate = true;
  }

  function update(dt, elapsed, camPos, carVel, weather, inTunnel) {
    // Update falling rain volume centered on camera
    const activeRain = inTunnel ? 0.0 : weather.rainIntensity;
    rainU.uTime.value = elapsed;
    rainU.uIntensity.value = activeRain;
    rainMesh.visible = activeRain > 0.03;

    if (rainMesh.visible) {
      const tiltX = THREE.MathUtils.clamp(-carVel.x * 0.012 - weather.windSpeed * 0.06, -0.55, 0.55);
      const tiltZ = THREE.MathUtils.clamp(-carVel.z * 0.012, -0.55, 0.55);
      const span = 44;
      const height = 24;
      const activeCount = Math.floor(rainCount * Math.min(1, activeRain));

      for (let i = 0; i < rainCount; i++) {
        if (i >= activeCount) {
          _dummy.position.set(0, -999, 0);
          _dummy.scale.set(0.001, 0.001, 0.001);
          _dummy.updateMatrix();
          rainMesh.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        const sx = rainSeeds[i * 4 + 0];
        const sy = rainSeeds[i * 4 + 1];
        const sz = rainSeeds[i * 4 + 2];
        const spd = rainSeeds[i * 4 + 3] * (0.75 + activeRain * 0.55);
        const yOff = ((sy - elapsed * spd) % height + height) % height;
        const wx = camPos.x + ((((sx + carVel.x * 0.15) + span * 0.5) % span + span) % span - span * 0.5);
        const wz = camPos.z + ((((sz + carVel.z * 0.15) + span * 0.5) % span + span) % span - span * 0.5);
        _dummy.position.set(wx, Math.max(0.2, yOff), wz);
        _dummy.rotation.set(tiltZ, 0, tiltX);
        _dummy.scale.set(1, 0.8 + activeRain * 0.85, 1);
        _dummy.updateMatrix();
        rainMesh.setMatrixAt(i, _dummy.matrix);
      }
      rainMesh.instanceMatrix.needsUpdate = true;
    }

    updateBank(smokeBank, dt, 0.65, 0.96);
    updateBank(sprayBank, dt, -3.6, 0.95);
    updateBank(flameBank, dt, 0.0, 0.90);
    updateBank(sparkBank, dt, -14.0, 0.985);
    updateBank(steamBank, dt, 1.4, 0.97);
  }

  function dispose() {
    [rainMesh, smokeBank.mesh, sprayBank.mesh, flameBank.mesh, sparkBank.mesh, steamBank.mesh].forEach((m) => {
      scene.remove(m);
      m.geometry.dispose();
      m.material.dispose();
    });
  }

  return {
    emitSmoke,
    emitSpray,
    emitBackfire,
    emitSparks,
    emitSteam,
    update,
    dispose,
  };
}
