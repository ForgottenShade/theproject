// Castles (in the capitals) and fortresses (out in the country, src/game/Sites.js).
//
// A castle is a home for a ruler:
//   - a moat all round, crossed by a drawbridge at the gatehouse (south) and a footbridge at the postern (north);
//   - a curtain wall two squares thick with towers at the corners and along the sides; a wall-walk runs
//     along the top (upstairs, through the towers: climb the stairs < in any tower);
//   - the outer bailey: a cobbled courtyard where the soldiers drill, with barracks, stables, a smithy,
//     a chapel, kitchens, a storehouse, kennels and an armoury, a well and training dummies;
//   - the inner ward behind its own wall and corner towers, with a garden, a well and the keep;
//   - the keep: the great hall with the throne and long tables, a kitchen and a stair hall; above it the
//     lord's chambers (with windows), and above those the roof, behind battlements.
// A fortress is a soldiers' place, built to hold ground rather than to live in:
//   - a star shape: a thick wall with an arrowhead bastion at each corner, a dry ditch all round, one gate;
//   - a big parade ground with the flag in the middle, rows of barracks, a mess hall, an armoury (the
//     quartermaster sells arms), storehouses, stables, a smithy, an infirmary, a chapel, a training yard;
//   - the commander's hall (two storeys, with windows);
//   - stone steps up to the wall-walk all round, gatehouse towers.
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
  },

  // The buildings round the courtyard: [kind, name, outer width, outer height].
  CASTLE_BUILDINGS: [["barracks", "Barracks", 16, 6], ["stables", "Castle stables", 13, 6], ["chapel", "Chapel", 11, 7], ["kitchens", "Kitchens", 11, 6],
    ["smithy", "Smithy", 9, 5], ["store", "Storehouse", 10, 5], ["armoury", "Armoury", 9, 5], ["kennels", "Kennels", 8, 5]],
  FORT_BUILDINGS: [["barracks", "Barracks", 18, 5], ["barracks", "Barracks", 18, 5], ["barracks", "Barracks", 18, 5], ["barracks", "Barracks", 18, 5],
    ["mess", "Mess hall", 15, 7], ["armoury", "Armoury", 11, 6], ["store", "Storehouse", 12, 5], ["store", "Powder and arrow store", 9, 5],
    ["stables", "Stables", 14, 6], ["smithy", "Smithy", 9, 5], ["infirmary", "Infirmary", 11, 6], ["chapel", "Chapel", 9, 6]],

  // Lay out a castle (opts.kind "castle") or a fortress ("fortress") in the rectangle X0..X1, Y0..Y1.
  // opts: { kind, level (for the upper floors), outside: the tile round it (default road) }.
  // Returns { left, right, top, bottom, gate, courtyard, keep, throneSpot, towers, buildings, ... } or null.
  build: function (cells, X0, Y0, X1, Y1, opts) {
    this.register();
    var fort = opts.kind === "fortress", self = this, level = opts.level;
    var R = function (a, b) { return ROT.RNG.getUniformInt(a, b); };
    var set = function (x, y, t) { cells[x + "," + y] = Tiles.make(t, x, y); };
    var type = function (x, y) { var c = cells[x + "," + y]; return c ? c.type : null; };
    var M = 3; // moat / ditch width
    var BL = 10; // a bastion's point sticks out this far (diagonally, counting a column as half a row)
    var BX = fort ? Math.ceil(BL * 1.42) + 1 : 0, BY = fort ? Math.ceil(BL * 0.71) + 1 : 0; // how far the bastions stick out
    var A = [X0 + M + BX + 1, Y0 + M + BY + 1, X1 - M - BX - 1, Y1 - M - BY - 1]; // outer edge of the curtain wall
    var cx = Math.floor((A[0] + A[2]) / 2);
    var corners = [[A[0], A[1]], [A[2], A[1]], [A[0], A[3]], [A[2], A[3]]];
    var inMask = function (x, y) {
      if (x >= A[0] && x <= A[2] && y >= A[1] && y <= A[3]) { return true; }
      if (!fort) { return false; }
      // Arrowhead bastions: a point facing out from each corner, with angled flanks back to the walls.
      return corners.some(function (c) {
        var sx = c[0] === A[0] ? -1 : 1, sy = c[1] === A[1] ? -1 : 1;
        var vx = (x - c[0]) / 2, vy = y - c[1];
        var u = (sx * vx + sy * vy) / Math.SQRT2, v = (sx * vx - sy * vy) / Math.SQRT2;
        return u >= -BL && u <= BL - 1.3 * Math.abs(v);
      });
    };
    var mask = {}, l0 = {}, l1 = {};
    for (var x = X0; x <= X1; x++) { for (var y = Y0; y <= Y1; y++) { if (inMask(x, y)) { mask[x + "," + y] = true; } } }
    var any8 = function (x, y, fn) { for (var d = 0; d < 8; d++) { if (fn(x + ROT.DIRS[8][d][0], y + ROT.DIRS[8][d][1])) { return true; } } return false; };
    for (var k in mask) {
      var q = k.split(",").map(Number);
      if (any8(q[0], q[1], function (a, b) { return !mask[a + "," + b]; })) { l0[k] = true; }
    }
    for (var k1 in mask) {
      var q1 = k1.split(",").map(Number);
      if (!l0[k1] && any8(q1[0], q1[1], function (a, b) { return l0[a + "," + b]; })) { l1[k1] = true; }
    }
    // Moat (or ditch): everything within M squares of the walls.
    var wet = {}, frontier = Object.keys(l0);
    for (var step = 0; step < M; step++) {
      var nextF = [];
      frontier.forEach(function (fk) {
        var p = fk.split(",").map(Number);
        for (var d = 0; d < 8; d++) {
          var nx = p[0] + ROT.DIRS[8][d][0], ny = p[1] + ROT.DIRS[8][d][1], nk = nx + "," + ny;
          if (nx < X0 || ny < Y0 || nx > X1 || ny > Y1 || mask[nk] || wet[nk]) { continue; }
          wet[nk] = true; nextF.push(nk);
        }
      });
      frontier = nextF;
    }
    for (var gx = X0; gx <= X1; gx++) {
      for (var gy = Y0; gy <= Y1; gy++) {
        var gk = gx + "," + gy;
        set(gx, gy, l0[gk] || l1[gk] ? "cwall" : mask[gk] ? "cobble" : wet[gk] ? (fort ? "ditch" : "moat") : opts.outside || "road");
      }
    }
    var castle = { kind: opts.kind, left: X0, right: X1, top: Y0, bottom: Y1, wall: A, towers: [], buildings: [], wells: [], plans: [] };
    var B = [A[0] + 2, A[1] + 2, A[2] - 2, A[3] - 2]; // the courtyard inside the wall
    var reserved = {}; // squares buildings must keep off (lanes, towers, the inner ward)
    var reserve = function (x0, y0, x1, y1) { for (var rx = x0; rx <= x1; rx++) { for (var ry = y0; ry <= y1; ry++) { reserved[rx + "," + ry] = true; } } };

    // Towers: a box of wall with a stone floor inside and stairs up to a lookout platform.
    var tower = function (tx, ty, hx, hy, name) {
      var r = [tx - hx, ty - hy, tx + hx, ty + hy];
      for (var x2 = r[0]; x2 <= r[2]; x2++) {
        for (var y2 = r[1]; y2 <= r[3]; y2++) {
          set(x2, y2, x2 === r[0] || x2 === r[2] || y2 === r[1] || y2 === r[3] ? "cwall" : "tfloor");
        }
      }
      reserve(r[0] - 2, r[1] - 2, r[2] + 2, r[3] + 2);
      var t = { name: name || "Tower", rect: r, inside: [], center: [tx, ty] };
      for (var ix = r[0] + 1; ix < r[2]; ix++) { for (var iy = r[1] + 1; iy < r[3]; iy++) { t.inside.push([ix, iy]); } }
      castle.towers.push(t);
      return t;
    };
    // A door from the tower into the courtyard (the ring square nearest the middle with open ground beyond).
    var towerDoor = function (t) {
      var r = t.rect, best = null, bd = Infinity, mid = [cx, (A[1] + A[3]) / 2];
      for (var x3 = r[0]; x3 <= r[2]; x3++) {
        for (var y3 = r[1]; y3 <= r[3]; y3++) {
          var edgeX = x3 === r[0] || x3 === r[2], edgeY = y3 === r[1] || y3 === r[3];
          if (edgeX === edgeY) { continue; } // corners and the inside
          var ox = x3 + (x3 === r[0] ? -1 : x3 === r[2] ? 1 : 0), oy = y3 + (y3 === r[1] ? -1 : y3 === r[3] ? 1 : 0);
          var ot = type(ox, oy);
          if (ot !== "cobble" && ot !== "portcullis" && ot !== "yard") { continue; }
          var dd = Math.abs(ox - mid[0]) / 2 + Math.abs(oy - mid[1]);
          if (dd < bd) { bd = dd; best = [x3, y3]; }
        }
      }
      if (!best) { return false; }
      set(best[0], best[1], "bdoor");
      t.door = best;
      // Stairs: the inside square furthest from the door.
      var far = null, fd = -1;
      t.inside.forEach(function (c) { var d2 = Math.abs(c[0] - best[0]) + Math.abs(c[1] - best[1]); if (d2 > fd) { fd = d2; far = c; } });
      t.stairs = far;
      castle.plans.push({ kind: "tower", rect: t.rect, stairs: far });
      return true;
    };

    // The gatehouse (south): a passage through the wall between two towers, a bridge over the moat.
    var gy0 = A[3] - 1;
    reserve(cx - 4, B[1], cx + 4, A[3] + M + 2); // the lane from the gate up the middle
    for (var px = cx - 1; px <= cx + 1; px++) {
      set(px, gy0, "cobble");
      set(px, A[3], "portcullis");
      for (var by = A[3] + 1; by <= Y1 && (type(px, by) === "moat" || type(px, by) === "ditch" || type(px, by) === "cwall"); by++) { set(px, by, "dbridge"); }
    }
    castle.gate = [cx, A[3]];
    var gt1 = tower(cx - 5, A[3], 3, 2, "Gatehouse tower"), gt2 = tower(cx + 5, A[3], 3, 2, "Gatehouse tower");
    // The postern (castle only): a narrow way out to the north.
    if (!fort) {
      set(cx, A[1], "portcullis"); set(cx, A[1] + 1, "cobble");
      for (var py = A[1] - 1; py >= Y0 && (type(cx, py) === "moat"); py--) { set(cx, py, "dbridge"); }
      castle.postern = [cx, A[1]];
    }
    // Towers on the corners and along the walls (a castle; a fortress has its bastions instead).
    if (!fort) {
      corners.forEach(function (c) { tower(c[0] + (c[0] === A[0] ? 1 : -1), c[1] + (c[1] === A[1] ? 1 : -1), 3, 2, "Corner tower"); });
      var n = Math.max(2, Math.round((A[2] - A[0]) / 28));
      for (var i = 1; i < n; i++) {
        var tx = Math.round(A[0] + (A[2] - A[0]) * i / n);
        if (Math.abs(tx - cx) > 9) { tower(tx, A[3] - 1, 3, 2, "Wall tower"); }
        if (Math.abs(tx - cx) > 5) { tower(tx, A[1] + 1, 3, 2, "Wall tower"); }
      }
      if (A[3] - A[1] > 34) {
        var my = Math.round((A[1] + A[3]) / 2);
        tower(A[0] + 1, my, 3, 2, "Wall tower");
        tower(A[2] - 1, my, 3, 2, "Wall tower");
      }
    }

    // ---- Inside ----
    var courtCells = function (x0, y0, x1, y1) {
      var out = [];
      for (var x4 = x0; x4 <= x1; x4++) { for (var y4 = y0; y4 <= y1; y4++) { if (type(x4, y4) === "cobble") { out.push([x4, y4]); } } }
      return out;
    };
    if (!fort) {
      // The inner ward and the keep.
      var iw = Math.round((B[2] - B[0]) * 0.5), ih = Math.round((B[3] - B[1]) * 0.62);
      var I = [cx - Math.floor(iw / 2), B[1] + Math.round((B[3] - B[1] - ih) * 0.35), 0, 0];
      I[2] = I[0] + iw; I[3] = I[1] + ih;
      reserve(I[0] - 3, I[1] - 3, I[2] + 3, I[3] + 3);
      for (var wx = I[0]; wx <= I[2]; wx++) {
        for (var wy = I[1]; wy <= I[3]; wy++) {
          var edge = wx === I[0] || wx === I[2] || wy === I[1] || wy === I[3];
          set(wx, wy, edge ? "cwall" : "cobble");
        }
      }
      for (var ig = cx - 1; ig <= cx + 1; ig++) { set(ig, I[3], ig === cx ? "portcullis" : "cobble"); }
      castle.innerGate = [cx, I[3]];
      [[I[0], I[1]], [I[2], I[1]], [I[0], I[3]], [I[2], I[3]]].forEach(function (c) { tower(c[0], c[1], 2, 2, "Inner tower"); });
      // The keep.
      var K = [I[0] + 5, I[1] + 4, I[2] - 5, I[3] - 6];
      if (K[2] - K[0] < 24 || K[3] - K[1] < 9) { return null; }
      for (var kx = K[0]; kx <= K[2]; kx++) {
        for (var ky = K[1]; ky <= K[3]; ky++) { set(kx, ky, kx === K[0] || kx === K[2] || ky === K[1] || ky === K[3] ? "cwall" : "tfloor"); }
      }
      var side = Math.max(5, Math.round((K[2] - K[0]) * 0.2));
      var Lw = K[0] + side + 1, Rw = K[2] - side - 1;
      for (var sy = K[1] + 1; sy < K[3]; sy++) { set(Lw, sy, "cwall"); set(Rw, sy, "cwall"); }
      set(Lw, K[3] - 2, "bdoor"); set(Rw, K[3] - 2, "bdoor");
      set(cx, K[3], "bdoor");
      set(cx, K[1] + 1, "throne");
      // Long tables down the hall; the kitchen hearth; the stair hall.
      for (var ty = K[1] + 4; ty <= K[3] - 3; ty++) { if ((ty - K[1]) % 4) { set(cx - 3, ty, "table"); set(cx + 3, ty, "table"); } }
      set(K[0] + 1, K[3] - 1, "hearth"); set(K[0] + 2, K[1] + 2, "table"); set(K[0] + 3, K[1] + 2, "table");
      var keepStairs = [K[2] - 1, K[1] + 1];
      set(Rw + 1, K[1] + 1, "rack"); set(Rw + 2, K[1] + 1, "rack");
      castle.plans.push({ kind: "room", rect: K, stairs: keepStairs, floors: 2, top: "roof", split: true, beds: 3, shelves: 4, name: "Keep" });
      var hall = [];
      for (var hx = Lw + 1; hx < Rw; hx++) { for (var hy = K[1] + 1; hy < K[3]; hy++) { if (type(hx, hy) === "tfloor") { hall.push([hx, hy]); } } }
      castle.keep = { kind: "keep", name: "Keep", inside: hall, left: K[0] + 1, right: K[2] - 1, top: K[1] + 1, bottom: K[3] - 1, doors: [[cx, K[3]]], late: true };
      castle.keepRect = K;
      castle.throneSpot = [cx, K[1] + 2];
      castle.inner = I;
      castle.innerCourt = courtCells(I[0] + 1, I[1] + 1, I[2] - 1, I[3] - 1).filter(function (c) { return c[1] > K[3] || c[0] < K[0] || c[0] > K[2] || c[1] < K[1]; });
      // A well and a garden in the inner ward.
      var wellSpot = castle.innerCourt.filter(function (c) { return c[1] === K[3] + 2 && Math.abs(c[0] - cx) > 6 && Math.abs(c[0] - cx) < 10; })[0];
      if (wellSpot) { set(wellSpot[0], wellSpot[1], "well"); castle.wells.push(wellSpot); }
    } else {
      // The commander's hall (north, middle) and the parade ground (the middle, kept clear).
      var Hw = 23, Hh = 9, H0 = [cx - 11, B[1] + 3];
      var Hr = [H0[0], H0[1], H0[0] + Hw - 1, H0[1] + Hh - 1];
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
      reserve(Hr[0] - 3, Hr[1] - 3, Hr[2] + 3, Hr[3] + 3);
      var my2 = Math.round((Hr[3] + B[3]) / 2) + 1;
      var P = [cx - 22, my2 - 7, cx + 22, my2 + 6];
      reserve(P[0], P[1], P[2], P[3]);
      for (var fx = P[0]; fx <= P[2]; fx++) { for (var fy = P[1]; fy <= P[3]; fy++) { if (type(fx, fy) === "cobble" && (fx === P[0] || fx === P[2] || fy === P[1] || fy === P[3]) && ROT.RNG.getUniform() < 0.5) { set(fx, fy, "yard"); } } }
      set(cx, my2, "flag");
      castle.flag = [cx, my2];
      castle.parade = { kind: "parade", name: "Parade ground", inside: courtCells(P[0] + 1, P[1] + 1, P[2] - 1, P[3] - 1).filter(function (c) { return !(c[0] === cx && c[1] === my2); }) };
    }

    // ---- Buildings round the courtyard ----
    var free = function (x0, y0, x1, y1) {
      for (var x5 = x0; x5 <= x1; x5++) {
        for (var y5 = y0; y5 <= y1; y5++) {
          var k5 = x5 + "," + y5;
          if (reserved[k5] || type(x5, y5) !== "cobble") { return false; }
        }
      }
      return true;
    };
    var specs = fort ? this.FORT_BUILDINGS : this.CASTLE_BUILDINGS;
    specs.forEach(function (s) {
      for (var t = 0; t < 300; t++) {
        var w = s[2], h = s[3];
        var x0 = R(B[0] + 2, B[2] - w - 1), y0 = R(B[1] + 2, B[3] - h - 1);
        if (!free(x0 - 2, y0 - 2, x0 + w + 1, y0 + h + 1)) { continue; }
        var b = self._building(cells, x0, y0, w, h, s[0], s[1], [cx, (A[1] + A[3]) / 2], type);
        if (!b) { continue; }
        reserve(x0 - 1, y0 - 1, x0 + w, y0 + h);
        castle.buildings.push(b);
        return;
      }
    });
    // Training dummies and archery targets, a well in the courtyard.
    var open = courtCells(B[0], B[1], B[2], B[3]).filter(function (c) { return !reserved[c.join(",")]; });
    var shuffle = function (arr) { for (var i2 = arr.length - 1; i2 > 0; i2--) { var j = Math.floor(ROT.RNG.getUniform() * (i2 + 1)); var tmp = arr[i2]; arr[i2] = arr[j]; arr[j] = tmp; } return arr; };
    shuffle(open);
    var deco = fort ? ["well", "well", "dummy", "dummy", "dummy", "dummy", "target", "target", "target"] : ["well", "dummy", "dummy", "dummy", "target"];
    var placedDeco = [];
    deco.forEach(function (d) {
      var spot = open.find(function (c) {
        if (type(c[0], c[1]) !== "cobble" || placedDeco.some(function (p) { return Math.abs(p[0] - c[0]) + Math.abs(p[1] - c[1]) < 4; })) { return false; }
        return !any8(c[0], c[1], function (a, b) { var t2 = type(a, b); return t2 !== "cobble"; });
      });
      if (!spot) { return; }
      set(spot[0], spot[1], d);
      placedDeco.push(spot);
      if (d === "well") { castle.wells.push(spot); }
    });

    // Green in the courtyards (src/game/City.js features): gardens with hedges and flower beds,
    // groves, a fountain, statues and a patio in a castle's outer bailey (a fortress gets two small
    // gardens); the inner ward is laid to lawn with beds and trees either side of the paths.
    var greens = fort ? ["garden", "grove"] : ["garden", "grove", "fountain", "statue", "garden", "grove", "patio", "garden", "statue", "grove"];
    var madeGreen = 0;
    for (var gt = 0; gt < 1500 && madeGreen < greens.length; gt++) {
      var gw = R(4, 9), gh = R(3, 5), gx = R(B[0] + 2, B[2] - gw - 2), gy = R(B[1] + 2, B[3] - gh - 2);
      var fits = true;
      for (var qx = gx - 1; qx <= gx + gw && fits; qx++) {
        for (var qy = gy - 1; qy <= gy + gh && fits; qy++) {
          if (reserved[qx + "," + qy] || type(qx, qy) !== "cobble") { fits = false; }
        }
      }
      if (!fits) { continue; }
      City.feature(cells, gx, gy, gx + gw - 1, gy + gh - 1, greens[madeGreen], set);
      reserve(gx - 1, gy - 1, gx + gw, gy + gh);
      madeGreen++;
    }
    castle.gardens = madeGreen;
    var GP = City.pal || City.GARDENS.temperate, soft = { cobble: 1, garden: 1 };
    soft[GP.ground] = 1; soft[GP.flower] = 1; soft[GP.tree] = 1;
    // Patches of lawn across the bailey (where nothing stands and no lane runs), trees and flowers here
    // and there; the cobbles stay round the buildings, the gate and the lanes.
    if (!fort) {
      var lawn = new ROT.Noise.Simplex();
      courtCells(B[0] + 1, B[1] + 1, B[2] - 1, B[3] - 1).forEach(function (c) {
        var x = c[0], y = c[1];
        if (reserved[x + "," + y] || castle.inner && x >= castle.inner[0] - 1 && x <= castle.inner[2] + 1 && y >= castle.inner[1] - 1 && y <= castle.inner[3] + 1) { return; }
        if (lawn.get(x / 9, y / 5) < 0.15) { return; }
        if (any8(x, y, function (a, b) { return !soft[type(a, b)]; })) { return; }
        var r = ROT.RNG.getUniform();
        set(x, y, r < 0.05 ? GP.tree : r < 0.13 ? GP.flower : GP.ground);
      });
    }
    if (castle.inner && castle.keepRect) {
      var IK = castle.keepRect, IW = castle.inner;
      var plain = function (x, y) { var t = type(x, y); return t === "cobble" || t === "garden" || t === GP.ground; };
      castle.innerCourt.forEach(function (c) {
        var x = c[0], y = c[1];
        if (!plain(x, y)) { return; }
        if (Math.abs(x - cx) <= 1 || y === IK[3] + 1 || y === IW[3] - 1 || y === IW[1] + 1 || x === IW[0] + 1 || x === IW[2] - 1) { return; } // the paths
        if (any8(x, y, function (a, b) { return !soft[type(a, b)]; })) { return; }
        var r = ROT.RNG.getUniform();
        set(x, y, r < 0.07 ? GP.tree : r < 0.22 ? GP.flower : GP.ground);
      });
      var fy0 = Math.floor((IK[3] + IW[3]) / 2);
      if (fy0 > IK[3] + 2 && type(cx + 3, fy0) === GP.ground) { set(cx + 3, fy0, "pfountain"); set(cx - 3, fy0, "pfountain"); }
    }

    // Doors into the towers (once the courtyard is laid out), and stairs up.
    for (var ti = 0; ti < castle.towers.length; ti++) { if (!towerDoor(castle.towers[ti])) { return null; } }
    // The wall-walk all round the top of the wall; a fortress has stone steps up to it.
    var walk = Object.keys(l1).map(function (k6) { return k6.split(",").map(Number); });
    var parapet = Object.keys(l0).map(function (k7) { return k7.split(",").map(Number); });
    var steps = [];
    if (fort) {
      var cand = shuffle(courtCells(B[0] - 1, B[1] - 1, B[2] + 1, B[3] + 1).filter(function (c) {
        var k8 = c.join(",");
        if (reserved[k8]) { return false; }
        return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(function (d) { return l1[(c[0] + d[0]) + "," + (c[1] + d[1])] && type(c[0] + d[0], c[1] + d[1]) === "cwall"; });
      }));
      cand.forEach(function (c) {
        if (steps.length >= 6 || steps.some(function (s2) { return Math.abs(s2[0] - c[0]) + 2 * Math.abs(s2[1] - c[1]) < 40; })) { return; }
        steps.push(c);
      });
      castle.steps = steps;
    }
    castle.plans.push({ kind: "walk", walk: walk, parapet: parapet, stairs: steps });

    // The courtyard: the cobbles that are left (where the guards drill).
    castle.courtyard = { kind: fort ? "fortress" : "castle", name: fort ? "Fortress courtyard" : "Castle courtyard", inside: courtCells(B[0] - 1, B[1] - 1, B[2] + 1, B[3] + 1).filter(function (c) {
      return !castle.inner || c[0] < castle.inner[0] || c[0] > castle.inner[2] || c[1] < castle.inner[1] || c[1] > castle.inner[3];
    }) };
    castle.gateOutside = [cx, A[3] + 1];
    if (!this._reachable(cells, castle)) { return null; }
    return castle;
  },

  // A building in the courtyard: walls, a floor, a door facing the middle, and its furniture.
  _building: function (cells, x0, y0, w, h, kind, name, mid, type) {
    var set = function (x, y, t) { cells[x + "," + y] = Tiles.make(t, x, y); };
    var x1 = x0 + w - 1, y1 = y0 + h - 1;
    for (var x = x0; x <= x1; x++) { for (var y = y0; y <= y1; y++) { set(x, y, x === x0 || x === x1 || y === y0 || y === y1 ? "bwall" : "floor"); } }
    var b = { kind: kind, name: name, left: x0 + 1, right: x1 - 1, top: y0 + 1, bottom: y1 - 1, inside: [], doors: [] };
    // The door: the middle of the side that faces the middle of the castle.
    var bx = (x0 + x1) / 2, by = (y0 + y1) / 2, dx = mid[0] - bx, dy = (mid[1] - by) * 2;
    var door = Math.abs(dy) >= Math.abs(dx) ? [Math.round(bx), dy > 0 ? y1 : y0] : [dx > 0 ? x1 : x0, Math.round(by)];
    set(door[0], door[1], "bdoor");
    b.doors.push(door);
    var inner = function (x2, y2) { return x2 > x0 && x2 < x1 && y2 > y0 && y2 < y1; };
    var nearDoor = function (x2, y2) { return Math.abs(x2 - door[0]) <= 1 && Math.abs(y2 - door[1]) <= 1; };
    var put = function (x2, y2, t) { if (inner(x2, y2) && !nearDoor(x2, y2)) { set(x2, y2, t); } };
    var r;
    if (kind === "barracks" || kind === "infirmary") {
      for (r = x0 + 1; r < x1; r += 2) { put(r, y0 + 1, "cot"); if (h > 5) { put(r, y1 - 1, "cot"); } }
    } else if (kind === "stables") {
      for (r = x0 + 1; r < x1; r += 2) { put(r, y0 + 1, "stall"); }
      put(x1 - 1, y1 - 1, "hay");
    } else if (kind === "chapel") {
      put(Math.round(bx), y0 + 1, "altar");
      for (var py = y0 + 3; py < y1 - 1; py += 2) { for (r = x0 + 2; r < x1 - 1; r++) { if (Math.abs(r - bx) > 1) { put(r, py, "pew"); } } }
    } else if (kind === "kitchens" || kind === "mess") {
      put(x0 + 1, y0 + 1, "hearth");
      for (r = x0 + 3; r < x1 - 2; r++) { put(r, Math.round(by), "table"); }
    } else if (kind === "smithy") {
      put(x0 + 1, y0 + 1, "anvil"); put(x1 - 1, y0 + 1, "furnace");
    } else if (kind === "store") {
      for (r = x0 + 1; r < x1; r++) { if (ROT.RNG.getUniform() < 0.6) { put(r, y0 + 1, "crate"); } }
      put(x1 - 1, y1 - 1, "granary");
    } else if (kind === "armoury") {
      for (r = x0 + 1; r < x1; r += 2) { put(r, y0 + 1, "rack"); }
    } else if (kind === "kennels") {
      put(x0 + 1, y0 + 1, "hay"); put(x1 - 1, y0 + 1, "hay");
    }
    for (var ix = x0 + 1; ix < x1; ix++) { for (var iy = y0 + 1; iy < y1; iy++) { if (cells[ix + "," + iy].passable) { b.inside.push([ix, iy]); } } }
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
