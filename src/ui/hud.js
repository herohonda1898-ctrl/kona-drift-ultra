// Full HUD, Landscape Touch Controls, Minimap, Gauges, Photo Mode & Parts Drawer
import {
  QUALITY_PRESETS, WEATHER_PRESETS, COLOR_GRADE_PRESETS,
  UNDERGLOW_MODES, DOME_LIGHT_MODES, WIPER_MODES, HEADLIGHT_MODES,
  OIL_PUMPS, TUNNELS, REFINERY_ZONE, ROOFTOP_DECK
} from '../core/constants.js';
import { getUIIconSrc } from '../core/textures.js';

export function createHUD(callbacks) {
  const root = document.getElementById('hud-root');

  const tachRingSrc = getUIIconSrc('tach_ring.png');

  root.innerHTML = `
    <!-- Start Overlay (1-tap launch + local .glb picker) -->
    <div id="start-screen" class="start-screen">
      <div class="start-card">
        <div class="start-kicker">THREE.JS r188 • WEBGPU + TSL • OPEN WORLD</div>
        <h1>KONA DRIFT <span>ULTRA</span></h1>
        <p class="start-sub">Midnight Neon Rain • Planar Reflections • 24/7 VELOX OIL Pumps • Inner Car Cockpit & Wipers • 600Hz Drift Physics</p>
        <div class="start-actions">
          <button id="btn-drive-now" class="btn-primary" type="button">DRIVE NOW</button>
          <label class="btn-secondary file-label">
            LOAD 2024_hyundai_kona_essential.glb
            <input id="glb-file-input" type="file" accept=".glb,.gltf" hidden />
          </label>
        </div>
        <div class="start-meta" id="start-backend-info">Initializing renderer...</div>
      </div>
    </div>

    <!-- Collapsible Top Toolbar -->
    <div id="top-bar" class="top-bar hidden">
      <button id="btn-bar-toggle" class="chip chip-accent" type="button">MENU</button>
      <div id="top-bar-items" class="top-bar-items">
        <button id="btn-cam" class="chip" type="button"><img src="${getUIIconSrc('icon_camera.png')}" alt=""/>CAM: <b id="lbl-cam">CHASE</b></button>
        <button id="btn-wiper" class="chip" type="button"><img src="${getUIIconSrc('icon_wiper.png')}" alt=""/>WIPER: <b id="lbl-wiper">OFF</b></button>
        <button id="btn-lights" class="chip" type="button"><img src="${getUIIconSrc('icon_lights.png')}" alt=""/>LIGHTS: <b id="lbl-lights">LOW</b></button>
        <button id="btn-dome" class="chip" type="button"><img src="${getUIIconSrc('icon_dome.png')}" alt=""/>DOME: <b id="lbl-dome">OFF</b></button>
        <button id="btn-ug" class="chip" type="button"><img src="${getUIIconSrc('icon_underglow.png')}" alt=""/>UG: <b id="lbl-ug">CYAN</b></button>
        <button id="btn-sig-l" class="chip" type="button">◀</button>
        <button id="btn-hazard" class="chip" type="button">△</button>
        <button id="btn-sig-r" class="chip" type="button">▶</button>
        <button id="btn-weather" class="chip" type="button">WEATHER: <b id="lbl-weather">RAIN</b></button>
        <button id="btn-quality" class="chip" type="button">Q: <b id="lbl-quality">ULTRA</b></button>
        <button id="btn-grade" class="chip" type="button">GRADE: <b id="lbl-grade">CYBER</b></button>
        <button id="btn-fuelmode" class="chip" type="button"><img src="${getUIIconSrc('icon_fuel.png')}" alt=""/>FUEL: <b id="lbl-fuelmode">REAL</b></button>
        <button id="btn-steer-mode" class="chip" type="button">STEER: <b id="lbl-steer">BTN</b></button>
        <button id="btn-photo" class="chip" type="button">PHOTO</button>
        <button id="btn-sound" class="chip" type="button">SFX: <b id="lbl-sound">ON</b></button>
        <button id="btn-parts" class="chip" type="button">PARTS</button>
        <button id="btn-reset" class="chip" type="button">RESET</button>
        <span class="badge-backend" id="hud-backend-badge">INIT</span>
        <span class="badge-fps" id="hud-fps">-- FPS</span>
      </div>
    </div>

    <!-- Oil Pump Proximity / Refuel Service Banner -->
    <div id="pit-banner" class="pit-banner hidden">
      <div id="pit-title">VELOX OIL 24/7</div>
      <div id="pit-sub">REFUEL & PIT SERVICE — STOP TO FILL</div>
      <div class="pit-progress-wrap hidden" id="pit-prog-wrap">
        <div class="pit-progress-bar" id="pit-prog-bar"></div>
      </div>
    </div>

    <!-- Live Drift Angle & Score Popup -->
    <div id="drift-hud" class="drift-hud hidden">
      <div class="drift-angle" id="drift-angle">0°</div>
      <div class="drift-pts" id="drift-pts">+0</div>
      <div class="drift-combo" id="drift-combo">x1</div>
    </div>

    <!-- Heading-Up Minimap (top-left) -->
    <div id="minimap-wrap" class="minimap-wrap hidden">
      <canvas id="minimap-canvas" width="144" height="144"></canvas>
      <div class="minimap-dist" id="minimap-pump-dist">OIL --m</div>
    </div>

    <!-- 4-Corner Tire Temp & Brake Heat Chassis Widget -->
    <div id="chassis-widget" class="chassis-widget hidden">
      <div class="cw-row"><span id="tw-fl">FL 46°</span><span id="tw-fr">FR 46°</span></div>
      <div class="cw-car"></div>
      <div class="cw-row"><span id="tw-rl">RL 46°</span><span id="tw-rr">RR 46°</span></div>
      <div class="cw-score">TOTAL <b id="lbl-total-score">0</b></div>
    </div>

    <!-- Automotive Tachometer + Digital Speed + Gear + N2O + Fuel Cluster -->
    <div id="gauge-cluster" class="gauge-cluster hidden">
      <img class="tach-bg" src="${tachRingSrc}" alt=""/>
      <canvas id="tach-canvas" width="180" height="180"></canvas>
      <div class="gauge-center">
        <div class="g-speed" id="g-speed">0</div>
        <div class="g-unit">KM/H</div>
        <div class="g-gear" id="g-gear">1</div>
      </div>
      <div class="bars-side">
        <div class="bar-label">N₂O</div>
        <div class="bar-track"><div id="bar-n2o" class="bar-fill n2o"></div></div>
        <div class="bar-label">FUEL</div>
        <div class="bar-track"><div id="bar-fuel" class="bar-fill fuel"></div></div>
      </div>
    </div>

    <!-- Ergonomic Landscape Multi-Touch Controls -->
    <div id="touch-controls" class="touch-controls hidden">
      <div class="touch-left">
        <div id="steer-buttons" class="steer-buttons">
          <button id="tc-left" class="tc-btn steer-btn" type="button">◀</button>
          <button id="tc-right" class="tc-btn steer-btn" type="button">▶</button>
        </div>
        <div id="steer-wheel" class="steer-wheel hidden">
          <div id="wheel-visual" class="wheel-visual"></div>
        </div>
      </div>
      <div class="touch-right">
        <div class="tc-aux-col">
          <button id="tc-nitro" class="tc-btn aux-btn nitro" type="button"><img src="${getUIIconSrc('icon_nitro.png')}" alt=""/>N₂O</button>
          <button id="tc-clutch" class="tc-btn aux-btn clutch" type="button">CLUTCH</button>
          <button id="tc-ebrake" class="tc-btn aux-btn ebrake" type="button">E-BRK</button>
        </div>
        <div class="tc-pedal-col">
          <button id="tc-brake" class="tc-btn pedal-btn brake" type="button">BRK</button>
          <button id="tc-gas" class="tc-btn pedal-btn gas" type="button">GAS</button>
        </div>
      </div>
    </div>

    <!-- Photo Mode Panel -->
    <div id="photo-panel" class="photo-panel hidden">
      <div class="panel-title">PHOTO 2K ULTRA MODE</div>
      <label>Focus Distance <input id="ph-focus" type="range" min="2" max="120" step="0.5" value="10"/></label>
      <label>Bokeh Blur <input id="ph-bokeh" type="range" min="0" max="6" step="0.1" value="1.5"/></label>
      <label>Exposure <input id="ph-exposure" type="range" min="0.4" max="2.2" step="0.02" value="1.08"/></label>
      <label>Camera FOV <input id="ph-fov" type="range" min="28" max="90" step="1" value="54"/></label>
      <div class="photo-btns">
        <button id="ph-grade" class="chip" type="button">COLOR GRADE</button>
        <button id="ph-save" class="btn-primary sm" type="button">SAVE PNG</button>
        <button id="ph-exit" class="chip" type="button">EXIT</button>
      </div>
    </div>

    <!-- Parts Debug Drawer -->
    <div id="parts-drawer" class="parts-drawer hidden">
      <div class="panel-title">2024 KONA AUTO-RIG PARTS <button id="parts-close" class="chip" type="button">✕</button></div>
      <div id="parts-list" class="parts-list"></div>
    </div>
  `;

  const el = (id) => root.querySelector(`#${id}`);
  const tachCtx = el('tach-canvas').getContext('2d');
  const mapCtx = el('minimap-canvas').getContext('2d');

  // Wire Start Screen
  el('btn-drive-now').addEventListener('click', () => {
    el('start-screen').classList.add('hidden');
    ['top-bar', 'minimap-wrap', 'chassis-widget', 'gauge-cluster', 'touch-controls'].forEach((id) => el(id).classList.remove('hidden'));
    callbacks.onStart();
  });
  el('glb-file-input').addEventListener('change', (e) => {
    const f = e.target.files?.[0];
    if (f) callbacks.onLoadGLB(f);
  });

  // Top bar toggle & actions
  el('btn-bar-toggle').addEventListener('click', () => el('top-bar-items').classList.toggle('collapsed'));
  el('btn-cam').addEventListener('click', () => callbacks.onCycleCamera());
  el('btn-wiper').addEventListener('click', () => callbacks.onCycleWiper());
  el('btn-lights').addEventListener('click', () => callbacks.onCycleLights());
  el('btn-dome').addEventListener('click', () => callbacks.onCycleDome());
  el('btn-ug').addEventListener('click', () => callbacks.onCycleUnderglow());
  el('btn-sig-l').addEventListener('click', () => callbacks.onToggleSignal('left'));
  el('btn-sig-r').addEventListener('click', () => callbacks.onToggleSignal('right'));
  el('btn-hazard').addEventListener('click', () => callbacks.onToggleSignal('hazard'));
  el('btn-weather').addEventListener('click', () => callbacks.onCycleWeather());
  el('btn-quality').addEventListener('click', () => callbacks.onCycleQuality());
  el('btn-grade').addEventListener('click', () => callbacks.onCycleGrade());
  el('btn-fuelmode').addEventListener('click', () => callbacks.onToggleFuelMode());
  el('btn-steer-mode').addEventListener('click', () => callbacks.onCycleSteerMode());
  el('btn-photo').addEventListener('click', () => callbacks.onTogglePhoto());
  el('btn-sound').addEventListener('click', () => callbacks.onToggleSound());
  el('btn-parts').addEventListener('click', () => {
    el('parts-drawer').classList.toggle('hidden');
    callbacks.onRefreshParts();
  });
  el('parts-close').addEventListener('click', () => el('parts-drawer').classList.add('hidden'));
  el('btn-reset').addEventListener('click', () => callbacks.onReset());

  // Photo mode controls
  ['ph-focus', 'ph-bokeh', 'ph-exposure', 'ph-fov'].forEach((id) => {
    el(id).addEventListener('input', () => callbacks.onPhotoParam({
      focus: parseFloat(el('ph-focus').value),
      bokeh: parseFloat(el('ph-bokeh').value),
      exposure: parseFloat(el('ph-exposure').value),
      fov: parseFloat(el('ph-fov').value),
    }));
  });
  el('ph-grade').addEventListener('click', () => callbacks.onCycleGrade());
  el('ph-save').addEventListener('click', () => callbacks.onSavePNG());
  el('ph-exit').addEventListener('click', () => callbacks.onTogglePhoto());

  // Multi-touch bindings
  function bindHold(id, key) {
    const b = el(id);
    const on = (e) => { e.preventDefault(); b.classList.add('active'); callbacks.onTouchInput(key, true); };
    const off = (e) => { e.preventDefault(); b.classList.remove('active'); callbacks.onTouchInput(key, false); };
    b.addEventListener('pointerdown', on);
    b.addEventListener('pointerup', off);
    b.addEventListener('pointercancel', off);
    b.addEventListener('pointerleave', off);
  }
  bindHold('tc-left', 'left');
  bindHold('tc-right', 'right');
  bindHold('tc-gas', 'throttle');
  bindHold('tc-brake', 'brake');
  bindHold('tc-ebrake', 'handbrake');
  bindHold('tc-nitro', 'nitro');
  bindHold('tc-clutch', 'clutchKick');

  // Virtual Steering Wheel drag handler
  const wheelEl = el('steer-wheel');
  const wheelVis = el('wheel-visual');
  let wheelActive = false, wheelStartX = 0;
  wheelEl.addEventListener('pointerdown', (e) => {
    e.preventDefault(); wheelActive = true; wheelStartX = e.clientX; wheelEl.setPointerCapture(e.pointerId);
  });
  wheelEl.addEventListener('pointermove', (e) => {
    if (!wheelActive) return;
    const dx = Math.max(-75, Math.min(75, e.clientX - wheelStartX));
    const norm = dx / 75;
    wheelVis.style.transform = `rotate(${norm * 90}deg)`;
    callbacks.onAnalogSteer(norm);
  });
  const endWheel = () => {
    wheelActive = false; wheelVis.style.transform = 'rotate(0deg)'; callbacks.onAnalogSteer(0);
  };
  wheelEl.addEventListener('pointerup', endWheel);
  wheelEl.addEventListener('pointercancel', endWheel);

  function setBackendInfo(backend, pipelineMode, features) {
    const txt = `${backend} • ${pipelineMode}`;
    el('start-backend-info').textContent = txt;
    el('hud-backend-badge').textContent = backend.includes('WebGPU') ? 'WebGPU' : 'WebGL2';
    el('hud-backend-badge').title = `${txt} | ${Object.entries(features).filter(([, v]) => v).map(([k]) => k.toUpperCase()).join(', ')}`;
  }

  function setLabels(state) {
    el('lbl-cam').textContent = state.camMode.toUpperCase();
    el('lbl-wiper').textContent = WIPER_MODES[state.wiperMode].name;
    el('lbl-lights').textContent = HEADLIGHT_MODES[state.headlightMode].name;
    el('lbl-dome').textContent = DOME_LIGHT_MODES[state.domeMode].id.toUpperCase();
    el('lbl-ug').textContent = UNDERGLOW_MODES[state.underglowMode].id.toUpperCase();
    el('lbl-weather').textContent = WEATHER_PRESETS[state.weatherIdx].name.split(' ')[0].toUpperCase();
    el('lbl-quality').textContent = QUALITY_PRESETS[state.qualityIdx].id.toUpperCase();
    el('lbl-grade').textContent = COLOR_GRADE_PRESETS[state.gradeIdx].id.split('_')[0].toUpperCase();
    el('lbl-fuelmode').textContent = state.infiniteFuel ? 'INF' : 'REAL';
    el('lbl-sound').textContent = state.soundOn ? 'ON' : 'OFF';
    el('lbl-steer').textContent = state.steerMode.toUpperCase();

    el('btn-sig-l').classList.toggle('blink-active', state.turnLeft);
    el('btn-sig-r').classList.toggle('blink-active', state.turnRight);
    el('btn-hazard').classList.toggle('blink-active', state.hazard);

    el('steer-buttons').classList.toggle('hidden', state.steerMode !== 'btn');
    el('steer-wheel').classList.toggle('hidden', state.steerMode !== 'wheel');
  }

  function setPhotoMode(active) {
    el('photo-panel').classList.toggle('hidden', !active);
    ['minimap-wrap', 'chassis-widget', 'gauge-cluster', 'touch-controls', 'drift-hud'].forEach((id) => {
      el(id).classList.toggle('hidden', active);
    });
  }

  function setPartsList(items) {
    el('parts-list').innerHTML = items.map((s) => `<div class="parts-row">${s}</div>`).join('');
  }

  function drawMinimap(phys) {
    const W = 144, H = 144, C = 72;
    const scale = 0.24;
    mapCtx.clearRect(0, 0, W, H);
    mapCtx.save();
    mapCtx.beginPath();
    mapCtx.arc(C, C, 68, 0, Math.PI * 2);
    mapCtx.clip();

    mapCtx.fillStyle = 'rgba(7, 12, 22, 0.88)';
    mapCtx.fillRect(0, 0, W, H);

    // Heading-up transform
    mapCtx.translate(C, C);
    mapCtx.rotate(phys.yaw);
    mapCtx.translate(-phys.x * scale, phys.z * scale);

    // Roads
    mapCtx.strokeStyle = 'rgba(130, 165, 200, 0.48)';
    mapCtx.lineWidth = 6;
    mapCtx.beginPath();
    mapCtx.moveTo(0, -400 * scale); mapCtx.lineTo(0, 400 * scale);
    mapCtx.moveTo(-300 * scale, 0); mapCtx.lineTo(300 * scale, 0);
    mapCtx.moveTo(-260 * scale, -200 * scale); mapCtx.lineTo(260 * scale, -200 * scale);
    mapCtx.moveTo(238 * scale, -350 * scale); mapCtx.lineTo(238 * scale, 350 * scale);
    mapCtx.moveTo(-92 * scale, -185 * scale); mapCtx.lineTo(-92 * scale, 110 * scale);
    mapCtx.stroke();

    // Tunnels (cyan bars)
    mapCtx.strokeStyle = '#00e5ff';
    mapCtx.lineWidth = 4;
    TUNNELS.forEach((t) => {
      mapCtx.beginPath();
      if (t.axis === 'z') {
        mapCtx.moveTo(t.x * scale, -(t.z - t.length * 0.5) * scale);
        mapCtx.lineTo(t.x * scale, -(t.z + t.length * 0.5) * scale);
      } else {
        mapCtx.moveTo((t.x - t.length * 0.5) * scale, -t.z * scale);
        mapCtx.lineTo((t.x + t.length * 0.5) * scale, -t.z * scale);
      }
      mapCtx.stroke();
    });

    // Drift skidpad circle
    mapCtx.strokeStyle = '#ff2fa8';
    mapCtx.lineWidth = 2;
    mapCtx.beginPath();
    mapCtx.arc(REFINERY_ZONE.skidpadX * scale, -REFINERY_ZONE.skidpadZ * scale, REFINERY_ZONE.skidpadRadius * scale, 0, Math.PI * 2);
    mapCtx.stroke();

    // Rooftop drift deck
    mapCtx.fillStyle = 'rgba(255, 47, 168, 0.35)';
    mapCtx.fillRect((ROOFTOP_DECK.x - ROOFTOP_DECK.width * 0.5) * scale, -(ROOFTOP_DECK.z + ROOFTOP_DECK.depth * 0.5) * scale, ROOFTOP_DECK.width * scale, ROOFTOP_DECK.depth * scale);

    // Glowing yellow Oil Pump pins
    OIL_PUMPS.forEach((p) => {
      mapCtx.fillStyle = '#ffc633';
      mapCtx.beginPath();
      mapCtx.arc(p.x * scale, -p.z * scale, 4.8, 0, Math.PI * 2);
      mapCtx.fill();
      mapCtx.strokeStyle = '#ffffff';
      mapCtx.lineWidth = 1.4;
      mapCtx.stroke();
    });

    mapCtx.restore();

    // Player arrow at center
    mapCtx.fillStyle = '#00f0ff';
    mapCtx.beginPath();
    mapCtx.moveTo(C, C - 8);
    mapCtx.lineTo(C - 5.5, C + 6);
    mapCtx.lineTo(C + 5.5, C + 6);
    mapCtx.closePath();
    mapCtx.fill();

    el('minimap-pump-dist').textContent = `OIL ${Math.round(phys.nearestPumpDist)}m`;
  }

  function update(phys, fps) {
    el('hud-fps').textContent = `${Math.round(fps)} FPS`;
    el('g-speed').textContent = Math.round(Math.abs(phys.speedKmh));
    el('g-gear').textContent = phys.gear === -1 ? 'R' : phys.gear === 0 ? 'N' : `${phys.gear}`;
    el('bar-n2o').style.width = `${Math.round(phys.nitro)}%`;
    el('bar-fuel').style.width = `${Math.round(phys.fuel)}%`;
    el('bar-fuel').classList.toggle('low', phys.fuel < 15);
    el('lbl-total-score').textContent = phys.driftScore.toLocaleString();

    // Dynamic tach arc canvas
    tachCtx.clearRect(0, 0, 180, 180);
    const rpmT = Math.min(1, phys.rpm / 7500);
    tachCtx.strokeStyle = rpmT > 0.82 ? '#ff2a55' : '#00f0ff';
    tachCtx.lineWidth = 9;
    tachCtx.lineCap = 'round';
    tachCtx.beginPath();
    tachCtx.arc(90, 90, 74, Math.PI * 0.75, Math.PI * (0.75 + 1.5 * rpmT));
    tachCtx.stroke();

    // 4-corner tire temp & brake glow widget
    ['fl', 'fr', 'rl', 'rr'].forEach((k, i) => {
      const node = el(`tw-${k}`);
      const t = phys.tireTemps[i];
      node.textContent = `${k.toUpperCase()} ${Math.round(t)}°`;
      node.style.color = t > 120 ? '#ff3a52' : t >= 65 ? '#35ff96' : '#65cbff';
      node.style.borderColor = phys.brakeHeats[i] > 0.3 ? '#ff7020' : 'rgba(255,255,255,0.18)';
    });

    // Drift score HUD
    const showDrift = phys.isDrifting || phys.activeDriftPts > 50;
    el('drift-hud').classList.toggle('hidden', !showDrift);
    if (showDrift) {
      el('drift-angle').textContent = `${Math.round(phys.driftAngleDeg)}°`;
      el('drift-pts').textContent = `+${Math.round(phys.activeDriftPts)}`;
      el('drift-combo').textContent = `x${phys.driftCombo}`;
    }

    // Oil Pump proximity / Refuel banner
    const showPit = phys.insidePitBay || phys.nearestPumpDist < 42 || phys.fuel < 15;
    el('pit-banner').classList.toggle('hidden', !showPit);
    if (showPit) {
      if (phys.refueling) {
        el('pit-title').textContent = `${phys.nearestPump?.name || 'VELOX OIL'} — SERVICING`;
        el('pit-sub').textContent = `FILLING ${phys.pitLiters.toFixed(1)}L • COOLING TIRES & BRAKES • WIPING GLASS`;
        el('pit-prog-wrap').classList.remove('hidden');
        el('pit-prog-bar').style.width = `${phys.refuelProgress}%`;
      } else if (phys.insidePitBay) {
        el('pit-title').textContent = '[REFUEL & PIT SERVICE — STOP TO FILL]';
        el('pit-sub').textContent = 'Fuel 100% • Nitro N₂O 100% • Tire/Brake Cool Steam';
        el('pit-prog-wrap').classList.add('hidden');
      } else if (phys.fuel < 15) {
        el('pit-title').textContent = 'LOW FUEL WARNING';
        el('pit-sub').textContent = `Nearest VELOX OIL: ${Math.round(phys.nearestPumpDist)}m (Yellow Minimap Pin)`;
        el('pit-prog-wrap').classList.add('hidden');
      } else {
        el('pit-title').textContent = `${phys.nearestPump?.name || 'VELOX OIL'} (${Math.round(phys.nearestPumpDist)}m)`;
        el('pit-sub').textContent = 'Drive into glowing bay ring to refuel & cool brakes';
        el('pit-prog-wrap').classList.add('hidden');
      }
    }

    drawMinimap(phys);
  }

  return { setBackendInfo, setLabels, setPhotoMode, setPartsList, update };
}
