// Analytic open-world surface queries shared by rendering, physics, puddles,
// tunnels, toll gates, oil pumps, minimap, and collision sparks.
import { OIL_PUMPS, TUNNELS, TOLL_PLAZA, REFINERY_ZONE, ROOFTOP_DECK, COAST_X } from '../core/constants.js';

export function getGroundHeight(x, z, curY = 0) {
  // Rooftop Drift Deck surface (elevated at ROOFTOP_DECK.height = 11.5m)
  const inDeckXZ =
    Math.abs(x - ROOFTOP_DECK.x) <= ROOFTOP_DECK.width * 0.5 &&
    Math.abs(z - ROOFTOP_DECK.z) <= ROOFTOP_DECK.depth * 0.5;
  if (inDeckXZ && curY >= ROOFTOP_DECK.height - 2.8) {
    return ROOFTOP_DECK.height;
  }

  // Banked ramp leading onto Rooftop Drift Deck
  if (
    Math.abs(x - ROOFTOP_DECK.rampStartX) <= ROOFTOP_DECK.rampWidth * 0.5 &&
    z >= ROOFTOP_DECK.rampStartZ &&
    z <= ROOFTOP_DECK.rampEndZ
  ) {
    const t = (z - ROOFTOP_DECK.rampStartZ) / (ROOFTOP_DECK.rampEndZ - ROOFTOP_DECK.rampStartZ);
    const rampY = t * ROOFTOP_DECK.height;
    if (curY >= rampY - 2.5) {
      return rampY;
    }
  }

  // Elevated Skyway North-South sweeping viaduct (west loop x = -92)
  if (Math.abs(x + 92) <= 8.5 && z >= -110 && z <= 185) {
    let skyY = 0;
    if (z < -45) {
      skyY = ((z + 110) / 65) * 14.5;
    } else if (z <= 120) {
      skyY = 14.5;
    } else {
      skyY = ((185 - z) / 65) * 14.5;
    }
    if (curY >= skyY - 2.8 && skyY > 0.2) {
      return skyY;
    }
  }

  // Cross flyover connecting Elevated Skyway across Downtown (z = 145)
  if (Math.abs(z - 145) <= 7.5 && x >= -92 && x <= 75) {
    const skyY = x < -45 ? 14.5 : ((75 - x) / 120) * 14.5;
    if (curY >= skyY - 2.8 && skyY > 0.2) {
      return skyY;
    }
  }

  return 0.0;
}

export function getGroundSurfaceType(x, z, y = 0) {
  // Check Oil Pump concrete forecourts
  for (const p of OIL_PUMPS) {
    const dx = Math.abs(x - p.x);
    const dz = Math.abs(z - p.z);
    if (dx <= p.width * 0.55 && dz <= p.depth * 0.55 && y < 1.5) {
      return 'forecourt';
    }
  }
  // Check drift skidpad
  const sx = x - REFINERY_ZONE.skidpadX;
  const sz = z - REFINERY_ZONE.skidpadZ;
  if (sx * sx + sz * sz <= REFINERY_ZONE.skidpadRadius * REFINERY_ZONE.skidpadRadius && y < 1.5) {
    return 'skidpad';
  }
  if (y > 2.0) return 'flyover';
  return 'asphalt';
}

// Smooth deterministic puddle sampling matching shader valleys
export function getPuddleFactor(x, z, weatherPuddleLevel, inTunnel = false) {
  if (inTunnel || weatherPuddleLevel <= 0.02) return 0;
  const s =
    0.5 +
    0.25 * Math.sin(x * 0.095 + z * 0.072) +
    0.15 * Math.cos(x * 0.21 - z * 0.16) +
    0.1 * Math.sin((x + z) * 0.34);
  const thr = 1.0 - weatherPuddleLevel * 0.85;
  const f = (s - thr) / 0.28;
  return Math.max(0, Math.min(1, f));
}

export function isInTunnel(x, z, y = 0) {
  if (y > 6.5) return false;
  for (const t of TUNNELS) {
    if (t.axis === 'z') {
      if (Math.abs(x - t.x) < t.width * 0.48 && Math.abs(z - t.z) < t.length * 0.5) return true;
    } else {
      if (Math.abs(z - t.z) < t.width * 0.48 && Math.abs(x - t.x) < t.length * 0.5) return true;
    }
  }
  return false;
}

export function getNearestOilPump(x, z) {
  let best = null;
  let bestDist = Infinity;
  let insideBay = false;
  for (const p of OIL_PUMPS) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < bestDist) {
      bestDist = d;
      best = p;
      insideBay = Math.abs(x - p.x) < 10.5 && Math.abs(z - p.z) < 8.5;
    }
  }
  return { pump: best, distance: bestDist, insideBay };
}

export function getTollGateOpenAmount(x, z) {
  const dx = Math.abs(x - TOLL_PLAZA.x);
  const dz = Math.abs(z - TOLL_PLAZA.z);
  if (dx < TOLL_PLAZA.width * 0.65 && dz < 22) {
    return Math.max(0, Math.min(1, 1.0 - (dz - 8) / 14));
  }
  return 0;
}

// Guardrail / seawall / building footprint collisions returning pushout normal
export function checkWorldCollisions(x, y, z, radius = 1.05) {
  let hit = false;
  let nx = 0;
  let nz = 0;
  let px = x;
  let pz = z;

  // Coastal cliff seawall barrier (east edge)
  if (x > COAST_X - 4 - radius) {
    px = COAST_X - 4 - radius;
    nx = -1;
    hit = true;
  }

  // Outer world soft boundary walls
  const bound = 410;
  if (x < -bound + radius) { px = -bound + radius; nx = 1; hit = true; }
  if (z > bound - radius) { pz = bound - radius; nz = -1; hit = true; }
  if (z < -bound + radius) { pz = -bound + radius; nz = 1; hit = true; }

  // Tunnel side walls
  if (y < 6.5) {
    for (const t of TUNNELS) {
      if (t.axis === 'z') {
        if (Math.abs(z - t.z) < t.length * 0.5) {
          const halfW = t.width * 0.48 - radius;
          if (x > t.x - t.width * 0.6 && x < t.x + t.width * 0.6) {
            if (x > t.x + halfW) { px = t.x + halfW; nx = -1; hit = true; }
            else if (x < t.x - halfW) { px = t.x - halfW; nx = 1; hit = true; }
          }
        }
      } else {
        if (Math.abs(x - t.x) < t.length * 0.5) {
          const halfW = t.width * 0.48 - radius;
          if (z > t.z - t.width * 0.6 && z < t.z + t.width * 0.6) {
            if (z > t.z + halfW) { pz = t.z + halfW; nz = -1; hit = true; }
            else if (z < t.z - halfW) { pz = t.z - halfW; nz = 1; hit = true; }
          }
        }
      }
    }
  }

  // Elevated Skyway guardrails (spark-emitting steel rails!)
  if (y > 3.0 && Math.abs(x + 92) <= 9.2 && z >= -110 && z <= 185) {
    if (x > -92 + 7.6 - radius) { px = -92 + 7.6 - radius; nx = -1; hit = true; }
    if (x < -92 - 7.6 + radius) { px = -92 - 7.6 + radius; nx = 1; hit = true; }
  }

  // Rooftop Drift Deck parapet guardrails
  if (y > ROOFTOP_DECK.height - 1.5) {
    const hw = ROOFTOP_DECK.width * 0.5 - 1.2 - radius;
    const hd = ROOFTOP_DECK.depth * 0.5 - 1.2 - radius;
    if (x < ROOFTOP_DECK.x - hw) { px = ROOFTOP_DECK.x - hw; nx = 1; hit = true; }
    if (x > ROOFTOP_DECK.x + hw) { px = ROOFTOP_DECK.x + hw; nx = -1; hit = true; }
    if (z > ROOFTOP_DECK.z + hd) { pz = ROOFTOP_DECK.z + hd; nz = -1; hit = true; }
    // Allow exit back down the ramp opening
    const onRampMouth = Math.abs(x - ROOFTOP_DECK.rampStartX) < ROOFTOP_DECK.rampWidth * 0.45;
    if (z < ROOFTOP_DECK.z - hd && !onRampMouth) {
      pz = ROOFTOP_DECK.z - hd;
      nz = 1;
      hit = true;
    }
  }

  // Crude oil tanks in refinery (5 large cylinders radius ~11m)
  const tankPositions = getRefineryTankPositions();
  for (const tk of tankPositions) {
    const dx = px - tk.x;
    const dz = pz - tk.z;
    const d = Math.hypot(dx, dz);
    const minD = tk.r + radius;
    if (d < minD && d > 0.001) {
      nx = dx / d;
      nz = dz / d;
      px = tk.x + nx * minD;
      pz = tk.z + nz * minD;
      hit = true;
    }
  }

  // Oil pump island bollards (only tight center island pillars)
  for (const p of OIL_PUMPS) {
    const dx = px - p.x;
    const dz = pz - p.z;
    if (Math.abs(dx) < 2.1 && Math.abs(dz) < 1.1) {
      if (Math.abs(dz) < 1.1) {
        nz = dz >= 0 ? 1 : -1;
        pz = p.z + nz * 1.1;
        hit = true;
      }
    }
  }

  return { hit, x: px, z: pz, nx, nz };
}

export function getRefineryTankPositions() {
  return [
    { x: REFINERY_ZONE.x - 36, z: REFINERY_ZONE.z - 28, r: 12, h: 18 },
    { x: REFINERY_ZONE.x - 4, z: REFINERY_ZONE.z - 32, r: 12, h: 21 },
    { x: REFINERY_ZONE.x + 28, z: REFINERY_ZONE.z - 26, r: 10.5, h: 16 },
    { x: REFINERY_ZONE.x - 32, z: REFINERY_ZONE.z + 18, r: 11.5, h: 19 },
    { x: REFINERY_ZONE.x + 6, z: REFINERY_ZONE.z + 16, r: 13, h: 22 },
  ];
}
