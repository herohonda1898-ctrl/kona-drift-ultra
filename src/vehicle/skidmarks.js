// Persistent 8,000-Quad Ring-Buffered Tire Skidmarks scaled by slip, tire heat & wetness
import * as THREE from 'three/webgpu';

const MAX_QUADS = 8000;

export function createSkidmarkSystem(scene) {
  const positions = new Float32Array(MAX_QUADS * 4 * 3);
  const colors = new Float32Array(MAX_QUADS * 4 * 3);
  const indices = new Uint32Array(MAX_QUADS * 6);

  for (let i = 0; i < MAX_QUADS; i++) {
    const v = i * 4;
    const idx = i * 6;
    indices[idx + 0] = v + 0;
    indices[idx + 1] = v + 1;
    indices[idx + 2] = v + 2;
    indices[idx + 3] = v + 2;
    indices[idx + 4] = v + 1;
    indices[idx + 5] = v + 3;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.setDrawRange(0, 0);

  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'TireSkidmarks_8000';
  mesh.frustumCulled = false;
  scene.add(mesh);

  let cursor = 0;
  let totalQuads = 0;
  const lastWheelPos = [null, null, null, null];

  function addSegment(wheelIdx, x, y, z, rightX, rightZ, intensity) {
    const prev = lastWheelPos[wheelIdx];
    const cur = { x, y: y + 0.042, z, rx: rightX, rz: rightZ };
    lastWheelPos[wheelIdx] = cur;

    if (!prev || intensity < 0.08) return;
    const dist = Math.hypot(cur.x - prev.x, cur.z - prev.z);
    if (dist < 0.08 || dist > 3.5) return;

    const halfW = 0.135;
    const v = cursor * 4;
    const pOff = v * 3;
    const shade = Math.max(0.02, 0.18 - intensity * 0.16);

    // 4 vertices
    positions[pOff + 0] = prev.x - prev.rx * halfW; positions[pOff + 1] = prev.y; positions[pOff + 2] = prev.z - prev.rz * halfW;
    positions[pOff + 3] = prev.x + prev.rx * halfW; positions[pOff + 4] = prev.y; positions[pOff + 5] = prev.z + prev.rz * halfW;
    positions[pOff + 6] = cur.x - cur.rx * halfW;   positions[pOff + 7] = cur.y;  positions[pOff + 8] = cur.z - cur.rz * halfW;
    positions[pOff + 9] = cur.x + cur.rx * halfW;   positions[pOff + 10] = cur.y; positions[pOff + 11] = cur.z + cur.rz * halfW;

    for (let k = 0; k < 12; k += 3) {
      colors[pOff + k + 0] = shade;
      colors[pOff + k + 1] = shade;
      colors[pOff + k + 2] = shade * 1.05;
    }

    cursor = (cursor + 1) % MAX_QUADS;
    totalQuads = Math.min(MAX_QUADS, totalQuads + 1);
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
    geo.setDrawRange(0, totalQuads * 6);
  }

  function resetTrail(wheelIdx) {
    lastWheelPos[wheelIdx] = null;
  }

  function dispose() {
    scene.remove(mesh);
    geo.dispose();
    mat.dispose();
  }

  return { addSegment, resetTrail, dispose };
}
