// ---------- how a body moves: soft starts and stops, hopping, and (for toys) climbing ----------
// Climbing is on "nets": the outside faces of a climbable thing's box (and the inside faces of a hollow one),
// or anywhere inside a shaft or ladder. Nothing grabs by itself: a toy grabs by holding jump next to a net.
//   on a net:  jump or push toward it = up · nothing = hang on · crouch = slide down · pull away = let go
//   from on top: sneak (crouch) off the edge = catch the side and slide down it
// At the top the toy is carried over the edge onto whatever is there.
export const CLIMB = 4.2;   // climbing speed, units a second
const REACH = 0.5;          // how far from a face a toy can still hold on, beyond its own radius

// the net this point is on, or null. `only` = { net, side } keeps a climbing toy on the face it grabbed
export function netAt(nets, x, y, z, r, only) {
  let best = null;
  for (const N of nets) {
    if (only && only.net !== N) continue;
    if (y < N.min.y - 0.15 || y > N.max.y + 0.3) continue;
    if (N.kind === 'volume') { if (x > N.min.x && x < N.max.x && z > N.min.z && z < N.max.z) return { net: N, side: 0, nx: 0, nz: 0, d: 0 }; continue; }
    const cx = Math.max(N.min.x, Math.min(N.max.x, x)), cz = Math.max(N.min.z, Math.min(N.max.z, z)), d = Math.hypot(x - cx, z - cz);
    if (d > 1e-4) { // outside its footprint: on the outer faces
      if (d > r + REACH || (only && only.side !== 1)) continue;
      if (!best || d < best.d) best = { net: N, side: 1, nx: (x - cx) / d, nz: (z - cz) / d, d };
    } else if (N.hollow && !(only && only.side !== -1)) { // inside a box or a bathtub: on the inner faces
      const w = [[x - N.min.x, 1, 0], [N.max.x - x, -1, 0], [z - N.min.z, 0, 1], [N.max.z - z, 0, -1]].sort((a, b) => a[0] - b[0])[0];
      if (w[0] <= r + REACH + 0.5 && (!best || w[0] < best.d)) best = { net: N, side: -1, nx: w[1], nz: w[2], d: w[0] };
    }
  }
  return best;
}

// body: a physics.character. S: its SIZE entry. nets: () => the house's nets (toys only, else null)
export function createMover({ body, S, gravity, nets }) {
  const M = { body, vx: 0, vz: 0, grab: null, armed: false, onNet: null, landed: 0, prev: body.feet(), cur: body.feet() };
  const letGo = () => { M.grab = null; M.armed = false; };

  // one physics step. inp: { mx, mz: where I want to go (world, length 0..1), speed, jump: held, pressed: jump went down, crouch: held }
  M.step = (dt, inp) => {
    const C = body, f = C.feet(), list = nets ? nets() : null;
    M.prev = f;
    if (inp.pressed) M.armed = true; if (!inp.jump) M.armed = false;
    let hit = list ? netAt(list, f.x, f.y, f.z, S.r, M.grab) : null;
    if (M.grab && !hit) { if (M.over) { M.vx = -M.over.nx * 3.4; M.vz = -M.over.nz * 3.4; } letGo(); hit = netAt(list, f.x, f.y, f.z, S.r); } // lost the net: over the top, or off its end
    M.over = null;
    M.onNet = hit;
    // grab: jump held since a fresh press, next to a net, and not rising faster than a climb (so a jump flows into a climb)
    // or crouch held while dropping past one: sneak off the edge of a table and you lower yourself down its side
    const lower = hit && hit.net.kind === 'shell' && inp.crouch && C.vy < -0.5 && f.y > hit.net.min.y + 0.6;
    if (!M.grab && hit && !C.grounded && (lower || (M.armed && inp.jump && C.vy <= CLIMB))) { M.grab = { net: hit.net, side: hit.side }; M.vx = M.vz = 0; M.over = null; }

    if (M.grab) {
      const nx = hit.nx, nz = hit.nz, shell = hit.net.kind === 'shell', into = -(inp.mx * nx + inp.mz * nz);
      if (shell && into < -0.5 && !inp.jump && !inp.crouch) letGo(); // pulled away from it
      else {
        let up = inp.crouch ? -CLIMB * 1.5 : (inp.jump || into > 0.3) ? CLIMB : 0;
        const along = inp.mx * nx + inp.mz * nz, k = S.walk * 0.6; // sideways along the face (anywhere, inside a shaft)
        let hx = (inp.mx - along * nx) * k, hz = (inp.mz - along * nz) * k;
        if (shell && up > 0 && f.y >= hit.net.max.y - 0.05) { if (f.y > hit.net.max.y + 0.12) up = 0; hx -= nx * 3.4; hz -= nz * 3.4; M.over = { nx, nz }; } // over the edge
        else if (shell && hit.side === 1 && hit.d > S.r + 0.12) { hx -= nx * 1.2; hz -= nz * 1.2; } // drift in to the face
        C.vy = up - gravity * dt; // cancels this step's gravity
        C.move(hx, hz, dt, 0);
        if (C.grounded && up <= 0) letGo();
        return;
      }
    }
    // on foot or in the air: ease toward the speed I want, hop when jump is pressed (and keep hopping while it is held)
    const rate = C.grounded ? S.accel : S.air, k = 1 - Math.exp(-rate * dt);
    M.vx += (inp.mx * inp.speed - M.vx) * k; M.vz += (inp.mz * inp.speed - M.vz) * k;
    const jump = S.jump && C.grounded && M.armed && inp.jump ? S.jump : 0;
    const vyBefore = C.vy, was = C.grounded;
    C.move(M.vx, M.vz, dt, jump);
    if (C.grounded && !was) M.landed = vyBefore;
  };
  // where to draw me between two physics steps (alpha: how far into the next step the screen is)
  M.after = () => { M.cur = body.feet(); };
  M.at = alpha => ({ x: M.prev.x + (M.cur.x - M.prev.x) * alpha, y: M.prev.y + (M.cur.y - M.prev.y) * alpha, z: M.prev.z + (M.cur.z - M.prev.z) * alpha });
  M.teleported = () => { M.prev = M.cur = body.feet(); M.vx = M.vz = 0; letGo(); };
  return M;
}
