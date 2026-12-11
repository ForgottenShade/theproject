// Castles (in the capitals) and fortresses (out in the country, src/game/Sites.js).
//
// Laid out after real plans (Conwy, Hohenzollern, keeps on a rise): no two alike, never a plain box.
// A castle is a home for a ruler:
//   - an irregular ring of curtain wall (6 to 9 sides, two squares thick) with round towers at the
//     corners and along the longer sides, a moat all round, castle grounds (lawn and trees) beyond it;
//   - a twin-towered gatehouse (south) with a drawbridge, and a postern (a small side gate) on the
//     east or west with its own footbridge;
//   - a cross wall splits it in two, like Conwy: the outer ward by the gate, where the garrison lives
//     and works (guardroom, barracks, armoury, stables, smithy, granary, storehouse, brewhouse,
//     kennels, a training yard with dummies and butts, a well), and behind a smaller gate flanked by
//     two towers the inner ward, the ruler's own (the keep, the kitchens and bakehouse beside it, the
//     chapel, a privy garden and a well);
//   - the buildings stand against the walls (and against each other, sharing a wall) so the middle of
//     each ward stays open; each has a door onto the ward and the furniture of its trade;
//   - the keep: the great hall with the throne and long tables, a buttery and a stair hall; above it
//     the lord's chambers (with windows), and above those the roof, behind battlements. The prison
//     (src/game/Jail.js) is under it; the way down is in the hall.
//   - a wall-walk runs along the top of the curtain and the cross wall, through every tower (climb the
//     stairs < in any tower).
// A fortress is a soldiers' place, built to hold ground rather than to live in:
//   - a star fort: four to six sides, a thick wall with an arrowhead bastion at each corner, a dry
//     ditch all round, one gate between two towers;
//   - the commander's hall (two storeys) at the back, the parade ground with the flag in the middle,
//     and the garrison's buildings against the walls all round: barracks, a mess hall, an armoury (the
//     quartermaster sells arms), a guardroom, storehouses, a powder store, stables, a smithy, an
//     infirmary, a chapel, a training yard;
//   - stone steps up to the wall-walk.
// Castle.build lays it all out in a rectangle of the map and returns what's where.
var Castle = {
  TILES: {
    moat:       { ch: "~", fg: "#7ab8f0", bg: "#173a5e", passable: false, vary: 12 },
    ditch:      { ch: "░", fg: "#6a5a40", bg: "#2a2216", passable: false, vary: 10 },
    dbridge:    { ch: "=", fg: "#e0b880", bg: "#4a3420", passable: true, vary: 4 },
    portcullis: { ch: "╬", fg: "#b8b8c0", bg: "#3a3a40", passable: true, vary: 0 },
    tfloor:     { ch: ".", fg: "#a8a8b0", bg: "#34343a", passable: true, vary: 6, alt: ",", indoor: true },
    table:      { ch: "═", fg: "#d09860", bg: "#3b2a18", passable: false, vary: 0, indoor: true },
    cot:        { ch: "─", fg: "#d8c8a0", bg: "#3b2a18", passable: true, vary: 0, indoor: true },
    altar:      { ch: "†", fg: "#ffe080", bg: "#3a2a4a", passable: false, vary: 0, indoor: true },
    pew:        { ch: "≡", fg: "#b08048", bg: "#3b2a18", passable: true, vary: 0, indoor: true },
    rack:       { ch: "/", fg: "#d8d8e8", bg: "#3b2a18", passable: false, vary: 0, indoor: true },
    crate:      { ch: "■", fg: "#c09050", bg: "#3b2a18", passable: false, vary: 8, indoor: true },
    desk:       { ch: "π", fg: "#e0b070", bg: "#4a2c10", passable: false, vary: 0, indoor: true },
    well:       { ch: "o", fg: "#90d0ff", bg: "#2a3a4a", passable: false, vary: 0 },
    dummy:      { ch: "¥", fg: "#d8b070", bg: "#3e3426", passable: false, vary: 0 },
    target:     { ch: "◎", fg: "#ff6a40", bg: "#3e3426", passable: false, vary: 0 },
    flag:       { ch: "¶", fg: "#ff5050", bg: "#3a3a40", passable: false, vary: 0 },
    garden:     { ch: '"', fg: "#80d060", bg: "#1e3a18", passable: true, vary: 10, alt: "*" },
    yard:       { ch: ".", fg: "#b09a78", bg: "#3e3426", passable: true, vary: 8, alt: "," }
  },
  register: function () {
    for (var k in this.TILES) { Tiles[k] = Object.assign(Tiles[k] || {}, this.TILES[k]); }
    Floors.register();
    if (typeof Homes !== "undefined") { Homes.register(); } // chairs, barrels, cupboards
  },

  // The buildings: [kind, name, outer width, outer height, ward, near]. Placed in this order, each
  // against a wall (curtain, keep or another building) as near as it can to what it serves: "gate"
  // (the gate passage), "keep" (the keep's door), "hall" (the commander's), "postern", or anywhere ("").
  CASTLE_BUILDINGS: [
    ["kitchens", "Kitchens", 10, 7, "inner", "keep"], ["chapel", "Chapel", 9, 8, "inner", ""],
    ["guardroom", "Guardroom", 8, 6, "outer", "gate"], ["stables", "Castle stables", 13, 6, "outer", "gate"],
    ["barracks", "Barracks", 15, 6, "outer", ""], ["armoury", "Armoury", 9, 5, "outer", "gate"],
    ["smithy", "Smithy", 8, 6, "outer", ""], ["granary", "Granary", 9, 6, "outer", ""],
    ["bakehouse", "Bakehouse", 8, 5, "inner", "keep"], ["store", "Storehouse", 9, 5, "outer", ""],
    ["brewhouse", "Brewhouse", 8, 5, "outer", ""], ["kennels", "Kennels", 7, 5, "outer", "postern"]],
  FORT_BUILDINGS: [
    ["barracks", "Barracks", 16, 6, "outer", ""], ["barracks", "Barracks", 16, 6, "outer", ""], ["barracks", "Barracks", 16, 6, "outer", ""],
    ["mess", "Mess hall", 13, 7, "outer", "hall"], ["armoury", "Armoury", 10, 6, "outer", "gate"], ["guardroom", "Guardroom", 8, 6, "outer", "gate"],
    ["store", "Storehouse", 10, 5, "outer", ""], ["powder", "Powder and arrow store", 8, 5, "outer", ""], ["stables", "Stables", 12, 6, "outer", "gate"],
    ["smithy", "Smithy", 8, 6, "outer", ""], ["infirmary", "Infirmary", 10, 6, "outer", "hall"], ["chapel", "Chapel", 8, 7, "outer", "hall"],
    ["barracks", "Barracks", 16, 6, "outer", ""]],
  // Every castle (or fortress) has these; the rest are built if they fit.
  MUST: { kitchens: 1, chapel: 1, guardroom: 1, barracks: 1, armoury: 1, stables: 1, mess: 1 },
  STYLES: ["wards", "motte", "courtyard", "quadrangle"],

  // Lay out a castle (opts.kind "castle") or a fortress ("fortress") in the rectangle X0..X1, Y0..Y1.
  // opts: { kind, level (for the upper floors), outside: the tile round it (default road) }.
  // Returns { left, right, top, bottom, gate, courtyard, keep, throneSpot, towers, buildings, ... } or null.
  // A layout that doesn't work out is wiped and tried again (a new shape).
  build: function (cells, X0, Y0, X1, Y1, opts) {
    this.register();
    var saved = {};
    for (var x = X0; x <= X1; x++) { for (var y = Y0; y <= Y1; y++) { saved[x + "," + y] = cells[x + "," + y]; } }
    for (var t = 0; t < 40; t++) {
      var c = this._try(cells, X0, Y0, X1, Y1, opts);
      if (c) { c.tries = t + 1; return c; }
      for (var k in saved) { if (saved[k]) { cells[k] = saved[k]; } else { delete cells[k]; } }
    }
    return null;
  },

  // The outline: a polygon (vertices round the middle) filling -1..1 both ways, its bottom side flat
  // (for the gate) and centred on the middle.
  _outline: function (fort, n, rmin) {
    var U = function () { return ROT.RNG.getUniform(); };
    var raw = [];
    if (fort) {
      for (var k = 0; k < n; k++) { var a = Math.PI / 2 + Math.PI / n + 2 * Math.PI * k / n; raw.push([Math.cos(a), Math.sin(a)]); }
    } else {
      // Two vertices make the flat south front; the rest go round at uneven angles and distances.
      var d = 0.26 + U() * 0.14, step = (2 * Math.PI - 2 * d) / (n - 1);
      raw.push([Math.cos(Math.PI / 2 + d), Math.sin(Math.PI / 2 + d)]);
      for (var i = 1; i < n - 1; i++) {
        var a2 = Math.PI / 2 + d + step * i + (U() - 0.5) * step * 0.6, r = (rmin || 0.72) + U() * (1 - (rmin || 0.72));
        raw.push([r * Math.cos(a2), r * Math.sin(a2)]);
      }
      raw.push([Math.cos(Math.PI / 2 - d), Math.sin(Math.PI / 2 - d)]);
    }
    var xs = raw.map(function (p) { return p[0]; }), ys = raw.map(function (p) { return p[1]; });
    var y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
    var sx = Math.max(-Math.min.apply(null, xs), Math.max.apply(null, xs));
    return raw.map(function (p) { return [p[0] / sx, -1 + 2 * (p[1] - y0) / (y1 - y0)]; });
  },

  _try: function (cells, X0, Y0, X1, Y1, opts) {
    var fort = opts.kind === "fortress", self = this;
    var R = function (a, b) { return ROT.RNG.getUniformInt(a, b); };
    var U = function () { return ROT.RNG.getUniform(); };
    var set = function (x, y, t) { cells[x + "," + y] = Tiles.make(t, x, y); };
    var type = function (x, y) { var c = cells[x + "," + y]; return c ? c.type : null; };
    var inRect = function (x, y) { return x >= X0 && x <= X1 && y >= Y0 && y <= Y1; };
    var GP = City.pal || City.GARDENS.temperate;
    var M = 3; // moat / ditch width
    var TR = 3; // a wall tower's radius
    var BL = fort ? 11 : 0; // a bastion's point sticks out this far past the corner
    var pad = M + (fort ? BL + 1 : TR + 1);
    // (A castle's south front sits close to the street: the gate towers stand out into the moat.)
    var padS = fort ? pad : M + 2;
    var cx = Math.floor((X0 + X1) / 2), rx = (X1 - X0) / 2 - pad, ry = (Y1 - Y0 - pad - padS) / 2, my = Y0 + pad + ry;
    if (rx < 20 || ry < 12) { return null; }
    // A castle's style (after the reference plans): "wards" (a cross wall splits an outer ward from the
    // inner, like Conwy), "motte" (the keep on its own walled mound inside the bailey, like a shell keep),
    // "courtyard" (one ward ringed by its buildings round an open court with a fountain), "quadrangle"
    // (a square-towered rectangle). Each is drawn at its own size within the box.
    var style = fort ? "fort" : opts.style || this.forceStyle || ROT.RNG.getItem(this.STYLES); // (forceStyle: the selftest's shots)
    if (style === "quadrangle") { rx *= 0.72 + U() * 0.22; ry *= 0.85 + U() * 0.15; }
    else if (style === "courtyard") { rx *= 0.76 + U() * 0.18; }
    else if (style === "motte") { rx *= 0.88 + U() * 0.12; }
    if (rx < 20 || ry < 12) { return null; }
    var unit = fort ? this._outline(true, ROT.RNG.getItem([4, 5, 5, 6, 6])) : style === "quadrangle" ? this._outline(true, 4) :
      style === "courtyard" ? this._outline(false, R(5, 7), 0.9) : this._outline(false, R(6, 9), 0.72);
    var squareTowers = style === "quadrangle";
    var poly = unit.map(function (p) { return [cx + 0.5 + p[0] * rx, my + p[1] * ry]; });
    var cen = [cx + 0.5, my];
    var inPoly = function (x, y) {
      var px = x + 0.5, py = y + 0.5, inside = false;
      for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        var a = poly[i], b = poly[j];
        if ((a[1] > py) !== (b[1] > py) && px < (b[0] - a[0]) * (py - a[1]) / (b[1] - a[1]) + a[0]) { inside = !inside; }
      }
      return inside;
    };
    // Arrowhead bastions (a fortress): at each corner a point facing out, its faces angled back to two
    // shoulders, then a narrower neck joining the walls (so the flanks can fire along the walls).
    var inShape = function (shape, px, py) {
      var inside = false;
      for (var i = 0, j = shape.length - 1; i < shape.length; j = i++) {
        var a = shape[i], b = shape[j];
        if ((a[1] > py) !== (b[1] > py) && px < (b[0] - a[0]) * (py - a[1]) / (b[1] - a[1]) + a[0]) { inside = !inside; }
      }
      return inside;
    };
    var bastions = !fort ? [] : poly.map(function (v) {
      var dx = v[0] - cen[0], dy = v[1] - cen[1], l = Math.sqrt(dx * dx + dy * dy), d = [dx / l, dy / l], pp = [-d[1], d[0]];
      var at = function (a, b) { return [v[0] + d[0] * a + pp[0] * b, v[1] + d[1] * a + pp[1] * b]; };
      return [at(-BL * 0.8, 0), at(-1, -BL * 0.45), at(BL * 0.25, -BL * 0.95), at(BL, 0), at(BL * 0.25, BL * 0.95), at(-1, BL * 0.45)];
    });
    var inMask = function (x, y) {
      if (inPoly(x, y)) { return true; }
      return bastions.some(function (b) { return inShape(b, x + 0.5, y + 0.5); });
    };
    var mask = {}, l0 = {}, l1 = {}, k;
    for (var x = X0 + M + 1; x < X1 - M; x++) { for (var y = Y0 + M + 1; y < Y1 - M; y++) { if (inMask(x, y)) { mask[x + "," + y] = true; } } }
    var any8 = function (x, y, fn) { for (var d = 0; d < 8; d++) { if (fn(x + ROT.DIRS[8][d][0], y + ROT.DIRS[8][d][1])) { return true; } } return false; };
    var all8 = function (x, y, fn) { return !any8(x, y, function (a, b) { return !fn(a, b); }); };
    for (k in mask) {
      var q = k.split(",").map(Number);
      if (any8(q[0], q[1], function (a, b) { return !mask[a + "," + b]; })) { l0[k] = true; }
    }
    for (k in mask) {
      var q1 = k.split(",").map(Number);
      if (!l0[k] && any8(q1[0], q1[1], function (a, b) { return l0[a + "," + b]; })) { l1[k] = true; }
    }
    // Moat (or ditch): everything within M squares of the walls.
    var wet = {}, frontier = Object.keys(l0);
    for (var step = 0; step < M; step++) {
      var nextF = [];
      frontier.forEach(function (fk) {
        var p = fk.split(",").map(Number);
        for (var d = 0; d < 8; d++) {
          var nx = p[0] + ROT.DIRS[8][d][0], ny = p[1] + ROT.DIRS[8][d][1], nk = nx + "," + ny;
          if (!inRect(nx, ny) || mask[nk] || wet[nk]) { continue; }
          wet[nk] = true; nextF.push(nk);
        }
      });
      frontier = nextF;
    }
    var WET = fort ? "ditch" : "moat", outside = opts.outside || "road";
    for (var gx = X0; gx <= X1; gx++) {
      for (var gy = Y0; gy <= Y1; gy++) {
        var gk = gx + "," + gy;
        set(gx, gy, l0[gk] || l1[gk] ? "cwall" : mask[gk] ? "cobble" : wet[gk] ? WET : outside);
      }
    }
    var castle = { kind: opts.kind, style: style, left: X0, right: X1, top: Y0, bottom: Y1, outline: poly, towers: [], buildings: [], wells: [], plans: [] };
    // The box round the curtain wall (without a fortress's bastions).
    castle.wall = [Math.round(cx + 0.5 - rx), Math.round(my - ry), Math.round(cx + 0.5 + rx), Math.round(my + ry)];
    var interior = function (x, y) { var kk = x + "," + y; return mask[kk] && !l0[kk] && !l1[kk]; };
    var iy0 = Infinity, iy1 = -Infinity;
    for (k in mask) { if (!l0[k] && !l1[k]) { var yy = +k.split(",")[1]; iy0 = Math.min(iy0, yy); iy1 = Math.max(iy1, yy); } }
    var reserved = {}; // squares buildings must keep off (lanes, doorways, the parade ground)
    var reserve = function (x0, y0, x1, y1) { for (var rx2 = x0; rx2 <= x1; rx2++) { for (var ry2 = y0; ry2 <= y1; ry2++) { reserved[rx2 + "," + ry2] = true; } } };
    var towerAt = {}; // squares that are part of a tower

    // Towers: a round tower (a ring of wall with a stone floor inside), stairs up to a lookout platform.
    var tower = function (tx, ty, r, name) {
      var ring = [], inside = [], disc = {};
      var R2 = (r + 0.35) * (r + 0.35);
      for (var dx = -r; dx <= r; dx++) { for (var dy = -r; dy <= r; dy++) { if (squareTowers || dx * dx + dy * dy <= R2) { disc[dx + "," + dy] = true; } } }
      for (var dk in disc) {
        var p = dk.split(",").map(Number);
        var edge = ROT.DIRS[8].some(function (o) { return !disc[(p[0] + o[0]) + "," + (p[1] + o[1])]; }); // (no way out diagonally)
        (edge ? ring : inside).push([tx + p[0], ty + p[1]]);
      }
      if (ring.concat(inside).some(function (c) { return !inRect(c[0], c[1]) || towerAt[c.join(",")]; })) { return null; }
      ring.forEach(function (c) { set(c[0], c[1], "cwall"); towerAt[c.join(",")] = true; });
      inside.forEach(function (c) { set(c[0], c[1], "tfloor"); towerAt[c.join(",")] = true; });
      var t = { name: name || "Tower", rect: [tx - r, ty - r, tx + r, ty + r], inside: inside, ring: ring, center: [tx, ty] };
      castle.towers.push(t);
      return t;
    };
    // A door from the tower onto open ground (the ward), the stairs on the far side inside.
    var towerDoor = function (t) {
      var best = null, bd = Infinity, ins = {};
      t.inside.forEach(function (c) { ins[c.join(",")] = true; });
      t.ring.forEach(function (c) {
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (o) {
          if (!ins[(c[0] - o[0]) + "," + (c[1] - o[1])]) { return; } // the floor must be right behind the door
          // Out onto the ward, or through the inner face of the curtain (a short passage) to it.
          var ox = c[0] + o[0], oy = c[1] + o[1], via = [];
          while (l1[ox + "," + oy] && !towerAt[ox + "," + oy] && type(ox, oy) === "cwall" && via.length < 2) { via.push([ox, oy]); ox += o[0]; oy += o[1]; }
          if (type(ox, oy) !== "cobble" || !interior(ox, oy) || towerAt[ox + "," + oy]) { return; }
          var dd = Math.abs(ox - cen[0]) + Math.abs(oy - cen[1]) * 1.5 + via.length * 6;
          if (dd < bd) { bd = dd; best = [c, [ox, oy], via]; }
        });
      });
      if (!best) { return false; }
      set(best[0][0], best[0][1], "bdoor");
      best[2].forEach(function (v) { set(v[0], v[1], "cobble"); });
      t.door = best[0];
      reserve(best[1][0] - 1, best[1][1] - 1, best[1][0] + 1, best[1][1] + 1);
      var far = null, fd = -1;
      t.inside.forEach(function (c) { var d2 = Math.abs(c[0] - t.door[0]) + Math.abs(c[1] - t.door[1]); if (d2 > fd) { fd = d2; far = c; } });
      t.stairs = far;
      castle.plans.push({ kind: "tower", rect: t.rect, stairs: far, ring: t.ring, inside: t.inside });
      return true;
    };

    // ---- The gate (south) ----
    // The passage runs up from the moat through the wall at the middle of the flat south front.
    var wallTop = null;
    for (var sy = Math.floor(my); sy <= Y1; sy++) { if (l0[cx + "," + sy] || l1[cx + "," + sy]) { wallTop = sy; break; } }
    if (wallTop === null) { return null; }
    var gateY = wallTop;
    while (l0[cx + "," + (gateY + 1)] || l1[cx + "," + (gateY + 1)]) { gateY++; }
    for (var px = cx - 1; px <= cx + 1; px++) {
      for (var py = wallTop; py <= gateY; py++) { set(px, py, py === gateY ? "portcullis" : "cobble"); }
      for (var by = gateY + 1; by <= Y1 && (type(px, by) === WET || type(px, by) === "cwall"); by++) { set(px, by, "dbridge"); }
    }
    castle.gate = [cx, gateY];
    castle.gateOutside = [cx, gateY + 1];
    var gateIn = [cx, wallTop - 1];
    if (!interior(gateIn[0], gateIn[1])) { return null; }
    reserve(cx - 2, wallTop - 3, cx + 2, Y1);
    if (!tower(cx - 2 - TR, gateY, TR, "Gatehouse tower") || !tower(cx + 2 + TR, gateY, TR, "Gatehouse tower")) { return null; }

    // ---- Towers round the curtain ----
    // On every corner, and along any side long enough to want one between.
    var placed = [[cx - 2 - TR, gateY], [cx + 2 + TR, gateY]];
    var tryTower = function (x, y, name) {
      x = Math.round(x); y = Math.round(y);
      if (placed.some(function (p) { return Math.abs(p[0] - x) + Math.abs(p[1] - y) < 2 * TR + 5; })) { return; }
      // Sit the tower on the wall: the nearest wall square to the spot.
      var best = null, bd = Infinity;
      for (var dx = -4; dx <= 4; dx++) { for (var dy = -4; dy <= 4; dy++) {
        var kk = (x + dx) + "," + (y + dy);
        if (!l1[kk] && !l0[kk]) { continue; }
        var dd = dx * dx + dy * dy - (l1[kk] ? 0.5 : 0); // (on the inner face, so the tower opens onto the ward)
        if (dd < bd) { bd = dd; best = [x + dx, y + dy]; }
      } }
      if (!best || Math.abs(best[0] - cx) <= 2 + TR && best[1] > my) { return; } // keep off the gate passage
      if (tower(best[0], best[1], TR, name)) { placed.push(best); }
    };
    if (!fort) {
      poly.forEach(function (v) { tryTower(v[0] - 0.5, v[1] - 0.5, "Corner tower"); });
      for (var vi = 0; vi < poly.length; vi++) {
        var a = poly[vi], b = poly[(vi + 1) % poly.length], len = Math.sqrt((a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]));
        var nT = Math.floor(len / 19);
        for (var ti = 1; ti <= nT; ti++) { var f = ti / (nT + 1); tryTower(a[0] + (b[0] - a[0]) * f - 0.5, a[1] + (b[1] - a[1]) * f - 0.5, "Wall tower"); }
      }
      if (castle.towers.length < 8 || !castle.towers.some(function (t) { return t.name === "Corner tower"; })) { return null; }
    }

    // ---- Inside ----
    var wardCells = { inner: {}, outer: {} };
    var courtCells = function (pred) {
      var out = [];
      for (var kk in mask) {
        if (l0[kk] || l1[kk] || towerAt[kk]) { continue; }
        var p = kk.split(",").map(Number);
        if (type(p[0], p[1]) === "cobble" && (!pred || pred(p[0], p[1]))) { out.push(p); }
      }
      return out;
    };
    var K = null, hallRect = null;
    if (!fort) {
      // The keep against the north wall: as far up as it fits, in the middle (a motte's is smaller and
      // squarer, a quadrangle's a long range across the north side).
      var Kw = style === "motte" ? 2 * R(10, 11) + 1 : style === "quadrangle" ? 2 * R(12, 14) + 1 : 2 * R(11, 13) + 1;
      var Kh = style === "quadrangle" ? R(10, 11) : R(11, 13);
      var K0 = cx - (Kw - 1) / 2, K2 = K0 + Kw - 1, K1 = null;
      var fitsAt = function (y0) {
        for (var x2 = K0 - 1; x2 <= K2 + 1; x2++) { for (var y2 = y0; y2 < y0 + Kh; y2++) { if (!interior(x2, y2) || towerAt[x2 + "," + y2]) { return false; } } }
        return true;
      };
      for (var ky = iy0; ky < iy1 - Kh; ky++) { if (fitsAt(ky)) { K1 = ky; break; } }
      if (K1 === null) { return null; }
      K = [K0, K1, K2, K1 + Kh - 1];
      var cross = [], ys = null, inInner = null, gateCells = {};
      if (style === "wards") {
        // The cross wall between the wards, a few squares below the keep.
        ys = K[3] + R(5, 8);
        if (iy1 - (ys + 2) < 13) { ys = K[3] + 4; }
        if (ys - iy0 > (iy1 - iy0) * 0.66 || iy1 - (ys + 2) < 13) { return null; }
        for (var wx = X0; wx <= X1; wx++) {
          if (interior(wx, ys) && !towerAt[wx + "," + ys]) { set(wx, ys, "cwall"); cross.push([wx, ys]); }
          if (interior(wx, ys + 1) && !towerAt[wx + "," + (ys + 1)]) { set(wx, ys + 1, "cwall"); cross.push([wx, ys + 1]); }
        }
        set(cx, ys, "portcullis"); set(cx, ys + 1, "cobble");
        gateCells[cx + "," + ys] = true;
        inInner = function (x, y) { return y < ys; };
      } else if (style === "motte") {
        // The mound: an oval wall round the keep, open to the north wall, its gate facing the bailey.
        var ea = (Kw - 1) / 2 + R(5, 8), eb = (Kh - 1) / 2 + R(3, 5), ecy = (K[1] + K[3]) / 2 + 1;
        var eIn = function (x, y, a, b) { var dx = (x - cx) / a, dy = (y - ecy) / b; return dx * dx + dy * dy <= 1; };
        ys = Math.floor(ecy + eb);
        if (iy1 - ys < 13) { return null; }
        for (var ex = cx - Math.ceil(ea) - 1; ex <= cx + Math.ceil(ea) + 1; ex++) {
          for (var ey = Math.floor(ecy - eb) - 1; ey <= ys + 1; ey++) {
            if (!interior(ex, ey) || towerAt[ex + "," + ey] || !eIn(ex, ey, ea, eb) || eIn(ex, ey, ea - 2.3, eb - 2.3)) { continue; }
            if (ex >= K[0] - 1 && ex <= K[2] + 1 && ey >= K[1] && ey <= K[3]) { continue; }
            set(ex, ey, "cwall"); cross.push([ex, ey]);
          }
        }
        // The gate: through the ring straight below the keep's door.
        var gyTop = null, gyBot = null;
        for (var gy2 = K[3] + 1; gy2 <= ys + 2; gy2++) { if (type(cx, gy2) === "cwall") { if (gyTop === null) { gyTop = gy2; } gyBot = gy2; } }
        if (gyTop === null) { return null; }
        for (var gy3 = gyTop; gy3 <= gyBot; gy3++) { set(cx, gy3, gy3 === gyBot ? "portcullis" : "cobble"); gateCells[cx + "," + gy3] = true; }
        ys = gyBot;
        inInner = function (x, y) { return eIn(x, y, ea - 2.3, eb - 2.3); };
        cross = cross.filter(function (c) { return c[0] !== cx || c[1] < gyTop || c[1] > gyBot; });
      }
      if (ys !== null) {
        castle.innerGate = [cx, ys];
        castle.crossWall = ys;
        if (!tower(cx - 3, ys, 2, "Inner tower") || !tower(cx + 3, ys, 2, "Inner tower")) { return null; }
        castle.cross = cross.filter(function (c) { return !towerAt[c.join(",")]; });
      }
      courtCells(function (x, y) { return x < K[0] || x > K[2] || y < K[1] || y > K[3]; }).forEach(function (c) { wardCells[inInner && inInner(c[0], c[1]) ? "inner" : "outer"][c.join(",")] = true; });
      if (!inInner) { wardCells.inner = wardCells.outer; } // one ward: everything in it
      castle.inner = [X0, iy0, X1, ys !== null ? ys + 1 : iy1]; // the ruler's ward (all of it in a courtyard castle)
      // The keep: the great hall in the middle (the throne at its head), a buttery to one side, the
      // stair hall to the other.
      for (var kx = K[0]; kx <= K[2]; kx++) {
        for (var ky2 = K[1]; ky2 <= K[3]; ky2++) { set(kx, ky2, kx === K[0] || kx === K[2] || ky2 === K[1] || ky2 === K[3] ? "cwall" : "tfloor"); }
      }
      var side = Math.max(5, Math.round((K[2] - K[0]) * 0.2));
      var Lw = K[0] + side + 1, Rw = K[2] - side - 1;
      for (var sy2 = K[1] + 1; sy2 < K[3]; sy2++) { set(Lw, sy2, "cwall"); set(Rw, sy2, "cwall"); }
      set(Lw, K[3] - 2, "bdoor"); set(Rw, K[3] - 2, "bdoor");
      set(cx, K[3], "bdoor");
      set(cx, K[1] + 1, "throne");
      for (var ty = K[1] + 4; ty <= K[3] - 3; ty++) { if ((ty - K[1]) % 4) { set(cx - 3, ty, "table"); set(cx + 3, ty, "table"); } }
      // The buttery: a hearth, barrels and a cupboard; the stair hall: a rack of arms by the stairs.
      set(K[0] + 1, K[3] - 1, "hearth"); set(K[0] + 1, K[1] + 1, "barrel"); set(K[0] + 2, K[1] + 1, "barrel"); set(K[0] + 3, K[1] + 1, "cupboard");
      var keepStairs = [K[2] - 1, K[1] + 1];
      set(Rw + 1, K[1] + 1, "rack"); set(Rw + 2, K[1] + 1, "rack");
      castle.plans.push({ kind: "room", rect: K, stairs: keepStairs, floors: 2, top: "roof", split: true, beds: 3, shelves: 4, name: "Keep" });
      var hall = [];
      for (var hx = Lw + 1; hx < Rw; hx++) { for (var hy = K[1] + 1; hy < K[3]; hy++) { if (type(hx, hy) === "tfloor") { hall.push([hx, hy]); } } }
      castle.keep = { kind: "keep", name: "Keep", inside: hall, left: K[0] + 1, right: K[2] - 1, top: K[1] + 1, bottom: K[3] - 1, doors: [[cx, K[3]]], late: true };
      castle.keepRect = K;
      castle.throneSpot = [cx, K[1] + 2];
      // The way from the keep door (through the inner gate) to the gate.
      reserve(cx - 2, K[3] + 1, cx + 2, wallTop - 1);
      // The inner ward's wall must shut it off but for its gate.
      if (inInner) {
        var seenI = {}, stI = [[cx, K[3] + 1]], leak = false;
        seenI[stI[0].join(",")] = true;
        while (stI.length && !leak) {
          var pI = stI.pop();
          for (var dI = 0; dI < 8; dI++) {
            var nxI = pI[0] + ROT.DIRS[8][dI][0], nyI = pI[1] + ROT.DIRS[8][dI][1], nkI = nxI + "," + nyI;
            if (seenI[nkI] || !mask[nkI] || gateCells[nkI]) { continue; }
            var cI = cells[nkI];
            if (!cI || !cI.passable) { continue; }
            if (wardCells.outer[nkI]) { leak = true; break; }
            seenI[nkI] = true; stI.push([nxI, nyI]);
          }
        }
        if (leak) { return null; }
      }
    } else {
      courtCells().forEach(function (c) { wardCells.outer[c.join(",")] = true; });
      // The commander's hall at the back (north), in the middle, as far up as it fits.
      var Hw = 2 * R(10, 11) + 1, Hh = 9, H1 = null, H0x = cx - (Hw - 1) / 2;
      for (var hy0 = iy0; hy0 < iy1 - Hh; hy0++) {
        var ok = true;
        for (var hx0 = H0x - 1; hx0 <= H0x + Hw && ok; hx0++) { for (var hy1 = hy0; hy1 < hy0 + Hh; hy1++) { if (!interior(hx0, hy1)) { ok = false; break; } } }
        if (ok) { H1 = hy0; break; }
      }
      if (H1 === null) { return null; }
      var Hr = [H0x, H1, H0x + Hw - 1, H1 + Hh - 1];
      hallRect = Hr;
      for (var hx2 = Hr[0]; hx2 <= Hr[2]; hx2++) {
        for (var hy2 = Hr[1]; hy2 <= Hr[3]; hy2++) { set(hx2, hy2, hx2 === Hr[0] || hx2 === Hr[2] || hy2 === Hr[1] || hy2 === Hr[3] ? "bwall" : "floor"); }
      }
      set(cx, Hr[3], "bdoor");
      var ow2 = Hr[0] + 8;
      for (var oy2 = Hr[1] + 1; oy2 < Hr[3]; oy2++) { set(ow2, oy2, "bwall"); }
      set(ow2, Hr[3] - 2, "bdoor");
      set(Hr[0] + 3, Hr[1] + 2, "desk"); set(Hr[0] + 1, Hr[1] + 1, "shelf"); set(Hr[0] + 2, Hr[1] + 1, "shelf");
      for (var tx2 = ow2 + 3; tx2 < Hr[2] - 3; tx2++) { set(tx2, Hr[1] + 3, "table"); }
      var hallStairs = [Hr[2] - 1, Hr[1] + 1];
      castle.plans.push({ kind: "room", rect: Hr, stairs: hallStairs, floors: 1, split: true, beds: 2, shelves: 3, name: "Commander's hall" });
      castle.hall = { kind: "hall", name: "Commander's hall", left: Hr[0] + 1, right: Hr[2] - 1, top: Hr[1] + 1, bottom: Hr[3] - 1, doors: [[cx, Hr[3]], [ow2, Hr[3] - 2]], late: true, inside: [] };
      for (var ax = Hr[0] + 1; ax < ow2; ax++) { for (var ay = Hr[1] + 1; ay < Hr[3]; ay++) { if (type(ax, ay) === "floor") { castle.hall.inside.push([ax, ay]); } } }
      castle.office = castle.hall.inside.slice();
      reserve(Hr[0] - 1, Hr[1] - 1, Hr[2] + 1, Hr[3] + 1);
      // The parade ground: the middle, between the hall and the gate, kept clear.
      var pmy = Math.round((Hr[3] + wallTop) / 2), phw = Math.max(12, Math.min(22, Math.round(rx * 0.42))), phh = Math.max(4, Math.min(7, Math.round((wallTop - Hr[3]) * 0.2)));
      var P = [cx - phw, pmy - phh, cx + phw, pmy + phh];
      for (var fx = P[0]; fx <= P[2]; fx++) { for (var fy = P[1]; fy <= P[3]; fy++) { if (!interior(fx, fy)) { return null; } } }
      reserve(P[0] - 1, P[1] - 1, P[2] + 1, P[3] + 1);
      reserve(cx - 2, Hr[3] + 1, cx + 2, P[1]);
      reserve(cx - 2, P[3], cx + 2, wallTop - 1);
      for (var fx2 = P[0]; fx2 <= P[2]; fx2++) { for (var fy2 = P[1]; fy2 <= P[3]; fy2++) { if ((fx2 === P[0] || fx2 === P[2] || fy2 === P[1] || fy2 === P[3]) && U() < 0.5) { set(fx2, fy2, "yard"); } } }
      set(cx, pmy, "flag");
      castle.flag = [cx, pmy];
      castle.parade = { kind: "parade", name: "Parade ground", inside: [] };
      for (var fx3 = P[0] + 1; fx3 < P[2]; fx3++) { for (var fy3 = P[1] + 1; fy3 < P[3]; fy3++) { if (type(fx3, fy3) === "cobble") { castle.parade.inside.push([fx3, fy3]); } } }
    }

    // ---- The postern (castle): a small gate on the east or west side of the outer ward ----
    if (!fort) {
      var dir = U() < 0.5 ? -1 : 1, ps = null;
      var py0 = Math.round(((castle.crossWall || K[3]) + 2 + wallTop) / 2);
      for (var tries = 0; tries < 24 && !ps; tries++) {
        var pyy = py0 + (tries % 2 ? 1 : -1) * Math.ceil((tries % 12) / 2), wd = tries >= 12 ? -dir : dir;
        var xx = cx, path = [];
        while (inRect(xx, pyy) && interior(xx, pyy)) { xx += wd; }
        while (inRect(xx, pyy) && (l0[xx + "," + pyy] || l1[xx + "," + pyy])) { path.push([xx, pyy]); xx += wd; }
        if (path.length < 2 || path.length > 4 || type(xx, pyy) !== WET) { continue; }
        if (path.concat([[xx, pyy], [path[0][0] - wd, pyy]]).some(function (c) { return [-1, 0, 1].some(function (o) { return towerAt[c[0] + "," + (c[1] + o)]; }); })) { continue; }
        if (type(path[0][0] - wd, pyy) !== "cobble") { continue; }
        ps = { path: path, dir: wd, y: pyy };
      }
      if (ps) {
        ps.path.forEach(function (c, i) { set(c[0], c[1], i === ps.path.length - 1 ? "portcullis" : "cobble"); });
        var ex = ps.path[ps.path.length - 1][0] + ps.dir;
        while (type(ex, ps.y) === WET) { set(ex, ps.y, "dbridge"); ex += ps.dir; }
        while (inRect(ex, ps.y)) { set(ex, ps.y, "road"); ex += ps.dir; }
        castle.postern = ps.path[ps.path.length - 1].slice();
        castle.posternIn = [ps.path[0][0] - ps.dir, ps.y];
        reserve(castle.posternIn[0] - 2, ps.y - 2, castle.posternIn[0] + 2, ps.y + 2);
      }
    }

    // Doors into the towers, before anything is built in front of them.
    // A wall tower with no way in from the ward (behind the keep, in a tight corner) is built solid.
    for (var tj = castle.towers.length - 1; tj >= 0; tj--) {
      var tw = castle.towers[tj];
      if (towerDoor(tw)) { continue; }
      if (tw.name !== "Wall tower" && tw.name !== "Corner tower") { return null; }
      tw.inside.forEach(function (c) { set(c[0], c[1], "cwall"); });
      castle.towers.splice(tj, 1);
    }
    if (!fort && (castle.towers.length < 8 || !castle.towers.some(function (t) { return t.name === "Corner tower"; }))) { return null; }

    // Stone steps up to the wall-walk (a fortress), spread round the walls, before anything is built there.
    var steps = [];
    if (fort) {
      var cand = courtCells(function (x5, y5) { return !reserved[x5 + "," + y5]; }).filter(function (c) {
        return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(function (d) { var kk = (c[0] + d[0]) + "," + (c[1] + d[1]); return l1[kk] && !towerAt[kk]; });
      });
      for (var si2 = cand.length - 1; si2 > 0; si2--) { var sj = Math.floor(U() * (si2 + 1)); var st = cand[si2]; cand[si2] = cand[sj]; cand[sj] = st; }
      cand.forEach(function (c) {
        if (steps.length >= 6 || steps.some(function (s2) { return Math.abs(s2[0] - c[0]) + Math.abs(s2[1] - c[1]) < 30; })) { return; }
        steps.push(c);
        reserve(c[0] - 1, c[1] - 1, c[0] + 1, c[1] + 1);
      });
      castle.steps = steps;
      if (steps.length < 3) { return null; }
    }

    // ---- Buildings against the walls ----
    // Everything must stay reachable from the gate: the tower doors, the keep or hall, every building's door.
    var must = castle.towers.map(function (t) { return t.door; });
    if (castle.keep) { must.push(castle.keep.doors[0], castle.throneSpot); }
    if (castle.hall) { must.push(castle.hall.doors[0]); }
    if (castle.postern) { must.push(castle.postern); }
    if (castle.steps) { must = must.concat(castle.steps); }
    var reachAll = function () {
      var seen = {}, queue = [castle.gateOutside];
      seen[castle.gateOutside.join(",")] = true;
      for (var i = 0; i < queue.length; i++) {
        var p = queue[i];
        for (var d = 0; d < 8; d++) {
          var nx = p[0] + ROT.DIRS[8][d][0], ny = p[1] + ROT.DIRS[8][d][1], nk = nx + "," + ny;
          if (seen[nk] || !inRect(nx, ny)) { continue; }
          var c = cells[nk];
          if (!c || !c.passable) { continue; }
          seen[nk] = true; queue.push([nx, ny]);
        }
      }
      return must.every(function (m) { return seen[m.join(",")]; });
    };
    if (!reachAll()) { return null; }
    var anchors = { gate: gateIn, keep: K ? [cx, K[3]] : null, hall: hallRect ? [cx, hallRect[3]] : null, postern: castle.posternIn || gateIn };
    var wardMid = {};
    ["inner", "outer"].forEach(function (w) {
      var n = 0, sx = 0, sy3 = 0;
      for (var kk in wardCells[w]) { var p = kk.split(",").map(Number); sx += p[0]; sy3 += p[1]; n++; }
      wardMid[w] = n ? [sx / n, sy3 / n] : cen;
    });
    var solid = function (x, y) { var t = type(x, y); return t === "cwall" || t === "bwall"; };
    var openAt = function (x, y, ward) { return type(x, y) === "cobble" && !reserved[x + "," + y] && ward[x + "," + y]; };
    // A courtyard (or quadrangle) castle: a fountain in the middle of the court
    // (first, so the buildings stand round it).
    if (style === "courtyard" || style === "quadrangle") {
      var fm = wardMid.outer, best = null, bd = Infinity;
      for (var fdx = -18; fdx <= 18; fdx++) {
        for (var fdy = -10; fdy <= 10; fdy++) {
          var fx0 = Math.round(fm[0]) + fdx - 2, fy0 = Math.round(fm[1]) + fdy - 1, okF = true;
          for (var qx = fx0 - 1; qx <= fx0 + 5 && okF; qx++) { for (var qy = fy0 - 1; qy <= fy0 + 3; qy++) { if (!openAt(qx, qy, wardCells.outer)) { okF = false; break; } } }
          if (okF && Math.abs(fdx) + Math.abs(fdy) < bd) { bd = Math.abs(fdx) + Math.abs(fdy); best = [fx0, fy0]; }
        }
      }
      if (best) {
        City.feature(cells, best[0], best[1], best[0] + 4, best[1] + 2, "fountain", set);
        reserve(best[0] - 1, best[1] - 1, best[0] + 5, best[1] + 3);
        castle.court = best;
      } else { return null; } // the court is the point of this style: try again
    }
    var specs = fort ? this.FORT_BUILDINGS : this.CASTLE_BUILDINGS;
    var made = {};
    specs.forEach(function (s) {
      var tryOk = function (bb) {
        must.push(bb.doors[0]);
        if (reachAll()) { return true; }
        must.pop();
        return false;
      };
      var b = self._place(cells, wardCells[s[4]], reserved, s, wardMid[s[4]], anchors[s[5]] || null, type, solid, tryOk);
      // No room in the inner ward (a small mound): the outer ward will do.
      if (!b && s[4] === "inner" && wardCells.inner !== wardCells.outer) { b = self._place(cells, wardCells.outer, reserved, s, wardMid.outer, anchors[s[5]] || null, type, solid, tryOk); }
      if (b) { castle.buildings.push(b); made[s[0]] = true; }
    });
    for (var mk in self.MUST) { if (specs.some(function (s) { return s[0] === mk; }) && !made[mk]) { return null; } }

    // ---- The open ground ----
    var shuffle = function (arr) { for (var i2 = arr.length - 1; i2 > 0; i2--) { var j = Math.floor(U() * (i2 + 1)); var tmp = arr[i2]; arr[i2] = arr[j]; arr[j] = tmp; } return arr; };
    // The biggest clear rectangle of cobbles in a ward, with a clear square all round (a yard or a garden).
    var clearRect = function (ward, minW, minH, maxW, maxH) {
      var best = null, ba = 0;
      for (var kk in ward) {
        var p = kk.split(",").map(Number);
        for (var w2 = maxW; w2 >= minW; w2--) {
          for (var h2 = maxH; h2 >= minH; h2--) {
            if (w2 * h2 <= ba) { continue; }
            var okR = true;
            for (var x3 = p[0] - 1; x3 <= p[0] + w2 && okR; x3++) { for (var y3 = p[1] - 1; y3 <= p[1] + h2; y3++) { if (!openAt(x3, y3, ward)) { okR = false; break; } } }
            if (okR) { ba = w2 * h2; best = [p[0], p[1], p[0] + w2 - 1, p[1] + h2 - 1]; }
          }
        }
      }
      return best;
    };
    var placedDeco = [];
    var deco = function (spots, kinds, gap) {
      kinds.forEach(function (d) {
        var spot = spots.find(function (c) {
          if (type(c[0], c[1]) !== "cobble" && type(c[0], c[1]) !== "yard" || reserved[c.join(",")]) { return false; }
          if (placedDeco.some(function (p) { return Math.abs(p[0] - c[0]) + Math.abs(p[1] - c[1]) < gap; })) { return false; }
          return all8(c[0], c[1], function (a, b2) { var t2 = type(a, b2); return t2 === "cobble" || t2 === "yard"; });
        });
        if (!spot) { return; }
        set(spot[0], spot[1], d);
        placedDeco.push(spot);
        if (d === "well") { castle.wells.push(spot); }
      });
    };
    // A training yard in the outer ward: beaten earth, dummies and archery butts.
    var tyard = clearRect(wardCells.outer, 7, 4, fort ? 16 : 12, fort ? 7 : 6);
    if (tyard) {
      for (var yx = tyard[0]; yx <= tyard[2]; yx++) { for (var yy2 = tyard[1]; yy2 <= tyard[3]; yy2++) { set(yx, yy2, "yard"); } }
      var row = []; for (var yx2 = tyard[0] + 1; yx2 < tyard[2]; yx2++) { row.push([yx2, tyard[1] + 1]); }
      var nd = Math.max(2, Math.floor((tyard[2] - tyard[0]) / 4)), dk2 = [];
      for (var di = 0; di < nd; di++) { dk2.push(di % 2 ? "target" : "dummy"); }
      deco(row, dk2, 3);
      castle.trainingYard = { kind: "yard", name: "Training yard", left: tyard[0], right: tyard[2], top: tyard[1], bottom: tyard[3], inside: [] };
      for (var yx3 = tyard[0]; yx3 <= tyard[2]; yx3++) { for (var yy3 = tyard[1]; yy3 <= tyard[3]; yy3++) { if (type(yx3, yy3) === "yard") { castle.trainingYard.inside.push([yx3, yy3]); } } }
      reserve(tyard[0] - 1, tyard[1] - 1, tyard[2] + 1, tyard[3] + 1);
    }
    // A well in each ward, near its middle (a fortress has a second).
    ["outer", "inner"].forEach(function (w) {
      var m = wardMid[w];
      var spots = Object.keys(wardCells[w]).map(function (kk) { return kk.split(",").map(Number); });
      spots.sort(function (a, b2) { return Math.abs(a[0] - m[0]) + Math.abs(a[1] - m[1]) - Math.abs(b2[0] - m[0]) - Math.abs(b2[1] - m[1]); });
      deco(fort ? shuffle(spots) : spots, fort ? ["well", "well"] : ["well"], fort ? 12 : 4);
    });

    // Green: a privy garden in the inner ward, a grove or a herb garden where there's room in the
    // outer; the rest of the inner ward laid to lawn with beds and trees beside the paths.
    var greens = fort ? [["outer", "garden"]] : style === "courtyard" || style === "quadrangle" ? [["outer", "fountain"], ["outer", "garden"], ["outer", "grove"], ["outer", "garden"]] :
      [["inner", "garden"], ["outer", "grove"], ["inner", "fountain"], ["outer", "garden"], ["inner", "garden"]];
    var madeGreen = castle.court ? 1 : 0; // (the court's own fountain)
    greens.forEach(function (g) {
      var r = clearRect(wardCells[g[0]], 4, 3, 7, 4);
      if (!r) { return; }
      City.feature(cells, r[0], r[1], r[2], r[3], g[1], set);
      reserve(r[0] - 1, r[1] - 1, r[2] + 1, r[3] + 1);
      madeGreen++;
    });
    castle.gardens = madeGreen;
    var soft = { cobble: 1, garden: 1 };
    soft[GP.ground] = 1; soft[GP.flower] = 1; soft[GP.tree] = 1;
    if (castle.keep && wardCells.inner !== wardCells.outer) {
      var lawn = new ROT.Noise.Simplex();
      Object.keys(wardCells.inner).forEach(function (kk) {
        var c = kk.split(",").map(Number), x4 = c[0], y4 = c[1];
        if (type(x4, y4) !== "cobble" || Math.abs(x4 - cx) <= 1 || reserved[kk] && Math.abs(x4 - cx) <= 2) { return; }
        if (lawn.get(x4 / 7, y4 / 5) < -0.2) { return; }
        if (any8(x4, y4, function (a, b2) { return !soft[type(a, b2)]; })) { return; }
        var r2 = U();
        set(x4, y4, r2 < 0.06 ? GP.tree : r2 < 0.18 ? GP.flower : GP.ground);
      });
      castle.innerCourt = Object.keys(wardCells.inner).map(function (kk) { return kk.split(",").map(Number); })
        .filter(function (c) { var t = type(c[0], c[1]); return t === "cobble" || t === GP.ground; });
    }
    // Castle grounds (a capital): lawn and trees between the moat and the street; the approach road
    // from the gate and the path from the postern stay clear.
    if (!fort && opts.grounds !== false) { // (a capital's city builds right up to the moat instead: opts.grounds false)
      var nearWet = function (x, y) { for (var dx = -1; dx <= 1; dx++) { for (var dy = -1; dy <= 1; dy++) { var t = type(x + dx, y + dy); if (t === WET || t === "dbridge") { return true; } } } return false; };
      var gn = new ROT.Noise.Simplex();
      for (var ox = X0 + 1; ox < X1; ox++) {
        for (var oy = Y0 + 1; oy < Y1; oy++) {
          if (type(ox, oy) !== outside || Math.abs(ox - cx) <= 2 && oy > gateY) { continue; }
          if (castle.posternIn && Math.abs(oy - castle.posternIn[1]) <= 1) { continue; }
          if (nearWet(ox, oy)) { continue; }
          var r3 = U(), n3 = gn.get(ox / 6, oy / 4);
          set(ox, oy, n3 > 0.35 && r3 < 0.45 || r3 < 0.03 ? GP.tree : r3 < 0.08 ? GP.flower : GP.ground);
        }
      }
    }

    // ---- The wall-walk ----
    // All round the top of the curtain (and the cross wall), through the towers; a fortress has the
    // stone steps (above), a castle the stairs in its towers.
    var walk = Object.keys(l1).map(function (k6) { return k6.split(",").map(Number); }).concat(castle.cross || []);
    var parapet = Object.keys(l0).map(function (k7) { return k7.split(",").map(Number); });
    castle.plans.push({ kind: "walk", walk: walk, parapet: parapet, stairs: steps });

    // The courtyard: the open ground of the outer ward (where the guards drill and stand about).
    var open = { cobble: 1, yard: 1 };
    castle.courtyard = { kind: fort ? "fortress" : "castle", name: fort ? "Fortress courtyard" : "Castle courtyard", inside: [] };
    for (var kk2 in wardCells.outer) { var pc = kk2.split(",").map(Number); if (open[type(pc[0], pc[1])] && !(castle.parade && reserved[kk2] && Math.abs(pc[0] - cx) > 2)) { castle.courtyard.inside.push(pc); } }
    if (!this._reachable(cells, castle)) { return null; }
    return castle;
  },

  // Find the best spot for building s against a wall in the ward and build it there. ok(b) says
  // whether it can stay (everything still reachable); if not it's taken down and the next spot tried.
  _place: function (cells, ward, reserved, s, mid, anchor, type, solid, ok) {
    var self = this, kind = s[0], name = s[1];
    var cands = [], xs = [], ys = [];
    for (var kk in ward) { var p = kk.split(",").map(Number); xs.push(p[0]); ys.push(p[1]); }
    if (!xs.length) { return null; }
    var bx0 = Math.min.apply(null, xs) - 1, bx1 = Math.max.apply(null, xs) + 1, by0 = Math.min.apply(null, ys) - 1, by1 = Math.max.apply(null, ys) + 1;
    var free = function (x, y) { return ward[x + "," + y] && type(x, y) === "cobble" && !reserved[x + "," + y]; };
    // Running totals over the box (summed-area tables): free squares, and free-or-building-wall squares.
    var BW = bx1 - bx0 + 2, BH = by1 - by0 + 2, sF = new Int32Array(BW * BH), sE = new Int32Array(BW * BH), sB = new Int32Array(BW * BH);
    for (var yy = 1; yy < BH; yy++) {
      for (var xx = 1; xx < BW; xx++) {
        var gx = bx0 + xx - 1, gy = by0 + yy - 1, f = free(gx, gy) ? 1 : 0, bw = type(gx, gy) === "bwall" ? 1 : 0, i0 = yy * BW + xx;
        sF[i0] = f + sF[i0 - 1] + sF[i0 - BW] - sF[i0 - BW - 1];
        sE[i0] = (f || bw ? 1 : 0) + sE[i0 - 1] + sE[i0 - BW] - sE[i0 - BW - 1];
        sB[i0] = bw + sB[i0 - 1] + sB[i0 - BW] - sB[i0 - BW - 1];
      }
    }
    var sum = function (S, x0, y0, x1, y1) { // inclusive, map coordinates
      var a = x0 - bx0, b = y0 - by0, c = x1 - bx0 + 1, d = y1 - by0 + 1;
      return S[d * BW + c] - S[b * BW + c] - S[d * BW + a] + S[b * BW + a];
    };
    [[s[2], s[3]], [s[3], s[2]]].forEach(function (sh, si) {
      var w = sh[0], h = sh[1];
      for (var x0 = bx0; x0 + w - 1 <= bx1; x0++) {
        for (var y0 = by0; y0 + h - 1 <= by1; y0++) {
          var x1 = x0 + w - 1, y1 = y0 + h - 1;
          // Inside: open ground. The walls: open ground, or a wall shared with another building.
          if (sum(sF, x0 + 1, y0 + 1, x1 - 1, y1 - 1) !== (w - 2) * (h - 2) || sum(sE, x0, y0, x1, y1) !== w * h) { continue; }
          var shared = sum(sB, x0, y0, x1, y1);
          // How much of it backs onto a wall: each side counts the squares with a wall just behind them.
          var back = [0, 0, 0, 0], lens = [w - 2, w - 2, h - 2, h - 2];
          for (var bx = x0 + 1; bx < x1; bx++) {
            if (solid(bx, y0 - 1) || type(bx, y0) === "bwall") { back[0]++; }
            if (solid(bx, y1 + 1) || type(bx, y1) === "bwall") { back[1]++; }
          }
          for (var by = y0 + 1; by < y1; by++) {
            if (solid(x0 - 1, by) || type(x0, by) === "bwall") { back[2]++; }
            if (solid(x1 + 1, by) || type(x1, by) === "bwall") { back[3]++; }
          }
          var bestSide = 0;
          for (var bs = 0; bs < 4; bs++) { bestSide = Math.max(bestSide, back[bs] / lens[bs]); }
          if (bestSide < 0.6) { continue; }
          var contact = back[0] + back[1] + back[2] + back[3];
          var mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
          var score = contact * 1.5 + shared * 0.5 - (anchor ? Math.sqrt((mx - anchor[0]) * (mx - anchor[0]) + (my - anchor[1]) * (my - anchor[1])) * 0.6 : 0) + ROT.RNG.getUniform() * 3 - si * 0.5;
          cands.push([score, x0, y0, w, h, shared]);
        }
      }
    });
    cands.sort(function (a, b) { return b[0] - a[0]; });
    for (var i = 0; i < cands.length && i < 40; i++) {
      var c = cands[i], x0b = c[1], y0b = c[2], wb = c[3], hb = c[4];
      // A door onto open ground, on the side facing the middle of the ward.
      var doors = [];
      for (var dx = x0b + 1; dx < x0b + wb - 1; dx++) { doors.push([dx, y0b, 0, -1]); doors.push([dx, y0b + hb - 1, 0, 1]); }
      for (var dy = y0b + 1; dy < y0b + hb - 1; dy++) { doors.push([x0b, dy, -1, 0]); doors.push([x0b + wb - 1, dy, 1, 0]); }
      doors = doors.filter(function (d) {
        var ox = d[0] + d[2], oy = d[1] + d[3];
        return type(d[0], d[1]) === "cobble" && type(ox, oy) === "cobble" && ward[ox + "," + oy] &&
          [-1, 1].every(function (o) { var t = type(ox + (d[2] ? 0 : o), oy + (d[3] ? 0 : o)); return t === "cobble" || t === "yard"; });
      });
      if (!doors.length) { continue; }
      var cxm = x0b + (wb - 1) / 2, cym = y0b + (hb - 1) / 2;
      var cost = function (d) { return Math.abs(d[0] + d[2] * 3 - mid[0]) + Math.abs(d[1] + d[3] * 3 - mid[1]) + (Math.abs(d[0] - cxm) + Math.abs(d[1] - cym)) * 0.3; };
      doors.sort(function (a, b) { return cost(a) - cost(b); });
      var old = {};
      for (var ox2 = x0b; ox2 < x0b + wb; ox2++) { for (var oy2 = y0b; oy2 < y0b + hb; oy2++) { old[ox2 + "," + oy2] = cells[ox2 + "," + oy2]; } }
      var door = doors[0];
      var b = self._building(cells, x0b, y0b, wb, hb, kind, name, mid, type, [door[0], door[1]]);
      if (ok(b)) {
        if (c[5]) { b.shared = c[5]; } // squares of wall shared with a neighbour
        var o = [door[0] + door[2], door[1] + door[3]];
        for (var rx = o[0] - 1; rx <= o[0] + 1; rx++) { for (var ry = o[1] - 1; ry <= o[1] + 1; ry++) { reserved[rx + "," + ry] = true; } }
        return b;
      }
      for (var k2 in old) { cells[k2] = old[k2]; }
    }
    return null;
  },

  // A building: walls, a floor, a door (given, or the middle of the side facing mid), and the
  // furniture of its trade, set against the back wall (the one across from the door).
  _building: function (cells, x0, y0, w, h, kind, name, mid, type, doorAt) {
    var set = function (x, y, t) { cells[x + "," + y] = Tiles.make(t, x, y); };
    var x1 = x0 + w - 1, y1 = y0 + h - 1;
    for (var x = x0; x <= x1; x++) { for (var y = y0; y <= y1; y++) { set(x, y, x === x0 || x === x1 || y === y0 || y === y1 ? "bwall" : "floor"); } }
    var b = { kind: kind, name: name, left: x0 + 1, right: x1 - 1, top: y0 + 1, bottom: y1 - 1, inside: [], doors: [] };
    var door = doorAt;
    if (!door) {
      var bx = (x0 + x1) / 2, by = (y0 + y1) / 2, ddx = mid[0] - bx, ddy = (mid[1] - by) * 2;
      door = Math.abs(ddy) >= Math.abs(ddx) ? [Math.round(bx), ddy > 0 ? y1 : y0] : [ddx > 0 ? x1 : x0, Math.round(by)];
    }
    set(door[0], door[1], "bdoor");
    b.doors.push(door);
    // Local frame: u runs along the back wall, v comes out from it (0 = against it).
    var side = door[1] === y1 ? "s" : door[1] === y0 ? "n" : door[0] === x0 ? "w" : "e";
    var len = side === "s" || side === "n" ? w - 2 : h - 2, dep = side === "s" || side === "n" ? h - 2 : w - 2;
    var at = function (u, v) {
      return side === "s" ? [x0 + 1 + u, y0 + 1 + v] : side === "n" ? [x0 + 1 + u, y1 - 1 - v] : side === "w" ? [x1 - 1 - v, y0 + 1 + u] : [x0 + 1 + v, y0 + 1 + u];
    };
    var nearDoor = function (c) { return Math.abs(c[0] - door[0]) <= 1 && Math.abs(c[1] - door[1]) <= 1; };
    var put = function (u, v, t) { if (u < 0 || v < 0 || u >= len || v >= dep) { return; } var c = at(u, v); if (!nearDoor(c)) { set(c[0], c[1], t); } };
    var mu = Math.floor((len - 1) / 2), r, U = function () { return ROT.RNG.getUniform(); };
    if (kind === "barracks" || kind === "infirmary") {
      for (r = 0; r < len; r += 2) { put(r, 0, "cot"); if (dep >= 4) { put(r, dep - 1, "cot"); } }
      if (kind === "barracks") { put(0, Math.floor(dep / 2), "rack"); put(len - 1, Math.floor(dep / 2), "barrel"); }
      else { put(len - 1, Math.floor(dep / 2), "cupboard"); }
    } else if (kind === "stables") {
      for (r = 0; r < len; r += 2) { put(r, 0, "stall"); }
      put(len - 1, dep - 1, "hay"); put(0, dep - 1, "hay");
    } else if (kind === "chapel") {
      put(mu, 0, "altar");
      for (var pv = 2; pv < dep - 1; pv += 2) { for (r = 1; r < len - 1; r++) { if (Math.abs(r - mu) > 1) { put(r, pv, "pew"); } } }
    } else if (kind === "kitchens" || kind === "mess") {
      put(0, 0, "hearth"); put(len - 1, 0, "furnace"); put(1, 0, "cupboard");
      for (r = 2; r < len - 2; r++) { put(r, Math.max(1, Math.floor(dep / 2)), "table"); }
      if (kind === "kitchens") { put(0, dep - 1, "barrel"); put(len - 1, dep - 1, "barrel"); }
    } else if (kind === "bakehouse") {
      put(0, 0, "furnace"); put(1, 0, "furnace"); put(len - 1, 0, "crate");
      if (dep >= 3) { for (r = 1; r < len - 1; r++) { put(r, 2, "table"); } }
    } else if (kind === "brewhouse") {
      put(0, 0, "hearth");
      for (r = 1; r < len; r++) { put(r, 0, "barrel"); }
      if (dep >= 3) { put(len - 1, 2, "barrel"); }
    } else if (kind === "smithy") {
      put(0, 0, "furnace"); put(1, 1, "anvil"); put(len - 1, 0, "rack"); put(len - 2, 0, "crate");
    } else if (kind === "store" || kind === "powder") {
      for (r = 0; r < len; r++) { if (U() < 0.7) { put(r, 0, U() < 0.5 ? "crate" : "barrel"); } }
      if (dep >= 3) { put(0, dep - 1, "crate"); put(len - 1, dep - 1, "barrel"); }
    } else if (kind === "granary") {
      for (r = 0; r < len; r++) { put(r, 0, r % 2 ? "crate" : "granary"); }
      if (dep >= 3) { put(len - 1, dep - 1, "hay"); }
    } else if (kind === "armoury") {
      for (r = 0; r < len; r++) { put(r, 0, r % 2 ? "crate" : "rack"); }
      if (dep >= 3) { put(0, dep - 1, "rack"); put(len - 1, dep - 1, "rack"); }
    } else if (kind === "guardroom") {
      put(0, 0, "rack"); put(len - 1, 0, "rack"); put(mu, 1, "table"); put(mu - 1, 1, "chair"); put(mu + 1, 1, "chair");
      if (dep >= 3) { put(0, dep - 1, "cot"); }
    } else if (kind === "kennels") {
      for (r = 0; r < len; r += 2) { put(r, 0, "hay"); }
      put(len - 1, 0, "barrel");
    }
    // Nothing may shut off part of the room: if it does, the furniture in the way goes.
    var inner = function (x2, y2) { return x2 > x0 && x2 < x1 && y2 > y0 && y2 < y1; };
    var seen = {}, stack = [door];
    seen[door.join(",")] = true;
    while (stack.length) {
      var p = stack.pop();
      for (var d = 0; d < 8; d++) {
        var nx = p[0] + ROT.DIRS[8][d][0], ny = p[1] + ROT.DIRS[8][d][1], nk = nx + "," + ny;
        if (seen[nk] || !inner(nx, ny) || !cells[nk].passable) { continue; }
        seen[nk] = true; stack.push([nx, ny]);
      }
    }
    var cut = false;
    for (var ix = x0 + 1; ix < x1; ix++) { for (var iy = y0 + 1; iy < y1; iy++) { if (cells[ix + "," + iy].passable && !seen[ix + "," + iy]) { cut = true; } } }
    for (var jx = x0 + 1; jx < x1; jx++) {
      for (var jy = y0 + 1; jy < y1; jy++) {
        if (cut && !cells[jx + "," + jy].passable) { set(jx, jy, "floor"); }
        if (cells[jx + "," + jy].passable) { b.inside.push([jx, jy]); }
      }
    }
    b.area = b.inside.length;
    b.late = true; // soldiers keep the lamps lit
    return b;
  },

  // Can you walk from outside the gate to every door, the towers and the throne?
  _reachable: function (cells, castle) {
    var start = castle.gateOutside.join(","), seen = {}, queue = [start];
    if (!cells[start] || !cells[start].passable) { return false; }
    seen[start] = true;
    for (var i = 0; i < queue.length; i++) {
      var p = queue[i].split(",").map(Number);
      for (var d = 0; d < 8; d++) {
        var nx = p[0] + ROT.DIRS[8][d][0], ny = p[1] + ROT.DIRS[8][d][1], nk = nx + "," + ny;
        if (seen[nk] || nx < castle.left - 1 || ny < castle.top - 1 || nx > castle.right + 1 || ny > castle.bottom + 1) { continue; }
        if (!cells[nk] || !cells[nk].passable) { continue; }
        seen[nk] = true; queue.push(nk);
      }
    }
    var ok = function (c) { return c && seen[c.join(",")]; };
    return castle.towers.every(function (t) { return ok(t.door) && ok(t.stairs); }) &&
      castle.buildings.every(function (b) { return b.doors.some(ok); }) &&
      (!castle.throneSpot || ok(castle.throneSpot)) && (!castle.hall || ok(castle.hall.doors[0])) &&
      (!castle.steps || castle.steps.every(ok));
  },

  // Record the upper floors (towers, wall-walk, keep or hall) and put windows in the buildings.
  floors: function (level, castle) {
    castle.plans.forEach(function (p) { Floors.plan(level, p); });
    var lit = castle.buildings.concat(castle.keep ? [castle.keep] : []).concat(castle.hall ? [castle.hall] : []);
    Floors.windows(level, lit, true);
  }
};
