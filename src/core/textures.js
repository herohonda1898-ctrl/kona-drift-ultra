// PBR texture loader with seamless canvas fallbacks + AIO embedded URI support
import * as THREE from 'three/webgpu';
import { errorOverlay } from './errorOverlay.js';

const TEXTURE_DEFS = [
  { key: 'asphaltAlbedo', path: './assets/textures/asphalt_albedo.png', srgb: true, repeat: [1, 1] },
  { key: 'asphaltNormal', path: './assets/textures/asphalt_normal.png', srgb: false, repeat: [1, 1] },
  { key: 'asphaltRoughness', path: './assets/textures/asphalt_roughness.png', srgb: false, repeat: [1, 1] },
  { key: 'asphaltDisplacement', path: './assets/textures/asphalt_displacement.png', srgb: false, repeat: [1, 1] },
  { key: 'asphaltAO', path: './assets/textures/asphalt_ao.png', srgb: false, repeat: [1, 1] },
  { key: 'puddleMask', path: './assets/textures/puddle_mask.png', srgb: false, repeat: [1, 1] },
  { key: 'concreteAlbedo', path: './assets/textures/concrete_albedo.png', srgb: true, repeat: [1, 1] },
  { key: 'concreteNormal', path: './assets/textures/concrete_normal.png', srgb: false, repeat: [1, 1] },
  { key: 'concreteRoughness', path: './assets/textures/concrete_roughness.png', srgb: false, repeat: [1, 1] },
  { key: 'concreteDisplacement', path: './assets/textures/concrete_displacement.png', srgb: false, repeat: [1, 1] },
  { key: 'paintFlakeNormal', path: './assets/textures/paint_flake_normal.png', srgb: false, repeat: [12, 12] },
  { key: 'claddingRoughness', path: './assets/textures/suv_cladding_roughness.png', srgb: false, repeat: [8, 8] },
  { key: 'claddingBump', path: './assets/textures/suv_cladding_bump.png', srgb: false, repeat: [8, 8] },
  { key: 'leatherNormal', path: './assets/textures/cabin_leather_normal.png', srgb: false, repeat: [6, 6] },
  { key: 'leatherRoughness', path: './assets/textures/cabin_leather_roughness.png', srgb: false, repeat: [6, 6] },
  { key: 'brakeRotorAlbedo', path: './assets/textures/brake_rotor_albedo.png', srgb: true, repeat: [1, 1], clamp: true },
  { key: 'facadeAlbedo', path: './assets/textures/neon_facade_albedo.png', srgb: true, repeat: [1, 1] },
  { key: 'facadeEmissive', path: './assets/textures/neon_facade_emissive.png', srgb: true, repeat: [1, 1] },
  { key: 'oilTotem', path: './assets/textures/oil_station_totem.png', srgb: true, repeat: [1, 1], clamp: true },
];

function makeFallbackTexture(def) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (def.key.includes('Normal')) {
    ctx.fillStyle = '#8080ff';
    ctx.fillRect(0, 0, 64, 64);
  } else if (def.key.includes('AO')) {
    ctx.fillStyle = '#e0e0e0';
    ctx.fillRect(0, 0, 64, 64);
  } else if (def.key.includes('Roughness')) {
    ctx.fillStyle = '#b0b0b0';
    ctx.fillRect(0, 0, 64, 64);
  } else if (def.key.includes('Displacement') || def.key.includes('puddle')) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 64, 64);
  } else if (def.key.includes('Emissive')) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 64, 64);
  } else {
    ctx.fillStyle = '#252932';
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = def.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = def.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = def.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

export async function loadPBRTextures(maxAniso = 16) {
  const loader = new THREE.TextureLoader();
  const embedded = window.__KONA_EMBEDDED_ASSETS__ || {};
  const textures = {};

  const jobs = TEXTURE_DEFS.map(async (def) => {
    const src = embedded[def.path] || def.path;
    try {
      const tex = await new Promise((resolve, reject) => {
        loader.load(src, resolve, undefined, reject);
      });
      tex.colorSpace = def.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.wrapS = def.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
      tex.wrapT = def.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
      tex.repeat.set(def.repeat[0], def.repeat[1]);
      tex.anisotropy = Math.min(16, maxAniso || 8);
      tex.needsUpdate = true;
      textures[def.key] = tex;
    } catch (err) {
      errorOverlay.report('TEXTURE', `Fallback used for ${def.key}`, src.startsWith('data:') ? 'data-uri' : src);
      textures[def.key] = makeFallbackTexture(def);
    }
  });

  await Promise.all(jobs);
  return textures;
}

export function getUIIconSrc(filename) {
  const path = `./assets/ui/${filename}`;
  const embedded = window.__KONA_EMBEDDED_ASSETS__ || {};
  return embedded[path] || path;
}
