// CAD Warehouse Geometry, OBB Collision Math & Orthogonal Corridor Pathbuilder

// CAD Warehouse Geometry Constants (1 unit = 1 meter)
// Origin (0, 0): North-West corner of Level 2 Area 3
// +x = East (toward Shutter Door), +z = South (Row 1 -> 12 depth), +y = Up
// Rev 01.17 CAD (Z1R1–Z3R5 & CANT1–CANT3):
// - 10.2 m primary column grid in X (lines A..F). Each back-to-back module is
//   0.6 spine + 1.2 rack + 6.60 aisle + 1.2 rack + 0.6 spine = 10.2 m.
// - Aisle clear widths: A1 4,370 mm | A2–A5 6,600 mm | A6 6,200 mm (Zone 3 floor 1.5 m deep).
// - Rack tops start at ROW_TOP_Z; South-wall horizontal rows (Z1R8, Z1R9, Z2R5, Z2R6) close the South
//   end of Aisles 2..5 and are served from a South cross-aisle (SOUTH_XAISLE_Z).
// - North wall (Highway side, West -> East): Z1R7 (NW corner), Z3R4 (U11), Z3R5 (U26), CANT1..CANT3 (NE wall).
// - East dock / shutter geometry is the v9-verified layout shifted East by DOCK_DX (office now spans F..East wall).
export const COL_LINE_X = [8.47, 18.67, 28.87, 39.07, 49.27, 59.47]; // Column lines A..F (spine centers)
export const DOCK_DX = 13.7; // v9 shutter posts x=50.6..51.0  ->  v10 x=64.3..64.7 (East wall)
export const EX = (x) => +(x + DOCK_DX).toFixed(3);

export const WH_WIDTH = EX(53.5); // 67.2
export const WH_DEPTH = 46.0;
export const HWY_Z_IN = 5.45;    // Strictly Westbound (-x) Highway lane (>=4.57m clear for 2.1m U11 through Shutter postN=4.3)
export const HWY_Z_WIDE_3M = 6.10; // Crosswise 3.05m lane (clears 3.98 wall bays<=4.76+0.05 AND clears Eastbound 7.95 empties>=7.39)
export const HWY_Z_MID = 6.70;   // Centerline Wide-Corridor lane for crosswise 3.85m loads (centered through 4.80m Shutter Door)
export const HWY_Z_OUT = 7.95;   // Strictly Eastbound (+x) Highway lane (2.5m south of HWY_Z_IN)
export const PARK_Z = 9.68;      // Open apron south of Highway lanes (no apron columns in Rev 01.17: grid columns sit in rack spines)
export const HWY_WALL_Z = 3.98;  // Parallel access lane in front of Z1R7 / Z3R4 / Z3R5 (clears 2.1m U11 at 3.05 AND 6.10 wide lane)
export const CANT_ACCESS_Z = 3.90; // Access lane in front of CANT1..CANT3 (rack front face z=2.02)
export const SHUTTER_POST_X = EX(50.8); // 64.5 (posts 64.3..64.7 on the East wall)
export const SHUTTER_IN_X = EX(51.2);   // 64.9
export const SHUTTER_OUT_X = EX(53.0);  // 66.7
export const SHUTTER_CLEAR_M = 4.0;     // Keep-clear zone West of the shutter posts (no CANT transfer footprint inside)
export const ROW_TOP_Z = 11.2;
export const SOUTH_WALL_Z = 44.4;       // South perimeter beam / column row
export const SOUTH_ROW_Z = 43.55;       // Center of South-wall horizontal bays (front face z=42.95, rear 0.25 off wall)
export const SOUTH_XAISLE_Z = 40.0;     // South cross-aisle lateral travel line (clear of vertical row ends <= 38.2)
export const BAY_STANDOFF = 1.6;        // Vehicle center -> rack face when working a bay (clears 1.34 m worst-case fork load nose)
export const SOUTH_ACCESS_Z = +(SOUTH_ROW_Z - 0.6 - BAY_STANDOFF).toFixed(3); // 41.35
export const OFFICE_BOX = { minX: 59.65, maxX: EX(50.5), minZ: 11.6, maxZ: 43.4 }; // East office wing (line F .. East wall)

export const AISLE_X = {
  aisle1: 4.485, // 4,370 mm (Z1R1 | Z1R2)
  aisle2: 13.57, // 6,600 mm (Z1R3 | Z1R4) + South Z1R8
  aisle3: 23.77, // 6,600 mm (Z1R5 | Z1R6) + South Z1R9
  aisle4: 33.97, // 6,600 mm (Z2R1 | Z2R2) + South Z2R5
  aisle5: 44.17, // 6,600 mm (Z2R3 | Z2R4) + South Z2R6
  aisle6: 54.39, // 6,200 mm (Z3R1 | Z3R2 floor)
};

export const AISLE_WIDTH = {
  aisle1: 4.37,
  aisle2: 6.6,
  aisle3: 6.6,
  aisle4: 6.6,
  aisle5: 6.6,
  aisle6: 6.2,
};

// Dedicated parking stalls on the apron (PARK_Z), spaced 2.0 m apart, >= 2.6 m clear of every vertical aisle centerline
// (wide 3.05 m / 3.85 m crosswise exits) and >= 1.9 m clear of every (AISLE_X - 1.30, 9.95) entry buffer.
// No stall sits in the East apron (x >= 57.7) so idle units never hold the East-Dock pull-out pockets (v9 S3-Stress deadlock).
export const PARKING_STALLS = [
  { x: 7.1, z: PARK_Z },
  { x: 9.1, z: PARK_Z },
  { x: 16.2, z: PARK_Z },
  { x: 18.2, z: PARK_Z },
  { x: 26.4, z: PARK_Z },
  { x: 28.4, z: PARK_Z },
  { x: 36.6, z: PARK_Z },
  { x: 38.6, z: PARK_Z },
  { x: 46.8, z: PARK_Z },
  { x: 48.8, z: PARK_Z },
];

// Primary columns (600 x 600). Inner rows fall inside the 1.2 m back-to-back rack spines; the North row sits on the
// North wall beam (CANT legs keep a 371 mm gap) and the South row on the South perimeter beam.
export const COLUMNS_POS = (() => {
  const cols = [];
  for (const cx of COL_LINE_X) {
    for (const cz of [0.5, 13.1, 20.9, 31.1, SOUTH_WALL_Z]) {
      cols.push({ x: cx, z: cz, halfW: 0.3, halfD: 0.3 });
    }
  }
  return cols;
})();

const ZONE1_ORANGE = 0xea580c;
const ZONE2_GREEN = 0x16a34a;

// Vertical (North -> South) rack rows facing a vertical aisle. faceX = direction from vehicle to rack.
export const VERTICAL_ROWS = {
  Z1R1: { x: 1.70, aisleKey: 'aisle1', faceX: -1, len: 2.7, dep: 1.2, kind: 'selective', colorHex: ZONE1_ORANGE },
  Z1R2: { x: 7.27, aisleKey: 'aisle1', faceX: 1, len: 2.7, dep: 1.2, kind: 'selective', colorHex: ZONE1_ORANGE },
  Z1R3: { x: 9.67, aisleKey: 'aisle2', faceX: -1, len: 2.7, dep: 1.2, kind: 'selective', colorHex: ZONE1_ORANGE },
  Z1R4: { x: 17.47, aisleKey: 'aisle2', faceX: 1, len: 2.7, dep: 1.2, kind: 'selective', colorHex: ZONE1_ORANGE },
  Z1R5: { x: 19.87, aisleKey: 'aisle3', faceX: -1, len: 2.7, dep: 1.2, kind: 'selective', colorHex: ZONE1_ORANGE },
  Z1R6: { x: 27.67, aisleKey: 'aisle3', faceX: 1, len: 2.7, dep: 1.2, kind: 'selective', colorHex: ZONE1_ORANGE },
  Z2R1: { x: 30.07, aisleKey: 'aisle4', faceX: -1, len: 3.3, dep: 1.2, kind: 'selective', colorHex: ZONE2_GREEN },
  Z2R2: { x: 37.87, aisleKey: 'aisle4', faceX: 1, len: 3.3, dep: 1.2, kind: 'selective', colorHex: ZONE2_GREEN },
  Z2R3: { x: 40.27, aisleKey: 'aisle5', faceX: -1, len: 3.3, dep: 1.2, kind: 'selective', colorHex: ZONE2_GREEN },
  Z2R4: { x: 48.07, aisleKey: 'aisle5', faceX: 1, len: 3.3, dep: 1.2, kind: 'selective', colorHex: ZONE2_GREEN },
  Z3R1: { x: 50.54, aisleKey: 'aisle6', faceX: -1, len: 4.0, dep: 1.5, kind: 'floor' },
  Z3R2: { x: 58.24, aisleKey: 'aisle6', faceX: 1, len: 4.0, dep: 1.5, kind: 'floor' },
};

// South-wall horizontal rows (2 bays along X) closing the South end of their aisle; vehicles face South.
export const SOUTH_ROWS = {
  Z1R8: { cx: AISLE_X.aisle2, aisleKey: 'aisle2', len: 2.7, dep: 1.2, colorHex: ZONE1_ORANGE },
  Z1R9: { cx: AISLE_X.aisle3, aisleKey: 'aisle3', len: 2.7, dep: 1.2, colorHex: ZONE1_ORANGE },
  Z2R5: { cx: AISLE_X.aisle4, aisleKey: 'aisle4', len: 3.3, dep: 1.2, colorHex: ZONE2_GREEN },
  Z2R6: { cx: AISLE_X.aisle5, aisleKey: 'aisle5', len: 3.3, dep: 1.2, colorHex: ZONE2_GREEN },
};

// North-wall (Highway side) bays served from the Highway wall lane; vehicles face North.
// CANT access points keep the 6.1 m Unistrut fork-transfer footprint (5.12 m scaled) West of the
// SHUTTER_CLEAR_M keep-clear zone (CANT3 bundle East end <= 64.3 - 4.0 = 60.3).
export const NORTH_BAYS = {
  'Z1R7:1': { key: 'Z1R7-R01', x: 3.9, z: 1.8, len: 2.7, dep: 1.2, accessX: 3.9, accessZ: HWY_WALL_Z, kind: 'selective', colorHex: ZONE1_ORANGE },
  'Z1R7:2': { key: 'Z1R7-R02', x: 6.75, z: 1.8, len: 2.7, dep: 1.2, accessX: 6.75, accessZ: HWY_WALL_Z, kind: 'selective', colorHex: ZONE1_ORANGE },
  Z3R4: { key: 'Z3R4-R01', x: 22.35, z: 2.0, len: 5.8, dep: 2.1, accessX: 22.35, accessZ: HWY_WALL_Z, kind: 'floor' },
  Z3R5: { key: 'Z3R5-R01', x: 34.0, z: 1.8, len: 7.5, dep: 1.2, accessX: 34.0, accessZ: HWY_WALL_Z, kind: 'floor' },
  CANT1: { key: 'CANT1', x: 46.61, z: 1.445, len: 5.55, dep: 1.15, accessX: 46.61, accessZ: CANT_ACCESS_Z, kind: 'cant' },
  CANT2: { key: 'CANT2', x: 54.27, z: 1.445, len: 5.55, dep: 1.15, accessX: 54.27, accessZ: CANT_ACCESS_Z, kind: 'cant' },
  CANT3: { key: 'CANT3', x: 61.40, z: 1.445, len: 5.55, dep: 1.15, accessX: 57.74, accessZ: CANT_ACCESS_Z, kind: 'cant' },
};

// Canonical Rev 01.17 row key from the Location ID (e.g. 'Z1R7-R02-L1' -> 'Z1R7', 'CANT2-L3' -> 'CANT2').
export function rowKeyOf(loc) {
  const lid = String(loc?.location_id || '');
  const m = lid.match(/^(Z\dR\d+|CANT\d+)/);
  if (m) return m[1];
  const rc = String(loc?.row_code || '');
  if (/^(Z\dR\d+|CANT\d+)$/.test(rc)) return rc;
  const rl = String(loc?.row_line || '');
  if (/^CANT/.test(rl)) return `CANT${Number(loc?.bay) || 1}`;
  return rl;
}

export function isCantRow(rowKey) {
  return /^CANT/.test(String(rowKey || ''));
}

export function isHwyFloorRow(rowLine) {
  return rowLine === 'Z3R4' || rowLine === 'Z3R5';
}

export function isZone2Row(rowLine) {
  return /^Z2R\d+$/.test(String(rowLine || ''));
}

export function normalizeSkusMap(rawSkus) {
  if (!rawSkus) return {};
  if (Array.isArray(rawSkus)) {
    const map = {};
    for (const s of rawSkus) {
      if (s && s.tag) map[s.tag] = s;
    }
    return map;
  }
  return rawSkus;
}

export function tierNum(loc) {
  if (!loc) return 1;
  if (typeof loc.tier === 'number' && Number.isFinite(loc.tier)) return loc.tier;
  const raw = String(loc.tier ?? loc.tier_level ?? '1');
  const m = raw.match(/(\d+)/);
  return m ? Number(m[1]) : 1;
}

export function isFloorDirectLevel(loc) {
  return /Floor/i.test(String(loc?.tier_level || '')) || String(loc?.rack_type || '').includes('Floor');
}

export function getBayPose(loc) {
  const row = rowKeyOf(loc);
  const bay = Number(loc.bay) || 1;
  const pad2 = (n) => String(n).padStart(2, '0');

  // North wall (Highway side): Z1R7 NW corner, Z3R4 / Z3R5 Highway floor, CANT1..CANT3 NE wall
  const nb = NORTH_BAYS[`${row}:${bay}`] || NORTH_BAYS[row];
  if (nb) {
    return {
      key: nb.key,
      x: nb.x,
      z: nb.z,
      len: nb.len,
      dep: nb.dep,
      axis: 'x',
      aisleKey: 'hwy',
      aisleX: nb.accessX,
      aisleZ: nb.accessZ,
      faceX: 0,
      faceZ: -1,
      kind: nb.kind,
      ...(nb.colorHex ? { colorHex: nb.colorHex } : {}),
    };
  }

  // South wall horizontal rows: approached from the South cross-aisle, vehicle faces South (+z)
  const sr = SOUTH_ROWS[row];
  if (sr) {
    const cx = +(sr.cx + (bay - 1.5) * sr.len).toFixed(3);
    return {
      key: `${row}-R${pad2(bay)}`,
      x: cx,
      z: SOUTH_ROW_Z,
      len: sr.len,
      dep: sr.dep,
      axis: 'x',
      aisleKey: sr.aisleKey,
      aisleX: cx,
      aisleZ: SOUTH_ACCESS_Z,
      faceX: 0,
      faceZ: 1,
      approach: 'south',
      kind: 'selective',
      colorHex: sr.colorHex,
    };
  }

  // Vertical rows along Aisles 1..6 (vehicle stops BAY_STANDOFF off the rack face, facing the rack)
  const vr = VERTICAL_ROWS[row] || VERTICAL_ROWS.Z3R2;
  const z = +(ROW_TOP_Z + (bay - 0.5) * vr.len).toFixed(3);
  const accessX = +(vr.x - vr.faceX * (vr.dep / 2 + BAY_STANDOFF)).toFixed(3);
  return {
    key: `${VERTICAL_ROWS[row] ? row : 'Z3R2'}-R${pad2(bay)}`,
    x: vr.x,
    z,
    len: vr.len,
    dep: vr.dep,
    axis: 'z',
    aisleKey: vr.aisleKey,
    aisleX: accessX,
    aisleZ: z,
    faceX: vr.faceX,
    faceZ: 0,
    kind: vr.kind,
    ...(vr.colorHex ? { colorHex: vr.colorHex } : {}),
  };
}

export function tierElevation(loc) {
  const t = tierNum(loc);
  if (isCantRow(rowKeyOf(loc))) {
    if (t === 3) return 2.48;
    if (t === 2) return 1.35;
    return 0.16;
  }
  if (String(loc.rack_type || '').includes('Floor')) return 0.04;
  if (t <= 1 && isFloorDirectLevel(loc)) return 0.04; // Z1R2 L1 floor-direct (no L1 beam)
  return t >= 2 ? 1.92 : 0.06;
}

export function buildObstacleBoxes(locations) {
  const boxes = [];
  const seenBays = new Set();
  for (const loc of locations || []) {
    const bkey = `${loc.row_line}::${loc.bay}`;
    if (seenBays.has(bkey)) continue;
    seenBays.add(bkey);
    const p = getBayPose(loc);
    const alongZ = p.axis === 'z';
    const hx = (alongZ ? p.dep : p.len) * 0.5;
    const hz = (alongZ ? p.len : p.dep) * 0.5;
    boxes.push({
      id: p.key,
      kind: 'rack',
      minX: p.x - hx,
      maxX: p.x + hx,
      minZ: p.z - hz,
      maxZ: p.z + hz,
    });
  }
  for (const c of COLUMNS_POS) {
    boxes.push({
      id: `col-${c.x}-${c.z}`,
      kind: 'column',
      minX: c.x - c.halfW,
      maxX: c.x + c.halfW,
      minZ: c.z - c.halfD,
      maxZ: c.z + c.halfD,
    });
  }
  // East Office Wing (column line F .. East wall)
  boxes.push({ id: 'office', kind: 'office', ...OFFICE_BOX });
  // Shutter Door Steel Posts (East wall)
  boxes.push({ id: 'shutter-post-n', kind: 'shutter', minX: EX(50.6), maxX: EX(51.0), minZ: 3.9, maxZ: 4.3 });
  boxes.push({ id: 'shutter-post-s', kind: 'shutter', minX: EX(50.6), maxX: EX(51.0), minZ: 9.1, maxZ: 9.5 });
  return boxes;
}

export function usesLongDolly(sku) {
  return Number(sku?.L_mm || 0) > 4500;
}

export function isWideCrosswise(spec) {
  return Boolean(spec && spec.carryAxis === 'x' && spec.L_mm >= 2500);
}

export function hwyWideZ(specOrSku) {
  const l = Number(specOrSku?.L_mm || 0);
  if (l >= 3500 && l <= 4500) return HWY_Z_MID;
  return HWY_Z_WIDE_3M;
}

export function getCargoCarrySpec(tag, sku, wt, type = 'jack', carryMode = null) {
  const L_mm = Number(sku?.L_mm || 1100);
  const W_mm = Number(sku?.W_mm || 1000);
  const weight = Number(wt || sku?.unit_wt_kg || 450);
  const scale = 0.84;
  const L_m = (L_mm / 1000) * scale;
  const W_m = (W_mm / 1000) * scale;
  // Option 1:
  // - Items <= 4.0m (1.1m-3.85m) are ALWAYS carried crosswise ('forks', axis 'x') in front of the mast/tiller.
  // - Items > 4.5m (5.8m-7.5m) travel along Highway on a low-profile wheeled steel dolly ('dolly', axis 'z'),
  //   then transfer onto Walkie Stacker forks crosswise ('forks', axis 'x') when placing/picking at Zone 3 bays.
  const mode = carryMode || (L_mm > 4500 ? 'dolly' : 'forks');
  const isDolly = mode === 'dolly';
  const halfX = isDolly ? Math.max(W_m / 2, 0.42) : L_m / 2;
  const halfZ = isDolly ? L_m / 2 : W_m / 2;
  const baseForkZ = type === 'stacker' ? 0.78 : 0.68;
  const offsetZ = isDolly ? 0.12 : baseForkZ + Math.max(0, halfZ - 0.45);
  return {
    tag,
    L_mm,
    W_mm,
    wt: weight,
    carryMode: mode,
    carryAxis: isDolly ? 'z' : 'x',
    halfX,
    halfZ,
    offsetZ,
  };
}

export function getVehicleWorldAABB(cx, cz, yaw, spec) {
  let uMinX = -0.40;
  let uMaxX = 0.40;
  let uMinZ = -0.78;
  let uMaxZ = 0.86;
  if (spec) {
    uMinX = Math.min(uMinX, -spec.halfX);
    uMaxX = Math.max(uMaxX, spec.halfX);
    uMinZ = Math.min(uMinZ, spec.offsetZ - spec.halfZ);
    uMaxZ = Math.max(uMaxZ, spec.offsetZ + spec.halfZ);
  }
  const c = Math.cos(yaw || 0);
  const s = Math.sin(yaw || 0);
  const corners = [
    [uMinX, uMinZ],
    [uMaxX, uMinZ],
    [uMaxX, uMaxZ],
    [uMinX, uMaxZ],
  ];
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [lx, lz] of corners) {
    const wx = cx + lx * c + lz * s;
    const wz = cz - lx * s + lz * c;
    if (wx < minX) minX = wx;
    if (wx > maxX) maxX = wx;
    if (wz < minZ) minZ = wz;
    if (wz > maxZ) maxZ = wz;
  }
  return { minX, maxX, minZ, maxZ, uMinZ, uMaxZ };
}

export function inferCorridor(x, z) {
  if (z >= 10.2) {
    let best = 'aisle1';
    let bestDist = Infinity;
    for (const [k, ax] of Object.entries(AISLE_X)) {
      const d = Math.abs(x - ax);
      if (d < bestDist) {
        bestDist = d;
        best = k;
      }
    }
    return best;
  }
  return 'hwy';
}

// Strict orthogonal corridor router with Highway Centerline wide-corridor & Zone 3 bay staging
export function buildCorridorPath(fromX, fromZ, toX, toZ, targetAisle, targetLockKey = null, carryingSpec = null, targetSku = null) {
  const pts = [];
  const pushUnique = (nx, nz, aisleTag, lockKey = null) => {
    const prev = pts[pts.length - 1];
    if (prev && Math.hypot(prev.x - nx, prev.z - nz) < 0.08) {
      prev.aisle = aisleTag;
      if (lockKey) prev.lockKey = lockKey;
      return;
    }
    if (!prev && Math.hypot(fromX - nx, fromZ - nz) < 0.08) return;
    pts.push({ x: nx, z: nz, aisle: aisleTag, lockKey });
  };

  const curAisle = inferCorridor(fromX, fromZ);
  const dstAisle = targetAisle || inferCorridor(toX, toZ);
  const isCurVertical = curAisle !== 'hwy' && Boolean(AISLE_X[curAisle]);
  const crosswiseCarried = Boolean(carryingSpec && carryingSpec.carryAxis === 'x' && carryingSpec.L_mm > 1500);
  const wideCross = isWideCrosswise(carryingSpec);

  const isDstVertical = dstAisle !== 'hwy' && dstAisle !== 'park' && dstAisle !== 'hwy_wall' && Boolean(AISLE_X[dstAisle]);
  // Crosswise 2.2m-3.85m loads track straight down AISLE_X (no -1.30 lateral jog near Parking Stalls)
  const enterX = isDstVertical ? (crosswiseCarried ? AISLE_X[dstAisle] : AISLE_X[dstAisle] - 1.30) : toX;
  const exitX = curAisle !== 'hwy' ? AISLE_X[curAisle] : fromX;

  const goingEast = enterX > exitX + 0.15;
  const is2m = Boolean(carryingSpec && carryingSpec.carryAxis === 'x' && carryingSpec.L_mm >= 1600 && carryingSpec.L_mm < 2500);
  const is2mWest = is2m && !goingEast;
  const is2mEast = is2m && goingEast;
  // When already in the South Highway apron (z>=7.2) heading strictly into a parking stall, stay on 7.95 instead of crossing 6.70.
  // Westbound 2.2m crosswise loads use z=5.75 to clear 7.65; Eastbound 2.2m use z=7.65 to clear 9.68 parked stalls AND 5.75.
  const hwyLaneZ = wideCross
    ? hwyWideZ(carryingSpec)
    : ((curAisle === 'hwy' && fromZ >= 7.2 && dstAisle === 'park' && (goingEast || Math.abs(toX - fromX) < 3.0)) ? HWY_Z_OUT : (goingEast ? (is2mEast ? 7.65 : HWY_Z_OUT) : (is2mWest ? 5.75 : HWY_Z_IN)));

  // Rev 01.17 bay standoff: vehicles work a bay BAY_STANDOFF off the rack face (not on the 6.6 m aisle centerline),
  // so leave the bay orthogonally back to AISLE_X first (South-wall bays: North to the cross-aisle, then lateral).
  const pushAisleCenterFromBay = () => {
    if (!isCurVertical) return;
    const ax = AISLE_X[curAisle];
    if (fromZ >= SOUTH_ACCESS_Z - 0.3) {
      pushUnique(fromX, SOUTH_XAISLE_Z, curAisle);
      pushUnique(ax, SOUTH_XAISLE_Z, curAisle);
    } else if (Math.abs(fromX - ax) > 0.1) {
      pushUnique(ax, fromZ, curAisle);
    }
  };
  // ...and approach a bay along AISLE_X, then step orthogonally toward the rack face (already facing it on arrival,
  // so no fork-load rotation happens next to the rack). South-wall bays: lateral on the cross-aisle, then South.
  const pushBayApproach = (lockKey) => {
    const ax = AISLE_X[dstAisle];
    if (toZ >= SOUTH_ACCESS_Z - 0.3) {
      pushUnique(ax, SOUTH_XAISLE_Z, dstAisle, lockKey);
      if (Math.abs(toX - ax) > 0.1) pushUnique(toX, SOUTH_XAISLE_Z, dstAisle, lockKey);
      pushUnique(toX, toZ, dstAisle, lockKey);
    } else {
      pushUnique(ax, toZ, dstAisle, lockKey);
      if (Math.abs(toX - ax) > 0.1) pushUnique(toX, toZ, dstAisle, lockKey);
    }
  };

  // Case 1: Both endpoints inside the SAME vertical working aisle (centerline AISLE_X!)
  if (isCurVertical && curAisle === dstAisle && toZ >= 10.2) {
    pushAisleCenterFromBay();
    pushBayApproach(null);
    return pts;
  }

  // Step 1: Exit vertical aisle straight down centerline AISLE_X -> Highway lane (zero diagonal sweeps!)
  if (curAisle !== 'hwy') {
    pushAisleCenterFromBay();
    pushUnique(exitX, wideCross ? 9.4 : 8.6, curAisle);
    pushUnique(exitX, hwyLaneZ, 'hwy');
  } else if (fromZ <= HWY_WALL_Z + 0.35 && dstAisle !== 'hwy_wall') {
    // Exit North-wall bay straight down from current bay X to Highway lane (0 horizontal interference with aisles)
    pushUnique(fromX, hwyLaneZ, 'hwy');
  } else if (Math.abs(fromZ - hwyLaneZ) > 0.15 && Math.abs(enterX - fromX) > 0.25) {
    pushUnique(fromX, hwyLaneZ, 'hwy');
  }

  // Step 2: Travel horizontally along Highway (7.95 Eastbound, 5.45 Westbound, or 6.70 Centerline Wide-Corridor)
  const curLast = pts.length ? pts[pts.length - 1] : { x: fromX, z: fromZ };
  const dstHwyX = enterX;
  if (Math.abs(dstHwyX - curLast.x) > 0.15) {
    pushUnique(dstHwyX, hwyLaneZ, 'hwy');
  }

  // Step 3: Turn cleanly off Highway into target destination
  if (isDstVertical) {
    if (crosswiseCarried) {
      // Crosswise 2.2m-3.85m enters directly along AISLE_X centerline
      pushUnique(AISLE_X[dstAisle], 9.95, dstAisle, dstAisle);
      pushBayApproach(dstAisle);
    } else {
      // Wait cleanly off-Highway at (AISLE_X - 1.30, 9.95) clear of exiting traffic, then step orthogonally onto AISLE_X.
      pushUnique(AISLE_X[dstAisle] - 1.30, 9.95, dstAisle, dstAisle);
      pushUnique(AISLE_X[dstAisle], 9.95, dstAisle, dstAisle);
      pushBayApproach(dstAisle);
    }
  } else if (dstAisle === 'hwy' && toZ <= HWY_WALL_Z + 0.35 && targetLockKey) {
    // Align straight in front of North-wall bay on Highway approach lane (wide corridor or 5.45)
    const isWideRef = wideCross || (!carryingSpec && targetSku && targetSku.L_mm >= 2500 && targetSku.L_mm <= 4500);
    const stageZ = isWideRef ? hwyWideZ(carryingSpec || targetSku) : HWY_Z_IN;
    pushUnique(toX, stageZ, 'hwy_wall', targetLockKey);
    pushUnique(toX, toZ, 'hwy_wall', targetLockKey);
  } else {
    pushUnique(toX, toZ, 'hwy');
  }

  return pts;
}

export function slotWorldPos(pose, loc, slotIndex, slotMode, sku) {
  const y = tierElevation(loc);
  const isSingle = slotMode !== '2x1' && slotMode !== 'CANT' && slotMode !== '1+SP';
  // On 6.1m Cantilever bays with 2 shared SKUs (e.g. U90 + U91 or U12 + U13),
  // place both full-length 6.1m bundles parallel along X, separated front/back in Z on the arms!
  if (pose.kind === 'cant' && sku && (sku.L_mm || 0) >= 4000) {
    const zShift = slotIndex === 0 ? -0.18 : 0.22;
    return { x: pose.x, y, z: pose.z + zShift };
  }
  const offsetSign = slotIndex === 0 ? -1 : 1;
  const shift = isSingle ? 0 : offsetSign * (pose.len * 0.24);
  if (pose.axis === 'z') {
    return { x: pose.x, y, z: pose.z + shift };
  }
  return { x: pose.x + shift, y, z: pose.z };
}

export function aabbOverlap(a, b, pad = 0) {
    return a.maxX + pad > b.minX && a.minX - pad < b.maxX && a.maxZ + pad > b.minZ && a.minZ - pad < b.maxZ;
  }

export function getMoveYaw(v, dx, dz, wp) {
    // Keep 5.8m-7.5m Highway dolly loads strictly East-West parallel during 4.10 <-> 5.45 <-> 7.95 shifts
    if (v.carryingSpec && v.carryingSpec.carryMode === 'dolly' && v.z <= HWY_Z_OUT + 0.5 && wp && wp.z <= HWY_Z_OUT + 0.5) {
      if (dx < -0.1) return -Math.PI / 2;
      if (dx > 0.1) return Math.PI / 2;
      return v.yaw >= 0 ? Math.PI / 2 : -Math.PI / 2;
    }
    return Math.atan2(dx, dz);
  }
