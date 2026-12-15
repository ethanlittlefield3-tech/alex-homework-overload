// ---------- ALEX's house: built from code, the same on every machine ----------
// Units: 1 = 10 cm. A toy stands 0.9 tall, ALEX 19. The house is 14 m x 10 m with a basement, two floors, an attic and a yard.
// The floors between storeys are built on a 2-unit grid so tunnels (toys only) can run inside them.
import * as THREE from 'three';
import { TEST } from './kit/config.js';
import { libMaterial, lib } from './kit/assets.js';
import { mergeStatic } from './kit/quality.js';
import { furnish, cellOf } from './furniture.js';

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
  ['Main room', 'Basement', -68, 68, -48, 48, Y.BF, Y.GS[0]],
  ['Living room', 'Ground floor', -68, -14, -48, 10, 0, 25],
  ['Dining room', 'Ground floor', -68, -14, 11.5, 48, 0, 25],
  ['Under the stairs', 'Secret', 5, 12.5, -6.1, 25.4, -1, 6],
  ['Hall', 'Ground floor', -12.5, 12.5, -48, 48, 0, 25],
  ['Kitchen', 'Ground floor', 14, 68, 1.5, 48, 0, 25],
  ['Study', 'Ground floor', 14, 42, -48, 0, 0, 25],
  ['Laundry', 'Ground floor', 43.5, 68, -48, 0, 0, 25],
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
  desk: { x: -40, z: -44.05, y: Y.UF },          // ALEX's homework desk
  pad: { x: -56, z: 29.6, y: Y.BF },          // the hideout's build pad: the trailer stands here, facing the loose panel
  landing: { x: 40, z: 118, y: 0 },           // the landing spot in the yard
};

export const STAIR_HOLE = { z0: 2, z1: 4.2, h: 6 }; // the hole into the cubby under the stairs (hall side) and the cubby's height
export const PANEL = { z0: 24.4, z1: 33.4, h: 10 }; // the hideout's loose wall panel (east wall, x -43.25)

export function buildHouse({ scene, physics, tick, onProgress }) {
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
    pLiving: flat(0xc9b08a), pDining: flat(0x9fb59a), pHall: flat(0xd8cdb8), pKitchen: flat(0xe4d58f), pLaundry: flat(0xa9c3cf), pStudy: flat(0x7d9482), pGarage: flat(0x9b958c),
    pAlex: flat(0x6f8fc4), pBath: flat(0xcfe3e6), pParents: flat(0xc49aa8), pPlay: flat(0xe3a35f), pAttic: flat(0x7a6650), pHub: flat(0x8d6b48),
    glass: new THREE.MeshStandardMaterial({ color: 0x9fc6ff, transparent: true, opacity: 0.18, roughness: 0.05, metalness: 0.1, depthWrite: false }),
    blueprint: new THREE.MeshBasicMaterial({ color: 0x3fd0ff, transparent: true, opacity: 0.35, wireframe: true }),
    glow: new THREE.MeshBasicMaterial({ color: 0xffd27a }), fabric: flat(0x8c3b3b), cloth: flat(0x3b5a8c),
  };
  H.mats = M;
  for (const k of Object.keys(M)) if (/^p[A-Z]/.test(k) && !/pHub|pAttic|pGarage/.test(k)) M[k].userData.paint = true; // painted room walls get skirting, door frames and curtains
  M.trim = flat(0xefe9dc); M.plate = flat(0xf7f4ee); M.curtain = flat(0x8c3b3b, { side: THREE.DoubleSide }); M.rod = flat(0x3a2a20);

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
  const wallX = (z0, z1, x0, x1, y0, y1, mat, holes = [], o = {}) => { cut(x0, x1, y0, y1, holes).forEach(([a, b, c, d]) => box(a, b, c, d, z0, z1, mat, o));
    const side = o.side ?? (near(z0, Z0 + 0.6) ? 1 : near(z1, Z1 - 0.6) ? -1 : 0); if (mat.userData.paint && side) trim(side < 0 ? z0 : z1, side, x0, x1, y0, holes, (a, b, c, d, f0, f1, m) => box(a, b, c, d, f0, f1, m, DECO), y1); };
  // a wall running along z at x0..x1
  const wallZ = (x0, x1, z0, z1, y0, y1, mat, holes = [], o = {}) => { cut(z0, z1, y0, y1, holes).forEach(([a, b, c, d]) => box(x0, x1, c, d, a, b, mat, o));
    const side = o.side ?? (near(x0, X0 + 0.6) ? 1 : near(x1, X1 - 0.6) ? -1 : 0); if (mat.userData.paint && side) trim(side < 0 ? x0 : x1, side, z0, z1, y0, holes, (a, b, c, d, f0, f1, m) => box(f0, f1, c, d, a, b, m, DECO), y1); };
  // a wall that is one paint on one side and another on the other: two layers
  const wallX2 = (z, x0, x1, y0, y1, matN, matS, holes) => { wallX(z - 0.75, z, x0, x1, y0, y1, matS, holes, { side: -1 }); wallX(z, z + 0.75, x0, x1, y0, y1, matN, holes, { side: 1 }); };
  const wallZ2 = (x, z0, z1, y0, y1, matW, matE, holes) => { wallZ(x - 0.75, x, z0, z1, y0, y1, matW, holes, { side: -1 }); wallZ(x, x + 0.75, z0, z1, y0, y1, matE, holes, { side: 1 }); };
  // the trim on the room side of a painted wall: a skirting board, a frame round each doorway, a sill and curtains at each window.
  // `face` is where the wall's room side is, `side` which way it looks (+1 or -1); put(a0, a1, y0, y1, f0, f1) draws a box lying on it
  const near = (a, b) => Math.abs(a - b) < 1e-6, DECO = { collide: false, cast: false };
  function trim(face, side, a0, a1, y0, holes, put, y1) {
    const draw = (p0, p1, yA, yB, deep, mat) => { const u = face + side * deep; put(Math.max(a0, p0), Math.min(a1, p1), yA, yB, Math.min(face, u), Math.max(face, u), mat); }; // deep < 0: into the wall (a window's bars)
    cut(a0, a1, y0, y0 + 1.3, holes).forEach(([p0, p1, c, d]) => draw(p0, p1, c, d, 0.14, M.trim));
    for (const [h0, h1, hy0, hy1] of holes) {
      if (near(hy0, y0) && hy1 - hy0 > 10) { draw(h0 - 0.7, h0, y0, hy1 + 0.7, 0.2, M.trim); draw(h1, h1 + 0.7, y0, hy1 + 0.7, 0.2, M.trim); draw(h0, h1, hy1, hy1 + 0.7, 0.2, M.trim); } // a doorway
      if (hy0 > y0 + 3) { draw(h0 - 0.6, h1 + 0.6, hy0 - 0.5, hy0, 0.7, M.trim); draw(h0 - 3, h1 + 3, hy1 + 1.2, hy1 + 1.6, 0.5, M.rod);                           // a window: sill, rod, two curtains
        draw(h0 - 2.6, h0 + 1.6, hy0 - 0.5, hy1 + 1.4, 0.35, M.curtain); draw(h1 - 1.6, h1 + 2.6, hy0 - 0.5, hy1 + 1.4, 0.35, M.curtain);
        const mid = (h0 + h1) / 2, my = (hy0 + hy1) / 2; draw(h0 - 0.3, h1 + 0.3, hy1, hy1 + 0.35, 0.3, M.trim); draw(mid - 0.18, mid + 0.18, hy0, hy1, -0.25, M.trim); draw(h0, h1, my - 0.15, my + 0.15, -0.25, M.trim); } // head, and the window's cross bars
      if (near(hy0, y0) && hy1 - hy0 > 10 && h0 - 2.2 > a0) draw(h0 - 2.0, h0 - 1.2, y0 + 9, y0 + 10.3, 0.08, M.plate); // a light switch by each doorway
    }
    if (y1 != null && y1 - y0 > 12) cut(a0, a1, y1 - 0.9, y1, holes).forEach(([p0, p1, c, d]) => { draw(p0, p1, c, d, 0.18, M.trim); draw(p0, p1, c + 0.3, d, 0.36, M.trim); }); // crown moulding, in two steps
  }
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
  // secret vents (more ways in and out of the tunnels): under the study sofa, by the kitchen island, the dining room, and upstairs in ALEX's room, the bathroom and the playroom
  const secretG = (x, z) => inR(x, z, 20, 22, -6, -4) || inR(x, z, 20, 22, 18, 20) || inR(x, z, -30, -28, 28, 30);
  const secretU = (x, z) => inR(x, z, -30, -28, -18, -16) || inR(x, z, -30, -28, 22, 24) || inR(x, z, 20, 22, 20, 22);
  const gVent = (x, z) => secretG(x, z) || inR(x, z, -40, -38, 44, 46) || inR(x, z, 30, 32, 44, 46) || inR(x, z, -30, -28, -40, -38) || inR(x, z, 20, 22, -40, -38) || inR(x, z, 0, 2, 44, 46);
  const uTunnel = (x, z) => inR(x, z, -64, 34, 44, 46) || inR(x, z, -30, -28, -40, 46) || inR(x, z, 20, 22, -40, 46);
  const uVent = (x, z) => secretU(x, z) || inR(x, z, -30, -28, -40, -38) || inR(x, z, 20, 22, -40, -38) || inR(x, z, 30, 32, 44, 46) || inR(x, z, 0, 2, 44, 46);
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
  wallZ2(-43.25, 24, 48, Y.BF, Y.GS[0], M.pHub, M.brick, [door(34, 36.4, Y.BF, 2.4), door(PANEL.z0, PANEL.z1, Y.BF, PANEL.h)]);
  // a loose panel in that wall, in front of the chopper: it crashes over into the basement when the toys set off (src/haul.js)
  { const g = new THREE.Group(), m = new THREE.Mesh(boxGeo(1.5, PANEL.h, PANEL.z1 - PANEL.z0), M.brick); m.position.set(-0.75, PANEL.h / 2, 0); m.castShadow = true; m.receiveShadow = true; g.add(m);
    g.position.set(-42.5, Y.BF, (PANEL.z0 + PANEL.z1) / 2); scene.add(g);
    H.panel = { g, body: physics.staticBox({ size: [1.5, PANEL.h, PANEL.z1 - PANEL.z0], pos: [-43.25, Y.BF + PANEL.h / 2, (PANEL.z0 + PANEL.z1) / 2] }) }; }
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
  box(SPOTS.pad.x - 7, SPOTS.pad.x + 7, Y.BF, Y.BF + 0.15, SPOTS.pad.z - 5.4, SPOTS.pad.z + 7, flat(0x3a4a5a), { collide: false });
  H.blueprint = chopperGhost(M.blueprint); H.blueprint.position.set(SPOTS.pad.x, Y.BF + 1.1, SPOTS.pad.z); H.blueprint.rotation.y = Math.PI / 2 + Math.PI; H.blueprint.scale.setScalar(0.5); scene.add(H.blueprint);

  // ---------- ground floor ----------
  const G0 = Y.GF, G1 = Y.US[0], U0lit = Y.UF;
  // outside walls (stucco outside, room paint inside)
  wallX(Z0, Z0 + 0.6, X0, X1, G0, G1, M.stucco, [door(-5, 5), win(-55, -25, 8, 20), win(25, 38, 8, 20), win(50, 60, 8, 20)]);
  wallX(Z1 - 0.6, Z1, X0, X1, G0, G1, M.stucco, [door(40, 50), win(20, 35, 9, 19), win(-55, -30, 8, 20)]);
  wallZ(X0, X0 + 0.6, Z0, Z1, G0, G1, M.stucco, [win(20, 40, 8, 20)]);
  wallZ(X1 - 0.6, X1, Z0, Z1, G0, G1, M.stucco, [door(-40, -30)]);
  wallX(Z0 + 0.6, Z0 + 2, X0, -14, G0, G1, M.pLiving, [win(-55, -25, 8, 20)]); wallX(Z0 + 0.6, Z0 + 2, -14, 14, G0, G1, M.pHall, [door(-5, 5)]); wallX(Z0 + 0.6, Z0 + 2, 14, 42, G0, G1, M.pStudy, [win(25, 38, 8, 20)]); wallX(Z0 + 0.6, Z0 + 2, 42, X1, G0, G1, M.pLaundry, [win(50, 60, 8, 20)]);
  wallX(Z1 - 2, Z1 - 0.6, X0, -14, G0, G1, M.pDining, [win(-55, -30, 8, 20)]); wallX(Z1 - 2, Z1 - 0.6, -14, 14, G0, G1, M.pHall); wallX(Z1 - 2, Z1 - 0.6, 14, X1, G0, G1, M.pKitchen, [door(40, 50), win(20, 35, 9, 19)]);
  wallZ(X0 + 0.6, X0 + 2, Z0 + 2, 10, G0, G1, M.pLiving); wallZ(X0 + 0.6, X0 + 2, 10, Z1 - 2, G0, G1, M.pDining, [win(20, 40, 8, 20)]);
  wallZ(X1 - 2, X1 - 0.6, Z0 + 2, 0, G0, G1, M.pLaundry, [door(-40, -30)]); wallZ(X1 - 2, X1 - 0.6, 0, Z1 - 2, G0, G1, M.pKitchen);
  // inside walls, with doorways and mouse holes
  wallZ2(-13.25, -48, 10, G0, G1, M.pLiving, M.pHall, [door(-36, -20), door(-45, -43, G0, 2.2)]); // a wide arch, and a mouse hole behind the plant
  wallZ2(-13.25, 11.5, 48, G0, G1, M.pDining, M.pHall, [door(30, 48)]);                             // the back of the house is open: dining, hall, kitchen
  wallX2(10.75, -68, -14, G0, G1, M.pDining, M.pLiving, [door(-56, -34)]);
  wallZ2(13.25, 1.5, 48, G0, G1, M.pHall, M.pKitchen, [door(30, 48)]);
  wallZ2(13.25, -48, 1.5, G0, G1, M.pHall, M.pStudy, [door(-32, -20)]);
  wallX2(0.75, 14, 42.75, G0, G1, M.pKitchen, M.pStudy, [door(29, 31.2, G0, 2.2)]);                  // a mouse hole under the study sofa
  wallX2(0.75, 42.75, 68, G0, G1, M.pKitchen, M.pLaundry, [door(50, 60)]);
  wallZ2(42.75, -48, 0, G0, G1, M.pStudy, M.pLaundry, [door(-25, -23, G0, 2.2)]);                   // study to laundry: toys only
  box(-68, -65.2, 15, G1, -29.5, -8.5, M.pLiving);                                                  // the chimney breast over the fireplace
  // glass in the windows (solid: you can't climb out of a window)
  for (const [x0, x1, z0, z1, y0, y1] of [[-55, -25, -49.8, -49.6, 8, 20], [25, 38, -49.8, -49.6, 8, 20], [50, 60, -49.8, -49.6, 8, 20], [20, 35, 49.6, 49.8, 9, 19], [-55, -30, 49.6, 49.8, 8, 20]]) box(x0, x1, y0, y1, z0, z1, M.glass, { cast: false });
  for (const [z0, z1, y0, y1] of [[20, 40, 8, 20]]) box(-69.8, -69.6, y0, y1, z0, z1, M.glass, { cast: false });
  // the front door (shut) and the back door with its cat flap
  // the front door is its own piece, hinged at x -5: the toys' trailer bumps it open on the way out (src/haul.js)
  { const g = new THREE.Group(), m = new THREE.Mesh(boxGeo(10, 21, 0.6), M.door); m.position.set(5, 10.5, 0); m.castShadow = true; m.receiveShadow = true; g.add(m);
    g.position.set(-5, 0, -49.1); scene.add(g);
    H.frontDoor = { g, body: physics.staticBox({ size: [10, 21, 0.6], pos: [0, 10.5, -49.1] }) }; }
  box(40, 50, 3.6, 21, 49.2, 49.8, M.door); box(40, 43.8, 0, 3.6, 49.2, 49.8, M.door); box(46.2, 50, 0, 3.6, 49.2, 49.8, M.door);
  box(43.8, 46.2, 3.4, 3.6, 49.0, 50.0, M.metal, { collide: false }); H.catFlap = { x: 45, z: 49.5 };
  // up the stairs
  // (along the hall's east wall from z -14 up to z 27.6, clear of every doorway)
  // the steps from the 4th to the 15th sit on a hollow: a secret cubby under the stairs, toys only, through a hole low in the banister wall
  for (let i = 0; i < 16; i++) { const top = (i + 1) * (Y.UF / 16), hollow = i >= 3 && i <= 14; box(5, 12.5, hollow ? STAIR_HOLE.h : 0, top, -14 + i * 2.625, -14 + (i + 1) * 2.625, M.oak); }
  box(4.3, 5, 0, U0lit, -14, STAIR_HOLE.z0, M.rail); box(4.3, 5, 0, U0lit, STAIR_HOLE.z1, 28, M.rail); box(4.3, 5, 2.2, U0lit, STAIR_HOLE.z0, STAIR_HOLE.z1, M.rail); // the banister wall, with the hole
  { const k = -14 + 3 * 2.625, e = -14 + 15 * 2.625, H6 = STAIR_HOLE.h; // inside: dust, a lost sock, an old blanket and a stash of crayons (decor only)
    box(5, 12.5, H6 - 0.1, H6, k, e, M.dark, { collide: false, cast: false });
    box(9, 11.8, 0, 0.25, 6, 12, M.cloth, DECO); box(10.6, 11.8, 0, 1.4, 18, 20.5, M.wood); box(6.2, 7.6, 0, 0.5, 22, 23.2, M.fabric, DECO);
    for (let j = 0; j < 5; j++) box(8 + j * 0.35, 8.2 + j * 0.35, 0, 0.12, 15, 16.6, [M.fabric, M.cloth, M.glow, M.metal, M.rail][j], DECO);
    box(11.6, 12.4, 1.2, 1.6, 2, 3.6, M.glow, DECO); } // a little glow-stick, so the cubby is not pitch black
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

  // ---------- pictures and posters: pic(the way the wall runs, where its face is, which way it looks, along, bottom, wide, high, color) ----------
  const frame = flat(0x3a2a20);
  const pic = (axis, face, side, c, y, w, h, color) => { const mat = flat(color);
    for (const [g, yy, ww, hh, deep, m] of [[0, y, w + 0.8, h + 0.8, 0.18, frame], [0.18, y + 0.4, w, h, 0.06, mat]]) { const f0 = face + side * g, f1 = face + side * (g + deep), a = Math.min(f0, f1), b = Math.max(f0, f1), p0 = c - ww / 2, p1 = c + ww / 2;
      if (axis === 'x') box(p0, p1, yy, yy + hh, a, b, m, DECO); else box(a, b, yy, yy + hh, p0, p1, m, DECO); } };
  pic('z', -14, -1, -5, 10.5, 9, 6.5, 0x4f7f9a); pic('x', -48, 1, -62, 10, 5, 7, 0xc98a4b);            // living room
  pic('z', -14, -1, 21, 10.5, 8, 6, 0xb5654a); pic('x', 11.5, 1, -24, 10.5, 7, 5.5, 0x5c7fae);      // dining room
  for (const [z, c] of [[-12, 0x8aa3b5], [-4, 0xc9a27a], [4, 0x9a6a7a], [18, 0x6f8f6a]]) pic('z', -12.5, 1, z, 11.5, 4.6, 5.6, c);                // family photos down the hall
  pic('x', 0, -1, 26, 10.5, 11, 6.5, 0x466a8a); pic('z', 14, 1, -40, 11.5, 5, 6.5, 0xd4c08a);                                                      // study
  pic('z', 43.5, 1, -40, 13, 6, 5, 0xe0d7c0);                                                            // laundry
  pic('z', -68, 1, -20, U0 + 10.5, 7, 9, 0xd94f3a); pic('z', -68, 1, -38, U0 + 9, 5.5, 8, 0x3fb38a); pic('z', -14, -1, -3.5, U0 + 13.5, 6, 7, 0xf2c230); pic('x', -48, 1, -22, U0 + 8, 6, 9, 0x7a4fd9); // ALEX's posters
  pic('z', 68, -1, -20, U0 + 11.5, 10, 6, 0x9a7f8f); pic('z', 14, 1, 1.5, U0 + 10, 4, 5.5, 0xd8c9a8);                                              // the parents' room
  pic('z', 14, 1, 22, U0 + 9, 7, 8, 0x3f8fd9); pic('z', 14, 1, 12, U0 + 15, 4.5, 4.5, 0xe86a4a); pic('z', 68, -1, 43.5, U0 + 12.5, 5, 7, 0x62c76a); // playroom
  pic('z', -12.5, 1, 3, U0 + 10.5, 6, 7, 0xb59a6a); pic('z', 12.5, -1, -38, U0 + 11, 5, 6.5, 0x6a8fb5); pic('z', -68, 1, 44, U0 + 11, 4.5, 5.5, 0x9fd0d8); // upstairs hall, bathroom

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
  for (let i = 0; i < 6; i++) box(SPOTS.desk.x - 3 + i * 0.3, SPOTS.desk.x + 1 + i * 0.3, U0 + 7.46 + i * 0.05, U0 + 7.51 + i * 0.05, SPOTS.desk.z - 0.5 + i * 0.2, SPOTS.desk.z + 2.5 + i * 0.2, paper, { collide: false, cast: false });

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

  // furniture and props, loaded and placed in small steps. The game adds the group it resolves to once its shaders are ready
  H.furnished = TEST ? Promise.resolve(null) : furnish(H, physics, { Y, SPOTS }, { tick, onProgress }).catch(e => { console.warn('[house] furniture', e); return null; });

  H.shell = mergeStatic(grp, { bake: true, cell: cellOf }); scene.add(H.shell);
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
