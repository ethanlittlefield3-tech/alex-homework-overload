// ---------- ALEX's house: built from code, the same on every machine ----------
// Units: 1 = 10 cm. A toy stands 0.9 tall, ALEX 19. The house is 14 m x 10 m with a basement, two floors, an attic and a yard.
// The floors between storeys are built on a 2-unit grid so tunnels (toys only) can run inside them.
import * as THREE from 'three';
import { TEST } from './kit/config.js';
import { libMaterial, lib } from './kit/assets.js';
import { mergeStatic } from './kit/quality.js';

// heights
export const Y = {
  BF: -26,              // basement floor
  GS: [-3.6, 0],        // the floor between basement and ground floor (tunnels inside)
  GF: 0,                // ground floor
  US: [25, 28.6],       // the floor between ground and upstairs (tunnels inside)
  UF: 28.6,             // upstairs floor
  AS: [53.6, 55],       // attic floor
  AF: 55,               // attic floor top
  ROOF: 66,
};
const X0 = -70, X1 = 70, Z0 = -50, Z1 = 50; // outside of the house walls
const CELL = 2;

// every room, for the HUD's "where am I" and for spawning: [name, floor, x0, x1, z0, z1, y0, y1]
export const ROOMS = [
  ['The hideout', 'Basement', -68, -44, 24, 48, Y.BF, Y.GS[0]],
  ['Basement', 'Basement', -68, 68, -48, 48, Y.BF, Y.GS[0]],
  ['Living room', 'Ground floor', -68, -14, -48, 10, 0, 25],
  ['Dining room', 'Ground floor', -68, -14, 11.5, 48, 0, 25],
  ['Hall', 'Ground floor', -12.5, 12.5, -48, 48, 0, 25],
  ['Kitchen', 'Ground floor', 14, 68, 1.5, 48, 0, 25],
  ['Laundry', 'Ground floor', 14, 42, -48, 0, 0, 25],
  ['Mudroom', 'Ground floor', 43.5, 68, -48, 0, 0, 25],
  ['Garage', 'Ground floor', 70, 122, -50, 12, -1, 26],
  ["ALEX's room", 'Upstairs', -68, -14, -48, 5, Y.UF, Y.AS[0]],
  ['Bathroom', 'Upstairs', -68, -14, 6.5, 48, Y.UF, Y.AS[0]],
  ['Upstairs hall', 'Upstairs', -12.5, 12.5, -48, 48, Y.UF, Y.AS[0]],
  ["Parents' room", 'Upstairs', 14, 68, -48, 5, Y.UF, Y.AS[0]],
  ['Playroom', 'Upstairs', 14, 68, 6.5, 48, Y.UF, Y.AS[0]],
  ['Attic', 'Attic', -20, 20, -6, 32, Y.AF, Y.ROOF],
  ['In the walls', 'Tunnels', X0, X1, Z0, Z1, Y.GS[0], Y.GS[1]],
  ['In the walls', 'Tunnels', X0, X1, Z0, Z1, Y.US[0], Y.US[1]],
  ['Backyard', 'Outside', -90, 130, 50, 150, -2, 80],
  ['Front yard', 'Outside', -90, 130, -95, -50, -2, 80],
];
export function roomAt(x, y, z) {
  for (const r of ROOMS) if (x >= r[2] && x <= r[3] && z >= r[4] && z <= r[5] && y >= r[6] - 1 && y <= r[7]) return r;
  return null;
}

// where things are: the landing spot in the yard, the hideout's build pad, spawn points
export const SPOTS = {
  chest: { x: -55, z: -41, y: Y.UF + 0.6 },   // the toy chest in ALEX's room
  desk: { x: -40, z: -42, y: Y.UF },          // ALEX's homework desk
  pad: { x: -56, z: 34, y: Y.BF },            // the hideout's build pad
  landing: { x: 40, z: 118, y: 0 },           // the landing spot in the yard
};

export function buildHouse({ scene, physics, renderer }) {
  const H = { nets: [], soft: [], lights: [], props: [], ready: null };
  const grp = new THREE.Group(); grp.name = 'house';

  // ---------- materials ----------
  const flat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, ...o });
  const tex = (name, color, o) => TEST ? flat(color ?? 0x888888) : libMaterial(name, { color, ...o });
  const M = {
    stucco: tex('white_stucco', 0xd9d4ca), roof: flat(0x2b2f36), oak: tex('oak_veneer_01', 0xc9a27a), carpet: tex('dirty_carpet', 0x7f93b8),
    tile: tex('interior_tiles', 0xe8e4dc), wallTile: tex('rounded_square_tiled_wall', 0xdfe7ea), lino: tex('linoleum_brown', 0xb59b7a),
    concrete: tex('herringbone_concrete_tile_03', 0x8d8a84), brick: tex('red_brick', 0xa86450), asphalt: tex('asphalt_02', 0x55575a),
    grass: tex('grass_ground', 0x5f7a45), tatami: tex('tatami_mat', 0xc8b98a),
    ceiling: flat(0xe9e6df), wood: flat(0x6b4a33), dark: flat(0x2a211b), rail: flat(0xf1eee6), door: flat(0x8a5a3c), metal: flat(0x9aa3ab, { roughness: 0.5, metalness: 0.4 }),
    // wall paint per room, so every room reads at a glance in the dark
    pLiving: flat(0xc9b08a), pDining: flat(0x9fb59a), pHall: flat(0xd8cdb8), pKitchen: flat(0xe4d58f), pLaundry: flat(0xa9c3cf), pGarage: flat(0x9b958c),
    pAlex: flat(0x6f8fc4), pBath: flat(0xcfe3e6), pParents: flat(0xc49aa8), pPlay: flat(0xe3a35f), pAttic: flat(0x7a6650), pHub: flat(0x8d6b48),
    glass: new THREE.MeshStandardMaterial({ color: 0x9fc6ff, transparent: true, opacity: 0.18, roughness: 0.05, metalness: 0.1, depthWrite: false }),
    blueprint: new THREE.MeshBasicMaterial({ color: 0x3fd0ff, transparent: true, opacity: 0.35, wireframe: true }),
    glow: new THREE.MeshBasicMaterial({ color: 0xffd27a }), fabric: flat(0x8c3b3b), cloth: flat(0x3b5a8c),
  };
  H.mats = M;

  // a box with its texture tiled by size (1 repeat = 20 units), so long walls don't stretch
  const TILE = 20;
  function boxGeo(w, h, d) {
    const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv; const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const k = f * 4 + i; uv.setXY(k, uv.getX(k) * dims[f][0] / TILE, uv.getY(k) * dims[f][1] / TILE); }
    return g;
  }
  // a climbing net: toys climb the outside faces of this box ('shell'), or anywhere inside it ('volume': shafts, ladders)
  const net = (x0, x1, y0, y1, z0, z1, kind = 'shell') => ({ min: { x: x0, y: y0, z: z0 }, max: { x: x1, y: y1, z: z1 }, kind });
  // box(x0, x1, y0, y1, z0, z1, material, opts): the house is laid out by its corners
  function box(x0, x1, y0, y1, z0, z1, mat, { collide = true, climb = false, cast = true, add = grp } = {}) {
    const w = x1 - x0, h = y1 - y0, d = z1 - z0; if (w <= 0.001 || h <= 0.001 || d <= 0.001) return null;
    const m = new THREE.Mesh(boxGeo(w, h, d), mat); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); m.castShadow = cast; m.receiveShadow = true; add.add(m);
    if (collide) physics.staticBox({ size: [w, h, d], pos: m.position.toArray() });
    if (climb) H.nets.push(net(x0, x1, y0, y1, z0, z1));
    return m;
  }
  // a rectangle (a along the wall, b up) minus openings, as rectangles
  function cut(a0, a1, b0, b1, holes) {
    const xs = [...new Set([a0, a1, ...holes.flatMap(h => [h[0], h[1]]).filter(v => v > a0 && v < a1)])].sort((p, q) => p - q), out = [];
    for (let i = 0; i < xs.length - 1; i++) {
      const s0 = xs[i], s1 = xs[i + 1], mid = (s0 + s1) / 2; let ys = [[b0, b1]];
      for (const h of holes) if (mid > h[0] && mid < h[1]) ys = ys.flatMap(([y0, y1]) => [[y0, Math.min(y1, h[2])], [Math.max(y0, h[3]), y1]]).filter(([y0, y1]) => y1 - y0 > 0.01);
      for (const [y0, y1] of ys) out.push([s0, s1, y0, y1]);
    }
    return out;
  }
  // a wall running along x at depth z0..z1, with openings [[x0, x1, y0, y1], ...]
  const wallX = (z0, z1, x0, x1, y0, y1, mat, holes = [], o) => cut(x0, x1, y0, y1, holes).forEach(([a, b, c, d]) => box(a, b, c, d, z0, z1, mat, o));
  // a wall running along z at x0..x1
  const wallZ = (x0, x1, z0, z1, y0, y1, mat, holes = [], o) => cut(z0, z1, y0, y1, holes).forEach(([a, b, c, d]) => box(x0, x1, c, d, a, b, mat, o));
  // a wall that is one paint on one side and another on the other: two layers
  const wallX2 = (z, x0, x1, y0, y1, matN, matS, holes) => { wallX(z - 0.75, z, x0, x1, y0, y1, matS, holes); wallX(z, z + 0.75, x0, x1, y0, y1, matN, holes); };
  const wallZ2 = (x, z0, z1, y0, y1, matW, matE, holes) => { wallZ(x - 0.75, x, z0, z1, y0, y1, matW, holes); wallZ(x, x + 0.75, z0, z1, y0, y1, matE, holes); };
  const door = (a0, a1, y = 0, h = 21) => [a0, a1, y, y + h];
  const win = (a0, a1, y0, y1) => [a0, a1, y0, y1];

  // ---------- the floors between storeys: a grid of cells, each solid, hole or tunnel ----------
  // 'S' solid, 'H' hole (stairs, shafts), 'T' tunnel inside, 'U' tunnel open up (a vent into the room above), 'D' open down
  function slab(y0, y1, cellsFn, topMat, botMat) {
    const nx = (X1 - X0) / CELL, nz = (Z1 - Z0) / CELL, kind = [], top = [];
    for (let i = 0; i < nx; i++) { kind[i] = []; top[i] = []; for (let k = 0; k < nz; k++) { const x = X0 + i * CELL + 1, z = Z0 + k * CELL + 1; const c = cellsFn(x, z); kind[i][k] = c.k; top[i][k] = c.m || topMat; } }
    const layer = (pred, matOf, ya, yb) => {
      const used = Array.from({ length: nx }, () => new Array(nz).fill(false));
      for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
        if (used[i][k] || !pred(kind[i][k])) continue; const mat = matOf(i, k); let w = 1, d = 1;
        while (i + w < nx && !used[i + w][k] && pred(kind[i + w][k]) && matOf(i + w, k) === mat) w++;
        grow: while (k + d < nz) { for (let a = i; a < i + w; a++) if (used[a][k + d] || !pred(kind[a][k + d]) || matOf(a, k + d) !== mat) break grow; d++; }
        for (let a = i; a < i + w; a++) for (let b = k; b < k + d; b++) used[a][b] = true;
        box(X0 + i * CELL, X0 + (i + w) * CELL, ya, yb, Z0 + k * CELL, Z0 + (k + d) * CELL, mat);
      }
    };
    const P = 0.6;
    layer(c => c === 'S' || c === 'T' || c === 'D', (i, k) => top[i][k], y1 - P, y1);           // the floor you walk on
    layer(c => c === 'S', () => M.wood, y0 + P, y1 - 0.05);                                    // the solid middle (tunnel walls), up under the floor so nothing sinks into a thin layer
    layer(c => c === 'S' || c === 'T' || c === 'U', () => botMat, y0, y0 + P / 2);             // the ceiling below
    layer(c => c === 'S' || c === 'T' || c === 'U', () => M.wood, y0 + P / 2, y0 + P);         // the tunnel floor
    return { kind, at: (x, z) => kind[Math.floor((x - X0) / CELL)]?.[Math.floor((z - Z0) / CELL)] };
  }
  const inR = (x, z, x0, x1, z0, z1) => x > x0 && x < x1 && z > z0 && z < z1;

  // tunnels inside the ground-floor slab: from the hideout's shaft along the back, with vents into rooms
  const gTunnel = (x, z) =>
    inR(x, z, -64, 34, 44, 46) || inR(x, z, -30, -28, -40, 46) || inR(x, z, 20, 22, -40, 46);
  const gVent = (x, z) => inR(x, z, -40, -38, 44, 46) || inR(x, z, 30, 32, 44, 46) || inR(x, z, -30, -28, -40, -38) || inR(x, z, 20, 22, -40, -38) || inR(x, z, 0, 2, 44, 46);
  const uTunnel = (x, z) => inR(x, z, -64, 34, 44, 46) || inR(x, z, -30, -28, -40, 46) || inR(x, z, 20, 22, -40, 46);
  const uVent = (x, z) => inR(x, z, -30, -28, -40, -38) || inR(x, z, 20, 22, -40, -38) || inR(x, z, 30, 32, 44, 46) || inR(x, z, 0, 2, 44, 46);
  const shaft = (x, z) => inR(x, z, -68, -64, 44, 48);   // the old dumbwaiter: hideout to bathroom
  const chute = (x, z) => inR(x, z, 8, 12, -48, -44);    // the laundry chute: upstairs hall to basement
  const floorMatG = (x, z) => x < -14 ? M.oak : x < 14 ? M.oak : z > 0 ? M.tile : x < 42 ? M.lino : M.tile;
  const floorMatU = (x, z) => x < -14 ? (z < 5 ? M.carpet : M.tile) : x < 14 ? M.oak : z < 5 ? M.oak : M.tatami;
  const gSlab = slab(Y.GS[0], Y.GS[1], (x, z) => {
    if (shaft(x, z) || chute(x, z) || inR(x, z, -12, -4, -18, 22)) return { k: 'H' };
    if (gVent(x, z)) return { k: 'U' }; if (gTunnel(x, z)) return { k: 'T' };
    return { k: 'S', m: floorMatG(x, z) };
  }, M.oak, M.ceiling);
  const uSlab = slab(Y.US[0], Y.US[1], (x, z) => {
    if (shaft(x, z) || chute(x, z) || inR(x, z, 4, 14, -14, 28)) return { k: 'H' };
    if (uVent(x, z)) return { k: 'U' }; if (uTunnel(x, z)) return { k: 'T' };
    return { k: 'S', m: floorMatU(x, z) };
  }, M.oak, M.ceiling);
  slab(Y.AS[0], Y.AS[1], (x, z) => inR(x, z, -12, -8, 14, 20) ? { k: 'H' } : { k: 'S', m: inR(x, z, -20, 20, -6, 32) ? M.wood : M.ceiling }, M.wood, M.ceiling);
  H.gSlab = gSlab; H.uSlab = uSlab;
  // a step under every vent, so a toy can jump out of the tunnel into the room above
  for (const [sl, ys] of [[gSlab, Y.GS], [uSlab, Y.US]]) for (let x = X0 + 1; x < X1; x += CELL) for (let z = Z0 + 1; z < Z1; z += CELL)
    if (sl.at(x, z) === 'U') { box(x - 1, x + 1, ys[0] + 0.6, ys[1] - 2.0, z - 1, z + 1, M.wood); box(x - 1.2, x + 1.2, ys[1], ys[1] + 0.12, z - 1.2, z - 1, M.metal, { collide: false }); box(x - 1.2, x + 1.2, ys[1], ys[1] + 0.12, z + 1, z + 1.2, M.metal, { collide: false }); }
  // ends of the tunnels: plug the open ends so nobody walks out of the house inside a floor
  // (every tunnel ends at a shaft, a vent or a solid cell, so nothing else is needed)

  // ---------- basement ----------
  box(X0, X1, Y.BF - 2, Y.BF, Z0, Z1, M.concrete);
  wallX(Z0, Z0 + 2, X0, X1, Y.BF, Y.GS[0], M.brick); wallX(Z1 - 2, Z1, X0, X1, Y.BF, Y.GS[0], M.brick);
  wallZ(X0, X0 + 2, Z0 + 2, Z1 - 2, Y.BF, Y.GS[0], M.brick); wallZ(X1 - 2, X1, Z0 + 2, Z1 - 2, Y.BF, Y.GS[0], M.brick);
  // the hideout: walled off in the corner, with holes only toys fit through
  wallZ2(-43.25, 24, 48, Y.BF, Y.GS[0], M.pHub, M.brick, [door(34, 36.4, Y.BF, 2.4)]);
  wallX2(23.25, -68, -42.5, Y.BF, Y.GS[0], M.pHub, M.brick, [door(-60, -57.6, Y.BF, 2.4)]);
  box(-60.4, -57.2, Y.BF + 2.4, Y.BF + 2.8, 22.4, 24.2, M.wood, { collide: false }); box(-43.6, -42.4, Y.BF + 2.4, Y.BF + 2.8, 33.6, 36.8, M.wood, { collide: false });
  // the dumbwaiter shaft: from the hideout floor to the upstairs ceiling, climbable inside, with a toy-size door on each floor
  const shaftWalls = (y0, y1, doorY) => { wallZ(-64, -63.2, 43.2, 48, y0, y1, M.wood, doorY != null ? [door(45, 47.2, doorY, 2.4)] : []); wallX(43.2, 44, -68, -63.2, y0, y1, M.wood); };
  shaftWalls(Y.BF, Y.GS[0], Y.BF); shaftWalls(Y.GF, Y.US[0], Y.GF); shaftWalls(Y.UF, Y.AS[0], Y.UF);
  H.nets.push(net(-68, -64, Y.BF, Y.AS[0], 44, 48, 'volume'));
  // the laundry chute: closed on the ground floor, a flap upstairs, open at the bottom over a soft pile of laundry
  const chuteWalls = (y0, y1, holes = []) => { wallZ(7.2, 8, -48, -43.2, y0, y1, M.wood); wallZ(12, 12.5, -48, -43.2, y0, y1, M.wood); wallX(-44, -43.2, 7.2, 12.5, y0, y1, M.wood, holes); };
  chuteWalls(Y.GF, Y.US[0]); chuteWalls(Y.UF, Y.AS[0], [door(9, 11.2, Y.UF + 1.2, 2.6)]); chuteWalls(-14, Y.GS[0]);
  box(5, 15, Y.BF, Y.BF + 2.2, -48, -40, M.cloth); H.soft.push(new THREE.Box3(new THREE.Vector3(5, Y.BF, -48), new THREE.Vector3(15, Y.BF + 4, -40)));
  // basement stairs: down from the hall
  // (along the hall's west wall, clear of every doorway; 7.4 wide so ALEX fits, and the hall beside it stays 8 wide)
  for (let i = 0; i < 15; i++) { const top = -(i + 1) * (26 / 16); box(-12, -4.6, Y.BF, top, 22 - (i + 1) * 2.6, 22 - i * 2.6, M.wood); }
  box(-4.6, -4, 0, 9, -18, 22, M.rail); box(-12, -4, 0, 9, -18.6, -18, M.rail);
  // the build pad in the hideout, and a blueprint of the chopper the toys will build
  box(SPOTS.pad.x - 7, SPOTS.pad.x + 7, Y.BF, Y.BF + 0.15, SPOTS.pad.z - 7, SPOTS.pad.z + 7, flat(0x3a4a5a), { collide: false });
  H.blueprint = chopperGhost(M.blueprint); H.blueprint.position.set(SPOTS.pad.x, Y.BF + 0.2, SPOTS.pad.z); scene.add(H.blueprint);

  // ---------- ground floor ----------
  const G0 = Y.GF, G1 = Y.US[0], U0lit = Y.UF;
  // outside walls (stucco outside, room paint inside)
  wallX(Z0, Z0 + 0.6, X0, X1, G0, G1, M.stucco, [door(-5, 5), win(-55, -25, 8, 20), win(25, 38, 8, 20), win(50, 60, 8, 20)]);
  wallX(Z1 - 0.6, Z1, X0, X1, G0, G1, M.stucco, [door(40, 50), win(20, 35, 9, 19), win(-55, -30, 8, 20)]);
  wallZ(X0, X0 + 0.6, Z0, Z1, G0, G1, M.stucco, [win(20, 40, 8, 20), win(-35, -15, 8, 20)]);
  wallZ(X1 - 0.6, X1, Z0, Z1, G0, G1, M.stucco, [door(-40, -30)]);
  wallX(Z0 + 0.6, Z0 + 2, X0, -14, G0, G1, M.pLiving, [win(-55, -25, 8, 20)]); wallX(Z0 + 0.6, Z0 + 2, -14, 14, G0, G1, M.pHall, [door(-5, 5)]); wallX(Z0 + 0.6, Z0 + 2, 14, 42, G0, G1, M.pLaundry, [win(25, 38, 8, 20)]); wallX(Z0 + 0.6, Z0 + 2, 42, X1, G0, G1, M.pLaundry, [win(50, 60, 8, 20)]);
  wallX(Z1 - 2, Z1 - 0.6, X0, -14, G0, G1, M.pDining, [win(-55, -30, 8, 20)]); wallX(Z1 - 2, Z1 - 0.6, -14, 14, G0, G1, M.pHall); wallX(Z1 - 2, Z1 - 0.6, 14, X1, G0, G1, M.pKitchen, [door(40, 50), win(20, 35, 9, 19)]);
  wallZ(X0 + 0.6, X0 + 2, Z0 + 2, 10, G0, G1, M.pLiving, [win(-35, -15, 8, 20)]); wallZ(X0 + 0.6, X0 + 2, 10, Z1 - 2, G0, G1, M.pDining, [win(20, 40, 8, 20)]);
  wallZ(X1 - 2, X1 - 0.6, Z0 + 2, 0, G0, G1, M.pLaundry, [door(-40, -30)]); wallZ(X1 - 2, X1 - 0.6, 0, Z1 - 2, G0, G1, M.pKitchen);
  // inside walls, with doorways and mouse holes
  wallZ2(-13.25, -48, 10, G0, G1, M.pLiving, M.pHall, [door(-32, -22), door(-41, -39, G0, 2.2)]);
  wallZ2(-13.25, 11.5, 48, G0, G1, M.pDining, M.pHall, [door(26, 36)]);
  wallX2(10.75, -68, -14, G0, G1, M.pDining, M.pLiving, [door(-45, -35)]);
  wallZ2(13.25, 1.5, 48, G0, G1, M.pHall, M.pKitchen, [door(32, 44)]);
  wallZ2(13.25, -48, 1.5, G0, G1, M.pHall, M.pLaundry, [door(-32, -20)]);
  wallX2(0.75, 14, 68, G0, G1, M.pKitchen, M.pLaundry, [door(29, 31.2, G0, 2.2)]);
  wallZ2(42.75, -48, 0, G0, G1, M.pLaundry, M.pLaundry, [door(-25, -15)]);
  // glass in the windows (solid: you can't climb out of a window)
  for (const [x0, x1, z0, z1, y0, y1] of [[-55, -25, -49.8, -49.6, 8, 20], [25, 38, -49.8, -49.6, 8, 20], [50, 60, -49.8, -49.6, 8, 20], [20, 35, 49.6, 49.8, 9, 19], [-55, -30, 49.6, 49.8, 8, 20]]) box(x0, x1, y0, y1, z0, z1, M.glass, { cast: false });
  for (const [z0, z1, y0, y1] of [[20, 40, 8, 20], [-35, -15, 8, 20]]) box(-69.8, -69.6, y0, y1, z0, z1, M.glass, { cast: false });
  // the front door (shut) and the back door with its cat flap
  box(-5, 5, 0, 21, -49.4, -48.8, M.door);
  box(40, 50, 3.6, 21, 49.2, 49.8, M.door); box(40, 43.8, 0, 3.6, 49.2, 49.8, M.door); box(46.2, 50, 0, 3.6, 49.2, 49.8, M.door);
  box(43.8, 46.2, 3.4, 3.6, 49.0, 50.0, M.metal, { collide: false }); H.catFlap = { x: 45, z: 49.5 };
  // up the stairs
  // (along the hall's east wall from z -14 up to z 27.6, clear of every doorway)
  for (let i = 0; i < 16; i++) { const top = (i + 1) * (Y.UF / 16); box(5, 12.5, 0, top, -14 + i * 2.625, -14 + (i + 1) * 2.625, M.oak); }
  box(4.3, 5, 0, U0lit, -14, 28, M.rail); // the banister wall
  // the shaft and chute pass through the ground floor as boxed-in corners (built above)

  // ---------- upstairs ----------
  const U0 = Y.UF, U1 = Y.AS[0];
  wallX(Z0, Z0 + 0.6, X0, X1, U0, U1, M.stucco, [win(-50, -30, U0 + 7, U0 + 19), win(30, 50, U0 + 7, U0 + 19)]);
  wallX(Z1 - 0.6, Z1, X0, X1, U0, U1, M.stucco, [win(30, 45, U0 + 7, U0 + 19)]);
  wallZ(X0, X0 + 0.6, Z0, Z1, U0, U1, M.stucco); wallZ(X1 - 0.6, X1, Z0, Z1, U0, U1, M.stucco);
  wallX(Z0 + 0.6, Z0 + 2, X0, -14, U0, U1, M.pAlex, [win(-50, -30, U0 + 7, U0 + 19)]); wallX(Z0 + 0.6, Z0 + 2, -14, 14, U0, U1, M.pHall); wallX(Z0 + 0.6, Z0 + 2, 14, X1, U0, U1, M.pParents, [win(30, 50, U0 + 7, U0 + 19)]);
  wallX(Z1 - 2, Z1 - 0.6, X0, -14, U0, U1, M.pBath); wallX(Z1 - 2, Z1 - 0.6, -14, 14, U0, U1, M.pHall); wallX(Z1 - 2, Z1 - 0.6, 14, X1, U0, U1, M.pPlay, [win(30, 45, U0 + 7, U0 + 19)]);
  wallZ(X0 + 0.6, X0 + 2, Z0 + 2, 5, U0, U1, M.pAlex); wallZ(X0 + 0.6, X0 + 2, 5, Z1 - 2, U0, U1, M.pBath);
  wallZ(X1 - 2, X1 - 0.6, Z0 + 2, 5, U0, U1, M.pParents); wallZ(X1 - 2, X1 - 0.6, 5, Z1 - 2, U0, U1, M.pPlay);
  wallZ2(-13.25, -48, 5.75, U0, U1, M.pAlex, M.pHall, [door(-22, -10, U0)]);
  wallZ2(-13.25, 5.75, 48, U0, U1, M.pBath, M.pHall, [door(30, 42, U0)]);
  wallX2(5.75, -68, -14, U0, U1, M.pBath, M.pAlex);
  wallZ2(13.25, -48, 5.75, U0, U1, M.pHall, M.pParents, [door(-30, -18, U0)]);
  wallZ2(13.25, 5.75, 48, U0, U1, M.pHall, M.pPlay, [door(30, 42, U0)]);
  wallX2(5.75, 14, 68, U0, U1, M.pPlay, M.pParents);
  for (const [x0, x1, z0, z1] of [[-50, -30, -49.8, -49.6], [30, 50, -49.8, -49.6], [30, 45, 49.6, 49.8]]) box(x0, x1, U0 + 7, U0 + 19, z0, z1, M.glass, { cast: false });
  // railings round the stairwell
  box(4, 4.8, U0, U0 + 9, -14, 28, M.rail); box(4, 12.5, U0, U0 + 9, -14.8, -14, M.rail);
  // the attic: a hatch in the upstairs hall ceiling and a pull-down ladder
  wallX(-6.8, -6, -20, 20, Y.AF, Y.ROOF, M.pAttic); wallX(32, 32.8, -20, 20, Y.AF, Y.ROOF, M.pAttic);
  wallZ(-20.8, -20, -6, 32, Y.AF, Y.ROOF, M.pAttic); wallZ(20, 20.8, -6, 32, Y.AF, Y.ROOF, M.pAttic);
  box(-21, 21, Y.ROOF, Y.ROOF + 0.8, -7, 33, M.wood);
  // a ladder fixed to the hall's east wall, up through the hatch
  for (let y = U0 + 1.5; y < Y.AF; y += 2.4) box(-12.5, -11.9, y, y + 0.35, 14.6, 19.4, M.wood, { collide: false });
  box(-12.5, -11.9, U0, Y.AF, 14.2, 14.6, M.wood, { collide: false }); box(-12.5, -11.9, U0, Y.AF, 19.4, 19.8, M.wood, { collide: false });
  H.nets.push(net(-12.5, -10.9, U0, Y.AF + 1.0, 14.2, 19.8, 'volume'));

  // ---------- roof (outside only) ----------
  const tri = new THREE.Shape([new THREE.Vector2(-54, 0), new THREE.Vector2(54, 0), new THREE.Vector2(0, 26)]);
  const roofG = new THREE.ExtrudeGeometry(tri, { depth: 146, bevelEnabled: false }); roofG.rotateY(Math.PI / 2); roofG.translate(-73, Y.AS[1], 0);
  const roof = new THREE.Mesh(roofG, M.roof); roof.castShadow = true; grp.add(roof);

  // ---------- garage (on the house's east side) ----------
  box(70, 122, -2, 0, -50, 12, M.concrete);
  wallX(-50, -48, 70, 122, 0, 26, M.pGarage, [door(76, 116, 0, 20)]); box(76, 116, 0, 20, -49.6, -49, M.metal);
  wallX(10, 12, 70, 122, 0, 26, M.pGarage, [door(100, 110)]);
  wallZ(120, 122, -48, 10, 0, 26, M.pGarage); box(70, 122, 26, 27, -50, 12, M.roof);

  // ---------- outside: lawn, fence, the landing spot ----------
  box(-95, 135, -2, 0, Z1, 155, M.grass); box(-95, 135, -2, 0, -100, Z0, M.grass); box(-95, X0, -2, 0, Z0, Z1, M.grass); box(122, 135, -2, 0, Z0, Z1, M.grass); box(X1, 122, -2, 0, 12, Z1, M.grass);
  box(-12, 12, -1.98, 0.02, -100, Z0, M.concrete, { collide: false });
  const fence = flat(0x8a6a48);
  wallX(153, 155, -95, 135, 0, 18, fence); wallZ(-95, -93, Z1, 155, 0, 18, fence); wallZ(133, 135, 12, 155, 0, 18, fence);
  const pad = new THREE.Mesh(new THREE.RingGeometry(8, 10, 40), new THREE.MeshBasicMaterial({ color: 0xffd23f, side: THREE.DoubleSide })); pad.rotation.x = -Math.PI / 2; pad.position.set(SPOTS.landing.x, 0.08, SPOTS.landing.z); grp.add(pad);
  const H_ = new THREE.Mesh(new THREE.PlaneGeometry(6, 8), new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.9, map: letterTex('H') })); H_.rotation.x = -Math.PI / 2; H_.position.set(SPOTS.landing.x, 0.09, SPOTS.landing.z); grp.add(H_);
  // garden solar lights round the landing spot: they hold the day's sun and charge the chopper
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2, x = SPOTS.landing.x + Math.cos(a) * 15, z = SPOTS.landing.z + Math.sin(a) * 15; box(x - 0.4, x + 0.4, 0, 6, z - 0.4, z + 0.4, M.metal); const g = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), M.glow); g.position.set(x, 6.8, z); grp.add(g); }

  // ---------- the toy chest in ALEX's room: the toys wake up in here ----------
  const C = SPOTS.chest, cw = flat(0xb5562f);
  box(C.x - 6, C.x + 6, U0, U0 + 0.6, C.z - 4, C.z + 4, cw);
  box(C.x - 6, C.x + 6, U0, U0 + 6, C.z - 4, C.z - 3.4, cw, { climb: true }); box(C.x - 6, C.x + 6, U0, U0 + 6, C.z + 3.4, C.z + 4, cw, { climb: true });
  box(C.x - 6, C.x - 5.4, U0, U0 + 6, C.z - 4, C.z + 4, cw, { climb: true }); box(C.x + 5.4, C.x + 6, U0, U0 + 6, C.z - 4, C.z + 4, cw, { climb: true });
  const lid = box(C.x - 6, C.x + 6, U0 + 6, U0 + 6.5, C.z + 4, C.z + 12, cw, { collide: false }); lid.position.set(C.x, U0 + 10, C.z + 4.3); lid.rotation.x = -1.35; lid.geometry.translate(0, 0, 0);

  // ---------- ALEX's homework on his desk: an open book and a pile of papers ----------
  const paper = flat(0xf3f1ea);
  for (let i = 0; i < 6; i++) box(SPOTS.desk.x - 3 + i * 0.3, SPOTS.desk.x + 1 + i * 0.3, U0 + 7.6 + i * 0.05, U0 + 7.65 + i * 0.05, SPOTS.desk.z - 2 + i * 0.2, SPOTS.desk.z + 1 + i * 0.2, paper, { collide: false, cast: false });

  // ---------- lights: a dim moon, and a few warm lamps ----------
  H.lamps = [
    // [x, y, z, color, intensity, distance]
    [SPOTS.desk.x + 2, U0 + 12, SPOTS.desk.z, 0xffd9a0, 60, 50],   // ALEX's desk lamp
    [-40, 14, -30, 0xffc47a, 55, 60],                               // living room lamp
    [40, 20, 30, 0xbfd8ff, 40, 55],                                 // kitchen: the fridge light / clock
    [0, 22, 0, 0xffe1b0, 25, 45],                                   // hall nightlight
    [0, Y.GS[0] - 5, 0, 0xffd39a, 30, 70],                          // basement bulb
    [SPOTS.pad.x, Y.BF + 12, SPOTS.pad.z, 0xffb070, 50, 40],        // the hideout's string lights
    [0, U0 + 22, 20, 0xffe1b0, 20, 40],                             // upstairs hall
    [96, 22, -20, 0xd0e0ff, 25, 60],                                // garage
  ];

  // furniture and props: Kenney's Furniture Kit, sized to the house. Loaded after the shell so the house is walkable at once
  H.ready = TEST ? Promise.resolve() : furnish(H, scene, physics).catch(e => console.warn('[house] furniture', e));

  H.shell = mergeStatic(grp); scene.add(H.shell);
  return H;
}

function letterTex(ch) {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64; const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.font = '900 60px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(ch, 32, 34); return new THREE.CanvasTexture(c);
}

// a wireframe ghost of the RC helicopter: what the toys are building
export function chopperGhost(mat) {
  const g = new THREE.Group();
  const add = (geo, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); };
  add(new THREE.SphereGeometry(3, 12, 8), 0, 3.6, 0); add(new THREE.CylinderGeometry(0.4, 0.9, 8, 6), 0, 3.8, 6, Math.PI / 2);
  add(new THREE.BoxGeometry(0.4, 2.4, 0.4), 0, 4.2, 10); add(new THREE.CylinderGeometry(0.2, 0.2, 1.6, 6), 0, 7.2, 0);
  add(new THREE.BoxGeometry(14, 0.12, 0.8), 0, 8, 0); add(new THREE.BoxGeometry(0.8, 0.12, 14), 0, 8, 0);
  add(new THREE.BoxGeometry(0.3, 0.3, 8), -2.2, 0.4, 0); add(new THREE.BoxGeometry(0.3, 0.3, 8), 2.2, 0.4, 0);
  add(new THREE.BoxGeometry(0.2, 1.6, 0.2), -2.2, 1.2, -2); add(new THREE.BoxGeometry(0.2, 1.6, 0.2), 2.2, 1.2, -2); add(new THREE.BoxGeometry(0.2, 1.6, 0.2), -2.2, 1.2, 2); add(new THREE.BoxGeometry(0.2, 1.6, 0.2), 2.2, 1.2, 2);
  return g;
}

// ---------- furniture ----------
// [model, x, z, y, height, turn (quarter turns), collide: 'mesh' | 'box' | false, climbable]
// Beds, sofas and the like stand on legs (LEGS: how high), so a toy can run and hide underneath. HOLLOW ones can be climbed out of from inside.
const LEGS = { bedSingle: 1.7, bedDouble: 1.7, loungeSofa: 1.5, loungeChair: 1.4, loungeChairRelax: 1.4, cabinetTelevision: 1.3, sideTableDrawers: 1.3, bathtub: 1.4, benchCushion: 1.3, bookcaseClosedWide: 1.3 };
const HOLLOW = new Set(['cardboardBoxOpen', 'bathtub']);
const U = Y.UF;
const FURNITURE = [
  // ALEX's room
  ['bedSingle', -62, -12, U, 6, 1, 'mesh', true], ['desk', SPOTS.desk.x, SPOTS.desk.z, U, 7.6, 0, 'mesh', true], ['chairDesk', SPOTS.desk.x, SPOTS.desk.z + 6, U, 9, 2, 'mesh', true],
  ['lampSquareTable', SPOTS.desk.x + 4, SPOTS.desk.z - 1, U + 7.6, 4, 0, false, false], ['bookcaseOpen', -20, -40, U, 18, 3, 'mesh', true], ['rugRound', -38, -20, U, 0.2, 0, false, false],
  ['computerScreen', SPOTS.desk.x - 4, SPOTS.desk.z - 2, U + 7.6, 3.2, 0, false, false], ['books', -20, -28, U, 2.5, 0, 'box', true], ['cardboardBoxOpen', -60, 0, U, 5, 0, 'mesh', true],
  ['bear', -50, -46, U, 4, 0, 'box', true], ['sideTable', -66, -2, U, 6, 1, 'mesh', true], ['lampRoundTable', -66, -2, U + 6, 4, 0, false, false],
  // bathroom
  ['bathtub', -58, 40, U, 6, 0, 'mesh', true], ['toilet', -20, 44, U, 7, 2, 'mesh', true], ['bathroomSink', -40, 45, U, 9, 2, 'mesh', true], ['bathroomCabinet', -30, 45, U, 9, 2, 'mesh', true],
  ['bathroomMirror', -40, 46.5, U + 12, 6, 2, false, false], ['shower', -24, 14, U, 22, 0, 'mesh', false],
  // parents' room
  ['bedDouble', 50, -20, U, 6, 3, 'mesh', true], ['sideTableDrawers', 64, -38, U, 6, 3, 'mesh', true], ['sideTableDrawers', 64, -2, U, 6, 3, 'mesh', true], ['lampRoundTable', 64, -38, U + 6, 4, 0, false, false],
  ['bookcaseClosedDoors', 18, -2, U, 18, 1, 'box', true], ['coatRackStanding', 20, -44, U, 17, 0, 'mesh', true], ['rugRectangle', 45, -20, U, 0.2, 0, false, false],
  // playroom
  ['bookcaseOpenLow', 40, 46, U, 9, 2, 'mesh', true], ['cardboardBoxClosed', 60, 40, U, 5, 0, 'box', true], ['cardboardBoxOpen', 55, 20, U, 5, 1, 'mesh', true], ['loungeChair', 25, 20, U, 8, 1, 'mesh', true],
  ['televisionVintage', 64, 25, U, 7, 3, 'box', true], ['rugSquare', 42, 26, U, 0.2, 0, false, false], ['pillow', 30, 35, U, 1.5, 0, 'box', true],
  // upstairs hall
  ['plantSmall1', -10, 45, U, 4, 0, 'box', false], ['sideTable', -8, -42, U, 7, 0, 'mesh', true],
  // living room
  ['loungeSofa', -40, -10, 0, 8, 2, 'mesh', true], ['loungeChairRelax', -60, -30, 0, 9, 1, 'mesh', true], ['tableCoffee', -40, -24, 0, 4.5, 0, 'mesh', true], ['cabinetTelevision', -40, -46, 0, 6, 0, 'mesh', true],
  ['televisionModern', -40, -46, 6, 8, 0, false, false], ['lampRoundFloor', -64, -44, 0, 16, 0, 'mesh', true], ['bookcaseClosedWide', -22, -6, 0, 18, 3, 'box', true], ['rugRectangle', -40, -24, 0, 0.2, 0, false, false],
  ['plantSmall2', -18, -45, 0, 5, 0, 'box', false], ['speaker', -54, -46, 0, 10, 0, 'box', true],
  // dining room
  ['table', -42, 30, 0, 7.5, 0, 'mesh', true], ['chair', -50, 24, 0, 9, 0, 'mesh', true], ['chair', -34, 24, 0, 9, 0, 'mesh', true], ['chair', -50, 36, 0, 9, 2, 'mesh', true], ['chair', -34, 36, 0, 9, 2, 'mesh', true],
  ['bookcaseClosedDoors', -22, 44, 0, 18, 2, 'box', true], ['pottedPlant', -64, 14, 0, 10, 0, 'box', false],
  // kitchen
  ['kitchenFridgeLarge', 64, 42, 0, 18, 3, 'box', false], ['kitchenCabinet', 64, 32, 0, 9, 3, 'mesh', true], ['kitchenStove', 64, 24, 0, 9, 3, 'box', true], ['kitchenCabinet', 64, 16, 0, 9, 3, 'mesh', true],
  ['kitchenSink', 26, 46, 0, 9, 2, 'box', true], ['kitchenCabinetDrawer', 34, 46, 0, 9, 2, 'box', true], ['kitchenCabinet', 18, 46, 0, 9, 2, 'mesh', true],
  ['kitchenCabinetUpper', 64, 32, 14, 7, 3, false, false], ['kitchenBar', 40, 22, 0, 9, 0, 'box', true], ['kitchenBar', 48, 22, 0, 9, 0, 'box', true],
  ['stoolBar', 40, 15, 0, 7, 0, 'mesh', true], ['stoolBar', 48, 15, 0, 7, 0, 'mesh', true], ['kitchenMicrowave', 64, 16, 9, 3, 3, false, false], ['toaster', 34, 46, 9, 2, 2, false, false], ['trashcan', 20, 4, 0, 6, 0, 'box', true],
  ['kitchenCoffeeMachine', 64, 32, 9, 3, 3, false, false],
  // laundry and mudroom
  ['washer', 36, -44, 0, 9, 0, 'box', true], ['dryer', 28, -44, 0, 9, 0, 'box', true], ['coatRack', 66, -20, 10, 4, 3, false, false], ['benchCushion', 60, -44, 0, 4.5, 0, 'mesh', true],
  ['rugDoormat', 64, -35, 0, 0.2, 1, false, false], ['trashcan', 18, -6, 0, 6, 0, 'box', true],
  // hall
  ['coatRackStanding', -8, -44, 0, 17, 0, 'mesh', true], ['rugDoormat', 0, -45, 0, 0.2, 0, false, false], ['plantSmall3', -10, 45, 0, 4, 0, 'box', false], ['sideTable', 8, -38, 0, 7, 0, 'mesh', true],
  // basement
  ['washerDryerStacked', 60, -44, Y.BF, 17, 0, 'box', true], ['cardboardBoxClosed', 40, 40, Y.BF, 5, 0, 'box', true], ['cardboardBoxClosed', 46, 40, Y.BF, 5, 1, 'box', true], ['cardboardBoxClosed', 43, 40, Y.BF + 5, 5, 0, 'box', true],
  ['cardboardBoxOpen', 20, 30, Y.BF, 5, 0, 'mesh', true], ['bookcaseOpen', -30, 46, Y.BF, 18, 2, 'mesh', true], ['desk', -20, -44, Y.BF, 8, 0, 'mesh', true], ['chair', -20, -38, Y.BF, 9, 2, 'mesh', true],
  ['loungeSofa', 30, -10, Y.BF, 8, 1, 'mesh', true], ['televisionVintage', 50, -10, Y.BF, 7, 3, 'box', true],
  // the hideout: junk the toys made home
  ['cardboardBoxOpen', -64, 28, Y.BF, 5, 0, 'mesh', true], ['books', -48, 44, Y.BF, 2.5, 1, 'box', true], ['pillowBlue', -48, 28, Y.BF, 1.5, 0, 'box', true],
  // garage
  // the yard: trees, bushes and flowers, and the neighbours' houses beyond the fence
  ['kenney-suburban/tree-large', -70, 100, 0, 90, 0, 'trunk', false], ['kenney-suburban/tree-large', 110, 130, 0, 80, 1, 'trunk', false], ['kenney-suburban/tree-small', -20, 135, 0, 45, 0, 'trunk', false],
  ['kenney-suburban/tree-small', 95, 70, 0, 40, 2, 'trunk', false], ['kenney-suburban/tree-large', -60, -80, 0, 85, 0, 'trunk', false], ['kenney-suburban/tree-small', 60, -80, 0, 45, 1, 'trunk', false],
  ['kenney-nature/plant_bushLarge', -30, 60, 0, 9, 0, 'box', true], ['kenney-nature/plant_bushLarge', 0, 58, 0, 8, 1, 'box', true], ['kenney-nature/plant_bushDetailed', 75, 60, 0, 7, 0, 'box', true],
  ['kenney-nature/plant_bushLarge', -85, 140, 0, 10, 2, 'box', true], ['kenney-nature/plant_bush', 20, 145, 0, 6, 0, 'box', true], ['kenney-nature/plant_bushDetailed', 125, 100, 0, 8, 1, 'box', true],
  ['kenney-nature/flower_redA', 10, 70, 0, 2.5, 0, false, false], ['kenney-nature/flower_yellowB', 14, 72, 0, 2.5, 0, false, false], ['kenney-nature/flower_purpleA', 12, 75, 0, 2.5, 0, false, false],
  ['kenney-nature/rock_largeA', 70, 140, 0, 6, 0, 'mesh', true], ['kenney-nature/log', -40, 120, 0, 3, 1, 'mesh', true], ['kenney-nature/stump_round', 0, 110, 0, 4, 0, 'mesh', true],
  ['kenney-nature/grass_large', 30, 100, 0, 2, 0, false, false], ['kenney-nature/grass_large', 50, 130, 0, 2, 0, false, false], ['kenney-nature/grass_large', -10, 90, 0, 2, 0, false, false],
  ['kenney-suburban/building-type-c', -40, 240, 0, 110, 2, false, false], ['kenney-suburban/building-type-f', 90, 245, 0, 110, 2, false, false], ['kenney-suburban/building-type-k', 220, 0, 0, 110, 3, false, false],
  ['kenney-suburban/building-type-a', -200, 20, 0, 110, 1, false, false], ['kenney-suburban/building-type-h', 0, -210, 0, 110, 0, false, false],
  ['desk', 110, -44, 0, 9, 0, 'mesh', true], ['bookcaseOpen', 118, -20, 0, 18, 3, 'mesh', true], ['cardboardBoxClosed', 116, 4, 0, 5, 0, 'box', true], ['cardboardBoxClosed', 110, 4, 0, 5, 0, 'box', true], ['trashcan', 76, 6, 0, 8, 0, 'box', true],
];

async function furnish(H, scene, physics) {
  const plain = new Map(); // Kenney's unlit materials become lit ones (else they glow in the dark), shared by color
  const lit = m => { const key = (m.color ? m.color.getHexString() : '') + (m.map ? m.map.uuid : ''); if (!plain.has(key)) plain.set(key, new THREE.MeshStandardMaterial({ color: m.color, map: m.map || null, roughness: 0.8 })); return plain.get(key); };
  const all = new THREE.Group(), legMat = new THREE.MeshStandardMaterial({ color: 0x3a2a20, roughness: 0.8 });
  await Promise.all(FURNITURE.map(async ([name, x, z, y, h, turn, collide, climb]) => {
    const o = await lib(name.includes('/') ? `${name}.glb` : `kenney-furniture/${name}.glb`);
    o.rotation.y = turn * Math.PI / 2; o.updateMatrixWorld(true);
    let b = new THREE.Box3().setFromObject(o); const s = h / Math.max(0.01, b.max.y - b.min.y); o.scale.setScalar(s); o.updateMatrixWorld(true);
    const legs = LEGS[name] || 0;
    b = new THREE.Box3().setFromObject(o); o.position.set(x - (b.min.x + b.max.x) / 2, y + legs - b.min.y, z - (b.min.z + b.max.z) / 2); o.updateMatrixWorld(true);
    b = new THREE.Box3().setFromObject(o);
    if (legs) { // four feet, and a plate under the body so nothing gets up inside it
      const w = Math.min(0.7, (b.max.x - b.min.x) / 6), ins = 0.25;
      for (const lx of [b.min.x + ins, b.max.x - ins - w]) for (const lz of [b.min.z + ins, b.max.z - ins - w]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(w, legs, w), legMat); leg.position.set(lx + w / 2, y + legs / 2, lz + w / 2); all.add(leg); physics.staticBox({ size: [w, legs, w], pos: leg.position.toArray() }); }
      physics.staticBox({ size: [b.max.x - b.min.x, 0.3, b.max.z - b.min.z], pos: [(b.min.x + b.max.x) / 2, y + legs + 0.15, (b.min.z + b.max.z) / 2] });
    }
    o.traverse(m => { if (m.isMesh) { m.material = lit(m.material); m.castShadow = h > 3; m.receiveShadow = true; if (collide === 'mesh') physics.staticMesh(m); } });
    if (collide === 'trunk') { const c = b.getCenter(new THREE.Vector3()), w = (b.max.x - b.min.x) * 0.12; physics.staticBox({ size: [w, b.max.y - b.min.y, w], pos: [c.x, c.y, c.z] }); }
    if (collide === 'box') { const sz = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3()); physics.staticBox({ size: sz.toArray(), pos: c.toArray() }); }
    if (climb) H.nets.push({ min: { x: b.min.x, y: y, z: b.min.z }, max: { x: b.max.x, y: b.max.y, z: b.max.z }, kind: 'shell', hollow: HOLLOW.has(name), under: legs ? y + legs : 0 });
    H.props.push({ name, box: b, floor: y, legs }); all.add(o);
  }));
  const merged = mergeStatic(all); merged.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  scene.add(merged); H.furniture = merged; return merged;
}
