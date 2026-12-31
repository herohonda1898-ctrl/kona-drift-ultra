// Inner Car Drive View & Cockpit Systems:
// - Live Canvas-Rendered Panoramic Dual 12.3" Digital Instrument Cluster
// - Blinking green turn arrows, blue high-beam, amber low-fuel, red handbrake
// - Dome / Reading light toggle + synced ambient mood LEDs
// - Live Real-Time Rear-View Mirror RenderTarget (wrapped in mobile-safe guard)
// - G-Force Head Sway + Look-to-Apex Yaw
// - 540°-900° Steering Wheel + Articulated Gloved Hands w/ hand-over-hand counter-steer
// - Mathematically Synchronized Polar UV Rain-Wipe Mask DataTexture for dual curved wipers
import * as THREE from 'three/webgpu';
import { DOME_LIGHT_MODES, WIPER_MODES } from '../core/constants.js';

export function createCockpitSystem(vehicle, renderer, scene, camera, quality, existingMask = null) {
  // --- Polar UV Wipe-Mask DataTexture (128x64 R-channel wetness: 255 = wet, 0 = wiped clean) ---
  const MW = existingMask?.width || 128;
  const MH = existingMask?.height || 64;
  const maskData = existingMask?.data || new Uint8Array(MW * MH * 4).fill(255);
  const wipeMaskTex = existingMask?.tex || new THREE.DataTexture(maskData, MW, MH, THREE.RGBAFormat);
  wipeMaskTex.colorSpace = THREE.NoColorSpace;
  wipeMaskTex.magFilter = THREE.LinearFilter;
  wipeMaskTex.minFilter = THREE.LinearFilter;
  wipeMaskTex.needsUpdate = true;

  // Bind wipe mask into vehicle windshield material after creation
  vehicle.windshieldMat.userData.wipeMaskTex = wipeMaskTex;

  let wiperAngle = 0.08;
  let wiperDir = 1;
  let wiperWait = 0;
  let lastWiperVel = 0;
  let prevSweepDir = 1;

  // Clear mask pixels along each blade's exact polar sweep (R, theta)
  function clearArcAlongBlade(pivotU, pivotV, bladeR, angleRad) {
    const cosA = Math.cos(angleRad);
    const sinA = Math.sin(angleRad);
    for (let s = 0; s <= 18; s++) {
      const r = (s / 18) * bladeR;
      const u = pivotU + cosA * r;
      const v = pivotV + sinA * r * 1.6;
      const px = Math.floor(u * MW);
      const py = Math.floor(v * MH);
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const x = px + dx;
          const y = py + dy;
          if (x < 0 || x >= MW || y < 0 || y >= MH) continue;
          const idx = (y * MW + x) * 4;
          maskData[idx] = 0;
          maskData[idx + 1] = 0;
          maskData[idx + 2] = 0;
          maskData[idx + 3] = 255;
        }
      }
    }
  }

  // --- Rear-View Mirror RenderTarget (mobile-safe error guard) ---
  let mirrorRT = null;
  let mirrorCam = null;
  let mirrorFailed = false;
  function setupMirrorRT(res) {
    try {
      if (mirrorRT) mirrorRT.dispose();
      mirrorRT = new THREE.RenderTarget(res[0], res[1]);
      mirrorCam = new THREE.PerspectiveCamera(42, res[0] / res[1], 0.4, 260);
      vehicle.mirrorGlass.material = new THREE.MeshBasicMaterial({ map: mirrorRT.texture });
      mirrorFailed = false;
    } catch (e) {
      console.warn('[COCKPIT] Rear-view mirror disabled safely:', e.message);
      mirrorFailed = true;
    }
  }
  setupMirrorRT(quality.mirrorRes || [256, 80]);

  // G-force head sway state
  let swayX = 0, swayY = 0, swayZ = 0, swayRoll = 0, lookApexYaw = 0;
  let handOverOffset = 0;
  let dashFrameAccum = 0;

  // Paint crisp live 2024 Kona dual panoramic digital cluster canvas
  function paintDashboard(phys, controls, elapsed, blinkOn) {
    const ctx = vehicle.dashCtx;
    const W = vehicle.dashCanvas.width;
    const H = vehicle.dashCanvas.height;

    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, W, H);

    // Subtle panoramic screen divider & cyan accent top edge
    ctx.fillStyle = '#00e5ff';
    ctx.fillRect(0, 0, W, 3);
    ctx.fillStyle = '#182436';
    ctx.fillRect(W * 0.52, 10, 2, H - 20);

    // Left panel: Tachometer arc
    const cx = 86, cy = 84, rad = 54;
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, Math.PI * 0.75, Math.PI * 2.25);
    ctx.stroke();

    const rpmT = Math.min(1, phys.rpm / 7500);
    ctx.strokeStyle = rpmT > 0.82 ? '#ff2a55' : '#00e5ff';
    ctx.beginPath();
    ctx.arc(cx, cy, rad, Math.PI * 0.75, Math.PI * (0.75 + 1.5 * rpmT));
    ctx.stroke();

    // Digital km/h speed & gear
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(Math.round(Math.abs(phys.speedKmh)).toString(), cx, cy + 8);
    ctx.fillStyle = '#7cd7ff';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText('KM/H', cx, cy + 25);

    const gText = phys.gear === -1 ? 'R' : phys.gear === 0 ? 'N' : `${phys.gear}`;
    ctx.fillStyle = '#ffc633';
    ctx.font = 'bold 26px monospace';
    ctx.fillText(gText, 196, 86);
    ctx.fillStyle = '#9aa8bd';
    ctx.font = '11px sans-serif';
    ctx.fillText('GEAR', 196, 104);

    // Fuel gauge bar
    ctx.fillStyle = '#182436';
    ctx.fillRect(162, 114, 72, 10);
    ctx.fillStyle = phys.fuel < 15 ? '#ff3a4f' : '#3dff9a';
    ctx.fillRect(162, 114, 72 * (phys.fuel / 100), 10);
    ctx.fillStyle = '#cfd8e3';
    ctx.font = '10px sans-serif';
    ctx.fillText(`FUEL ${Math.round(phys.fuel)}%`, 198, 137);

    // Dashboard indicator lamps: green Left/Right Turn arrows, blue High-Beam, amber Low-Fuel, red Handbrake
    const lTurn = (controls.turnLeft || controls.hazard) && blinkOn;
    const rTurn = (controls.turnRight || controls.hazard) && blinkOn;
    ctx.font = 'bold 20px sans-serif';
    ctx.fillStyle = lTurn ? '#2eff75' : '#18281c';
    ctx.fillText('◀', 32, 28);
    ctx.fillStyle = rTurn ? '#2eff75' : '#18281c';
    ctx.fillText('▶', 236, 28);
    ctx.fillStyle = controls.headlightMode === 2 ? '#2da8ff' : '#142030';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText('HIGH', 110, 26);
    ctx.fillStyle = phys.fuel < 15 ? '#ffaa22' : '#2a2214';
    ctx.fillText('FUEL', 156, 26);
    ctx.fillStyle = controls.handbrake ? '#ff2a45' : '#2a151a';
    ctx.fillText('(P)', 200, 26);

    // Right panel: 4-corner tire temps + digital clock
    ctx.textAlign = 'left';
    ctx.fillStyle = '#00e5ff';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText('KONA N-LINE TELEMETRY', 284, 28);
    const now = new Date();
    ctx.textAlign = 'right';
    ctx.fillStyle = '#e6eef5';
    ctx.font = 'bold 13px monospace';
    ctx.fillText(`${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`, 496, 28);

    const names = ['FL', 'FR', 'RL', 'RR'];
    names.forEach((n, i) => {
      const x = 310 + (i % 2) * 98;
      const y = 52 + Math.floor(i / 2) * 42;
      const temp = phys.tireTemps[i];
      ctx.fillStyle = temp > 120 ? '#ff3a4f' : temp >= 65 ? '#2eff90' : '#4cc6ff';
      ctx.fillRect(x, y, 70, 28);
      ctx.fillStyle = '#081018';
      ctx.textAlign = 'center';
      ctx.font = 'bold 12px monospace';
      ctx.fillText(`${n} ${Math.round(temp)}°`, x + 35, y + 18);
    });

    vehicle.dashTex.needsUpdate = true;
  }

  function update(dt, elapsed, phys, controls, weather, inTunnel, camMode, onWiperEvent) {
    // 1. Update dome / reading light & mood LEDs
    const dome = DOME_LIGHT_MODES[controls.domeMode] || DOME_LIGHT_MODES[0];
    vehicle.domePointLight.color.setHex(dome.color);
    vehicle.domePointLight.intensity = dome.intensity;
    vehicle.domeLensMat.color.setHex(dome.intensity > 0 ? dome.color : 0x181c22);

    const moodHex = controls.underglowColorHex !== 0 ? controls.underglowColorHex : 0x00c8ff;
    vehicle.moodStripMat.color.setHex(moodHex);

    // 2. Wiper simulation + synchronized UV wipe-mask DataTexture
    const wMode = WIPER_MODES[controls.wiperMode] || WIPER_MODES[0];
    const activeRain = inTunnel ? 0 : weather.rainIntensity;

    // Accumulate rain droplets gradually back onto windshield mask
    const refillRate = Math.max(0, activeRain) * 95 * dt;
    if (refillRate > 0.01) {
      const add = Math.ceil(refillRate);
      for (let i = 0; i < maskData.length; i += 4) {
        const v = Math.min(255, maskData[i] + add);
        maskData[i] = v; maskData[i + 1] = v; maskData[i + 2] = v;
      }
      wipeMaskTex.needsUpdate = true;
    }

    if (wMode.speed > 0) {
      if (wiperWait > 0) {
        wiperWait -= dt;
        lastWiperVel = 0;
      } else {
        const prevAngle = wiperAngle;
        wiperAngle += wiperDir * wMode.speed * dt;
        if (wiperAngle >= 1.92) {
          wiperAngle = 1.92;
          wiperDir = -1;
          if (onWiperEvent) onWiperEvent('thud');
        } else if (wiperAngle <= 0.06) {
          wiperAngle = 0.06;
          wiperDir = 1;
          wiperWait = wMode.interval;
          if (onWiperEvent) onWiperEvent('thud');
        }
        lastWiperVel = Math.abs(wiperAngle - prevAngle) / Math.max(0.001, dt);
        if (wiperDir !== prevSweepDir) {
          prevSweepDir = wiperDir;
          if (onWiperEvent) onWiperEvent('sweep', lastWiperVel);
        }
        clearArcAlongBlade(0.14, 0.05, 0.44, wiperAngle * 0.92);
        clearArcAlongBlade(0.51, 0.05, 0.42, wiperAngle * 0.92);
        wipeMaskTex.needsUpdate = true;
      }
    } else {
      wiperAngle = THREE.MathUtils.lerp(wiperAngle, 0.06, Math.min(1, dt * 6));
      lastWiperVel = 0;
    }

    vehicle.wiperL.rotation.z = wiperAngle;
    vehicle.wiperR.rotation.z = wiperAngle;

    // Update windshield shader uniforms
    vehicle.windshieldMat.userData.uRain.value = activeRain;
    vehicle.windshieldMat.userData.uSpeed.value = Math.abs(phys.speedKmh);
    vehicle.windshieldMat.userData.uTime.value = elapsed;

    // 3. Steering wheel (540°-900° rack feel) + hand-over-hand gloved driver hands
    const targetWheelRot = -phys.steerAngle * 9.5; // ~540° lock-to-lock visual sweep
    vehicle.steerCol.rotation.z = THREE.MathUtils.lerp(vehicle.steerCol.rotation.z, targetWheelRot, Math.min(1, dt * 16));
    const deepCounter = Math.abs(targetWheelRot) > 1.45 ? Math.sign(targetWheelRot) * 0.32 : 0;
    handOverOffset = THREE.MathUtils.lerp(handOverOffset, deepCounter, Math.min(1, dt * 10));
    vehicle.handL.position.set(
      Math.cos(Math.PI + handOverOffset) * 0.165,
      Math.sin(Math.PI + handOverOffset) * 0.165,
      0
    );
    vehicle.handR.position.set(
      Math.cos(handOverOffset) * 0.165,
      Math.sin(handOverOffset) * 0.165,
      0
    );

    // 4. G-Force Head Sway + Look-to-Apex Yaw for Cockpit camera
    const tSwayX = THREE.MathUtils.clamp(-phys.latG * 0.048, -0.09, 0.09);
    const tSwayZ = THREE.MathUtils.clamp(-phys.longG * 0.042, -0.08, 0.08);
    const tRoll = THREE.MathUtils.clamp(phys.latG * 0.032, -0.07, 0.07);
    const tApex = THREE.MathUtils.clamp(-phys.driftSlipRad * 0.36, -0.34, 0.34);
    const k = Math.min(1, dt * 9.0);
    swayX = THREE.MathUtils.lerp(swayX, tSwayX, k);
    swayZ = THREE.MathUtils.lerp(swayZ, tSwayZ, k);
    swayY = THREE.MathUtils.lerp(swayY, Math.sin(elapsed * 26) * Math.min(0.004, Math.abs(phys.speedKmh) * 0.00002), k);
    swayRoll = THREE.MathUtils.lerp(swayRoll, tRoll, k);
    lookApexYaw = THREE.MathUtils.lerp(lookApexYaw, tApex, Math.min(1, dt * 6.0));

    // 5. Repaint live dashboard canvas (~20Hz for mobile performance & razor clarity)
    dashFrameAccum += dt;
    if (dashFrameAccum >= 0.05) {
      dashFrameAccum = 0;
      const blinkOn = Math.floor(elapsed * 2.2) % 2 === 0;
      paintDashboard(phys, controls, elapsed, blinkOn);
    }

    // 6. Live Rear-View Mirror RenderTarget update when in Cockpit view
    if (camMode === 'cockpit' && !mirrorFailed && mirrorRT && mirrorCam) {
      try {
        const backWorld = new THREE.Vector3(0, 1.48, -2.0).applyMatrix4(vehicle.root.matrixWorld);
        const lookWorld = new THREE.Vector3(0, 1.35, -35.0).applyMatrix4(vehicle.root.matrixWorld);
        mirrorCam.position.copy(backWorld);
        mirrorCam.lookAt(lookWorld);
        const prevRT = renderer.getRenderTarget();
        vehicle.mirrorGlass.visible = false;
        renderer.setRenderTarget(mirrorRT);
        renderer.render(scene, mirrorCam);
        renderer.setRenderTarget(prevRT);
        vehicle.mirrorGlass.visible = true;
      } catch (e) {
        mirrorFailed = true;
      }
    }
  }

  function clearWindshield() {
    for (let i = 0; i < maskData.length; i += 4) {
      maskData[i] = 0; maskData[i + 1] = 0; maskData[i + 2] = 0; maskData[i + 3] = 255;
    }
    wipeMaskTex.needsUpdate = true;
  }

  return {
    wipeMaskTex,
    getHeadOffset: () => ({ x: swayX, y: swayY, z: swayZ, roll: swayRoll, apexYaw: lookApexYaw }),
    getWiperVelocity: () => lastWiperVel,
    clearWindshield,
    setupMirrorRT,
    update,
    dispose: () => {
      wipeMaskTex.dispose();
      if (mirrorRT) mirrorRT.dispose();
    },
  };
}
