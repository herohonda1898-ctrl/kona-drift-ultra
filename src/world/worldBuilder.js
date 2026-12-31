// Massive 7-Zone Streamed Open World (CHUNK = 160m, full geometry/InstancedMesh disposal):
// 1. Neon Downtown Boulevards + Skyscrapers + Billboards + Streetlamps w/ volumetric cones
// 2. Multi-Tier Elevated Skyway & Banked Flyovers up to 18m w/ piers & steel guardrails
// 3. Underground Arched Tunnels w/ continuous overhead LED strips & cat's-eye studs
// 4. 3 Interactive 24/7 VELOX OIL Petrol Pumps (Downtown ~90m ahead, Skyway Exit, Coastal)
// 5. Industrial Oil Depot, Refinery & Drift Yard (5 tanks, 4 nodding pumpjacks, skidpad)
// 6. Coastal Drift Highway & Seafront w/ reflective ocean
// 7. Highway Toll Plaza (auto-lifting boom barriers) + Banked Ramp to Rooftop Drift Deck
import * as THREE from 'three/webgpu';
import {
  CHUNK_SIZE, VIEW_CHUNKS, OIL_PUMPS, TUNNELS, TOLL_PLAZA, REFINERY_ZONE,
  ROOFTOP_DECK, COAST_X, ROAD_WIDTH
} from '../core/constants.js';
import { getRefineryTankPositions, getTollGateOpenAmount } from './roadNetwork.js';
import { createVolumetricConeMaterial } from '../shaders/roadShader.js';

export function createOpenWorld(scene, textures, roadShaders, initialQuality) {
  const worldRoot = new THREE.Group();
  worldRoot.name = 'OpenWorldRoot';
  scene.add(worldRoot);

  // Build wet PBR materials (shared across chunks for batch efficiency)
  const asphaltMat = roadShaders.createWetSurfaceMaterial({
    albedoTex: textures.asphaltAlbedo,
    normalTex: textures.asphaltNormal,
    roughTex: textures.asphaltRoughness,
    dispTex: textures.asphaltDisplacement,
    aoTex: textures.asphaltAO,
    uvScale: 0.085,
    pomSteps: initialQuality.usePOM ? initialQuality.pomSteps : 0,
    usePlanar: initialQuality.usePlanar,
    isConcrete: false,
  });

  const concreteMat = roadShaders.createWetSurfaceMaterial({
    albedoTex: textures.concreteAlbedo,
    normalTex: textures.concreteNormal,
    roughTex: textures.concreteRoughness,
    dispTex: textures.concreteDisplacement,
    uvScale: 0.11,
    pomSteps: initialQuality.usePOM ? Math.min(8, initialQuality.pomSteps) : 0,
    usePlanar: initialQuality.usePlanar,
    isConcrete: true,
  });

  const skyscraperMat = new THREE.MeshStandardNodeMaterial({
    map: textures.facadeAlbedo,
    emissive: 0xffffff,
    emissiveMap: textures.facadeEmissive,
    emissiveIntensity: 1.55,
    roughness: 0.12,
    metalness: 0.55,
    envMapIntensity: 1.4,
  });

  const concreteStructMat = new THREE.MeshStandardMaterial({
    color: 0x3b4048,
    roughness: 0.85,
    metalness: 0.08,
  });

  const steelRailMat = new THREE.MeshStandardMaterial({
    color: 0x9aa6b8,
    roughness: 0.38,
    metalness: 0.85,
  });

  const laneWhiteMat = new THREE.MeshBasicMaterial({ color: 0xe6eef5 });
  const laneYellowMat = new THREE.MeshBasicMaterial({ color: 0xffc633 });
  const neonCyanMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff });
  const neonMagentaMat = new THREE.MeshBasicMaterial({ color: 0xff2fa8 });
  const neonAmberMat = new THREE.MeshBasicMaterial({ color: 0xffaa28 });
  const neonGreenMat = new THREE.MeshBasicMaterial({ color: 0x2eff8a });
  const beaconRedMat = new THREE.MeshBasicMaterial({ color: 0xff2233 });
  const lampConeMat = createVolumetricConeMaterial(0xffd088, 0.055);
  const canopyConeMat = createVolumetricConeMaterial(0xd8f6ff, 0.048);

  // Add planar reflector target rig
  scene.add(roadShaders.reflectorGroup);

  // Global base road ground plane (always under player, crisp planar puddles)
  const baseGroundGeo = new THREE.PlaneGeometry(1000, 1000, 24, 24);
  baseGroundGeo.rotateX(-Math.PI / 2);
  const baseGround = new THREE.Mesh(baseGroundGeo, asphaltMat);
  baseGround.name = 'GlobalWetAsphalt';
  baseGround.receiveShadow = true;
  roadShaders.registerPlanarMesh(baseGround);
  worldRoot.add(baseGround);

  // ---------------------------------------------------------------------------
  // Zone 1: Boulevard Lane Markings, Crosswalks, Curbs & Traffic Gantries
  // ---------------------------------------------------------------------------
  const roadGroup = new THREE.Group();
  roadGroup.name = 'RoadMarkingsAndBoulevards';
  worldRoot.add(roadGroup);

  function addRoadStrip(x, z, len, width, yaw = 0) {
    const g = new THREE.Group();
    g.position.set(x, 0.03, z);
    g.rotation.y = yaw;

    // Double yellow center line
    for (const off of [-0.24, 0.24]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.18, len), laneYellowMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(off, 0, 0);
      g.add(m);
    }
    // Dashed lane dividers + outer white edge lines
    const dashGeo = new THREE.PlaneGeometry(0.18, 4.2);
    dashGeo.rotateX(-Math.PI / 2);
    const dashCount = Math.floor(len / 10);
    const dashes = new THREE.InstancedMesh(dashGeo, laneWhiteMat, dashCount * 2);
    const dObj = new THREE.Object3D();
    let idx = 0;
    for (let i = 0; i < dashCount; i++) {
      const zz = -len * 0.5 + 5 + i * 10;
      for (const lx of [-width * 0.26, width * 0.26]) {
        dObj.position.set(lx, 0.005, zz);
        dObj.updateMatrix();
        dashes.setMatrixAt(idx++, dObj.matrix);
      }
    }
    g.add(dashes);

    // Side curbs
    for (const side of [-1, 1]) {
      const edge = new THREE.Mesh(new THREE.PlaneGeometry(0.24, len), laneWhiteMat);
      edge.rotation.x = -Math.PI / 2;
      edge.position.set(side * (width * 0.5 - 0.35), 0.004, 0);
      g.add(edge);

      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.18, len), concreteStructMat);
      curb.position.set(side * (width * 0.5 + 0.25), 0.09, 0);
      g.add(curb);
    }
    roadGroup.add(g);
  }

  // Main north-south boulevard (spawn at 0,0 looking +Z straight toward VELOX OIL & tunnel!)
  addRoadStrip(0, 40, 760, ROAD_WIDTH, 0);
  // East-west downtown cross avenue
  addRoadStrip(20, 0, 620, ROAD_WIDTH, Math.PI / 2);
  // North cross avenue
  addRoadStrip(0, 200, 560, ROAD_WIDTH, Math.PI / 2);
  // Coastal Drift Highway along X = 238
  addRoadStrip(238, -20, 700, 16, 0);

  // Clean intersection pads hiding crossing center yellow lines
  for (const [ix, iz] of [[0, 0], [0, 200], [238, 0], [238, 200]]) {
    const patch = new THREE.Mesh(
      new THREE.PlaneGeometry(ROAD_WIDTH + 0.6, ROAD_WIDTH + 0.6).rotateX(-Math.PI / 2),
      asphaltMat
    );
    patch.position.set(ix, 0.042, iz);
    roadShaders.registerPlanarMesh(patch);
    roadGroup.add(patch);
  }

  // Overhead neon traffic gantries along Downtown Blvd
  const gantryPositions = [42, 148, -68, -220];
  for (let i = 0; i < gantryPositions.length; i++) {
    const gz = gantryPositions[i];
    const gantry = new THREE.Group();
    gantry.position.set(0, 0, gz);
    for (const sx of [-11.5, 11.5]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 8.2, 8), steelRailMat);
      leg.position.set(sx, 4.1, 0);
      gantry.add(leg);
    }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(24, 0.55, 0.6), steelRailMat);
    bar.position.set(0, 8.0, 0);
    gantry.add(bar);
    const signMat = i % 2 === 0 ? neonCyanMat : neonMagentaMat;
    const sign = new THREE.Mesh(new THREE.BoxGeometry(10.5, 1.3, 0.22), signMat);
    sign.position.set(0, 8.1, -0.35);
    gantry.add(sign);
    roadGroup.add(gantry);
  }

  // Dynamic pool of nearest streetlamp PointLights (Forward+ feel on mobile!)
  const dynamicLampLights = [];
  for (let i = 0; i < 6; i++) {
    const pl = new THREE.PointLight(i % 2 === 0 ? 0xffb86c : 0x55d8ff, 34, 34, 1.6);
    pl.position.set(0, 7.5, -999);
    scene.add(pl);
    dynamicLampLights.push(pl);
  }
  const allLampCoords = [];
  for (let z = -260; z <= 320; z += 36) {
    if (z > 205 && z < 335) continue; // skip inside north tunnel
    allLampCoords.push({ x: -11.2, z }, { x: 11.2, z });
  }
  for (let z = -240; z <= 220; z += 44) {
    allLampCoords.push({ x: 227, z });
  }

  // Instanced streetlamps + golden volumetric haze cones
  const poleGeo = new THREE.CylinderGeometry(0.11, 0.16, 8.5, 6);
  const armGeo = new THREE.BoxGeometry(2.6, 0.14, 0.14);
  const bulbGeo = new THREE.BoxGeometry(1.1, 0.12, 0.34);
  const coneGeo = new THREE.ConeGeometry(4.2, 8.6, 12, 1, true);
  coneGeo.translate(0, -4.3, 0);

  const lampCount = allLampCoords.length;
  const polesIM = new THREE.InstancedMesh(poleGeo, steelRailMat, lampCount);
  const armsIM = new THREE.InstancedMesh(armGeo, steelRailMat, lampCount);
  const bulbsIM = new THREE.InstancedMesh(bulbGeo, neonAmberMat, lampCount);
  const conesIM = new THREE.InstancedMesh(coneGeo, lampConeMat, lampCount);
  const _o = new THREE.Object3D();
  allLampCoords.forEach((lc, i) => {
    const dir = lc.x < 0 ? 1 : -1;
    _o.position.set(lc.x, 4.25, lc.z); _o.rotation.set(0, 0, 0); _o.updateMatrix();
    polesIM.setMatrixAt(i, _o.matrix);
    _o.position.set(lc.x + dir * 1.15, 8.4, lc.z); _o.updateMatrix();
    armsIM.setMatrixAt(i, _o.matrix);
    _o.position.set(lc.x + dir * 2.1, 8.28, lc.z); _o.updateMatrix();
    bulbsIM.setMatrixAt(i, _o.matrix);
    _o.position.set(lc.x + dir * 2.1, 8.2, lc.z); _o.updateMatrix();
    conesIM.setMatrixAt(i, _o.matrix);
  });
  worldRoot.add(polesIM, armsIM, bulbsIM, conesIM);

  // ---------------------------------------------------------------------------
  // Zone 2: Multi-Tier Elevated Skyway & Banked Flyovers (up to 14.5-18m)
  // ---------------------------------------------------------------------------
  const skywayGroup = new THREE.Group();
  skywayGroup.name = 'ElevatedSkyway';
  worldRoot.add(skywayGroup);

  function addViaductSegment(x1, y1, z1, x2, y2, z2, width = 16) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dy, dz);
    const seg = new THREE.Group();
    seg.position.set((x1 + x2) * 0.5, (y1 + y2) * 0.5, (z1 + z2) * 0.5);
    seg.rotation.order = 'YXZ';
    const horiz = Math.hypot(dx, dz);
    seg.rotation.y = Math.atan2(dx, dz);
    seg.rotation.x = -Math.atan2(dy, horiz);

    const deck = new THREE.Mesh(new THREE.BoxGeometry(width, 0.9, len + 0.8), asphaltMat);
    deck.position.y = -0.45;
    deck.receiveShadow = true;
    roadShaders.registerPlanarMesh(deck);
    seg.add(deck);

    // Steel spark-emitting guardrails + LED side trim
    for (const s of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.1, len + 0.6), steelRailMat);
      rail.position.set(s * (width * 0.5 - 0.25), 0.55, 0);
      seg.add(rail);
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, len), s > 0 ? neonCyanMat : neonMagentaMat);
      led.position.set(s * (width * 0.5 - 0.45), 0.95, 0);
      seg.add(led);
    }

    // Expansion joints every 22m
    for (let z = -len * 0.4; z <= len * 0.4; z += 22) {
      const j = new THREE.Mesh(new THREE.BoxGeometry(width - 0.8, 0.06, 0.35), concreteStructMat);
      j.position.set(0, 0.02, z);
      seg.add(j);
    }
    skywayGroup.add(seg);
  }

  addViaductSegment(-92, 0, -110, -92, 14.5, -45, 16);
  addViaductSegment(-92, 14.5, -45, -92, 14.5, 120, 16);
  addViaductSegment(-92, 14.5, 120, -92, 0, 185, 16);
  addViaductSegment(-92, 14.5, 145, -45, 14.5, 145, 14);
  addViaductSegment(-45, 14.5, 145, 75, 0, 145, 14);

  // Concrete piers & crosshead caps under skyway
  const pierGeo = new THREE.CylinderGeometry(1.15, 1.35, 14.0, 10);
  const capGeo = new THREE.BoxGeometry(15.2, 1.3, 2.2);
  for (let z = -45; z <= 120; z += 33) {
    const p = new THREE.Mesh(pierGeo, concreteStructMat);
    p.position.set(-92, 7.0, z);
    skywayGroup.add(p);
    const c = new THREE.Mesh(capGeo, concreteStructMat);
    c.position.set(-92, 13.6, z);
    skywayGroup.add(c);
  }

  // ---------------------------------------------------------------------------
  // Zone 3: Underground Arched Tunnels (continuous overhead LED strips + cat's-eyes)
  // ---------------------------------------------------------------------------
  const tunnelGroup = new THREE.Group();
  tunnelGroup.name = 'UndergroundTunnels';
  worldRoot.add(tunnelGroup);

  for (const t of TUNNELS) {
    const tg = new THREE.Group();
    tg.position.set(t.x, 0, t.z);
    if (t.axis === 'x') tg.rotation.y = Math.PI / 2;

    // Arched concrete shell + inner walls
    for (const s of [-1, 1]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(1.8, t.height, t.length), concreteStructMat);
      wall.position.set(s * (t.width * 0.5 + 0.4), t.height * 0.5, 0);
      tg.add(wall);

      // Continuous roadside amber cat's-eye studs
      for (let z = -t.length * 0.46; z <= t.length * 0.46; z += 8) {
        const stud = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.35), neonAmberMat);
        stud.position.set(s * (t.width * 0.42), 0.05, z);
        tg.add(stud);
      }

      // Ventilation alcove bands
      for (let z = -t.length * 0.4; z <= t.length * 0.4; z += 26) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.2, 6.0), new THREE.MeshBasicMaterial({ color: 0x0d1522 }));
        strip.position.set(s * (t.width * 0.5 - 0.52), 4.0, z);
        tg.add(strip);
      }
    }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(t.width + 2.8, 1.8, t.length), concreteStructMat);
    roof.position.set(0, t.height + 0.6, 0);
    tg.add(roof);

    // Continuous glowing overhead LED light strips streaking across wet hood & windshield!
    for (const lx of [-5.2, 5.2]) {
      const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.16, t.length - 4), new THREE.MeshBasicMaterial({ color: 0xc2ecff }));
      ledStrip.position.set(lx, t.height - 0.35, 0);
      tg.add(ledStrip);
    }
    // Portal neon trim rings
    for (const sz of [-1, 1]) {
      const arch = new THREE.Mesh(new THREE.BoxGeometry(t.width + 2.4, 0.55, 0.65), neonCyanMat);
      arch.position.set(0, t.height + 0.2, sz * (t.length * 0.5));
      tg.add(arch);
    }
    // Real interior PointLight to illuminate wet chassis inside tunnel
    const tLight = new THREE.PointLight(0xaee6ff, 58, 52, 1.2);
    tLight.position.set(0, t.height - 1.2, 0);
    tg.add(tLight);
    tunnelGroup.add(tg);
  }

  // ---------------------------------------------------------------------------
  // Zone 4: 3 Interactive 24/7 VELOX OIL Petrol Pumps
  // ---------------------------------------------------------------------------
  const pumpMeshes = [];
  const pitRings = [];
  const totemMat = new THREE.MeshStandardNodeMaterial({
    map: textures.oilTotem,
    emissive: 0xffffff,
    emissiveMap: textures.oilTotem,
    emissiveIntensity: 1.65,
    roughness: 0.22,
  });

  function buildOilStation(p) {
    const sg = new THREE.Group();
    sg.name = `VELOX_OIL_${p.id}`;
    sg.position.set(p.x, p.y, p.z);
    sg.rotation.y = p.yaw;

    // Wet concrete forecourt pad
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(p.width + 4, p.depth + 4), concreteMat);
    pad.rotation.x = -Math.PI / 2;
    pad.position.y = 0.04;
    pad.receiveShadow = true;
    roadShaders.registerPlanarMesh(pad);
    sg.add(pad);

    // Cantilevered canopy + cyan/magenta neon fascia trim
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(p.width, 0.85, p.depth - 2), new THREE.MeshStandardMaterial({ color: 0x162133, roughness: 0.4, metalness: 0.5 }));
    canopy.position.set(0, 5.6, 0);
    sg.add(canopy);
    for (const sz of [-1, 1]) {
      const trim = new THREE.Mesh(new THREE.BoxGeometry(p.width + 0.2, 0.24, 0.16), neonCyanMat);
      trim.position.set(0, 5.45, sz * ((p.depth - 2) * 0.5 + 0.05));
      sg.add(trim);
      const trim2 = new THREE.Mesh(new THREE.BoxGeometry(p.width + 0.2, 0.16, 0.16), neonMagentaMat);
      trim2.position.set(0, 5.9, sz * ((p.depth - 2) * 0.5 + 0.05));
      sg.add(trim2);
    }

    // Recessed bright ceiling LED panels + volumetric light shafts
    for (const lx of [-6.5, 0, 6.5]) {
      for (const lz of [-3.4, 3.4]) {
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.3), new THREE.MeshBasicMaterial({ color: 0xe6f8ff }));
        panel.rotation.x = Math.PI / 2;
        panel.position.set(lx, 5.14, lz);
        sg.add(panel);
      }
      const shaft = new THREE.Mesh(new THREE.ConeGeometry(4.5, 5.2, 10, 1, true), canopyConeMat);
      shaft.position.set(lx, 2.55, 0);
      sg.add(shaft);
    }

    // Balanced forecourt floodlight illuminating car & puddles cleanly without whiteout hotspot
    const foreLight = new THREE.PointLight(0xeef8ff, 44, 34, 1.5);
    foreLight.position.set(0, 4.8, 0);
    sg.add(foreLight);

    // 4 Canopy support columns
    for (const cx of [-8.2, 8.2]) {
      for (const cz of [-5.2, 5.2]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.65, 5.4, 0.65), steelRailMat);
        col.position.set(cx, 2.7, cz);
        sg.add(col);
      }
    }

    // Raised pump island + yellow/black safety bollards
    const island = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.26, 2.0), concreteStructMat);
    island.position.set(0, 0.13, 0);
    sg.add(island);
    for (const bx of [-2.4, 2.4]) {
      for (const bz of [-0.7, 0.7]) {
        const bol = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.9, 8), laneYellowMat);
        bol.position.set(bx, 0.45, bz);
        sg.add(bol);
      }
    }

    // Dual-sided digital fuel dispensers w/ glowing LCD screens & curved hoses
    for (const dx of [-1.1, 1.1]) {
      const disp = new THREE.Mesh(new THREE.BoxGeometry(0.88, 2.15, 0.68), new THREE.MeshStandardMaterial({ color: 0xe8edf2, roughness: 0.35, metalness: 0.25 }));
      disp.position.set(dx, 1.32, 0);
      sg.add(disp);
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.32, 0.72), neonCyanMat);
      top.position.set(dx, 2.45, 0);
      sg.add(top);
      // Glowing LCD liter/price screens on both sides
      for (const s of [-1, 1]) {
        const lcd = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.38), new THREE.MeshBasicMaterial({ color: 0x00ffaa }));
        lcd.position.set(dx, 1.65, s * 0.35);
        if (s < 0) lcd.rotation.y = Math.PI;
        sg.add(lcd);
        // Curved fuel hose silhouette
        const hose = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.032, 6, 12, Math.PI * 1.1), new THREE.MeshBasicMaterial({ color: 0x111111 }));
        hose.position.set(dx + 0.42, 1.25, s * 0.22);
        hose.rotation.z = Math.PI * 0.9;
        sg.add(hose);
      }
    }

    // Pulsing pit-bay ring on the forecourt concrete
    const ringGeo = new THREE.RingGeometry(4.6, 5.15, 36);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffc633, transparent: true, opacity: 0.78, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.set(0, 0.08, 4.0);
    sg.add(ring);
    pitRings.push(ring);

    // Tall glowing digital price-totem pylon visible from 300m+
    const totemPole = new THREE.Mesh(new THREE.BoxGeometry(0.5, 11.5, 0.5), steelRailMat);
    totemPole.position.set(-p.width * 0.52, 5.75, p.depth * 0.52);
    sg.add(totemPole);
    const totemSign = new THREE.Mesh(new THREE.BoxGeometry(3.2, 6.4, 0.48), totemMat);
    totemSign.position.set(-p.width * 0.52, 10.6, p.depth * 0.52);
    sg.add(totemSign);

    // Warm glowing 24/7 minimart storefront behind canopy
    const mart = new THREE.Mesh(new THREE.BoxGeometry(14, 4.2, 6.5), new THREE.MeshStandardMaterial({ color: 0x1f2530, roughness: 0.7 }));
    mart.position.set(0, 2.1, -p.depth * 0.52 - 3.6);
    sg.add(mart);
    const martWin = new THREE.Mesh(new THREE.PlaneGeometry(11.6, 2.4), new THREE.MeshBasicMaterial({ color: 0xffdf9e }));
    martWin.position.set(0, 1.8, -p.depth * 0.52 - 0.32);
    sg.add(martWin);

    // Air & Water pit column
    const aw = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.65, 0.4), neonAmberMat);
    aw.position.set(p.width * 0.42, 0.85, p.depth * 0.32);
    sg.add(aw);

    worldRoot.add(sg);
    pumpMeshes.push(sg);
  }
  OIL_PUMPS.forEach(buildOilStation);

  // ---------------------------------------------------------------------------
  // Zone 5: Industrial Oil Depot, Refinery & 360° Drift Skidpad
  // ---------------------------------------------------------------------------
  const refGroup = new THREE.Group();
  refGroup.name = 'OilRefineryAndSkidpad';
  worldRoot.add(refGroup);

  const beacons = [];
  const tankPositions = getRefineryTankPositions();
  for (const tk of tankPositions) {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(tk.r, tk.r, tk.h, 24), new THREE.MeshStandardMaterial({ color: 0x9aa4b0, roughness: 0.55, metalness: 0.65 }));
    body.position.set(tk.x, tk.h * 0.5, tk.z);
    refGroup.add(body);
    // Red warning stripe
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(tk.r + 0.08, tk.r + 0.08, 1.5, 24), new THREE.MeshBasicMaterial({ color: 0xff2840 }));
    stripe.position.set(tk.x, tk.h * 0.72, tk.z);
    refGroup.add(stripe);
    // Blinking rooftop aviation beacon
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 8), beaconRedMat.clone());
    b.position.set(tk.x, tk.h + 1.0, tk.z);
    refGroup.add(b);
    beacons.push(b);
  }

  // 4 Animated nodding oil pumpjacks with walking beams & amber floodlights
  const pumpjacks = [];
  const pjCoords = [
    [REFINERY_ZONE.x - 52, REFINERY_ZONE.z + 52],
    [REFINERY_ZONE.x - 28, REFINERY_ZONE.z + 56],
    [REFINERY_ZONE.x - 4, REFINERY_ZONE.z + 52],
    [REFINERY_ZONE.x + 20, REFINERY_ZONE.z + 56],
  ];
  pjCoords.forEach(([px, pz], idx) => {
    const pj = new THREE.Group();
    pj.position.set(px, 0, pz);
    const base = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.6, 6.2), concreteStructMat);
    base.position.y = 0.3;
    pj.add(base);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.65, 5.2, 0.8), steelRailMat);
    post.position.y = 2.9;
    pj.add(post);
    const beamPivot = new THREE.Group();
    beamPivot.position.set(0, 5.5, 0);
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.7, 6.4), laneYellowMat);
    beamPivot.add(beam);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.8, 1.2), steelRailMat);
    head.position.set(0, -0.3, 3.0);
    beamPivot.add(head);
    pj.add(beamPivot);
    const amberBulb = new THREE.Mesh(new THREE.SphereGeometry(0.28, 6, 6), neonAmberMat);
    amberBulb.position.set(0, 6.3, -1.8);
    pj.add(amberBulb);
    refGroup.add(pj);
    pumpjacks.push({ pivot: beamPivot, phase: idx * 1.4 });
  });

  // Overhead steel pipeline gantries
  for (let i = 0; i < 3; i++) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 86, 10), steelRailMat);
    pipe.rotation.z = Math.PI / 2;
    pipe.position.set(REFINERY_ZONE.x - 4, 6.2 + i * 1.1, REFINERY_ZONE.z - 2);
    refGroup.add(pipe);
  }

  // Shipping container gymkhana alleys
  const contColors = [0xcc3628, 0x1b6ca8, 0xd88c1e, 0x267a58];
  for (let i = 0; i < 8; i++) {
    const cm = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 2.8, 11.5),
      new THREE.MeshStandardMaterial({ color: contColors[i % contColors.length], roughness: 0.65, metalness: 0.4 })
    );
    cm.position.set(REFINERY_ZONE.x + 56 + (i % 2) * 18, 1.4, REFINERY_ZONE.z + Math.floor(i / 2) * 16 - 24);
    refGroup.add(cm);
  }

  // Wide wet-concrete 360° Drift Skidpad
  const skidGeo = new THREE.CircleGeometry(REFINERY_ZONE.skidpadRadius, 48);
  skidGeo.rotateX(-Math.PI / 2);
  const skidpad = new THREE.Mesh(skidGeo, concreteMat);
  skidpad.position.set(REFINERY_ZONE.skidpadX, 0.05, REFINERY_ZONE.skidpadZ);
  skidpad.receiveShadow = true;
  roadShaders.registerPlanarMesh(skidpad);
  refGroup.add(skidpad);
  const skidRing = new THREE.Mesh(
    new THREE.RingGeometry(18, 19.2, 48).rotateX(-Math.PI / 2),
    neonCyanMat
  );
  skidRing.position.set(REFINERY_ZONE.skidpadX, 0.08, REFINERY_ZONE.skidpadZ);
  refGroup.add(skidRing);

  // ---------------------------------------------------------------------------
  // Zone 6: Coastal Drift Highway & Dark Rippled Reflective Ocean
  // ---------------------------------------------------------------------------
  const oceanGeo = new THREE.PlaneGeometry(520, 1000, 1, 1);
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMat = new THREE.MeshStandardNodeMaterial({
    color: 0x051428,
    roughness: 0.06,
    metalness: 0.85,
    envMapIntensity: 1.65,
  });
  const ocean = new THREE.Mesh(oceanGeo, oceanMat);
  ocean.position.set(COAST_X + 260, -0.9, 0);
  worldRoot.add(ocean);

  const seawall = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.2, 920), concreteStructMat);
  seawall.position.set(COAST_X - 3.6, 0.4, 0);
  worldRoot.add(seawall);

  // ---------------------------------------------------------------------------
  // Zone 7: Highway Toll Plaza (auto-lifting boom barriers) + Rooftop Drift Deck
  // ---------------------------------------------------------------------------
  const tollGroup = new THREE.Group();
  tollGroup.position.set(TOLL_PLAZA.x, 0, TOLL_PLAZA.z);
  const tollRoof = new THREE.Mesh(new THREE.BoxGeometry(TOLL_PLAZA.width, 1.4, 8.5), new THREE.MeshStandardMaterial({ color: 0x1a2232, roughness: 0.45 }));
  tollRoof.position.y = TOLL_PLAZA.height;
  tollGroup.add(tollRoof);
  const tollTrim = new THREE.Mesh(new THREE.BoxGeometry(TOLL_PLAZA.width + 0.3, 0.28, 0.2), neonCyanMat);
  tollTrim.position.set(0, TOLL_PLAZA.height - 0.55, 4.35);
  tollGroup.add(tollTrim);

  const tollBooms = [];
  for (let i = 0; i < 4; i++) {
    const bx = -10.5 + i * 7.0;
    const booth = new THREE.Mesh(new THREE.BoxGeometry(1.5, 3.2, 4.2), concreteStructMat);
    booth.position.set(bx - 2.3, 1.6, 0);
    tollGroup.add(booth);
    const arrow = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.4), neonGreenMat);
    arrow.position.set(bx, TOLL_PLAZA.height + 0.05, 4.36);
    tollGroup.add(arrow);
    const boomPivot = new THREE.Group();
    boomPivot.position.set(bx - 1.5, 1.2, 1.6);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.14, 0.14), laneYellowMat);
    arm.position.set(2.1, 0, 0);
    boomPivot.add(arm);
    tollGroup.add(boomPivot);
    tollBooms.push(boomPivot);
  }
  worldRoot.add(tollGroup);

  // Rooftop Drift Deck + Banked Ramp
  const deckGroup = new THREE.Group();
  const deckFloor = new THREE.Mesh(new THREE.BoxGeometry(ROOFTOP_DECK.width, 1.0, ROOFTOP_DECK.depth), concreteMat);
  deckFloor.position.set(ROOFTOP_DECK.x, ROOFTOP_DECK.height - 0.5, ROOFTOP_DECK.z);
  deckFloor.receiveShadow = true;
  roadShaders.registerPlanarMesh(deckFloor);
  deckGroup.add(deckFloor);
  // Deck support pillars
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pil = new THREE.Mesh(new THREE.BoxGeometry(4.0, ROOFTOP_DECK.height, 4.0), concreteStructMat);
      pil.position.set(ROOFTOP_DECK.x + sx * (ROOFTOP_DECK.width * 0.42), ROOFTOP_DECK.height * 0.5, ROOFTOP_DECK.z + sz * (ROOFTOP_DECK.depth * 0.42));
      deckGroup.add(pil);
    }
  }
  // Neon perimeter parapet
  const parTrim = new THREE.Mesh(new THREE.BoxGeometry(ROOFTOP_DECK.width, 0.9, 0.8), neonMagentaMat);
  parTrim.position.set(ROOFTOP_DECK.x, ROOFTOP_DECK.height + 0.45, ROOFTOP_DECK.z + ROOFTOP_DECK.depth * 0.5 - 0.4);
  deckGroup.add(parTrim);
  // Banked ramp
  const rLen = Math.hypot(ROOFTOP_DECK.rampEndZ - ROOFTOP_DECK.rampStartZ, ROOFTOP_DECK.height);
  const ramp = new THREE.Mesh(new THREE.BoxGeometry(ROOFTOP_DECK.rampWidth, 0.7, rLen), asphaltMat);
  ramp.position.set(ROOFTOP_DECK.rampStartX, ROOFTOP_DECK.height * 0.5 - 0.35, (ROOFTOP_DECK.rampStartZ + ROOFTOP_DECK.rampEndZ) * 0.5);
  ramp.rotation.x = -Math.atan2(ROOFTOP_DECK.height, ROOFTOP_DECK.rampEndZ - ROOFTOP_DECK.rampStartZ);
  ramp.receiveShadow = true;
  roadShaders.registerPlanarMesh(ramp);
  deckGroup.add(ramp);
  worldRoot.add(deckGroup);

  // ---------------------------------------------------------------------------
  // Streamed 160m City Chunks (Buildings + Neon Billboards w/ full dispose)
  // ---------------------------------------------------------------------------
  const loadedChunks = new Map();
  const unitBox = new THREE.BoxGeometry(1, 1, 1);

  function hashChunk(ix, iz, salt) {
    const s = Math.sin(ix * 127.1 + iz * 311.7 + salt * 74.7) * 43758.5453;
    return s - Math.floor(s);
  }

  function isReservedFootprint(x, z) {
    if (Math.abs(x) < 28) return true;            // Main Blvd & tunnels
    if (Math.abs(z) < 26) return true;            // E-W Cross Ave
    if (Math.abs(z - 200) < 22) return true;      // North Cross Ave
    if (Math.abs(x + 92) < 22) return true;       // Skyway
    if (Math.abs(z - 145) < 20 && x > -110 && x < 90) return true;
    if (x > 210) return true;                     // Coastal road & ocean
    if (x < -110 && z < -85) return true;         // Refinery & Skidpad
    if (Math.abs(x - ROOFTOP_DECK.x) < 52 && z > 80 && z < 235) return true;
    for (const p of OIL_PUMPS) {
      if (Math.hypot(x - p.x, z - p.z) < 34) return true;
    }
    return false;
  }

  function spawnChunk(cx, cz) {
    const key = `${cx},${cz}`;
    if (loadedChunks.has(key)) return;
    const cg = new THREE.Group();
    cg.name = `Chunk_${key}`;

    const baseX = cx * CHUNK_SIZE;
    const baseZ = cz * CHUNK_SIZE;
    const placements = [];
    const neonSigns = [];

    for (let i = 0; i < 14; i++) {
      const rx = baseX + (hashChunk(cx, cz, i * 3 + 1) - 0.5) * CHUNK_SIZE;
      const rz = baseZ + (hashChunk(cx, cz, i * 3 + 2) - 0.5) * CHUNK_SIZE;
      if (isReservedFootprint(rx, rz)) continue;
      if (Math.abs(rx) > 400 || Math.abs(rz) > 400) continue;
      const w = 16 + hashChunk(cx, cz, i * 5 + 3) * 20;
      const d = 16 + hashChunk(cx, cz, i * 5 + 4) * 20;
      const h = 24 + hashChunk(cx, cz, i * 5 + 5) * 86;
      placements.push({ x: rx, z: rz, w, d, h });
      if (i % 3 === 0) {
        neonSigns.push({ x: rx, z: rz + d * 0.52, y: 10 + hashChunk(cx, cz, i * 9) * 18, w: w * 0.72, c: i % 2 });
      }
    }

    if (placements.length > 0) {
      const bGeo = new THREE.BoxGeometry(1, 1, 1);
      const im = new THREE.InstancedMesh(bGeo, skyscraperMat, placements.length);
      const obj = new THREE.Object3D();
      placements.forEach((b, idx) => {
        obj.position.set(b.x, b.h * 0.5, b.z);
        obj.scale.set(b.w, b.h, b.d);
        obj.rotation.set(0, 0, 0);
        obj.updateMatrix();
        im.setMatrixAt(idx, obj.matrix);
      });
      im.instanceMatrix.needsUpdate = true;
      cg.add(im);
      cg.userData.geometries = [bGeo];
      cg.userData.instanced = [im];
    }

    if (neonSigns.length > 0) {
      const sGeo = new THREE.BoxGeometry(1, 2.2, 0.35);
      const cyanSigns = neonSigns.filter((s) => s.c === 0);
      const magSigns = neonSigns.filter((s) => s.c === 1);
      for (const [arr, mat] of [[cyanSigns, neonCyanMat], [magSigns, neonMagentaMat]]) {
        if (!arr.length) continue;
        const sm = new THREE.InstancedMesh(sGeo, mat, arr.length);
        const obj = new THREE.Object3D();
        arr.forEach((s, idx) => {
          obj.position.set(s.x, s.y, s.z);
          obj.scale.set(s.w, 1, 1);
          obj.updateMatrix();
          sm.setMatrixAt(idx, obj.matrix);
        });
        sm.instanceMatrix.needsUpdate = true;
        cg.add(sm);
        cg.userData.instanced.push(sm);
      }
      cg.userData.geometries.push(sGeo);
    }

    worldRoot.add(cg);
    loadedChunks.set(key, cg);
  }

  function unloadChunk(key) {
    const cg = loadedChunks.get(key);
    if (!cg) return;
    worldRoot.remove(cg);
    if (cg.userData.instanced) {
      for (const im of cg.userData.instanced) {
        if (im.dispose) im.dispose();
      }
    }
    if (cg.userData.geometries) {
      for (const g of cg.userData.geometries) g.dispose();
    }
    loadedChunks.delete(key);
  }

  let lastChunkKey = '';
  function streamChunks(px, pz) {
    const cx = Math.floor(px / CHUNK_SIZE);
    const cz = Math.floor(pz / CHUNK_SIZE);
    const k = `${cx},${cz}`;
    if (k === lastChunkKey) return;
    lastChunkKey = k;

    const needed = new Set();
    for (let dx = -VIEW_CHUNKS; dx <= VIEW_CHUNKS; dx++) {
      for (let dz = -VIEW_CHUNKS; dz <= VIEW_CHUNKS; dz++) {
        const key = `${cx + dx},${cz + dz}`;
        needed.add(key);
        if (!loadedChunks.has(key)) spawnChunk(cx + dx, cz + dz);
      }
    }
    for (const key of loadedChunks.keys()) {
      if (!needed.has(key)) unloadChunk(key);
    }
  }

  streamChunks(0, 0);

  // Directional moonlight / sunset sun with soft PCFShadowMap
  const dirLight = new THREE.DirectionalLight(0x8fb4ff, 1.35);
  dirLight.position.set(60, 85, 90);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.set(initialQuality.shadowSize, initialQuality.shadowSize);
  dirLight.shadow.camera.left = -45;
  dirLight.shadow.camera.right = 45;
  dirLight.shadow.camera.top = 45;
  dirLight.shadow.camera.bottom = -45;
  dirLight.shadow.camera.near = 1;
  dirLight.shadow.camera.far = 260;
  dirLight.shadow.bias = -0.0005;
  scene.add(dirLight);
  scene.add(dirLight.target);

  const hemiLight = new THREE.HemisphereLight(0x4b6ba8, 0x181c28, 0.55);
  scene.add(hemiLight);

  function applyWeather(w) {
    dirLight.color.setHex(w.sunColor);
    dirLight.intensity = w.sunIntensity;
    hemiLight.intensity = w.ambientIntensity * 1.4;
    roadShaders.applyWeather(w);
  }

  function update(dt, elapsed, carPos, lightningFlash = 0) {
    streamChunks(carPos.x, carPos.z);

    // Follow player with directional shadow frustum
    dirLight.position.set(carPos.x + 55, 82, carPos.z + 75);
    dirLight.target.position.set(carPos.x, 0, carPos.z);
    if (lightningFlash > 0.01) {
      hemiLight.intensity = 0.65 + lightningFlash * 2.2;
    }

    // Dynamic nearest 6 streetlamp PointLights
    const sorted = allLampCoords
      .map((l) => ({ l, d: Math.hypot(l.x - carPos.x, l.z - carPos.z) }))
      .sort((a, b) => a.d - b.d);
    for (let i = 0; i < dynamicLampLights.length; i++) {
      const s = sorted[i];
      if (s && s.d < 90) {
        dynamicLampLights[i].position.set(s.l.x, 7.6, s.l.z);
      } else {
        dynamicLampLights[i].position.set(0, -999, 0);
      }
    }

    // Animate oil pumpjacks
    for (const pj of pumpjacks) {
      pj.pivot.rotation.x = Math.sin(elapsed * 1.45 + pj.phase) * 0.34;
    }
    // Blink red refinery aviation beacons
    const blinkOn = Math.sin(elapsed * 3.8) > 0.35;
    for (const b of beacons) {
      b.material.color.setHex(blinkOn ? 0xff1c32 : 0x38050a);
    }
    // Pulse Oil Pump pit-bay rings
    const pulse = 0.48 + 0.35 * Math.sin(elapsed * 3.2);
    for (const r of pitRings) {
      r.material.opacity = pulse;
      const sc = 0.96 + 0.06 * Math.sin(elapsed * 3.2);
      r.scale.set(sc, sc, 1);
    }
    // Auto-lift Toll Plaza boom barriers on approach
    const gateAmt = getTollGateOpenAmount(carPos.x, carPos.z);
    for (const b of tollBooms) {
      b.rotation.z = THREE.MathUtils.lerp(b.rotation.z, gateAmt * (Math.PI * 0.46), Math.min(1, dt * 6));
    }
  }

  function dispose() {
    for (const key of [...loadedChunks.keys()]) unloadChunk(key);
    unitBox.dispose();
  }

  return {
    worldRoot,
    dirLight,
    hemiLight,
    asphaltMat,
    concreteMat,
    applyWeather,
    update,
    dispose,
    getChunkCount: () => loadedChunks.size,
  };
}
