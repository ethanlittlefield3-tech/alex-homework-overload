// ---------- everything that stands in ALEX's house: furniture, clutter and the yard ----------
// One true scale: Kenney's Furniture Kit x19.4 (its wall piece is then exactly one storey high), Zsky's interior props x10.
// Things are laid out room by room with the sizes in dims.js: put() by its centre, S() N() W() E() flush against a wall of the
// current room, on() on top of the last thing put down. A turn is a quarter turn: 0 faces north (+z), 1 east, 2 south, 3 west.
//
// Who bumps into what:
//   toys collide with everything, in detail, so they can get under tables and beds and stand on shelves;
//   ALEX collides only with the big things, as plain boxes, and walks straight through chairs, plants, boxes and other
//   clutter, so he never snags on anything.
import * as THREE from 'three';
import { lib, libUrl, preload } from './kit/assets.js';
import { mergeStaticAsync } from './kit/quality.js';
import { DIMS } from './dims.js';

// Rapier interaction groups (membership << 16 | filter)
export const GROUPS = { toyOnly: (0x0002 << 16) | 0xffff, alexOnly: (0x0004 << 16) | 0xffff, toy: (0x0001 << 16) | 0xfffb, alex: (0x0001 << 16) | 0xfffd };

const PACK = { 'z:': ['zsky-interior/', 10], 'c:': ['kenney-toy-car/', 2], 's:': ['kenney-survival/', 26] };
const fileOf = n => PACK[n.slice(0, 2)] ? PACK[n.slice(0, 2)][0] + n.slice(2) : n.includes('/') ? n : 'kenney-furniture/' + n;
const scaleOf = n => PACK[n.slice(0, 2)] ? PACK[n.slice(0, 2)][1] : 19.4;
// these stand on legs this high, so a toy can run and hide underneath
const LEGS = { bedSingle: 1.7, bedDouble: 1.7, loungeSofa: 1.5, loungeSofaLong: 1.5, loungeDesignSofa: 1.5, loungeChair: 1.4, loungeChairRelax: 1.4, cabinetTelevision: 1.3, cabinetTelevisionDoors: 1.3,
  sideTableDrawers: 1.3, bathtub: 1.4, benchCushion: 1.3, bookcaseClosedWide: 1.3, washer: 1.2, dryer: 1.2, 'z:wide-dresser': 1.3, 'z:large-wardrobe': 1.3, 'z:medium-wardrobe': 1.3, cabinetBedDrawer: 1.2, kitchenFridgeSmall: 1.2 };
const HOLLOW = /^(cardboardBoxOpen|bathtub|s:box-open|s:box-large-open|s:barrel-open)$/;       // can be climbed out of from inside
const MESH = /table|desk|chair|stool|bed|lounge|bench|bookcaseOpen|bathtub|shower|coatRack|Floor$|sideTable|BoxOpen|couch|drum|canvas|shelf|barbell|floor-lamp|vehicle|workbench|box-open|box-large-open|barrel-open|toilet|bear|punching|mirror|guitar|bass$|tent|bedroll-frame/;
const CLUTTER = /chair|stool|plant|Plant|lamp|trashcan|cardboard|coatRack|bear|pillow|books|speaker|guitar|bass|ball|punching|s:box|s:barrel|s:chest|Ottoman|radio|glove|dumbell|bat$|tree|cabinetBed|bucket|tool|mirror|canvas|c:vehicle|c:wheel|bedroll|resource/; // ALEX walks through these

export function layout({ Y, SPOTS }) {
  const L = []; let R = { x0: 0, x1: 0, z0: 0, z1: 0 }, fy = 0, base = null;
  const sz = (n, s = 1) => { const d = DIMS[n]; if (!d) throw new Error('no size for ' + n); const k = scaleOf(n) * s; return [d[0] * k, d[1] * k, d[2] * k]; };
  const room = (x0, x1, z0, z1, y) => { R = { x0, x1, z0, z1 }; fy = y; };
  const add = (n, x, z, turn, o, onTop) => {
    const [w, h, d] = sz(n, o.s), odd = turn % 2 === 1, legs = o.legs ?? (onTop ? 0 : LEGS[n] || 0);
    const it = { n, x, z, turn, w: odd ? d : w, d: odd ? w : d, h, legs, y: o.y ?? fy, s: o.s || 1, onTop, c: o.c };
    it.top = it.y + legs + h; L.push(it); if (!onTop && !o.keep) base = it; return it;
  };
  const put = (n, x, z, turn = 0, o = {}) => add(n, x, z, turn, o, false);
  const G = 0.12; // gap to the wall
  const S = (n, x, o = {}) => put(n, x, R.z0 + sz(n, o.s)[2] / 2 + G, 0, o);
  const N = (n, x, o = {}) => put(n, x, R.z1 - sz(n, o.s)[2] / 2 - G, 2, o);
  const W = (n, z, o = {}) => put(n, R.x0 + sz(n, o.s)[2] / 2 + G, z, 1, o);
  const E = (n, z, o = {}) => put(n, R.x1 - sz(n, o.s)[2] / 2 - G, z, 3, o);
  // on top of the last thing put on the floor (dx, dz from its centre). Small things; toys bump into them, ALEX does not
  const on = (n, dx = 0, dz = 0, o = {}) => add(n, base.x + dx, base.z + dz, o.turn ?? base.turn, { ...o, y: base.top + (o.up || 0) }, true);
  // nothing bumps into these: rugs, wall lamps, screens on walls
  const deco = (n, x, z, turn = 0, o = {}) => add(n, x, z, turn, { ...o, c: 'none', keep: true }, false);
  const hang = (n, x, z, o = {}) => deco(n, x, z, 0, { ...o, y: fy + 25 - sz(n, o.s)[1] - 0.05 }); // from the ceiling
  const U = Y.UF, B = Y.BF, A = Y.AF;

  // ===================== GROUND FLOOR =====================
  // ---- living room: the fireplace wall, a sofa and two chairs round the coffee table, books under the window ----
  room(-68, -14, -48, 10, 0);
  W('z:fireplace', -19); deco('z:tv', -64.1, -19, 1, { y: 15.6, s: 0.8 });
  W('speaker', -32); W('speaker', -6);
  put('loungeSofa', -43, -19, 3); deco('rugRectangle', -52, -19, 1);
  put('tableCoffee', -54, -19, 1); on('books', 0, -3); on('z:coffee-cup', 0.5, 3, { s: 0.45 }); on('z:plate', -1, 0.5, { s: 0.45 });
  put('loungeChair', -55, -36, 0); put('loungeChair', -55, -2, 2);
  put('sideTable', -36.5, -19, 1); on('lampRoundTable', 0, -3.2); on('books', 0, 2.5); on('plantSmall1', 0.3, 0);
  S('bookcaseOpenLow', -51); on('plantSmall2', -2, 0); on('books', 1.5, 0); S('bookcaseOpenLow', -43); on('radio'); S('bookcaseOpenLow', -35); on('plantSmall3', 1, 0); on('books', -2, 0);
  put('lampRoundFloor', -65, -45); put('pottedPlant', -17.3, -44.4); put('z:floor-lamp', -17.2, -14);
  N('bookcaseOpen', -62); N('bookcaseClosedWide', -24); on('books', -4, 0); on('lampSquareTable', 4, 0);
  put('loungeSofaOttoman', -30, -33); put('pillow', -26, -8, 1, { s: 1.4 });
  hang('z:ceiling-lamp', -44, -19);

  // ---- dining room: a long table for eight, the sideboard under the window ----
  room(-68, -14, 11.5, 48, 0);
  deco('z:wool-carpet', -42, 30);
  put('z:wood-kitchen-table', -42, 30, 0);
  for (const [dx, dz, s] of [[-7, 0, 0.5], [0, 0, 0.5], [7, 0, 0.5]]) { on('z:plate', dx, 3.8, { s }); on('z:plate', dx, -3.8, { s }); on('z:glass-cup', dx + 2.2, 2.6, { s: 0.7 }); on('z:glass-cup', dx + 2.2, -2.6, { s: 0.7 }); on('z:fork', dx - 2, 3.8, { s: 0.6 }); on('z:knife', dx - 2, -3.8, { s: 0.6 }); }
  on('z:bowl', 3.5, 0, { s: 1.2 }); on('z:milkjar', -3.5, 0, { s: 0.6 });
  for (const x of [-50, -42, -34]) { put('chairCushion', x, 38.6, 2); put('chairCushion', x, 21.4, 0); }
  put('chairCushion', -56.6, 30, 1); put('chairCushion', -27.4, 30, 3);
  W('cabinetTelevisionDoors', 30); on('lampRoundTable', 0, -5.5); on('plantSmall1', 0, 5.5); on('books', 0, 0, { turn: 0 });
  N('bookcaseClosedDoors', -24.5); put('pottedPlant', -31.5, 45); put('pottedPlant', -59.5, 44.5);
  S('sideTable', -24); on('s:bottle', -3, 0); on('s:bottle-large', -1.6, 0.4); on('s:bottle', 2.5, 0); on('z:glass-cup', 0.6, -0.6, { s: 0.7 });
  put('z:floor-lamp', -64.5, 15);
  hang('z:ceiling-lamp-5', -42, 30, { s: 0.8 });

  // ---- hall: coats by the door, a console, a bench at the back ----
  room(-12.5, 12.5, -48, 48, 0);
  deco('rugDoormat', 0, -44.5); put('coatRackStanding', -9.3, -39.5);
  E('sideTable', -38); on('lampSquareTable', 0, 3.4); on('plantSmall2', 0, -3.2); on('books', 0, 0, { turn: 0 });
  N('bench', 1); put('pottedPlant', -10, 45); put('pottedPlant', 10, 44.6);
  hang('z:ceiling-lamp', 0, -34); hang('z:ceiling-lamp', 0, 38);

  // ---- kitchen: counters along two walls, an island with stools, a breakfast table ----
  room(14, 68, 1.5, 48, 0);
  E('kitchenCabinet', 43.6); on('kitchenMicrowave', 0, 0, { turn: 3 });
  E('kitchenStove', 35.3); on('z:pot', 0.8, -2, { s: 0.5, turn: 0 }); on('z:fry-pan', 0, 2.2, { s: 0.38, turn: 0 }); deco('hoodLarge', 68 - 2.9, 35.3, 3, { y: 15.5 });
  E('kitchenCabinetDrawer', 27); on('kitchenCoffeeMachine', 0, 1.5, { turn: 3 }); on('z:coffee-cup', -1.5, -2.5, { s: 0.45 }); on('z:coffee-cup', 1, -3, { s: 0.45 });
  E('kitchenCabinet', 18.7); on('toaster', 0, 1.5, { turn: 3 }); on('kitchenBlender', 0.5, -2.2, { turn: 3 });
  E('kitchenFridgeLarge', 9.3);
  deco('kitchenCabinetUpper', 68 - 2.3, 27, 3, { y: 14.5 }); deco('kitchenCabinetUpper', 68 - 2.3, 18.7, 3, { y: 14.5 }); deco('kitchenCabinetUpperDouble', 68 - 2.3, 43.6, 3, { y: 14.5 });
  N('kitchenCabinetDrawer', 55.1); on('z:air-fryer', 0, 0.5, { s: 0.6, turn: 2 }); deco('kitchenCabinetUpper', 55.1, 48 - 2.3, 2, { y: 14.5 });
  N('kitchenCabinet', 22.2); on('z:plate', -1, 0, { s: 0.5 }); on('z:plate', -1, 0, { s: 0.5, up: 0.25 }); on('z:bowl', 2.2, 0.5);
  N('kitchenSink', 30.5); put('trashcan', 37, 45.2);
  for (const x of [27.7, 36, 44.3]) { put('kitchenBar', x, 22, 0); put('kitchenBar', x, 26.1, 2); }
  base = { x: 36, z: 24, top: sz('kitchenBar')[1], turn: 0 };
  on('z:plate', -8, 0, { s: 0.5 }); on('z:fork', -10.5, 0, { s: 0.6 }); on('z:glass-cup', -6, 1.6, { s: 0.7 }); on('z:bowl', -3.2, -1.6, { s: 0.9 }); on('z:knife', 5, -1, { s: 0.6 }); // the middle of the island is kept clear for the jar (src/hunt.js) on('z:milkjar', 9, 0.6, { s: 0.6 }); on('z:tea-cup', 6.5, 1.5, { s: 0.6 });
  for (const x of [30, 37, 44]) put('stoolBar', x, 16.6, 0);
  W('table', 10); on('z:plate', 0, -4, { s: 0.5 }); on('z:plate', 0, 4, { s: 0.5 }); on('z:tea-cup', 1.6, -1, { s: 0.6 }); on('z:spoon', -2, 4, { s: 0.6 });
  put('chair', 25, 6, 3); put('chair', 25, 14, 3);
  S('z:double-door-tall-cabinet', 37.6); S('z:single-door-tall-cabine', 45.3); deco('rugDoormat', 45, 45);
  hang('z:ceiling-lamp', 36, 24); hang('z:ceiling-lamp', 22, 10);

  // ---- study: the corner desk, walls of books, a sofa hiding the mouse hole ----
  room(14, 42, -48, 0, 0);
  put('deskCorner', 32.4, -38.4, 0); on('computerScreen', -2, -6.5, { turn: 0 }); on('computerKeyboard', -2, -3, { turn: 0 }); on('computerMouse', 2.5, -3, { turn: 0 }); on('z:desk-lamp', 6.5, 3, { s: 0.8, turn: 3 }); on('books', 6.5, -6.5, { turn: 1 });
  put('chairDesk', 28.5, -33.5, 2);
  E('bookcaseOpen', -15.5); E('bookcaseClosed', -7.6); put('pottedPlant', 39.5, -22.2);
  N('loungeDesignSofa', 26); put('pillow', 23, -12.5, 0);
  W('bookcaseClosed', -14);
  W('sideTable', -41); on('radio', 0, 2, { turn: 1 }); on('lampRoundTable', 0, -3.2);
  deco('rugSquare', 27, -20); put('loungeChair', 32, -20, 3);
  hang('z:ceiling-lamp', 27, -22);

  // ---- laundry: the way to the garage ----
  room(43.5, 68, -48, 0, 0);
  W('washer', -7.2); W('dryer', -15.2); deco('kitchenCabinetUpperDouble', 43.5 + 2.3, -11.2, 1, { y: 14.5 });
  W('kitchenSink', -33.5); put('cardboardBoxOpen', 47.4, -21.4, 0); put('pillowBlue', 47.4, -21.4, 0, { y: 0.4, c: 'none' });
  S('bookcaseOpen', 47.6); S('bench', 56); S('trashcan', 65.2);
  E('benchCushion', -12); deco('coatRack', 68 - 1.5, -12, 3, { y: 13 }); E('bookcaseClosed', -22);
  deco('rugDoormat', 64.5, -35, 1);
  hang('z:ceiling-lamp', 56, -24);

  // ---- garage: the car, a workbench, shelves of junk ----
  room(72, 120, -48, 10, 0);
  put('c:vehicle-suv', 93, -18, 2, { s: 10.5 });
  N('desk', 83.8); on('s:tool-hammer', -3, 0, { s: 0.6 }); on('s:tool-axe', 3, 0, { s: 0.6 }); N('s:workbench', 95.6);
  E('bookcaseOpen', -30); E('bookcaseOpen', -22); E('bookcaseClosed', -14);
  put('s:barrel', 116, 5.5); put('s:barrel', 115.5, -1.5); put('s:box-large', 113, -43, 1); put('s:box', 111.5, -43, 0, { y: sz('s:box-large')[1] }); put('cardboardBoxClosed', 74.6, -45.2); put('cardboardBoxClosed', 74.8, -45, 1, { y: sz('cardboardBoxClosed')[1] });
  put('trashcan', 75, -2.6); put('trashcan', 75, -8); put('s:resource-planks', 77.3, -19.5, 0); put('c:wheel-large', 81, -4.4, 0, { s: 10.5 }); put('s:tool-shovel', 73, -29, 1); put('z:basket-ball', 84, -40, 0, { s: 0.57 }); put('s:bucket', 74.2, 7.6);

  // ===================== UPSTAIRS =====================
  // ---- ALEX's room: the homework desk, the toy chest, a mess ----
  room(-68, -14, -48, 5, U);
  S('desk', SPOTS.desk.x); on('computerScreen', -4, -1.5, { turn: 0 }); on('lampSquareTable', 5.2, -2, { turn: 0 }); on('z:pencil', 3, 2, { s: 0.7 }); on('z:eraser', 4.2, 0.5, { s: 1.5 }); on('z:colored-pencil', 2.2, 2.6, { s: 0.8 });
  put('chairDesk', SPOTS.desk.x, SPOTS.desk.z + 7.5, 2);
  put('bedSingle', -62.3, -20, 0); put('cabinetBedDrawer', -65.2, -6); on('lampRoundTable');
  N('z:medium-wardrobe', -56);
  N('cabinetTelevision', -32); on('televisionModern', 0, 0.5); put('loungeSofaOttoman', -32, -9); put('pillowLong', -24, -8, 1, { s: 1.3 });
  E('bookcaseOpen', -29.5); E('bookcaseOpen', -37.5); put('cardboardBoxOpen', -24, -45.4);
  put('z:guitar', -15.6, -4, 3); put('z:bass-speakers', -16.4, 1.5, 3);
  deco('rugRound', -38, -20);
  put('z:basket-ball', -47, -9, 0, { s: 0.57 }); put('z:football', -27, -22, 0, { s: 0.65 }); put('z:baseball-bat', -50, -27, 1, { s: 0.85 }); put('z:boxing-gloves', -22, -14, 0, { s: 0.7 });
  put('bear', -49, -33, 3, { s: 0.45 }); put('books', -44, -12, 1); put('books', -30, -30); put('pillowBlue', -52, -14, 0, { s: 1.5 });
  put('c:vehicle-racer', -36, -28, 1); put('c:vehicle-monster-truck', -41, -6, 3); put('c:vehicle-speedster', -20, -24, 0); put('c:item-cone', -34, -24); put('c:item-cone', -38, -31);
  hang('z:ceiling-lamp', -40, -20);

  // ---- bathroom ----
  room(-68, -14, 6.5, 48, U);
  W('bathtub', 22); put('shower', -19.6, 12.3, 3); S('toilet', -34); S('z:cube-cabinet', -48);
  N('bathroomSinkSquare', -44); N('bathroomCabinetDrawer', -35.7); on('plantSmall3'); N('bathroomSinkSquare', -27.4);
  deco('bathroomMirror', -44, 48 - 1.5, 2, { y: U + 12 }); deco('bathroomMirror', -27.4, 48 - 1.5, 2, { y: U + 12 });
  W('bookcaseOpenLow', 40.5); deco('rugRound', -40, 27); put('trashcan', -41, 9.2); put('cardboardBoxOpen', -24, 23, 1); put('pottedPlant', -17, 26.5);
  hang('z:ceiling-lamp', -40, 27);

  // ---- the parents' room ----
  room(14, 68, -48, 5, U);
  E('bedDouble', -20); deco('rugRectangle', 44, -20, 1);
  E('cabinetBedDrawer', -32.4); on('lampRoundTable'); E('cabinetBedDrawer', -7.6); on('lampRoundTable');
  N('z:large-wardrobe', 44); S('z:wide-dresser', 40); on('televisionVintage', 3, 0); on('plantSmall2', -5.5, 0);
  put('z:mirror', 18, -44, 1); put('loungeChairRelax', 55.5, -40.5, 3); put('z:floor-lamp', 65.2, -45.2);
  W('bookcaseClosedDoors', -6); put('coatRackStanding', 17, -36); put('cardboardBoxOpen', 24, 2, 0); put('pillow', 30, -34, 1, { s: 1.3 });
  hang('z:ceiling-lamp', 40, -20);

  // ---- playroom: TV corner, toy shelves, the art table, a race track on the floor ----
  room(14, 68, 6.5, 48, U);
  S('loungeSofa', 52); put('tableCoffeeSquare', 52, 21); on('books'); deco('rugRectangle', 52, 27);
  N('cabinetTelevision', 52.5); on('televisionModern', 0, -0.5);
  E('bookcaseOpenLow', 19.5); on('bear', 0, 0, { s: 0.4, turn: 3 }); E('bookcaseOpenLow', 27.5); on('books', 0, 0); E('bookcaseOpen', 35.5);
  put('z:painting-canvas', 18.6, 13.2, 0, { s: 0.7 });
  put('tableCoffeeSquare', 29, 13); on('z:pencil', -2, 1, { s: 0.7 }); on('z:colored-pencil', -1, -2, { s: 0.8 }); on('z:glue', 2, 2, { s: 0.7 }); on('z:scissors', 2.5, -1.5, { s: 0.7 }); on('z:eraser', 0, 0.5, { s: 1.5 }); on('z:round-brush', 0.8, 2.6, { s: 0.7 });
  put('pillow', 29, 19.5, 0, { s: 1.4 }); put('pillowBlue', 34.5, 17, 1, { s: 1.5 });
  for (let i = 0; i < 3; i++) deco('c:track-narrow-straight', 24, 27 + i * 8.8 - 8.8, 0);
  deco('c:gate', 24, 18.5); put('c:vehicle-racer-low', 24, 23, 0); put('c:vehicle-truck', 27.5, 30, 2); put('c:vehicle-drag-racer', 20, 33, 0); put('c:item-cone', 28, 36); put('c:item-cone', 20.5, 38.5); put('c:item-box', 31, 26);
  put('cardboardBoxClosed', 64.5, 44.5); put('cardboardBoxClosed', 64.7, 44.7, 1, { y: U + sz('cardboardBoxClosed')[1] }); put('cardboardBoxOpen', 39.5, 45); put('bear', 65, 11, 3);
  put('z:volleyball-ball', 40, 34, 0, { s: 0.45 }); put('z:football', 47, 38, 0, { s: 0.65 }); put('z:americanfootball-ball', 35, 22, 0, { s: 0.7 });
  hang('z:ceiling-lamp', 40, 27);

  // ---- upstairs hall ----
  room(-12.5, 12.5, -48, 48, U);
  W('sideTable', -40); on('lampSquareTable', 0, 3.2); on('plantSmall3', 0, -3); S('bookcaseClosedWide', 1); on('books', -3, 0);
  E('benchCushion', -38); N('bookcaseOpen', -7); put('pottedPlant', 9.8, 45.3); deco('rugRectangle', -4.2, 2, 1, { s: 0.75 });
  hang('z:ceiling-lamp', -4, -30); hang('z:ceiling-lamp', 0, 38);

  // ===================== BASEMENT =====================
  room(-68, 68, -48, 48, B);
  // laundry corner and the old fridge
  S('washer', 24); S('dryer', 32); S('kitchenSink', 40); S('kitchenFridgeSmall', 50); S('washerDryerStacked', 60);
  put('s:barrel', 62, -30, 0, { s: 2, c: 'box' }); // the water heater
  // home gym
  deco('z:gymmat', 40, 30); deco('z:gymmat', 48.5, 30);
  put('z:barbell', 44.5, 21, 0, { s: 0.6 }); put('z:dumbell', 56, 24, 0, { s: 0.5 }); put('z:dumbell', 58.5, 26.5, 1, { s: 0.5 });
  put('z:punching-bag', 60, 40); put('z:boxing-gloves', 54.3, 37, 0, { s: 0.7 });
  N('sideTable', 40); on('z:protein-powder', -2, 0, { s: 0.8 }); on('radio', 2.5, 0); N('z:mirror', 52); put('benchCushionLow', 34, 38, 1);
  // the band and the old sofa
  S('cabinetTelevisionDoors', -44); on('televisionVintage'); put('z:three-seater-couch', -44, -20, 2); put('z:ottoman-coffe-table', -44, -33); on('books', 3, 1); on('z:plastic-cup', -3, -2, { s: 0.6 });
  deco('rugRectangle', -44, -30);
  put('z:drum-set', -20, -36, 3, { s: 0.9 }); put('z:bass', -16, -22, 3); put('z:guitar', -32.6, -46.9, 0); put('z:bass-speakers', -33.5, -40.5, 1); put('z:bass-speakers', 2.5, -46, 0); S('z:speakers', -6);
  put('loungeChair', -62, -27.5, 1); W('bookcaseOpen', -37.6); put('z:floor-lamp', -64.5, -45);
  // storage: shelves, boxes, the Christmas tree, old furniture
  N('bookcaseOpen', -2); N('bookcaseOpen', 6); N('bookcaseOpen', 14); N('bookcaseClosed', 22);
  put('cardboardBoxClosed', -18.4, 44.5); put('cardboardBoxClosed', -13.8, 44.8, 1); put('cardboardBoxClosed', -16.2, 44.6, 0, { y: B + sz('cardboardBoxClosed')[1] });
  put('s:box-large', -28, 44.4, 1); put('s:barrel', -38.4, 44); put('s:chest', -33, 36.5);
  put('cardboardBoxClosed', -39.4, 29.8); put('cardboardBoxClosed', -39.4, 36.4, 1); put('cardboardBoxOpen', -38.6, 23.4, 1);
  put('cardboardBoxClosed', -53.4, 19.5); put('cardboardBoxClosed', -48.6, 19.7, 1);
  put('c:tree-pine', 30, -22, 0, { s: 9 });
  put('table', 50, -14); on('cardboardBoxClosed', -4, 0); on('books', 4, 1); put('chair', 44, -6, 1); put('chair', 56, -7, 2); put('chair', 61, -12, 3);
  W('desk', 6); on('s:tool-hammer', 0, -3, { s: 0.6, turn: 0 }); on('s:tool-axe', 0, 3, { s: 0.6, turn: 0 }); W('s:workbench-grind', 17);
  put('s:bucket', -58, -6); put('s:box-open', 14, 20); put('s:box', 21.2, 22, 1);
  // storage racks back to back in the middle, the camping gear, sports stuff
  for (const x of [18, 25.9, 33.8]) { put('bookcaseOpen', x, 1.2, 0); put('bookcaseClosed', x, -3.7, 2); }
  put('s:tent', -34, 3, 1); put('s:bedroll', -35, 3, 0, { c: 'none' }); put('s:bedroll-packed', -23, 8, 1); put('s:bedroll-packed', -22.4, 1.8, 0); put('s:bucket', -24, -3);
  put('z:basket-ball', 8, 30, 0, { s: 0.57 }); put('z:football', 3, 24, 0, { s: 0.65 }); put('z:baseball-bat', 12, 36, 1, { s: 0.85 });
  put('s:barrel-open', 50.5, -37.5); put('s:box', 47, -30, 1); put('s:box-large-open', 38, -30); put('cardboardBoxClosed', 44.5, -37); put('s:resource-planks', 10, -30, 1);
  put('benchCushionLow', -52, -8, 0); put('pillowLong', -46, 2, 1, { s: 1.3 });
  // inside the hideout: junk the toys made home
  put('cardboardBoxOpen', -64, 28); put('books', -48, 44, 1); put('pillowBlue', -52, 46); // (the trailer's way out to the loose panel stays clear)

  // ===================== ATTIC (toys only) =====================
  room(-20, 20, -6, 32, A);
  put('cardboardBoxClosed', -16, -2); put('cardboardBoxClosed', -11, -2.5, 1); put('cardboardBoxClosed', -13.5, -2, 0, { y: A + sz('cardboardBoxClosed')[1] }); put('cardboardBoxOpen', 14, 28, 1);
  put('s:chest', 15, -1); put('televisionVintage', 4, 28.5, 2); put('bear', -15, 28, 1, { s: 0.6 }); put('chair', 10, 6, 3); deco('rugRound', 0, 10, 0, { s: 0.8 });
  put('bookcaseOpenLow', 17.4, 14, 3); put('books', 6, 16); put('pillow', -6, 24, 0, { s: 1.4 });

  // ===================== THE YARD (sized by height) =====================
  const yard = (file, x, z, h, turn, c) => L.push({ n: file, x, z, y: 0, turn, hh: h, c, legs: 0, yard: true });
  yard('kenney-suburban/tree-large', -70, 100, 90, 0, 'trunk'); yard('kenney-suburban/tree-large', 110, 130, 80, 1, 'trunk'); yard('kenney-suburban/tree-small', -20, 135, 45, 0, 'trunk');
  yard('kenney-suburban/tree-small', 95, 70, 40, 2, 'trunk'); yard('kenney-suburban/tree-large', -60, -80, 85, 0, 'trunk'); yard('kenney-suburban/tree-small', 60, -80, 45, 1, 'trunk');
  yard('kenney-nature/plant_bushLarge', -30, 60, 9, 0, 'box'); yard('kenney-nature/plant_bushLarge', 0, 58, 8, 1, 'box'); yard('kenney-nature/plant_bushDetailed', 75, 60, 7, 0, 'box');
  yard('kenney-nature/plant_bushLarge', -85, 140, 10, 2, 'box'); yard('kenney-nature/plant_bush', 20, 145, 6, 0, 'box'); yard('kenney-nature/plant_bushDetailed', 125, 100, 8, 1, 'box');
  yard('kenney-nature/flower_redA', 10, 70, 2.5, 0, 'none'); yard('kenney-nature/flower_yellowB', 14, 72, 2.5, 0, 'none'); yard('kenney-nature/flower_purpleA', 12, 75, 2.5, 0, 'none');
  yard('kenney-nature/rock_largeA', 70, 140, 6, 0, 'mesh'); yard('kenney-nature/log', -40, 120, 3, 1, 'mesh'); yard('kenney-nature/stump_round', 0, 110, 4, 0, 'mesh');
  yard('kenney-nature/grass_large', 30, 100, 2, 0, 'none'); yard('kenney-nature/grass_large', 50, 130, 2, 0, 'none'); yard('kenney-nature/grass_large', -10, 90, 2, 0, 'none');
  yard('kenney-suburban/building-type-c', -40, 240, 110, 2, 'none'); yard('kenney-suburban/building-type-f', 90, 245, 110, 2, 'none'); yard('kenney-suburban/building-type-k', 220, 0, 110, 3, 'none');
  yard('kenney-suburban/building-type-a', -200, 20, 110, 1, 'none'); yard('kenney-suburban/building-type-h', 0, -210, 110, 0, 'none');
  return L;
}

// where a thing is, for merging: one storey of one part of the house, so what is out of sight is not drawn
export const cellOf = c => Math.abs(c.x - 26) > 100 || Math.abs(c.z) > 56 ? 'yard' : (c.y < -3 ? 'B' : c.y < 27 ? 'G' : c.y < 54.5 ? 'U' : 'A') + (c.x < -13 ? 0 : c.x < 13 ? 1 : c.x < 70 ? 2 : 3) + (c.z < 0 ? 0 : 1);

// Loads and places everything in small steps, so the page never freezes: tick() is awaited between steps (kit's slicer),
// onProgress(0..1) feeds the loading bar. Returns the merged group; the caller adds it to the scene once its shaders are ready.
export async function furnish(H, physics, plan, { tick = () => { }, onProgress = () => { } } = {}) {
  const plain = new Map(); // unlit materials become lit ones (else they glow in the dark), shared by color
  // Zsky's plain colors are close to black: give wood, metal, glass and mats a color that shows in a dim house
  const TINT = [[/tv|screen/i, 0x101014], [/wood/i, 0x7a5638], [/metal|steel|iron/i, 0x8d9299], [/glass|mirror/i, 0xa9c9d8], [/mat\d|gym|bag|leather/i, 0x35558f], [/shade/i, 0xd9c9a0], [/fabric|cloth|cushion/i, 0x8a6a5c]];
  const tint = m => { const c = m.color; if (!c || m.map || Math.max(c.r, c.g, c.b) > 0.06) return c; const t = TINT.find(([re]) => re.test(m.name || '')); return new THREE.Color(t ? t[1] : 0x3a3a40); };
  const lit = m => { const col = tint(m), key = (col ? col.getHexString() : '') + (m.map ? m.map.uuid : ''); if (!plain.has(key)) plain.set(key, new THREE.MeshStandardMaterial({ color: col, map: m.map || null, roughness: 0.8 })); return plain.get(key); };
  const all = new THREE.Group(), legMat = new THREE.MeshStandardMaterial({ color: 0x3a2a20, roughness: 0.8 });
  const items = layout(plan), files = [...new Set(items.map(it => fileOf(it.n) + '.glb'))]; let done = 0;
  await preload(files.map(libUrl), p => onProgress(0.55 * p), tick); // each file fetched and opened once; lib() keeps it
  for (const it of items) {
    const o = await lib(fileOf(it.n) + '.glb'); const short = it.n;
    o.rotation.y = it.turn * Math.PI / 2; o.updateMatrixWorld(true);
    let b = new THREE.Box3().setFromObject(o);
    o.scale.setScalar(it.hh ? it.hh / Math.max(0.01, b.max.y - b.min.y) : scaleOf(it.n) * it.s); o.updateMatrixWorld(true);
    b = new THREE.Box3().setFromObject(o); o.position.set(it.x - (b.min.x + b.max.x) / 2, it.y + it.legs - b.min.y, it.z - (b.min.z + b.max.z) / 2); o.updateMatrixWorld(true);
    b = new THREE.Box3().setFromObject(o);
    const w = b.max.x - b.min.x, h = b.max.y - b.min.y, d = b.max.z - b.min.z, c = new THREE.Vector3((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2);
    // what bumps into it
    const kind = it.c || (it.onTop ? (Math.max(w, d) > 0.7 && h > 0.25 ? 'box' : 'none') : h < 0.5 ? 'none' : MESH.test(short) ? 'mesh' : 'box');
    const span = Math.max(w, d), big = !it.yard && !it.onTop && kind !== 'none' && h >= 2.2 && span >= 7.5 && (span >= 12 || !CLUTTER.test(short));
    const both = it.yard || (big && kind === 'box' && !it.legs); // one plain box serves ALEX and the toys alike
    o.traverse(m => { if (m.isMesh) { m.material = lit(m.material); m.castShadow = h > 3; m.receiveShadow = true; if (kind === 'mesh') physics.staticMesh(m, it.yard ? undefined : GROUPS.toyOnly); } });
    if (kind === 'trunk') physics.staticBox({ size: [w * 0.12, h, w * 0.12], pos: c.toArray() });
    if (kind === 'box') physics.staticBox({ size: [w, h, d], pos: c.toArray(), groups: both ? undefined : GROUPS.toyOnly });
    if (big && !both) physics.staticBox({ size: [w, h + it.legs, d], pos: [c.x, it.y + (h + it.legs) / 2, c.z], groups: GROUPS.alexOnly });
    if (it.legs) { // four feet, and a plate under the body so nothing gets up inside it
      const lw = Math.min(0.7, w / 6), ins = 0.25;
      for (const lx of [b.min.x + ins, b.max.x - ins - lw]) for (const lz of [b.min.z + ins, b.max.z - ins - lw]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(lw, it.legs, lw), legMat); leg.position.set(lx + lw / 2, it.y + it.legs / 2, lz + lw / 2); leg.castShadow = true; all.add(leg); physics.staticBox({ size: [lw, it.legs, lw], pos: leg.position.toArray(), groups: GROUPS.toyOnly }); }
      physics.staticBox({ size: [w, 0.3, d], pos: [c.x, it.y + it.legs + 0.15, c.z], groups: GROUPS.toyOnly });
    }
    // toys can climb anything they bump into that stands on a floor
    if (kind !== 'none' && kind !== 'trunk' && !it.onTop && h >= 1.2 && !/building|tree/.test(short)) H.nets.push({ min: { x: b.min.x, y: it.y, z: b.min.z }, max: { x: b.max.x, y: b.max.y, z: b.max.z }, kind: 'shell', hollow: HOLLOW.test(short), under: it.legs ? it.y + it.legs : 0 });
    H.props.push({ name: short, box: b, floor: it.y, legs: it.legs, big, kind, onTop: !!it.onTop }); all.add(o);
    onProgress(0.55 + 0.3 * ++done / items.length); await tick();
  }
  const merged = await mergeStaticAsync(all, { bake: true, cell: cellOf }, tick); merged.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  onProgress(0.9); H.furniture = merged; return merged;
}
