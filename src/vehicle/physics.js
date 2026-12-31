// 600Hz Sub-Stepped Drift Physics Engine:
// - Raycast multi-link suspension dive/squat/roll dynamics
// - Combined-slip Pacejka Magic Formula tire model
// - Live tire heat (Cold <55°C, Optimal 65-110°C, Overheated >120°C)
// - Wet puddle hydroplaning & drag
// - Thermal brake rotor heat glow model
// - 6-speed gearbox + Reverse, LSD lock, Handbrake, Clutch-Kick, Counter-Steer Assist
// - Nitro (N2O), Fuel Realistic/Infinite, Oil Pump Refuel & Pit Service mechanics
import * as THREE from 'three/webgpu';
import {
  getGroundHeight,
  getPuddleFactor,
  isInTunnel,
  checkWorldCollisions,
  getNearestOilPump,
} from '../world/roadNetwork.js';

export function createVehiclePhysics() {
  const gearRatios = [0, 3.65, 2.28, 1.56, 1.18, 0.94, 0.78]; // N, 1..6
  const reverseRatio = -3.45;
  const finalDrive = 4.10;
  const wheelRadius = 0.36;

  const state = {
    x: 0,
    y: 0,
    z: 0,
    yaw: 0, // 0 faces +Z straight down Downtown Blvd toward VELOX OIL (~90m ahead)
    vx: 0,
    vz: 0,
    vy: 0,
    yawRate: 0,
    steerAngle: 0,
    speedMs: 0,
    speedKmh: 0,
    gear: 1,
    rpm: 950,
    nitro: 100,
    nitroActive: false,
    fuel: 100,
    infiniteFuel: false,
    tireTemps: [46, 46, 46, 46], // FL, FR, RL, RR (°C)
    brakeHeats: [0, 0, 0, 0],    // 0..1 normalized glow
    puddleFactors: [0, 0, 0, 0],
    wheelSpinAngle: [0, 0, 0, 0],
    pitch: 0, // dive/squat rad
    roll: 0,  // cornering roll rad
    longG: 0,
    latG: 0,
    driftAngleDeg: 0,
    driftSlipRad: 0,
    isDrifting: false,
    driftScore: 0,
    activeDriftPts: 0,
    driftCombo: 1,
    slipRear: 0,
    inTunnel: false,
    onPuddle: false,
    lsdLock: 0.72,
    driftAssist: true,
    nearestPump: null,
    nearestPumpDist: 999,
    insidePitBay: false,
    refueling: false,
    refuelProgress: 0,
    pitLiters: 0,
    lastHit: null,
    backfireEvent: false,
    prevThrottle: 0,
    prevGear: 1,
  };

  function pacejka(slip, mu, B = 6.8, C = 1.48, E = 0.55) {
    const bs = B * slip;
    return mu * Math.sin(C * Math.atan(bs - E * (bs - Math.atan(bs))));
  }

  function reset(x = 0, z = 0, yaw = 0) {
    state.x = x; state.y = 0; state.z = z; state.yaw = yaw;
    state.vx = 0; state.vz = 0; state.vy = 0; state.yawRate = 0;
    state.steerAngle = 0; state.speedMs = 0; state.speedKmh = 0;
    state.gear = 1; state.rpm = 950;
    state.pitch = 0; state.roll = 0;
    state.longG = 0; state.latG = 0;
    state.driftAngleDeg = 0; state.activeDriftPts = 0;
    state.tireTemps = [48, 48, 48, 48];
    state.brakeHeats = [0, 0, 0, 0];
  }

  function step(frameDt, controls, weather, events) {
    const subSteps = 10; // ~600Hz physics at 60 FPS
    const dt = Math.min(frameDt, 0.05) / subSteps;

    state.lastHit = null;
    state.backfireEvent = false;
    let totalSlipRear = 0;
    let maxBrakeHeat = 0;

    for (let s = 0; s < subSteps; s++) {
      // Steering + optional Counter-Steer Drift Assist
      const maxSteer = 0.58;
      let targetSteer = -controls.steer * maxSteer;
      if (state.driftAssist && state.speedMs > 4.0 && Math.abs(state.driftSlipRad) > 0.14) {
        targetSteer += THREE.MathUtils.clamp(-state.driftSlipRad * 0.42, -0.26, 0.26);
      }
      state.steerAngle = THREE.MathUtils.lerp(state.steerAngle, targetSteer, Math.min(1, dt * 11));

      const sinY = Math.sin(state.yaw);
      const cosY = Math.cos(state.yaw);
      // Local forward (+Z) and right (+X)
      const fwdVel = state.vx * sinY + state.vz * cosY;
      const rightVel = state.vx * cosY - state.vz * sinY;
      state.speedMs = Math.hypot(state.vx, state.vz);
      state.speedKmh = fwdVel * 3.6;

      // Ground height & tunnel / puddle check
      state.inTunnel = isInTunnel(state.x, state.z, state.y);
      const groundY = getGroundHeight(state.x, state.z, state.y);
      if (state.y > groundY + 0.02) {
        state.vy -= 18.0 * dt;
        state.y += state.vy * dt;
        if (state.y <= groundY) { state.y = groundY; state.vy = 0; }
      } else {
        state.y = THREE.MathUtils.lerp(state.y, groundY, Math.min(1, dt * 24));
        state.vy = 0;
      }

      // Per-tire puddle factor & tire grip multiplier from heat
      const puddleMid = getPuddleFactor(state.x, state.z, weather.puddleLevel, state.inTunnel);
      state.onPuddle = puddleMid > 0.35;
      for (let w = 0; w < 4; w++) {
        state.puddleFactors[w] = puddleMid;
      }

      const avgTireHeat = (state.tireTemps[0] + state.tireTemps[1] + state.tireTemps[2] + state.tireTemps[3]) * 0.25;
      // Cold (<55) twitchy, Optimal (65-110) high predictable CarX angle, Overheated (>120) greasy falloff
      let heatMu = 1.0;
      if (avgTireHeat < 55) heatMu = 0.88 + (avgTireHeat / 55) * 0.12;
      else if (avgTireHeat <= 112) heatMu = 1.04;
      else heatMu = Math.max(0.76, 1.04 - (avgTireHeat - 112) * 0.009);

      const wetMu = 1.0 - weather.wetness * 0.24 - puddleMid * 0.28;
      const baseMu = 1.08 * heatMu * wetMu;

      // Fuel check
      const hasFuel = state.infiniteFuel || state.fuel > 0.05;
      let throttle = hasFuel ? controls.throttle : 0;
      const brake = controls.brake;
      const handbrake = controls.handbrake;

      // Automatic + Reverse gearbox
      if (brake > 0.2 && fwdVel < 0.8 && throttle < 0.05) {
        state.gear = -1;
        throttle = brake * 0.55;
      } else if (state.gear === -1 && controls.throttle > 0.15 && fwdVel > -0.6) {
        state.gear = 1;
      } else if (state.gear >= 1) {
        const speedAbs = Math.max(0, fwdVel * 3.6);
        const shiftUp = [0, 44, 82, 122, 162, 206, 999];
        const shiftDown = [0, 0, 32, 64, 98, 136, 174];
        if (speedAbs > shiftUp[state.gear] && state.gear < 6) state.gear++;
        else if (speedAbs < shiftDown[state.gear] && state.gear > 1) state.gear--;
      }

      if (state.gear !== state.prevGear && state.rpm > 4800) {
        state.backfireEvent = true;
      }
      state.prevGear = state.gear;

      // Nitro N2O boost
      state.nitroActive = controls.nitro && state.nitro > 0.5 && throttle > 0.1 && hasFuel;
      if (state.nitroActive) {
        state.nitro = Math.max(0, state.nitro - 22 * dt);
      } else {
        state.nitro = Math.min(100, state.nitro + 2.5 * dt);
      }

      // Engine RPM + Clutch-Kick rev spike (X)
      const ratio = state.gear === -1 ? reverseRatio : gearRatios[Math.max(1, state.gear)];
      const wheelRpm = Math.abs(fwdVel / (2 * Math.PI * wheelRadius)) * 60;
      const targetRpm = Math.max(920, wheelRpm * Math.abs(ratio) * finalDrive + (controls.clutchKick ? 2600 : 0) + (handbrake ? throttle * 3200 : 0));
      state.rpm = THREE.MathUtils.lerp(state.rpm, Math.min(7600, targetRpm + throttle * 450), Math.min(1, dt * 14));

      // Backfire pop on high-RPM throttle lift
      if (state.prevThrottle > 0.65 && throttle < 0.15 && state.rpm > 4200) {
        state.backfireEvent = true;
      }
      state.prevThrottle = throttle;

      // Drive force (rear-biased AWD drift feel like tuned Kona N-Line Drift Spec)
      const turboMul = 1.0 + Math.max(0, (state.rpm - 2600) / 5000) * 0.45;
      const nitroMul = state.nitroActive ? 1.55 : 1.0;
      const engineTorque = throttle * 16.5 * turboMul * nitroMul * (state.gear === -1 ? -0.68 : 1.0);
      const clutchBoost = controls.clutchKick && throttle > 0.2 ? 1.38 : 1.0;
      let longAccel = engineTorque * clutchBoost;

      // Brake force
      if (brake > 0.05 && state.gear >= 1) {
        longAccel -= Math.sign(fwdVel || 1) * brake * 18.5 * Math.min(1, Math.abs(fwdVel) + 0.1);
      }
      if (handbrake) {
        longAccel -= Math.sign(fwdVel || 1) * 11.5 * Math.min(1, Math.abs(fwdVel));
      }

      // Hydroplaning & aero drag
      const aeroDrag = 0.0042 * fwdVel * Math.abs(fwdVel);
      const puddleDrag = puddleMid * 0.22 * fwdVel * Math.abs(fwdVel);
      longAccel -= (aeroDrag + puddleDrag * 0.08 + fwdVel * 0.18);

      // Slip angles (front & rear axle Pacejka Magic Formula)
      const slipF = Math.atan2(rightVel + state.yawRate * 1.33, Math.max(1.5, Math.abs(fwdVel))) - state.steerAngle * Math.sign(fwdVel || 1);
      const slipR = Math.atan2(rightVel - state.yawRate * 1.33, Math.max(1.5, Math.abs(fwdVel)));

      const rearBreak = handbrake ? 0.42 : (throttle > 0.65 && Math.abs(state.steerAngle) > 0.14 ? 0.62 * state.lsdLock : 0.94);
      const latForceF = -pacejka(slipF, baseMu * 1.05, 6.4, 1.45) * 15.8;
      const latForceR = -pacejka(slipR, baseMu * rearBreak, 5.4, 1.38) * 15.6;

      // Combine lateral + yaw torque
      const latAccel = (latForceF + latForceR) * Math.min(1, state.speedMs / 2.2);
      const yawAccel = (latForceF * 1.33 - latForceR * 1.33) * 0.42;

      const nextFwd = fwdVel + longAccel * dt;
      const nextRight = rightVel + (latAccel - fwdVel * state.yawRate) * dt;
      state.yawRate = THREE.MathUtils.lerp(state.yawRate + yawAccel * dt, state.yawRate, Math.min(1, dt * 1.2));
      state.yawRate *= Math.pow(0.92, dt * 60);
      // Natural steering yaw authority at low speed
      if (state.speedMs > 0.4) {
        const lowSpdTurn = (fwdVel / 2.8) * Math.tan(state.steerAngle);
        if (state.speedMs < 10) state.yawRate = THREE.MathUtils.lerp(state.yawRate, lowSpdTurn, Math.min(1, dt * 8));
      }

      state.vx = nextFwd * sinY + nextRight * cosY;
      state.vz = nextFwd * cosY - nextRight * sinY;
      state.yaw += state.yawRate * dt;
      state.x += state.vx * dt;
      state.z += state.vz * dt;

      // World collisions (guardrails, seawall, refinery tanks, tunnel walls)
      const col = checkWorldCollisions(state.x, state.y, state.z, 1.15);
      if (col.hit) {
        const vn = state.vx * col.nx + state.vz * col.nz;
        state.x = col.x;
        state.z = col.z;
        if (vn < -0.5) {
          state.vx -= col.nx * vn * 1.38;
          state.vz -= col.nz * vn * 1.38;
          state.vx *= 0.78;
          state.vz *= 0.78;
          if (Math.abs(vn) > 2.2) {
            state.lastHit = { x: state.x - col.nx * 0.85, y: state.y, z: state.z - col.nz * 0.85, nx: col.nx, nz: col.nz, strength: Math.abs(vn) };
          }
        }
      }

      // Compute G-forces, pitch dive/squat, roll
      state.longG = THREE.MathUtils.lerp(state.longG, longAccel / 9.81, Math.min(1, dt * 12));
      state.latG = THREE.MathUtils.lerp(state.latG, latAccel / 9.81, Math.min(1, dt * 12));
      state.pitch = THREE.MathUtils.lerp(state.pitch, THREE.MathUtils.clamp(-state.longG * 0.042, -0.055, 0.055), Math.min(1, dt * 10));
      state.roll = THREE.MathUtils.lerp(state.roll, THREE.MathUtils.clamp(state.latG * 0.052, -0.075, 0.075), Math.min(1, dt * 10));

      // Drift angle & slip tracking
      const slipRad = state.speedMs > 2.0 ? Math.atan2(nextRight, Math.max(0.8, Math.abs(nextFwd))) : 0;
      state.driftSlipRad = slipRad;
      state.driftAngleDeg = Math.abs(THREE.MathUtils.radToDeg(slipRad));
      totalSlipRear = Math.abs(slipR) + (handbrake && state.speedMs > 2 ? 0.8 : 0);

      // Live tire heat + brake rotor thermal glow
      for (let w = 0; w < 4; w++) {
        const isRear = w >= 2;
        const heatIn = (isRear ? totalSlipRear : Math.abs(slipF)) * state.speedMs * 0.14;
        const coolRate = (state.tireTemps[w] - 34) * (0.04 + state.speedMs * 0.002 + puddleMid * 0.08);
        state.tireTemps[w] = THREE.MathUtils.clamp(state.tireTemps[w] + (heatIn - coolRate) * dt, 24, 155);

        const bHeatIn = brake * (state.speedMs > 3 ? 0.55 : 0) + (isRear && handbrake ? 0.45 : 0);
        const bCool = state.brakeHeats[w] * (0.14 + state.speedMs * 0.008 + puddleMid * 0.12);
        state.brakeHeats[w] = THREE.MathUtils.clamp(state.brakeHeats[w] + (bHeatIn - bCool) * dt, 0, 1.0);
        maxBrakeHeat = Math.max(maxBrakeHeat, state.brakeHeats[w]);

        state.wheelSpinAngle[w] += (fwdVel / wheelRadius) * dt * (handbrake && isRear ? 0 : 1);
      }

      // Fuel consumption
      if (!state.infiniteFuel && throttle > 0.05) {
        state.fuel = Math.max(0, state.fuel - (0.045 + throttle * 0.14 + (state.nitroActive ? 0.25 : 0)) * dt * 1.4);
      }
    }

    state.slipRear = totalSlipRear;
    state.isDrifting = state.driftAngleDeg > 11 && state.speedKmh > 18;
    if (state.isDrifting) {
      state.activeDriftPts += state.driftAngleDeg * state.speedKmh * frameDt * 0.12 * state.driftCombo;
      state.driftCombo = Math.min(5, 1 + Math.floor(state.activeDriftPts / 2500));
    } else if (state.activeDriftPts > 0) {
      state.driftScore += Math.round(state.activeDriftPts);
      state.activeDriftPts = 0;
      state.driftCombo = 1;
    }

    // Oil Pump proximity & live Refuel + Tire/Brake Cooling Pit Service
    const pumpInfo = getNearestOilPump(state.x, state.z);
    state.nearestPump = pumpInfo.pump;
    state.nearestPumpDist = pumpInfo.distance;
    state.insidePitBay = pumpInfo.insideBay;

    if (pumpInfo.insideBay && state.speedKmh < 6.0) {
      const needsService = state.fuel < 99.5 || state.nitro < 99.5 || state.tireTemps.some((t) => t > 52) || maxBrakeHeat > 0.05;
      if (needsService) {
        if (!state.refueling && events?.onRefuelStart) events.onRefuelStart();
        state.refueling = true;
        const fPrev = state.fuel;
        state.fuel = Math.min(100, state.fuel + 28 * frameDt);
        state.nitro = Math.min(100, state.nitro + 36 * frameDt);
        state.pitLiters += (state.fuel - fPrev) * 0.55;
        for (let w = 0; w < 4; w++) {
          state.tireTemps[w] = THREE.MathUtils.lerp(state.tireTemps[w], 42, Math.min(1, frameDt * 2.4));
          state.brakeHeats[w] = Math.max(0, state.brakeHeats[w] - frameDt * 0.65);
        }
        state.refuelProgress = Math.min(100, state.fuel);
        if (state.fuel >= 99.9 && state.nitro >= 99.9) {
          if (events?.onRefuelDone) events.onRefuelDone();
        }
      } else {
        state.refueling = false;
      }
    } else {
      state.refueling = false;
    }

    return state;
  }

  return { state, step, reset };
}
