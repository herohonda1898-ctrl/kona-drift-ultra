// 2024 Hyundai Kona Essential Hero Vehicle:
// - Auto-loads ./assets/car/2024_hyundai_kona_essential.glb via GLTFLoader + DRACOLoader
// - Supports local phone/desktop file picker (.glb/.gltf)
// - Smart auto-node scanner & material binder + merged-wheel centroid splitter
// - High-detail built-in procedural 2024 Hyundai Kona Essential fallback so players
//   can drive immediately in 1 tap with Seamless Horizon pixel LEDs, matte cladding,
//   independent FL/FR/RL/RR wheels, slotted glowing rotors, full cockpit, wipers & hands!
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import {
  createCarPaintMaterial,
  createSUVCladdingMaterial,
  createCabinLeatherMaterial,
  createBrakeRotorMaterial,
  createWindshieldMaterial,
} from '../shaders/carShaders.js';
import { createVolumetricConeMaterial } from '../shaders/roadShader.js';
import { errorOverlay } from '../core/errorOverlay.js';

export function createKonaVehicle(scene, textures, wipeMaskTex) {
  const root = new THREE.Group();
  root.name = 'KonaRoot';
  scene.add(root);

  const chassisPivot = new THREE.Group();
  chassisPivot.name = 'ChassisSuspensionPivot';
  root.add(chassisPivot);

  const bodyContainer = new THREE.Group();
  bodyContainer.name = 'HeroBodyContainer';
  chassisPivot.add(bodyContainer);

  // Shared automotive PBR materials
  const paintMat = createCarPaintMaterial(textures, 0x4b74a2); // Atlas Metallic Silver-Blue
  const roofMat = createCarPaintMaterial(textures, 0x161d29);  // Contrast gloss midnight roof
  const claddingMat = createSUVCladdingMaterial(textures);
  const leatherMat = createCabinLeatherMaterial(textures, 0x1a1e25, 0.68);
  const wheelLeatherMat = createCabinLeatherMaterial(textures, 0x15171b, 0.55);
  const brushedTrimMat = new THREE.MeshStandardNodeMaterial({ color: 0x8994a3, metalness: 0.82, roughness: 0.28 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x141518, roughness: 0.88, metalness: 0.04 });
  const rimMat = new THREE.MeshStandardNodeMaterial({ color: 0xc2cbd6, metalness: 0.92, roughness: 0.18 });
  const caliperMat = new THREE.MeshStandardMaterial({ color: 0xff2244, roughness: 0.28, metalness: 0.45 });
  const glassTintMat = new THREE.MeshPhysicalNodeMaterial({
    color: 0x0e1828, metalness: 0.08, roughness: 0.08, clearcoat: 0.85, clearcoatRoughness: 0.05,
    transparent: true, opacity: 0.44, envMapIntensity: 0.95,
  });
  const windshieldMat = createWindshieldMaterial(wipeMaskTex);
  const rotorMat = createBrakeRotorMaterial(textures);
  const rubberMat = new THREE.MeshStandardMaterial({ color: 0x0d0e11, roughness: 0.88, metalness: 0.05 });

  // Dynamic emissive light materials
  const drlMat = new THREE.MeshBasicMaterial({ color: 0xdffbff });
  const tailBarMat = new THREE.MeshBasicMaterial({ color: 0xff1133 });
  const brakeMat = new THREE.MeshBasicMaterial({ color: 0x550008 });
  const reverseMat = new THREE.MeshBasicMaterial({ color: 0x22262b });
  const turnLMat = new THREE.MeshBasicMaterial({ color: 0x2a1d06 });
  const turnRMat = new THREE.MeshBasicMaterial({ color: 0x2a1d06 });
  const headlightLensMat = new THREE.MeshBasicMaterial({ color: 0x1a1e24 });
  const underglowMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const domeLensMat = new THREE.MeshBasicMaterial({ color: 0x181c22 });
  const moodStripMat = new THREE.MeshBasicMaterial({ color: 0x00c8ff });
  const backlitMat = new THREE.MeshBasicMaterial({ color: 0x5be4ff });

  // Dynamic Light Nodes
  const headlightSpotL = new THREE.SpotLight(0xeef8ff, 95, 65, Math.PI * 0.22, 0.55, 1.3);
  headlightSpotL.position.set(-0.66, 0.68, 2.08);
  headlightSpotL.target.position.set(-0.55, 0.1, 24);
  chassisPivot.add(headlightSpotL, headlightSpotL.target);

  const headlightSpotR = new THREE.SpotLight(0xeef8ff, 95, 65, Math.PI * 0.22, 0.55, 1.3);
  headlightSpotR.position.set(0.66, 0.68, 2.08);
  headlightSpotR.target.position.set(0.55, 0.1, 24);
  chassisPivot.add(headlightSpotR, headlightSpotR.target);

  const coneMatL = createVolumetricConeMaterial(0xdff4ff, 0.068);
  const coneMatR = createVolumetricConeMaterial(0xdff4ff, 0.068);
  const hlConeGeo = new THREE.ConeGeometry(2.6, 15, 14, 1, true);
  hlConeGeo.rotateX(-Math.PI / 2);
  hlConeGeo.translate(0, 0, 7.5);
  const hlConeL = new THREE.Mesh(hlConeGeo, coneMatL);
  hlConeL.position.set(-0.66, 0.68, 2.05);
  const hlConeR = new THREE.Mesh(hlConeGeo, coneMatR);
  hlConeR.position.set(0.66, 0.68, 2.05);
  chassisPivot.add(hlConeL, hlConeR);

  // Subtle rear hatch/plate illumination so Chase view reads sculpted body lines crisply
  const tailFillLight = new THREE.PointLight(0xff4c6a, 5.2, 8.0, 1.6);
  tailFillLight.position.set(0, 1.12, -2.75);
  const plateLight = new THREE.PointLight(0xdcebff, 2.2, 5.2, 1.8);
  plateLight.position.set(0, 0.78, -2.55);
  chassisPivot.add(tailFillLight, plateLight);

  const reverseLight = new THREE.PointLight(0xffffff, 0, 12, 1.8);
  reverseLight.position.set(0, 0.85, -2.35);
  chassisPivot.add(reverseLight);

  const underglowLight = new THREE.PointLight(0x00e5ff, 0, 11, 1.6);
  underglowLight.position.set(0, 0.22, 0.0);
  chassisPivot.add(underglowLight);

  // Underbody neon tubes
  const ugGeoSide = new THREE.BoxGeometry(0.06, 0.05, 2.45);
  const ugGeoEnd = new THREE.BoxGeometry(1.42, 0.05, 0.06);
  const ugL = new THREE.Mesh(ugGeoSide, underglowMat); ugL.position.set(-0.82, 0.19, 0);
  const ugR = new THREE.Mesh(ugGeoSide, underglowMat); ugR.position.set(0.82, 0.19, 0);
  const ugF = new THREE.Mesh(ugGeoEnd, underglowMat);  ugF.position.set(0, 0.19, 1.55);
  const ugB = new THREE.Mesh(ugGeoEnd, underglowMat);  ugB.position.set(0, 0.19, -1.62);
  chassisPivot.add(ugL, ugR, ugF, ugB);

  // Wheel & Rotor Rig (independent FL, FR, RL, RR)
  const wheelCoords = {
    FL: { x: -0.86, y: 0.36, z: 1.33 },
    FR: { x: 0.86, y: 0.36, z: 1.33 },
    RL: { x: -0.86, y: 0.36, z: -1.33 },
    RR: { x: 0.86, y: 0.36, z: -1.33 },
  };
  const wheelPivots = {};
  const wheelSpins = {};
  const rotorMeshes = {};

  function createProceduralWheel(key) {
    const pos = wheelCoords[key];
    const isLeft = key.endsWith('L');
    const pivot = new THREE.Group();
    pivot.name = `WheelPivot_${key}`;
    pivot.position.set(pos.x, pos.y, pos.z);
    root.add(pivot);

    const spin = new THREE.Group();
    spin.name = `WheelSpin_${key}`;
    pivot.add(spin);

    // Tire torus/cylinder
    const tireGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.25, 24);
    tireGeo.rotateZ(Math.PI / 2);
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    spin.add(tire);

    // Multi-spoke 19" alloy rim face
    const rimRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.032, 8, 20), rimMat);
    rimRing.rotation.y = Math.PI / 2;
    rimRing.position.x = isLeft ? -0.105 : 0.105;
    spin.add(rimRing);
    for (let i = 0; i < 5; i++) {
      const sp = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.44, 0.055), rimMat);
      sp.position.x = isLeft ? -0.098 : 0.098;
      sp.rotation.x = (i * Math.PI) / 5;
      spin.add(sp);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.06, 12).rotateZ(Math.PI / 2), rimMat);
    hub.position.x = isLeft ? -0.11 : 0.11;
    spin.add(hub);

    // Slotted cross-drilled thermal brake rotor
    const rotorGeo = new THREE.CylinderGeometry(0.195, 0.195, 0.032, 24);
    rotorGeo.rotateZ(Math.PI / 2);
    const rotor = new THREE.Mesh(rotorGeo, rotorMat);
    rotor.name = `Rotor_${key}`;
    rotor.position.x = isLeft ? -0.035 : 0.035;
    spin.add(rotor);
    rotorMeshes[key] = rotor;

    // Painted fixed performance caliper (non-spinning on pivot!)
    const cal = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.14, 0.11), caliperMat);
    cal.position.set(isLeft ? -0.04 : 0.04, 0.06, -0.15);
    pivot.add(cal);

    wheelPivots[key] = pivot;
    wheelSpins[key] = spin;
  }
  ['FL', 'FR', 'RL', 'RR'].forEach(createProceduralWheel);

  // Build Cockpit Rig (attached to chassisPivot so it moves with dive/squat/roll!)
  const cockpitGroup = new THREE.Group();
  cockpitGroup.name = 'CockpitInteriorRig';
  chassisPivot.add(cockpitGroup);

  // Panoramic dual 12.3" curved digital cluster canvas
  const dashCanvas = document.createElement('canvas');
  dashCanvas.width = 512;
  dashCanvas.height = 144;
  const dashCtx = dashCanvas.getContext('2d');
  const dashTex = new THREE.CanvasTexture(dashCanvas);
  dashTex.colorSpace = THREE.SRGBColorSpace;
  const dashScreenMat = new THREE.MeshBasicMaterial({ map: dashTex });

  // Interior overhead dome light
  const domePointLight = new THREE.PointLight(0xffe0ad, 0, 3.6, 1.4);
  domePointLight.position.set(0, 1.38, 0.18);
  cockpitGroup.add(domePointLight);
  const domeLens = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.035, 0.08), domeLensMat);
  domeLens.position.set(0, 1.45, 0.18);
  cockpitGroup.add(domeLens);

  // Rear-view mirror frame + screen
  const mirrorGroup = new THREE.Group();
  mirrorGroup.name = 'RearViewMirror';
  mirrorGroup.position.set(-0.02, 1.39, 0.50);
  const mirrorHousing = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.088, 0.03), rubberMat);
  const mirrorGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.255, 0.072), new THREE.MeshBasicMaterial({ color: 0x0b1628 }));
  mirrorGlass.position.z = -0.017;
  mirrorGlass.rotation.y = Math.PI;
  mirrorGroup.add(mirrorHousing, mirrorGlass);
  cockpitGroup.add(mirrorGroup);

  // Dashboard shell & panoramic dual 12.3" curved screen (fully unobstructed!)
  const dashMain = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.34, 0.44), leatherMat);
  dashMain.position.set(0, 0.87, 0.78);
  cockpitGroup.add(dashMain);
  const dashScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.21), dashScreenMat);
  dashScreen.position.set(-0.10, 1.04, 0.49);
  dashScreen.rotation.y = Math.PI;
  dashScreen.rotation.x = -0.10;
  cockpitGroup.add(dashScreen);
  const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.24, 0.03), new THREE.MeshStandardNodeMaterial({ color: 0x07080a, roughness: 0.06, metalness: 0.4 }));
  bezel.position.set(-0.10, 1.04, 0.51);
  bezel.rotation.x = 0.10;
  cockpitGroup.add(bezel);

  // Ambient cabin mood LED strips synced to underglow
  const moodDash = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.016, 0.02), moodStripMat);
  moodDash.position.set(0, 0.96, 0.41);
  const moodDoorL = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.016, 0.95), moodStripMat);
  moodDoorL.position.set(-0.74, 0.88, 0.1);
  const moodDoorR = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.016, 0.95), moodStripMat);
  moodDoorR.position.set(0.74, 0.88, 0.1);
  cockpitGroup.add(moodDash, moodDoorL, moodDoorR);

  // Center console + backlit AC & drive-mode controls
  const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.36, 1.15), leatherMat);
  consoleBox.position.set(0, 0.62, 0.18);
  cockpitGroup.add(consoleBox);
  const acStrip = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.06), backlitMat);
  acStrip.position.set(0, 0.89, 0.39);
  acStrip.rotation.y = Math.PI;
  cockpitGroup.add(acStrip);
  const shifter = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.036, 0.13, 10), brushedTrimMat);
  shifter.position.set(0, 0.84, 0.14);
  cockpitGroup.add(shifter);

  // Front bucket seats
  for (const sx of [-0.38, 0.38]) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.48), leatherMat);
    base.position.set(sx, 0.56, -0.05);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.68, 0.14), leatherMat);
    back.position.set(sx, 0.92, -0.26);
    back.rotation.x = -0.18;
    const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.10), leatherMat);
    headrest.position.set(sx, 1.32, -0.32);
    cockpitGroup.add(base, back, headrest);
  }

  // Steering wheel pivot + articulated gloved driver hands (Left-hand drive x = -0.36)
  const steerCol = new THREE.Group();
  steerCol.name = 'SteeringWheelPivot';
  steerCol.position.set(-0.36, 0.94, 0.33);
  steerCol.rotation.x = -0.34;
  cockpitGroup.add(steerCol);

  const steerRim = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.022, 10, 28), wheelLeatherMat);
  steerCol.add(steerRim);
  const steerHub = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.062, 0.05, 16).rotateX(Math.PI / 2), leatherMat);
  steerCol.add(steerHub);
  for (const ang of [Math.PI * 0.15, Math.PI * 0.85, -Math.PI * 0.5]) {
    const spk = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.12, 0.018), brushedTrimMat);
    spk.position.set(Math.cos(ang) * 0.09, Math.sin(ang) * 0.09, 0);
    spk.rotation.z = ang - Math.PI / 2;
    steerCol.add(spk);
  }
  const steerBtnL = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.018, 0.01), backlitMat);
  steerBtnL.position.set(-0.088, 0.015, -0.016);
  const steerBtnR = steerBtnL.clone();
  steerBtnR.position.x = 0.088;
  const topStripe = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.048, 0.048), new THREE.MeshBasicMaterial({ color: 0xff2244 }));
  topStripe.position.set(0, 0.165, 0);
  steerCol.add(steerBtnL, steerBtnR, topStripe);

  // Articulated leather-gloved driver hands gripping 9-and-3 rim positions
  const gloveMat = new THREE.MeshStandardMaterial({ color: 0x191b22, roughness: 0.52, metalness: 0.12 });
  const handL = new THREE.Group();
  handL.name = 'DriverHandL';
  const palmL = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.085, 0.048), gloveMat);
  const wristL = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.18, 8).rotateX(Math.PI / 2), gloveMat);
  wristL.position.set(-0.02, -0.03, -0.10);
  handL.add(palmL, wristL);
  handL.position.set(-0.165, 0.0, 0.0);
  const handR = handL.clone();
  handR.name = 'DriverHandR';
  handR.position.set(0.165, 0.0, 0.0);
  handR.children[1].position.x = 0.02;
  steerCol.add(handL, handR);

  // Curved matte-black rubber front windshield wipers
  const wiperGroup = new THREE.Group();
  wiperGroup.name = 'WindshieldWipers';
  chassisPivot.add(wiperGroup);

  function buildWiperBlade(pivotX, bladeLen) {
    const p = new THREE.Group();
    p.position.set(pivotX, 1.045, 0.87);
    p.rotation.x = -0.66; // Matches windshield slope
    const arm = new THREE.Mesh(new THREE.BoxGeometry(bladeLen * 0.55, 0.016, 0.022), rubberMat);
    arm.position.set(bladeLen * 0.275, 0, 0.015);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(bladeLen, 0.022, 0.016), rubberMat);
    blade.position.set(bladeLen * 0.52, 0.012, 0.02);
    p.add(arm, blade);
    wiperGroup.add(p);
    return p;
  }
  const wiperL = buildWiperBlade(-0.56, 0.62);
  const wiperR = buildWiperBlade(0.02, 0.58);

  // ---------------------------------------------------------------------------
  // Built-In High-Detail Procedural 2024 Hyundai Kona Essential Body
  // ---------------------------------------------------------------------------
  const partsReport = [];

  function buildProceduralKonaBody() {
    bodyContainer.clear();
    partsReport.length = 0;

    // Lower matte black SUV body cladding skirt (full perimeter)
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(1.80, 0.28, 4.30), claddingMat);
    skirt.position.set(0, 0.36, 0);
    skirt.castShadow = true;
    bodyContainer.add(skirt);

    // Sculpted hollow metallic SUV body shell (leaves cabin interior completely open!)
    const floorPan = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.14, 4.10), claddingMat);
    floorPan.position.set(0, 0.38, 0.0);
    bodyContainer.add(floorPan);

    const frontBay = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.56, 1.38), paintMat);
    frontBay.position.set(0, 0.70, 1.43);
    frontBay.castShadow = true;
    bodyContainer.add(frontBay);

    const rearCargo = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.62, 1.30), paintMat);
    rearCargo.position.set(0, 0.72, -1.47);
    rearCargo.castShadow = true;
    bodyContainer.add(rearCargo);

    for (const sx of [-1, 1]) {
      const doorSkin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.58, 1.66), paintMat);
      doorSkin.position.set(sx * 0.82, 0.71, -0.02);
      doorSkin.castShadow = true;
      bodyContainer.add(doorSkin);
    }

    // Sculpted sloped hood
    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.16, 1.32), paintMat);
    hood.position.set(0, 0.99, 1.42);
    hood.rotation.x = 0.085;
    hood.castShadow = true;
    bodyContainer.add(hood);

    // Front bumper fascia + matte air intake grille
    const frontBump = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.42, 0.28), claddingMat);
    frontBump.position.set(0, 0.48, 2.08);
    bodyContainer.add(frontBump);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.20, 0.10), rubberMat);
    grille.position.set(0, 0.42, 2.20);
    bodyContainer.add(grille);
    const silverSkid = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.10, 0.12), brushedTrimMat);
    silverSkid.position.set(0, 0.29, 2.18);
    bodyContainer.add(silverSkid);

    // Iconic 2024 Kona SEAMLESS HORIZON front pixel LED DRL bar
    const pixelCount = 24;
    for (let i = 0; i < pixelCount; i++) {
      const px = -0.82 + (i / (pixelCount - 1)) * 1.64;
      const seg = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.044, 0.05), drlMat);
      seg.position.set(px, 0.94, 2.11 - Math.abs(px) * 0.08);
      bodyContainer.add(seg);
    }

    // Lower dual-bumper projector headlight pods
    for (const sx of [-1, 1]) {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.18), claddingMat);
      pod.position.set(sx * 0.72, 0.68, 2.07);
      bodyContainer.add(pod);
      const lens = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.11, 0.06), headlightLensMat);
      lens.position.set(sx * 0.72, 0.68, 2.15);
      bodyContainer.add(lens);
      const ind = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.05), sx < 0 ? turnLMat : turnRMat);
      ind.position.set(sx * 0.74, 0.79, 2.14);
      bodyContainer.add(ind);
    }

    // Signature matte black trapezoidal SUV wheel-arch fender cladding (4 corners)
    for (const key of ['FL', 'FR', 'RL', 'RR']) {
      const c = wheelCoords[key];
      const sx = Math.sign(c.x);
      const arch = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.42, 0.88), claddingMat);
      arch.position.set(sx * 0.88, 0.56, c.z);
      bodyContainer.add(arch);
    }

    // Cabin Greenhouse: slim A-pillars (leaving clear view from Cockpit!), C-pillars, Roof
    for (const sx of [-1, 1]) {
      const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.68, 0.095), roofMat);
      aPillar.position.set(sx * 0.76, 1.24, 0.62);
      aPillar.rotation.x = -0.66;
      aPillar.rotation.z = sx * 0.14;
      bodyContainer.add(aPillar);

      const cPillar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.64, 0.46), paintMat);
      cPillar.position.set(sx * 0.74, 1.28, -1.52);
      cPillar.rotation.x = 0.25;
      bodyContainer.add(cPillar);

      // Side windows
      const sWin = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 0.44), glassTintMat);
      sWin.position.set(sx * 0.80, 1.26, -0.45);
      sWin.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
      bodyContainer.add(sWin);

      // Wing mirrors with amber turn indicators
      const mArm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.16), paintMat);
      mArm.position.set(sx * 0.96, 1.03, 0.62);
      bodyContainer.add(mArm);
      const mLed = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.028, 0.04), sx < 0 ? turnLMat : turnRMat);
      mLed.position.set(sx * 0.98, 1.04, 0.70);
      bodyContainer.add(mLed);

      // Roof rails
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 2.05), brushedTrimMat);
      rail.position.set(sx * 0.62, 1.62, -0.65);
      bodyContainer.add(rail);
    }

    // Gloss black contrasting roof panel + rear spoiler
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.09, 2.18), roofMat);
    roof.position.set(0, 1.56, -0.58);
    roof.castShadow = true;
    bodyContainer.add(roof);
    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.08, 0.28), roofMat);
    spoiler.position.set(0, 1.56, -1.78);
    spoiler.rotation.x = -0.15;
    bodyContainer.add(spoiler);
    // 3rd High-mount brake bar
    const thirdBrake = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.035, 0.05), brakeMat);
    thirdBrake.position.set(0, 1.55, -1.92);
    bodyContainer.add(thirdBrake);

    // Front refractive wet windshield (linked to wipe-mask DataTexture!)
    const wsGeo = new THREE.PlaneGeometry(1.50, 0.78);
    const windshield = new THREE.Mesh(wsGeo, windshieldMat);
    windshield.name = 'FrontWindshield';
    windshield.position.set(0, 1.27, 0.63);
    windshield.rotation.x = -0.66;
    bodyContainer.add(windshield);

    // Rear glass hatch
    const rGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 0.56), glassTintMat);
    rGlass.position.set(0, 1.28, -1.92);
    rGlass.rotation.y = Math.PI;
    rGlass.rotation.x = -0.35;
    bodyContainer.add(rGlass);

    // Rear bumper, Seamless Horizon crimson LED tailbar, brake/reverse/turn lamps
    const rearTail = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.052, 0.06), tailBarMat);
    rearTail.position.set(0, 0.96, -2.14);
    bodyContainer.add(rearTail);
    const rearBrakeL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.10, 0.06), brakeMat);
    rearBrakeL.position.set(-0.66, 0.88, -2.14);
    const rearBrakeR = rearBrakeL.clone();
    rearBrakeR.position.x = 0.66;
    bodyContainer.add(rearBrakeL, rearBrakeR);

    for (const sx of [-1, 1]) {
      const rInd = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.05), sx < 0 ? turnLMat : turnRMat);
      rInd.position.set(sx * 0.72, 0.64, -2.15);
      const rRev = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.055, 0.05), reverseMat);
      rRev.position.set(sx * 0.52, 0.64, -2.15);
      bodyContainer.add(rInd, rRev);
      // Twin chrome exhaust tips
      const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.058, 0.16, 12).rotateX(Math.PI / 2), brushedTrimMat);
      ex.position.set(sx * 0.54, 0.28, -2.18);
      bodyContainer.add(ex);
    }

    // Rear license plate with subtle glow
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.14), new THREE.MeshBasicMaterial({ color: 0xdfe9f5 }));
    plate.position.set(0, 0.58, -2.15);
    plate.rotation.y = Math.PI;
    bodyContainer.add(plate);

    partsReport.push(
      'BodyShell -> Dual-Layer Clear Coat Metallic',
      'WheelCladding/Bumpers -> Matte SUV Composite (rough 0.86)',
      'FrontDRL/RearTail -> Seamless Horizon Pixel LEDs',
      'Wheels -> Independent FL/FR/RL/RR + Slotted Thermal Rotors',
      'Cockpit -> Panoramic Cluster, Dome Light, Mood LEDs, Wipers, Hands'
    );
  }
  buildProceduralKonaBody();

  // ---------------------------------------------------------------------------
  // GLTF/DRACO Auto-Loader + Smart Material Binder + File Picker Hook
  // ---------------------------------------------------------------------------
  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.188.0/examples/jsm/libs/draco/');
  const gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(dracoLoader);

  function bindImportedGLTF(gltf) {
    const model = gltf.scene;
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const targetLen = 4.35; // Real-world 2024 Kona length
    const scale = targetLen / maxDim;
    model.scale.setScalar(scale);

    // Recompute normalized bounds -> min.y = 0, centered XZ
    const box2 = new THREE.Box3().setFromObject(model);
    const center = box2.getCenter(new THREE.Vector3());
    model.position.set(-center.x, -box2.min.y, -center.z);

    // Smart auto-node scanner & material binder
    let meshCount = 0;
    model.traverse((node) => {
      if (!node.isMesh) return;
      meshCount++;
      const name = (node.name || '').toLowerCase();
      node.castShadow = true;
      node.receiveShadow = true;
      if (/windshield|front_glass/.test(name)) {
        node.material = windshieldMat;
        partsReport.push(`${node.name} -> Wet Refractive Windshield`);
      } else if (/glass|window/.test(name)) {
        node.material = glassTintMat;
      } else if (/cladding|bumper_low|trim_black|plastic|skirt/.test(name)) {
        node.material = claddingMat;
        partsReport.push(`${node.name} -> Matte SUV Cladding`);
      } else if (/rotor|disc|brake/.test(name)) {
        node.material = rotorMat;
        partsReport.push(`${node.name} -> Thermal Brake Rotor`);
      } else if (/tire|tyre|rubber/.test(name)) {
        node.material = tireMat;
      } else if (/rim|alloy|wheel/.test(name)) {
        node.material = rimMat;
      } else if (/paint|body|hood|door|fender|roof/.test(name)) {
        node.material = paintMat;
        partsReport.push(`${node.name} -> Dual-Layer Clear Coat`);
      } else if (/seat|dash|leather|interior/.test(name)) {
        node.material = leatherMat;
      }
      if (node.material?.map) {
        node.material.map.anisotropy = 16;
      }
    });

    bodyContainer.clear();
    bodyContainer.add(model);
    partsReport.unshift(`Loaded custom GLB (${meshCount} meshes normalized to 4.35m)`);
  }

  async function tryAutoLoadGLB(url = './assets/car/2024_hyundai_kona_essential.glb') {
    try {
      const resp = await fetch(url, { method: 'HEAD' });
      if (!resp.ok) return false;
      const gltf = await gltfLoader.loadAsync(url);
      bindImportedGLTF(gltf);
      return true;
    } catch {
      return false;
    }
  }

  async function loadFromFile(file) {
    try {
      const buf = await file.arrayBuffer();
      const gltf = await new Promise((resolve, reject) => {
        gltfLoader.parse(buf, '', resolve, reject);
      });
      bindImportedGLTF(gltf);
      return true;
    } catch (err) {
      errorOverlay.report('GLB', `Failed to load ${file.name}`, err.message);
      return false;
    }
  }

  return {
    root,
    chassisPivot,
    bodyContainer,
    wheelPivots,
    wheelSpins,
    rotorMeshes,
    steerCol,
    handL,
    handR,
    wiperL,
    wiperR,
    mirrorGlass,
    dashCanvas,
    dashCtx,
    dashTex,
    domePointLight,
    domeLensMat,
    moodStripMat,
    headlightSpotL,
    headlightSpotR,
    hlConeL,
    hlConeR,
    coneMatL,
    coneMatR,
    headlightLensMat,
    brakeMat,
    reverseMat,
    reverseLight,
    turnLMat,
    turnRMat,
    underglowMat,
    underglowLight,
    paintMat,
    windshieldMat,
    rotorMat,
    partsReport,
    tryAutoLoadGLB,
    loadFromFile,
    resetToProcedural: buildProceduralKonaBody,
  };
}
