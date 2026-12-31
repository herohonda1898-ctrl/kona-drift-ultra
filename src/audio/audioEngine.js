// Layered Procedural Web Audio Engine:
// - Multi-voice RPM-reactive engine synth + throttle lowpass growl
// - Turbo spool whistle + Blow-Off Valve flutter ("stututu") on lift
// - Exhaust backfire pops, slip-scaled tire screech, tunnel echo resonance
// - Cabin-muffled vs exterior rain bed
// - Turn-signal relay clicks, wiper rubber sweep + blade reversal thud, dome switch click
// - Oil Pump nozzle click, fuel flow hum, tire-cooling steam hiss, completion chime
export function createAudioEngine() {
  let ctx = null;
  let masterGain = null;
  let enabled = true;
  let initialized = false;

  // Persistent nodes
  let engOsc1 = null, engOsc2 = null, engFilter = null, engGain = null;
  let turboOsc = null, turboGain = null;
  let screechSrc = null, screechFilter = null, screechGain = null;
  let rainSrc = null, rainFilter = null, rainGain = null;
  let fuelHumOsc = null, fuelHumGain = null;
  let steamSrc = null, steamFilter = null, steamGain = null;
  let delayNode = null, echoGain = null;

  let prevThrottle = 0;
  let lastBlinkState = false;

  function makeNoiseBuffer(duration = 2.0) {
    const sr = ctx.sampleRate;
    const buf = ctx.createBuffer(1, sr * duration, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  function unlock() {
    if (initialized) {
      if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      masterGain = ctx.createGain();
      masterGain.gain.value = enabled ? 0.55 : 0;
      masterGain.connect(ctx.destination);

      // Tunnel echo feedback delay
      delayNode = ctx.createDelay(0.6);
      delayNode.delayTime.value = 0.21;
      echoGain = ctx.createGain();
      echoGain.gain.value = 0.0;
      const echoFb = ctx.createGain();
      echoFb.gain.value = 0.34;
      delayNode.connect(echoFb);
      echoFb.connect(delayNode);
      delayNode.connect(echoGain);
      echoGain.connect(masterGain);

      // Engine synth (2 detuned oscillators -> lowpass growl)
      engOsc1 = ctx.createOscillator();
      engOsc2 = ctx.createOscillator();
      engOsc1.type = 'sawtooth';
      engOsc2.type = 'triangle';
      engFilter = ctx.createBiquadFilter();
      engFilter.type = 'lowpass';
      engFilter.frequency.value = 280;
      engFilter.Q.value = 2.4;
      engGain = ctx.createGain();
      engGain.gain.value = 0.0;
      engOsc1.connect(engFilter);
      engOsc2.connect(engFilter);
      engFilter.connect(engGain);
      engGain.connect(masterGain);
      engGain.connect(delayNode);
      engOsc1.start();
      engOsc2.start();

      // Turbo spool whistle
      turboOsc = ctx.createOscillator();
      turboOsc.type = 'sine';
      turboOsc.frequency.value = 1800;
      turboGain = ctx.createGain();
      turboGain.gain.value = 0;
      turboOsc.connect(turboGain);
      turboGain.connect(masterGain);
      turboOsc.start();

      const noiseBuf = makeNoiseBuffer(2.5);

      // Tire screech (bandpass white noise)
      screechSrc = ctx.createBufferSource();
      screechSrc.buffer = noiseBuf;
      screechSrc.loop = true;
      screechFilter = ctx.createBiquadFilter();
      screechFilter.type = 'bandpass';
      screechFilter.frequency.value = 1450;
      screechFilter.Q.value = 5.5;
      screechGain = ctx.createGain();
      screechGain.gain.value = 0;
      screechSrc.connect(screechFilter);
      screechFilter.connect(screechGain);
      screechGain.connect(masterGain);
      screechGain.connect(delayNode);
      screechSrc.start();

      // Rain bed (muffled inside cockpit, crisp outside)
      rainSrc = ctx.createBufferSource();
      rainSrc.buffer = noiseBuf;
      rainSrc.loop = true;
      rainFilter = ctx.createBiquadFilter();
      rainFilter.type = 'lowpass';
      rainFilter.frequency.value = 2400;
      rainGain = ctx.createGain();
      rainGain.gain.value = 0;
      rainSrc.connect(rainFilter);
      rainFilter.connect(rainGain);
      rainGain.connect(masterGain);
      rainSrc.start();

      // Oil Pump fuel flow hum
      fuelHumOsc = ctx.createOscillator();
      fuelHumOsc.type = 'triangle';
      fuelHumOsc.frequency.value = 92;
      fuelHumGain = ctx.createGain();
      fuelHumGain.gain.value = 0;
      fuelHumOsc.connect(fuelHumGain);
      fuelHumGain.connect(masterGain);
      fuelHumOsc.start();

      // Cooling steam hiss
      steamSrc = ctx.createBufferSource();
      steamSrc.buffer = noiseBuf;
      steamSrc.loop = true;
      steamFilter = ctx.createBiquadFilter();
      steamFilter.type = 'highpass';
      steamFilter.frequency.value = 2800;
      steamGain = ctx.createGain();
      steamGain.gain.value = 0;
      steamSrc.connect(steamFilter);
      steamFilter.connect(steamGain);
      steamGain.connect(masterGain);
      steamSrc.start();

      initialized = true;
    } catch {
      // Fail silently on restricted devices
    }
  }

  function playClick(freq = 620, dur = 0.03, vol = 0.14) {
    if (!initialized || !enabled) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g);
    g.connect(masterGain);
    osc.start(now);
    osc.stop(now + dur);
  }

  function playBackfire() {
    if (!initialized || !enabled) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = makeNoiseBuffer(0.16);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(920, now);
    f.frequency.exponentialRampToValueAtTime(140, now + 0.14);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    src.connect(f); f.connect(g); g.connect(masterGain); g.connect(delayNode);
    src.start(now);
  }

  function playBOVFlutter() {
    if (!initialized || !enabled) return;
    // "stututu" 4-pulse flutter release
    const now = ctx.currentTime;
    for (let i = 0; i < 4; i++) {
      const t = now + i * 0.068;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1650 - i * 180, t);
      osc.frequency.exponentialRampToValueAtTime(640, t + 0.055);
      g.gain.setValueAtTime(0.08 * (1 - i * 0.18), t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      osc.connect(g); g.connect(masterGain);
      osc.start(t); osc.stop(t + 0.062);
    }
  }

  function playWiperEvent(type) {
    if (!initialized || !enabled) return;
    if (type === 'thud') {
      playClick(115, 0.045, 0.12);
    } else {
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = makeNoiseBuffer(0.24);
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.setValueAtTime(520, now);
      f.frequency.linearRampToValueAtTime(860, now + 0.12);
      f.Q.value = 3.0;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.065, now + 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      src.connect(f); f.connect(g); g.connect(masterGain);
      src.start(now);
    }
  }

  function playRefuelChime() {
    if (!initialized || !enabled) return;
    playClick(880, 0.14, 0.14);
    setTimeout(() => playClick(1174, 0.22, 0.14), 120);
  }

  function update(dt, elapsed, phys, controls, weather, camMode) {
    if (!initialized || !enabled || !ctx) return;
    const now = ctx.currentTime;

    // Engine voice pitch & throttle lowpass growl
    const baseFreq = 36 + (phys.rpm / 7500) * 148;
    engOsc1.frequency.setTargetAtTime(baseFreq, now, 0.04);
    engOsc2.frequency.setTargetAtTime(baseFreq * 1.995, now, 0.04);
    engFilter.frequency.setTargetAtTime(220 + controls.throttle * 1150 + (phys.rpm / 7500) * 480, now, 0.05);
    engGain.gain.setTargetAtTime(0.08 + controls.throttle * 0.10 + (phys.nitroActive ? 0.05 : 0), now, 0.05);

    // Turbo spool + BOV flutter on throttle lift
    const spool = Math.max(0, (phys.rpm - 2800) / 4800) * controls.throttle;
    turboOsc.frequency.setTargetAtTime(1600 + spool * 2600, now, 0.08);
    turboGain.gain.setTargetAtTime(spool * 0.04, now, 0.08);
    if (prevThrottle > 0.65 && controls.throttle < 0.15 && phys.rpm > 3800) {
      playBOVFlutter();
    }
    prevThrottle = controls.throttle;

    if (phys.backfireEvent) playBackfire();

    // Tire screech scaled by slip & dampness
    const screech = Math.min(1, Math.max(0, (phys.slipRear - 0.18) * 1.2)) * (phys.speedMs > 2 ? 1 : 0);
    screechFilter.frequency.setTargetAtTime(weather.wetness > 0.5 ? 2100 : 1380, now, 0.08);
    screechGain.gain.setTargetAtTime(screech * (weather.wetness > 0.5 ? 0.08 : 0.16), now, 0.04);

    // Tunnel echo reverb
    echoGain.gain.setTargetAtTime(phys.inTunnel ? 0.42 : 0.0, now, 0.15);

    // Cabin-muffled vs exterior rain
    const activeRain = phys.inTunnel ? 0 : weather.rainIntensity;
    rainFilter.frequency.setTargetAtTime(camMode === 'cockpit' ? 680 : 2800, now, 0.12);
    rainGain.gain.setTargetAtTime(activeRain * (camMode === 'cockpit' ? 0.09 : 0.13), now, 0.15);

    // Turn signal relay click synced to blinker flash
    const blinkOn = Math.floor(elapsed * 2.2) % 2 === 0;
    if ((controls.turnLeft || controls.turnRight || controls.hazard) && blinkOn !== lastBlinkState) {
      playClick(blinkOn ? 1120 : 880, 0.022, 0.09);
    }
    lastBlinkState = blinkOn;

    // Oil Pump flow hum & cooling steam hiss
    fuelHumGain.gain.setTargetAtTime(phys.refueling ? 0.11 : 0.0, now, 0.1);
    steamGain.gain.setTargetAtTime(phys.refueling ? 0.07 : 0.0, now, 0.12);
  }

  function setEnabled(v) {
    enabled = v;
    if (masterGain && ctx) {
      masterGain.gain.setTargetAtTime(enabled ? 0.55 : 0.0, ctx.currentTime, 0.05);
    }
  }

  return {
    unlock,
    update,
    playClick,
    playBackfire,
    playWiperEvent,
    playRefuelChime,
    setEnabled,
    isEnabled: () => enabled,
    dispose: () => {
      try { if (ctx) ctx.close(); } catch {}
    },
  };
}
