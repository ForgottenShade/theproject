// The capital city (Town.generate for a capital): a planned city instead of a scattered town.
// The castle stands at the top middle (in the middle on a square map); the central square lies outside its gate, with a fountain and
// market stalls. Round the square the streets curve: ring roads (wobbly ellipses) one inside the other,
// with lanes between them, joined by side streets that bend as they go out. A few roads run straight:
// the avenues west, east and south from the square, and two diagonals to the south-west and south-east.
// Buildings are packed wall to wall along every street front, their doors on the street; whatever
// ground is left between them becomes gardens, patios, yards and little squares, planted for the land
// the city stands in (sand and palms in the desert, frost and pines in the north, and so on).
// Districts by position: trade round the square; the garrison west of the castle; the temple quarter
// east of it; production to the south-east; houses everywhere else.
var City = {
  TILES: {
    alley:    { ch: "·", fg: "#a08a68", bg: "#382c1e", passable: true, vary: 8, alt: "." },
    avenue:   { ch: ":", fg: "#d8c098", bg: "#56442c", passable: true, vary: 6, alt: "." },
    fountain: { ch: "¤", fg: "#9ad8ff", bg: "#2c4a66", passable: false, vary: 0 },
    mstall:   { ch: "▤", fg: "#ffd080", bg: "#7a3a2a", passable: false, vary: 10 },
    cgarden:  { ch: "\"", fg: "#70b050", bg: "#2a3a1c", passable: true, vary: 10, alt: "," },
    flowers:  { ch: "*", fg: "#ff90c0", bg: "#2a3a1c", passable: true, vary: 40, alt: "\u2740" },
    hedge:    { ch: "\u2592", fg: "#3a8a3a", bg: "#1a3018", passable: false, vary: 10 },
    ptree:    { ch: "\u2663", fg: "#4aa040", bg: "#1e3418", passable: true, vary: 16, alt: "\u2660" },
    patio:    { ch: "\u25ab", fg: "#c8bca0", bg: "#5a5040", passable: true, vary: 6, alt: "." },
    bench:    { ch: "\u2550", fg: "#c09060", bg: "#5a5040", passable: true, vary: 0 },
    cstatue:  { ch: "\u03a9", fg: "#f0f0e8", bg: "#5a5a58", passable: false, vary: 0 },
    pfountain:{ ch: "\u00a4", fg: "#9ad8ff", bg: "#2c4a66", passable: false, vary: 0 },
    // The city wall's gate passages (the walls are the castle's stone, cwall).
    cgate:    { ch: "\u03a0", fg: "#e8e0c8", bg: "#4a4a54", passable: true, vary: 6 },
    // Gardens in other lands (see GARDENS).
    sgarden:  { ch: ".", fg: "#e0c890", bg: "#6a5634", passable: true, vary: 8, alt: "," },
    dgarden:  { ch: "\"", fg: "#c8b060", bg: "#4a4024", passable: true, vary: 10, alt: "," },
    jgarden:  { ch: "\"", fg: "#40d060", bg: "#103a18", passable: true, vary: 12, alt: "," },
    fgarden:  { ch: ".", fg: "#e0eaf0", bg: "#56606a", passable: true, vary: 8, alt: "'" },
    mgarden:  { ch: ",", fg: "#80a060", bg: "#2a3420", passable: true, vary: 10, alt: "\"" },
    dflowers: { ch: "*", fg: "#ffb040", bg: "#6a5634", passable: true, vary: 30, alt: "\u00b7" },
    jflowers: { ch: "\u2740", fg: "#ff4070", bg: "#103a18", passable: true, vary: 40, alt: "*" },
    heather:  { ch: "*", fg: "#c080e0", bg: "#56606a", passable: true, vary: 30, alt: "," },
    greeds:   { ch: "|", fg: "#a0c060", bg: "#2a3420", passable: true, vary: 12, alt: "\"" },
    lowwall:  { ch: "\u2592", fg: "#c0b090", bg: "#4a4030", passable: false, vary: 8 },
    bush:     { ch: "\u2592", fg: "#208a30", bg: "#0c2a10", passable: false, vary: 10 },
    gpalm:    { ch: "\u2663", fg: "#60d060", bg: "#6a5634", passable: true, vary: 12 },
    gcactus:  { ch: "\u03a8", fg: "#60b050", bg: "#6a5634", passable: false, vary: 12 },
    gacacia:  { ch: "\u2663", fg: "#a0a040", bg: "#4a4024", passable: true, vary: 12 },
    gshrub:   { ch: "*", fg: "#a8b090", bg: "#4a5048", passable: true, vary: 12 },
    gfern:    { ch: "\u2660", fg: "#30c048", bg: "#103a18", passable: true, vary: 16 },
    gpine:    { ch: "\u2660", fg: "#3a8a5a", bg: "#56606a", passable: true, vary: 12 },
    gwillow:  { ch: "\u2663", fg: "#7ab050", bg: "#2a3420", passable: true, vary: 14 }
  },
  register: function () {
    for (var k in this.TILES) { Tiles[k] = Object.assign(Tiles[k] || {}, this.TILES[k]); }
  },

  // Wall colours by district.
  LOOKS: {
    residential: null,
    trade:       ["#e8cfa0", "#6a4a2a"],
    production:  ["#b4a490", "#4a4038"],
    garrison:    ["#b8b8c4", "#44444e"],
    temple:      ["#f0ecd8", "#6a6658"]
  },
  NAMES: {
    trade: ["Cloth merchant", "Spice merchant", "Jeweller", "Bookbinder", "Cobbler", "Tailor", "Apothecary", "Candlemaker",
      "Potter", "Moneylender", "Wine merchant", "Baker", "Butcher", "Furrier", "Glassblower", "Chandler", "Hatter", "Scribe",
      "Perfumer", "Silversmith", "Bowyer", "Map seller", "Fishmonger", "Grocer"],
    production: ["Tannery", "Dyeworks", "Carpenter", "Cooper", "Ropewalk", "Brewery", "Mill", "Kiln", "Sawmill", "Warehouse",
      "Wheelwright", "Mason's yard", "Soap works", "Smokehouse", "Fullers", "Granary"],
    garrison: ["Barracks", "Armoury", "Guardhouse", "Officers' quarters", "Barracks", "Quartermaster's store", "Barracks"],
    temple: ["Chapel", "Almshouse", "Clergy house", "Scriptorium", "Chapel", "Hospice"]
  },

  // Garden styles by the land round the city (src/game/Town.js LANDS): ground, a tree, a flower, a
  // hedge (or low wall), and a second plant for groves.
  GARDENS: {
    temperate: { ground: "cgarden", tree: "ptree", flower: "flowers", hedge: "hedge", plant: "ptree" },
    desert:    { ground: "sgarden", tree: "gpalm", flower: "dflowers", hedge: "lowwall", plant: "gcactus" },
    dry:       { ground: "dgarden", tree: "gacacia", flower: "dflowers", hedge: "lowwall", plant: "gshrub" },
    jungle:    { ground: "jgarden", tree: "gpalm", flower: "jflowers", hedge: "bush", plant: "gfern" },
    cold:      { ground: "fgarden", tree: "gpine", flower: "heather", hedge: "lowwall", plant: "gshrub" },
    marsh:     { ground: "mgarden", tree: "gwillow", flower: "greeds", hedge: "bush", plant: "greeds" }
  },
  STYLE: { desert: "desert", erg: "desert", dhill: "desert", savannah: "dry", steppe: "dry", shill: "dry", jungle: "jungle", jhill: "jungle",
    island: "jungle", taiga: "cold", tundra: "cold", glacier: "cold", thill: "cold", uhill: "cold", snowpeak: "cold", wetland: "marsh", swamp: "marsh" },
  pal: null,
  setBiome: function (biome) { this.style = this.STYLE[biome] || "temperate"; this.pal = this.GARDENS[this.style]; return this.pal; },

  // Lays the city out over the core of the map. Returns null if something didn't fit (Town tries again).
  build: function (cells, W, H, core, land, exits) {
    var self = this, pal = this.pal || this.setBiome("plain");
    var R = function (a, b) { return ROT.RNG.getUniformInt(a, b); };
    var put = function (x, y, type) { cells[x + "," + y] = Tiles.make(type, x, y); };
    var fill = function (x0, y0, x1, y1, type) { for (var x = x0; x <= x1; x++) { for (var y = y0; y <= y1; y++) { put(x, y, type); } } };

    // The castle with a ring road round it; the square in front of its gate.
    // Its size goes by the map's area, not its shape (a 453 x 453 map gives 106 x 59, never under 96 x 54). On a wide map it
    // stands at the top of the core; on a tall or square one the city rings it on every side, so it moves
    // down until the middle of the rings (the square) is near the middle of the map.
    var side = Math.sqrt(W * H), cw = Math.max(96, Math.round(side * 0.235)), chh = Math.max(54, Math.round(side * 0.13));
    var y0 = Math.max(core.top + 6, Math.round((core.top + core.bottom) / 2 + 8 - chh - 13));
    var x0 = Math.floor(W / 2 - cw / 2), x1 = x0 + cw - 1, y1 = y0 + chh - 1;
    var cx = Math.floor((x0 + x1) / 2);
    var sw = R(48, 58), sh = R(16, 20);
    var square = { left: cx - Math.floor(sw / 2), right: cx - Math.floor(sw / 2) + sw - 1, top: y1 + 4, bottom: y1 + 3 + sh };
    var avenueY = Math.floor((square.top + square.bottom) / 2), cy = avenueY;
    var zone = { left: x0 - 4, right: x1 + 4, top: y0 - 4, bottom: y1 + 3 };
    var inRect = function (x, y, r, m) { m = m || 0; return x >= r.left - m && x <= r.right + m && y >= r.top - m && y <= r.bottom + m; };

    // The castle (src/game/Castle.js) goes up first, so the town can fit round its outline: what it
    // claims is its walls, moat and drawbridges, and the roads out of the gate and postern. The rest of
    // its rectangle goes back to open ground, a road runs all round the moat (cd 1-3 squares out) and
    // the streets and houses come right up to that.
    var snap = {};
    for (var sx0 = x0; sx0 <= x1; sx0++) { for (var sy0 = y0; sy0 <= y1; sy0++) { snap[sx0 + "," + sy0] = cells[sx0 + "," + sy0]; } }
    var castle = Castle.build(cells, x0, y0, x1, y1, { kind: "castle", grounds: false });
    if (!castle) { City.why = 'castle'; return null; }
    var cd = new Uint8Array(W * H).fill(9), cq = [];
    var claim = function (x, y) { var i = y * W + x; if (cd[i]) { cd[i] = 0; cq.push(i); } };
    for (var kx0 = x0; kx0 <= x1; kx0++) { for (var ky0 = y0; ky0 <= y1; ky0++) { if (cells[kx0 + "," + ky0].type !== "road") { claim(kx0, ky0); } } }
    for (var gx0 = castle.gate[0] - 1; gx0 <= castle.gate[0] + 1; gx0++) { for (var gy0 = castle.gate[1]; gy0 <= y1; gy0++) { claim(gx0, gy0); } }
    if (castle.postern) {
      var pdir = castle.postern[0] > castle.posternIn[0] ? 1 : -1;
      for (var px0 = castle.postern[0]; px0 >= x0 && px0 <= x1; px0 += pdir) { claim(px0, castle.postern[1]); }
    }
    for (var rk in snap) { var rp = rk.split(","); if (cd[+rp[1] * W + +rp[0]]) { cells[rk] = snap[rk]; } }
    for (var ch = 0; ch < cq.length; ch++) {
      var ci0 = cq[ch], cx0 = ci0 % W, cy0 = Math.floor(ci0 / W);
      if (cd[ci0] >= 3) { continue; }
      for (var ddx = -1; ddx <= 1; ddx++) {
        for (var ddy = -1; ddy <= 1; ddy++) {
          var nx0 = cx0 + ddx, ny0 = cy0 + ddy, ni0 = ny0 * W + nx0;
          if (nx0 < 1 || ny0 < 1 || nx0 >= W - 1 || ny0 >= H - 1 || cd[ni0] <= cd[ci0] + 1) { continue; }
          cd[ni0] = cd[ci0] + 1; cq.push(ni0);
        }
      }
    }
    var nearCastle = function (x, y) { return x >= 0 && y >= 0 && x < W && y < H && cd[y * W + x] <= 3; };
    // The zone (the castle and its ring road) is now only as big as the outline needs.
    zone = { left: Infinity, right: -Infinity, top: Infinity, bottom: y1 + 3 };
    cq.forEach(function (i) { var x = i % W, y = Math.floor(i / W); zone.left = Math.min(zone.left, x); zone.right = Math.max(zone.right, x); zone.top = Math.min(zone.top, y); });

    // ---- Streets ----
    // Rings: concentric wobbly ellipses round the square (the same wobble for all, so the side
    // streets between them meet them). Their spacing leaves room for two rows of houses.
    var outer = Math.min((core.right - core.left) / 2 - 14, 186);
    // q flattens the rings to fit the map: wide maps get flat ellipses, square ones (nearly) circles.
    var q = Math.min(1, ((core.bottom - core.top) / 2 - 10) / outer);
    var noise = new ROT.Noise.Simplex(), seed = R(0, 1000);
    var wob = function (a) { return 1 + 0.07 * noise.get(Math.cos(a) * 1.3 + seed, Math.sin(a) * 1.3) + 0.03 * noise.get(Math.cos(a) * 4 + seed, Math.sin(a) * 4 + 9); };
    var at = function (r, a) { var w = wob(a); return [cx + r * w * Math.cos(a), cy + r * q * w * Math.sin(a)]; };
    var rings = [];
    for (var r0 = 44; r0 <= outer; r0 += 46) { rings.push(r0); }
    if (rings.length < 3) { City.why = 'rings'; return null; }
    var Rout = rings[rings.length - 1];
    // How far out a square is, as a share of the outline buildings stay inside (1 on the outline, the
    // same wobble as the rings). Beyond the outline: a road all round inside the city wall, then the wall.
    var ox = Rout + 12, oyy = Rout * q + 9;
    var D = new Float32Array(W * H).fill(9);
    for (var dyy = 0; dyy < H; dyy++) {
      for (var dxx = 0; dxx < W; dxx++) {
        var ux = (dxx - cx) / ox, uy = (dyy - cy) / oyy;
        if (ux * ux + uy * uy > 2.5) { continue; }
        D[dyy * W + dxx] = Math.sqrt(ux * ux + uy * uy) / wob(Math.atan2(dyy - cy, (dxx - cx) * q));
      }
    }
    var IN = 1 + 2.6 / oyy; // the ring road inside the wall runs out to here
    var pr = new Uint8Array(W * H); // what's painted: 1 lane, 2 street, 3 avenue
    var TYPES = [null, "alley", "road", "avenue"];
    // The temple precinct (east of the castle) and the garrison compound (west of it) are set aside
    // first, with a road all round each; the curving streets stop at those roads.
    var midY = Math.round((y0 + y1) / 2) - 4;
    var TR = { left: zone.right + 8, right: zone.right + 47, top: midY, bottom: midY + 21 };
    var GR = { left: zone.left - 47, right: zone.left - 8, top: midY, bottom: midY + 21 };
    if (GR.left < core.left + 4 || TR.right > core.right - 4) { City.why = 'precincts'; return null; }
    var blocked = function (x, y) { return nearCastle(x, y) || inRect(x, y, square, 1) || inRect(x, y, TR, 3) || inRect(x, y, GR, 3); };
    var dot = function (x, y, w, p) {
      var o = Math.floor((w - 1) / 2);
      for (var i = -o; i < w - o; i++) {
        for (var j = -o; j < w - o; j++) {
          var X = Math.round(x) + i, Y = Math.round(y) + j;
          if (X < 1 || Y < 1 || X >= W - 1 || Y >= H - 1 || blocked(X, Y)) { continue; }
          if (pr[Y * W + X] < p) { pr[Y * W + X] = p; }
        }
      }
    };
    var path = function (pts, w, p) {
      for (var i = 0; i + 1 < pts.length; i++) {
        var a = pts[i], b = pts[i + 1], n = Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) * 2) + 1;
        for (var t = 0; t <= n; t++) { dot(a[0] + (b[0] - a[0]) * t / n, a[1] + (b[1] - a[1]) * t / n, w, p); }
      }
    };
    var ring = function (r, w, p, sides) {
      var pts = [], n = Math.ceil(2 * Math.PI * r / 2);
      for (var i = 0; i <= n; i++) {
        var a = 2 * Math.PI * i / n;
        if (sides && Math.abs(Math.cos(a)) < 0.5) { if (pts.length > 1) { path(pts, w, p); } pts = []; continue; }
        pts.push(at(r, a));
      }
      if (pts.length > 1) { path(pts, w, p); }
    };
    // Side streets that bend as they run out from one ring to the next.
    var spoke = function (ra, rb, a0, bend, w, p) {
      var pts = [];
      for (var t = 0; t <= 12; t++) { var f = t / 12; pts.push(at(ra + (rb - ra) * f, a0 + bend * Math.sin(f * Math.PI * 0.8) + bend * 0.4 * f)); }
      path(pts, w, p);
    };
    rings.forEach(function (r, k) {
      ring(r, 2, 2);
      if (k + 1 < rings.length) {
        var rn = rings[k + 1], mid = (r + rn) / 2;
        // Where the rings are far apart (in squares) a lane runs between them: on a flat ellipse only on
        // the east and west sides, on a round city all the way round.
        ring(mid, 1, 1, q < 0.6);
        var n = Math.max(6, Math.round(2 * Math.PI * rn / 52)), off = ROT.RNG.getUniform() * Math.PI * 2;
        for (var i = 0; i < n; i++) { spoke(r, rn, off + i * 2 * Math.PI / n, (ROT.RNG.getUniform() - 0.5) * 0.5, 2, 2); }
      }
    });
    // From the square to the first ring, and the straight roads out to the edge of the city.
    var edge = function (a) { return at(Rout, a); };
    var sqL = [square.left, cy], sqR = [square.right, cy], sqB = [cx, square.bottom];
    path([sqL, edge(Math.PI)], 3, 3);
    path([sqR, edge(0)], 3, 3);
    path([sqB, edge(Math.PI / 2)], 3, 3);
    var before = 0; for (var bi = 0; bi < pr.length; bi++) { if (pr[bi] === 3) { before++; } }
    path([[square.left + 2, square.bottom], edge(Math.PI * 0.5 + 0.62)], 3, 3);
    path([[square.right - 2, square.bottom], edge(Math.PI * 0.5 - 0.62)], 3, 3);
    var after = 0; for (var ai = 0; ai < pr.length; ai++) { if (pr[ai] === 3) { after++; } }
    // The main roads: an avenue from the square straight out through the wall towards each place
    // where a road on the world map leaves the city's square (roads leaving close together share one).
    var mains = [];
    (exits || []).forEach(function (e) {
      var a = Math.atan2(e.at[1] - cy, e.at[0] - cx);
      var m = mains.filter(function (m0) { return Town._angle(m0.a, a) < 0.4; })[0];
      if (m) { m.exits.push(e); m.a = Math.atan2(Math.sin(m.a) + Math.sin(a), Math.cos(m.a) + Math.cos(a)); }
      else { mains.push({ a: a, exits: [e] }); }
    });
    var beyond = function (a, d) { // the first square along the line from the middle at angle a past share d
      for (var t = 0; t < W + H; t += 0.5) {
        var X = Math.round(cx + t * Math.cos(a)), Y = Math.round(cy + t * Math.sin(a));
        if (X < 2 || Y < 2 || X > W - 3 || Y > H - 3 || D[Y * W + X] > d) { return [X, Y]; }
      }
      return null;
    };
    mains.forEach(function (m) { path([[cx, cy], beyond(m.a, IN + 9 / oyy)], 3, 3); });
    // The ring road just inside the wall.
    for (var ri = 0; ri < pr.length; ri++) {
      if (D[ri] > 1 && D[ri] <= IN) { var rx = ri % W, ry = Math.floor(ri / W); if (rx > 0 && ry > 0 && rx < W - 1 && ry < H - 1 && !blocked(rx, ry) && pr[ri] < 2) { pr[ri] = 2; } }
    }
    // Lanes from the castle's ring road out to the first ring on its north side.
    // (from the ring road's outer edge at the castle's widest part)
    var laneY = Math.round((castle.wall[1] + castle.wall[3]) / 2) - 2, laneL = zone.left, laneR = zone.right;
    while (laneL < cx && !nearCastle(laneL, laneY)) { laneL++; }
    while (laneR > cx && !nearCastle(laneR, laneY)) { laneR--; }
    path([[laneL - 1, laneY], at(rings[0], Math.PI * 1.05)], 2, 2);
    path([[laneR + 1, laneY], at(rings[0], -Math.PI * 0.05)], 2, 2);
    [TR, GR].forEach(function (r) {
      for (var x = r.left - 3; x <= r.right + 3; x++) { for (var y = r.top - 3; y <= r.bottom + 3; y++) { if (!inRect(x, y, r)) { pr[y * W + x] = Math.max(pr[y * W + x], 2); } } }
    });
    for (var pi = 0; pi < pr.length; pi++) { if (pr[pi]) { var px = pi % W, py = Math.floor(pi / W); put(px, py, TYPES[pr[pi]]); } }
    // The road round the castle (the moat's edge to 3 squares out), and the way down to the square.
    for (var zi = 0; zi < cd.length; zi++) { if (cd[zi] >= 1 && cd[zi] <= 3) { put(zi % W, Math.floor(zi / W), "road"); } }
    fill(castle.gate[0] - 2, y1 + 1, castle.gate[0] + 2, square.top - 1, "road");

    // ---- Where buildings may stand: inside the city's outline, off the streets ----
    var ox = Rout + 12, oyy = Rout * q + 9;
    var used = new Uint8Array(W * H);
    var free = function (x, y) {
      if (x < core.left || x > core.right || y < core.top || y > core.bottom) { return false; }
      var i = y * W + x;
      if (pr[i] || used[i] || cd[i] <= 3 || inRect(x, y, zone) && y > y1 || inRect(x, y, square, 1) || inRect(x, y, TR) || inRect(x, y, GR)) { return false; }
      var dx = (x - cx) / ox, dy = (y - cy) / oyy;
      return dx * dx + dy * dy <= wob(Math.atan2(y - cy, (x - cx) * q)) * wob(Math.atan2(y - cy, (x - cx) * q));
    };
    var take = function (xa, ya, xb, yb) { for (var x = xa; x <= xb; x++) { for (var y = ya; y <= yb; y++) { used[y * W + x] = 1; } } };
    var rectFree = function (xa, ya, xb, yb) { for (var x = xa; x <= xb; x++) { for (var y = ya; y <= yb; y++) { if (!free(x, y)) { return false; } } } return true; };
    var street = function (x, y) { var c = cells[x + "," + y]; return c && (c.type === "road" || c.type === "avenue" || c.type === "alley" || c.type === "plaza"); };

    var districtAt = function (x, y) {
      if (y < cy - 4 && x < x0 - 2 && x > x0 - 60) { return "garrison"; }
      if (y < cy - 4 && x > x1 + 2 && x < x1 + 60) { return "temple"; }
      var dx = x - cx, dy = (y - cy) / q;
      if (dx * dx + dy * dy < 92 * 92) { return "trade"; }
      if (dx > 20 && dy > -10) { return "production"; }
      return "residential";
    };
    var city = { center: [cx, cy], square: square, castleRect: [x0, y0, x1, y1], castle: castle, buildings: [], yards: [], districts: {}, avenueY: avenueY, rings: rings, diagonals: after - before, pal: pal };

    // A building on a free rectangle with its door on the side that faces a street.
    var doorOn = function (xa, ya, xb, yb) {
      var mx = Math.floor((xa + xb) / 2), my = Math.floor((ya + yb) / 2), opts = [];
      for (var x = xa + 1; x < xb; x++) { if (street(x, ya - 1)) { opts.push([x, ya, Math.abs(x - mx)]); } if (street(x, yb + 1)) { opts.push([x, yb, Math.abs(x - mx)]); } }
      for (var y = ya + 1; y < yb; y++) { if (street(xa - 1, y)) { opts.push([xa, y, Math.abs(y - my)]); } if (street(xb + 1, y)) { opts.push([xb, y, Math.abs(y - my)]); } }
      opts.sort(function (a, b) { return a[2] - b[2]; });
      return opts.length ? [opts[0][0], opts[0][1]] : null;
    };
    var raise = function (xa, ya, xb, yb, kind, name, district) {
      var b = self._building(cells, xa, ya, xb, yb, kind, name, put);
      take(xa, ya, xb, yb);
      b.district = district;
      if (self.LOOKS[district]) { self._tint(cells, b, self.LOOKS[district]); }
      city.buildings.push(b);
      return b;
    };
    // Look for a free rectangle touching a street near a point (spiralling out).
    var findSpot = function (tx, ty, w, h, radius) {
      for (var d = 0; d <= radius; d += 2) {
        for (var t = 0; t < 24; t++) {
          var xa = Math.round(tx + R(-d, d) - w / 2), ya = Math.round(ty + R(-Math.ceil(d / 2), Math.ceil(d / 2)) - h / 2);
          if (rectFree(xa, ya, xa + w - 1, ya + h - 1) && doorOn(xa, ya, xa + w - 1, ya + h - 1)) { return [xa, ya]; }
        }
      }
      return null;
    };

    // ---- The great temple and its graveyard, in the precinct east of the castle ----
    var tw = R(22, 26), th = R(12, 15), ty0 = TR.top + Math.floor((TR.bottom - TR.top + 1 - th) / 2);
    var T = raise(TR.left, ty0, TR.left + tw - 1, ty0 + th - 1, "temple", "Great Temple", "temple");
    var tmy = Math.floor((T.top + T.bottom) / 2);
    T.doors = [[TR.left, tmy]]; // the west door, facing the castle
    T.altar = [T.right, tmy];
    put(T.right, tmy, "altar");
    for (var py = T.top + 1; py <= T.bottom - 1; py++) {
      if (Math.abs(py - tmy) <= 1) { continue; } // the aisle
      for (var pxx = T.left + 2; pxx <= T.right - 3; pxx += 2) { put(pxx, py, "pew"); }
    }
    city.temple = T;
    city.graveyard = [];
    for (var gx = TR.left; gx <= TR.right; gx++) {
      for (var gy = TR.top; gy <= TR.bottom; gy++) {
        if (gx >= T.left - 1 && gx <= T.right + 1 && gy >= T.top - 1 && gy <= T.bottom + 1) { continue; }
        var edgeG = gx === TR.left || gx === TR.right || gy === TR.top || gy === TR.bottom;
        put(gx, gy, !edgeG && gx % 3 === 0 && gy % 2 === 0 ? "grave" : (gx * 7 + gy * 3) % 13 === 0 ? "yew" : pal.ground);
        city.graveyard.push([gx, gy]);
      }
    }
    // The ring of ground round the temple's walls inside the precinct: a path.
    for (var hx = T.left - 1; hx <= T.right + 1; hx++) { for (var hy = T.top - 1; hy <= T.bottom + 1; hy++) { if (!inRect(hx, hy, T, 1) || inRect(hx, hy, T)) { continue; } if (hx < T.left || hx > T.right || hy < T.top || hy > T.bottom) { if (inRect(hx, hy, TR)) { put(hx, hy, "patio"); } } } }
    // ---- The garrison compound west of the castle: two barracks, an armoury, a drill yard ----
    var half = Math.floor((GR.right - GR.left + 1) / 2);
    var b1 = raise(GR.left, GR.top, GR.left + half - 2, GR.top + 8, "barracks", "Barracks", "garrison");
    b1.doors = [[Math.floor((GR.left + GR.left + half - 2) / 2), GR.top]];
    var b2 = raise(GR.left + half + 1, GR.top, GR.right, GR.top + 8, "barracks", "Barracks", "garrison");
    b2.doors = [[Math.floor((GR.left + half + 1 + GR.right) / 2), GR.top]];
    var ar = raise(GR.left, GR.bottom - 6, GR.left + 9, GR.bottom, "barracks", "Armoury", "garrison");
    ar.doors = [[GR.left + 4, GR.bottom]];
    fill(GR.left + half - 1, GR.top, GR.left + half, GR.top + 8, "yard");
    fill(GR.left, GR.top + 9, GR.right, GR.bottom - 7, "yard");
    fill(GR.left + 10, GR.bottom - 6, GR.left + 10, GR.bottom, "yard");
    city.drillYards = [];
    this._yard(cells, GR.left + 11, GR.top + 10, GR.right, GR.bottom, "garrison", city, put, fill);

    // ---- Plots for sale (src/systems/Estate.js): a few walled plots in the residential streets, each
    // with a house in the middle and an empty lot either side for the buildings you add later ----
    city.plots = this._plots(cells, W, H, rings, at, cx, cy, rectFree, take, street, districtAt, put, Estate.PLOTS);
    // Not enough room among the streets: the west and east avenues carry on out of the city, and
    // the rest of the plots stand along them, out among the fields (villas on the road out).
    if (city.plots.length < Estate.PLOTS) {
      var wEnd = Math.round(at(Rout, Math.PI)[0]), eEnd = Math.round(at(Rout, 0)[0]);
      var land = function (x, y) { var c = cells[x + "," + y], i = y * W + x; return D[i] > IN + 6 / oyy && (c && !pr[i] && !used[i] && c.type !== "marsh" && !inRect(x, y, core) || (c && !pr[i] && !used[i] && c.type !== "marsh" && !free(x, y) && Tiles[c.type] && Tiles[c.type].open)); }; // (outside the city wall)
      for (var ax = 1; ax < W - 1; ax++) {
        if (ax >= wEnd && ax <= eEnd) { continue; }
        for (var ady = -1; ady <= 1; ady++) { var ai = (cy + ady) * W + ax; if (!pr[ai] && !used[ai]) { pr[ai] = 3; put(ax, cy + ady, "avenue"); } }
      }
      var spots = [];
      [[1, wEnd - 2], [eEnd + 2, W - 2]].forEach(function (span) {
        [[36, 13], [30, 12], [26, 10]].forEach(function (sz) {
          for (var sx0 = span[0] + 1; sx0 + sz[0] - 1 <= span[1]; sx0 += 2) {
            [["S", cy - 2 - sz[1] + 1], ["N", cy + 2]].forEach(function (o) {
              var ok = true;
              for (var x = sx0; x < sx0 + sz[0] && ok; x++) { for (var y = o[1]; y < o[1] + sz[1] && ok; y++) { if (y < 1 || y > H - 2 || !land(x, y)) { ok = false; } } }
              if (ok) { spots.push({ rect: [sx0, o[1], sx0 + sz[0] - 1, o[1] + sz[1] - 1], side: o[0], A: sz[0], D: sz[1], mid: [sx0 + sz[0] / 2, o[1] + sz[1] / 2] }); }
            });
          }
        });
      });
      spots.forEach(function (c) {
        if (city.plots.length >= Estate.PLOTS) { return; }
        var r = c.rect;
        for (var x = r[0] - 1; x <= r[2] + 1; x++) { for (var y = r[1]; y <= r[3]; y++) { if (used[y * W + x]) { return; } } }
        take(r[0] - 1, r[1], r[2] + 1, r[3]); // (a strip of land between neighbours)
        city.plots.push(self._layPlot(cells, c, street, put));
      });
    }
    if (city.plots.length < 1) { City.why = 'plots'; return null; }

    // ---- The city wall, its towers and gatehouses ----
    if (!this._wall(cells, W, H, D, IN, pr, used, city, cx, cy, mains, put)) { return null; }

    // ---- Everything else: buildings packed along the street fronts ----
    var SIZES = {
      residential: { along: [5, 8], depth: [5, 8] }, trade: { along: [7, 11], depth: [6, 9] },
      production: { along: [9, 15], depth: [7, 10] }, garrison: { along: [12, 20], depth: [7, 10] }, temple: { along: [6, 10], depth: [6, 8] }
    };
    var KIND = { residential: "house", trade: "shop", production: "workshop", garrison: "barracks", temple: "chapel" };
    var fronts = [];
    for (var fi = 0; fi < W * H; fi++) {
      var sx = fi % W, sy = Math.floor(fi / W);
      if (!street(sx, sy)) { continue; }
      [[0, 1], [0, -1], [1, 0], [-1, 0]].forEach(function (d) { if (free(sx + d[0], sy + d[1])) { fronts.push([sx + d[0], sy + d[1], d[0], d[1]]); } });
    }
    // In order along each street front (so the houses stand shoulder to shoulder), biggest that fits first.
    fronts.sort(function (a, b) { return a[3] - b[3] || a[2] - b[2] || (a[3] ? a[1] - b[1] || a[0] - b[0] : a[0] - b[0] || a[1] - b[1]); });
    [0, 1, 2].forEach(function (pass) {
      fronts.forEach(function (f) {
        var fx = f[0], fy = f[1];
        if (!free(fx, fy)) { return; }
        var district = districtAt(fx, fy), S = pass === 0 ? SIZES[district] : pass === 1 ? { along: [5, 8], depth: [5, 7] } : { along: [5, 6], depth: [5, 5] };
        var alMax = R(Math.ceil((S.along[0] + S.along[1]) / 2), S.along[1]), deMax = R(Math.ceil((S.depth[0] + S.depth[1]) / 2), S.depth[1]);
        var tries = [];
        for (var al0 = alMax; al0 >= S.along[0]; al0--) { for (var de0 = deMax; de0 >= S.depth[0]; de0 -= 1) { tries.push([al0, de0, 1]); tries.push([al0, de0, al0 - 2]); } }
        for (var tr = 0; tr < tries.length; tr++) {
          var al = tries[tr][0], de = tries[tr][1], a = tries[tr][2];
          var xa, ya, xb, yb;
          if (f[3] === 1) { xa = fx - a; xb = xa + al - 1; ya = fy; yb = fy + de - 1; }
          else if (f[3] === -1) { xa = fx - a; xb = xa + al - 1; yb = fy; ya = fy - de + 1; }
          else if (f[2] === 1) { ya = fy - a; yb = ya + al - 1; xa = fx; xb = fx + de - 1; }
          else { ya = fy - a; yb = ya + al - 1; xb = fx; xa = fx - de + 1; }
          if (!rectFree(xa, ya, xb, yb)) { continue; }
          var b = raise(xa, ya, xb, yb, KIND[district], null, district);
          b.doors = [[fx, fy]];
          return;
        }
      });
    });
    // Infill: houses in the ground behind the street fronts, each reached by a little winding lane
    // from the nearest street (the lanes go where the ground is free, so they bend and branch).
    var dist = new Int32Array(W * H).fill(-1), par = new Int32Array(W * H).fill(-1), bq = [];
    for (var y2 = core.top; y2 <= core.bottom; y2++) {
      for (var x2 = core.left; x2 <= core.right; x2++) { if (street(x2, y2) && !nearCastle(x2, y2)) { dist[y2 * W + x2] = 0; bq.push(y2 * W + x2); } }
    }
    for (var bh = 0; bh < bq.length; bh++) {
      var ci = bq[bh], cxx = ci % W, cyy = Math.floor(ci / W);
      if (dist[ci] >= 14) { continue; }
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
        var nx = cxx + d[0], ny = cyy + d[1], ni = ny * W + nx;
        if (dist[ni] < 0 && free(nx, ny)) { dist[ni] = dist[ci] + 1; par[ni] = ci; bq.push(ni); }
      });
    }
    var inner = [];
    for (var ii = 0; ii < dist.length; ii++) { if (dist[ii] >= 2) { inner.push(ii); } }
    for (var sh = inner.length - 1; sh > 0; sh--) { var sk = Math.floor(ROT.RNG.getUniform() * (sh + 1)); var st = inner[sh]; inner[sh] = inner[sk]; inner[sk] = st; }
    var lanes = 0;
    inner.forEach(function (ci) {
      var cx2 = ci % W, cy2 = Math.floor(ci / W);
      if (!free(cx2, cy2)) { return; }
      var lane = [], k = ci, okLane = true;
      while (k >= 0 && dist[k] > 0) { if (!free(k % W, Math.floor(k / W))) { okLane = false; break; } lane.push(k); k = par[k]; }
      if (!okLane) { return; }
      var district = districtAt(cx2, cy2);
      var dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]];
      for (var di = 0; di < 4; di++) {
        var d = dirs[di], al = R(5, 7), de = R(5, 7), a = R(1, al - 2), xa, ya, xb, yb;
        var fx = cx2 + d[0], fy = cy2 + d[1]; // the door, in the wall next to the lane's end
        if (d[1] === 1) { xa = fx - a; xb = xa + al - 1; ya = fy; yb = fy + de - 1; }
        else if (d[1] === -1) { xa = fx - a; xb = xa + al - 1; yb = fy; ya = fy - de + 1; }
        else if (d[0] === 1) { ya = fy - a; yb = ya + al - 1; xa = fx; xb = fx + de - 1; }
        else { ya = fy - a; yb = ya + al - 1; xb = fx; xa = fx - de + 1; }
        var clash = false;
        for (var lx = 0; lx < lane.length && !clash; lx++) { var lxx = lane[lx] % W, lyy = Math.floor(lane[lx] / W); if (lxx >= xa && lxx <= xb && lyy >= ya && lyy <= yb) { clash = true; } }
        if (clash) { continue; }
        if (!rectFree(xa, ya, xb, yb)) { continue; }
        var nb = raise(xa, ya, xb, yb, KIND[district] === "barracks" ? "house" : KIND[district], null, district);
        nb.doors = [[fx, fy]];
        lane.forEach(function (li) { used[li] = 1; put(li % W, Math.floor(li / W), "alley"); });
        lanes++;
        return;
      }
    });
    city.lanes = lanes;
    // Houses grow back and sideways into thin strips of free ground behind and beside them (never on
    // their door's side), a row or column at a time, so the blocks close up; a few stop early and keep
    // a yard or a garden.
    var MAXS = { residential: [12, 10], trade: [14, 11], production: [18, 12], garrison: [20, 11], temple: [12, 10] };
    var grow = city.buildings.filter(function (b) { return b.kind !== "temple" && b !== b1 && b !== b2 && b !== ar; });
    for (var round = 0; round < 4; round++) {
      grow.forEach(function (b) {
        if (ROT.RNG.getUniform() < 0.12) { return; }
        var d0 = b.doors[0], L = b.left - 1, Rr = b.right + 1, Tp = b.top - 1, Bt = b.bottom + 1, M = MAXS[b.district] || [12, 10];
        var sides = [];
        if (d0[1] !== Tp) { sides.push("up"); } if (d0[1] !== Bt) { sides.push("down"); } if (d0[0] !== L) { sides.push("left"); } if (d0[0] !== Rr) { sides.push("right"); }
        sides.forEach(function (side) {
          var nL = L, nR = Rr, nT = Tp, nB = Bt;
          if (side === "up") { nT--; } else if (side === "down") { nB++; } else if (side === "left") { nL--; } else { nR++; }
          if (nR - nL + 1 > M[0] || nB - nT + 1 > M[1]) { return; }
          var sx0 = side === "left" ? nL : side === "right" ? nR : nL, sx1 = side === "left" ? nL : side === "right" ? nR : nR;
          var sy0 = side === "up" ? nT : side === "down" ? nB : nT, sy1 = side === "up" ? nT : side === "down" ? nB : nB;
          if (!rectFree(sx0, sy0, sx1, sy1)) { return; }
          L = nL; Rr = nR; Tp = nT; Bt = nB;
          take(sx0, sy0, sx1, sy1);
        });
        if (L !== b.left - 1 || Rr !== b.right + 1 || Tp !== b.top - 1 || Bt !== b.bottom + 1) {
          var nb2 = self._building(cells, L, Tp, Rr, Bt, b.kind, b.name, put);
          b.left = nb2.left; b.right = nb2.right; b.top = nb2.top; b.bottom = nb2.bottom; b.inside = nb2.inside; b.area = nb2.area;
          if (self.LOOKS[b.district]) { self._tint(cells, b, self.LOOKS[b.district]); }
        }
      });
    }
    city.buildings.forEach(function (b) { (city.districts[b.district] = city.districts[b.district] || []).push(b); });

    // ---- The ground left over: gardens, patios, yards, little squares ----
    this._leftovers(cells, W, H, core, free, used, districtAt, city, put, fill);

    // The square: paving, a fountain in the middle, stalls in rows with lanes between them.
    fill(square.left, square.top, square.right, square.bottom, "plaza");
    fill(cx - 1, cy - 1, cx + 1, cy + 1, "fountain");
    city.stalls = [];
    for (var mx2 = square.left + 3; mx2 <= square.right - 4; mx2 += 4) {
      [square.top + 2, square.bottom - 2].forEach(function (sy2) {
        if (Math.abs(mx2 - cx) < 5) { return; }
        put(mx2, sy2, "mstall"); put(mx2 + 1, sy2, "mstall"); city.stalls.push([mx2, sy2]);
      });
    }
    if (city.buildings.length < 150) { City.why = 'few ' + city.buildings.length; return null; }
    return city;
  },

  // The city wall: two squares thick all round, just outside the ring road (D: how far out each square
  // is, IN: where the ring road ends). Wherever a street runs out through it there's a gate: a passage
  // (cgate) with a gatehouse either side (a guardroom, its door on the ring road). Square towers stand
  // out from the wall between the gates. Sets city.gates ({ at, inside, out, name, angle, towers })
  // and city.gateTowers (the guardrooms, as buildings). False if a gate has no room for its towers.
  WALL_TOWERS: 46, // squares of wall between towers (about)
  _wall: function (cells, W, H, D, IN, pr, used, city, cx, cy, mains, put) {
    var band = new Uint8Array(W * H), i, x, y;
    for (i = 0; i < W * H; i++) {
      if (D[i] <= IN || D[i] > IN + 0.2) { continue; }
      x = i % W; y = Math.floor(i / W);
      var near = false;
      for (var ddy = -2; ddy <= 2 && !near; ddy++) { for (var ddx = -2; ddx <= 2 && !near; ddx++) { var X = x + ddx, Y = y + ddy; if (X >= 0 && Y >= 0 && X < W && Y < H && D[Y * W + X] <= IN) { near = true; } } }
      if (near) { band[i] = 1; }
    }
    for (i = 0; i < W * H; i++) { if (band[i] && (i % W === 0 || i % W === W - 1 || i < W || i >= W * (H - 1))) { City.why = 'wall off the map'; return false; } }
    // The gates: wherever a street crosses the wall.
    var gateAt = new Int32Array(W * H).fill(-1), groups = [];
    for (i = 0; i < W * H; i++) {
      if (!band[i] || !pr[i] || gateAt[i] >= 0) { continue; }
      var g = [], st = [i]; gateAt[i] = groups.length;
      while (st.length) {
        var j = st.pop(); g.push(j);
        for (var d = 0; d < 8; d++) {
          var n = j + ROT.DIRS[8][d][1] * W + ROT.DIRS[8][d][0];
          if (n >= 0 && n < W * H && band[n] && pr[n] && gateAt[n] < 0) { gateAt[n] = groups.length; st.push(n); }
        }
      }
      groups.push(g);
    }
    for (i = 0; i < W * H; i++) { if (band[i] && gateAt[i] < 0) { put(i % W, Math.floor(i / W), "cwall"); } }
    var self = this, NAMES = ["East", "South-east", "South", "South-west", "West", "North-west", "North", "North-east"];
    city.gates = []; city.gateTowers = [];
    var road = function (k) { return k >= 0 && k < W * H && pr[k] > 0 && !band[k]; };
    groups.forEach(function (g) {
      var mx = 0, my = 0;
      g.forEach(function (k) { mx += k % W; my += Math.floor(k / W); put(k % W, Math.floor(k / W), "cgate"); });
      mx /= g.length; my /= g.length;
      var a = Math.atan2(my - cy, mx - cx), u = [Math.cos(a), Math.sin(a)], v = [-u[1], u[0]];
      var mid = g.slice().sort(function (p, q) { return (Math.abs(p % W - mx) + Math.abs(Math.floor(p / W) - my)) - (Math.abs(q % W - mx) + Math.abs(Math.floor(q / W) - my)); })[0];
      var walk = function (sign) { // along the road from the gate, inwards or out, to the first street square off the wall
        for (var t = 0; t < 14; t += 0.5) {
          var X = Math.round(mx + sign * u[0] * t), Y = Math.round(my + sign * u[1] * t), k = Y * W + X;
          if (road(k) && (sign < 0 ? D[k] <= IN : D[k] > IN)) { return [X, Y]; }
        }
        return null;
      };
      var inside = walk(-1), out = walk(1);
      if (!inside || !out) { return; }
      var hp = 0;
      g.forEach(function (k) { hp = Math.max(hp, Math.abs((k % W - mx) * v[0] + (Math.floor(k / W) - my) * v[1])); });
      var gate = { at: [mid % W, Math.floor(mid / W)], inside: inside, out: out, angle: a, passage: g.map(function (k) { return [k % W, Math.floor(k / W)]; }),
        name: NAMES[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8] + " Gate", towers: [] };
      // A guardroom either side of the passage: 5 x 5 outside, its inner face on the ring road.
      [1, -1].forEach(function (s) {
        for (var k2 = Math.ceil(hp) + 3; k2 <= Math.ceil(hp) + 10; k2++) {
          for (var r = -1; r <= 6; r++) {
            var bx = Math.round(mx + v[0] * s * k2 + u[0] * r) - 2, by = Math.round(my + v[1] * s * k2 + u[1] * r) - 2;
            var b = self._guardroom(cells, W, H, D, IN, pr, used, gateAt, band, bx, by, u, put);
            if (b) { b.gate = gate; gate.towers.push(b); city.gateTowers.push(b); return; }
          }
        }
      });
      city.gates.push(gate);
    });
    if (!city.gates.length) { City.why = 'no gate'; return false; }
    // Every main road has its gate.
    for (var mi = 0; mi < mains.length; mi++) {
      var best = city.gates.slice().sort(function (p, q) { return Town._angle(p.angle, mains[mi].a) - Town._angle(q.angle, mains[mi].a); })[0];
      if (Town._angle(best.angle, mains[mi].a) > 0.35) { City.why = 'main road without a gate'; return false; }
      best.main = true;
    }
    // Towers along the wall between the gates: solid squares of stone standing out from it.
    var rim = [];
    for (i = 0; i < W * H; i++) { if (band[i] && gateAt[i] < 0) { rim.push(i); } }
    var nT = Math.max(8, Math.round(rim.length / 2 / this.WALL_TOWERS));
    city.wallTowers = 0;
    for (var ti = 0; ti < nT; ti++) {
      var ta = -Math.PI + (ti + 0.5) * 2 * Math.PI / nT;
      if (city.gates.some(function (gg) { return Town._angle(gg.angle, ta) < 0.16; })) { continue; }
      var hit = null;
      for (var tt = 0; tt < W + H && !hit; tt += 0.5) {
        var TX = Math.round(cx + tt * Math.cos(ta)), TY = Math.round(cy + tt * Math.sin(ta));
        if (TX < 1 || TY < 1 || TX > W - 2 || TY > H - 2) { break; }
        if (band[TY * W + TX] && D[TY * W + TX] > IN + 0.006) { hit = [TX + Math.round(Math.cos(ta)), TY + Math.round(Math.sin(ta))]; }
      }
      if (!hit) { continue; }
      var okT = true;
      for (x = hit[0] - 1; x <= hit[0] + 2 && okT; x++) { for (y = hit[1] - 1; y <= hit[1] + 2 && okT; y++) { var kk = y * W + x; if (x < 1 || y < 1 || x > W - 2 || y > H - 2 || D[kk] <= IN || pr[kk] || used[kk] || gateAt[kk] >= 0) { okT = false; } } }
      if (!okT) { continue; }
      for (x = hit[0] - 1; x <= hit[0] + 2; x++) { for (y = hit[1] - 1; y <= hit[1] + 2; y++) { put(x, y, "cwall"); used[y * W + x] = 1; } }
      city.wallTowers++;
    }
    city.wallSquares = rim.length;
    return true;
  },
  // A gatehouse guardroom with its top-left corner at (x0, y0): 5 x 5, stone walls, a floor of
  // flagstones, its door on the side facing into the city, opening onto the ring road. Null if
  // it doesn't fit there.
  _guardroom: function (cells, W, H, D, IN, pr, used, gateAt, band, x0, y0, u, put) {
    var x, y, k;
    for (x = x0; x <= x0 + 4; x++) {
      for (y = y0; y <= y0 + 4; y++) {
        k = y * W + x;
        if (x < 1 || y < 1 || x > W - 2 || y > H - 2 || D[k] <= IN || pr[k] || used[k] || gateAt[k] >= 0) { return null; }
      }
    }
    // The door: on the side whose face looks most towards the middle, opening onto the ring road, or
    // else onto the gate passage, or else through the inner half of the wall to the ring road (a
    // doorway: a wall square that touches only the wall and the inside, so it lets nobody in).
    var sides = [[0, -1], [0, 1], [-1, 0], [1, 0]].sort(function (a, b) { return (a[0] * u[0] + a[1] * u[1]) - (b[0] * u[0] + b[1] * u[1]); });
    var door = null;
    var inBox = function (k) { var X = k % W, Y = Math.floor(k / W); return X >= x0 && X <= x0 + 4 && Y >= y0 && Y <= y0 + 4; };
    var doorway = function (k) {
      if (!band[k] || gateAt[k] >= 0) { return false; }
      var road = false;
      for (var d = 0; d < 8; d++) {
        var n = k + ROT.DIRS[8][d][1] * W + ROT.DIRS[8][d][0];
        if (D[n] <= IN) { if (pr[n] > 0 && d % 2 === 0) { road = true; } } else if (!band[n] && !inBox(n)) { return false; }
      }
      return road;
    };
    var through = null;
    [function (k) { return D[k] <= IN && pr[k] > 0; }, function (k) { return gateAt[k] >= 0; }, function (k) { if (doorway(k)) { through = k; return true; } return false; }].forEach(function (onto) {
      sides.forEach(function (n) {
        [2, 1, 3].forEach(function (o) {
          if (door) { return; }
          var dx = n[0] ? (n[0] > 0 ? x0 + 4 : x0) : x0 + o, dy = n[1] ? (n[1] > 0 ? y0 + 4 : y0) : y0 + o;
          var ox = dx + n[0], oy = dy + n[1];
          if (ox >= 0 && oy >= 0 && ox < W && oy < H && onto(oy * W + ox)) { door = [dx, dy]; }
        });
      });
    });
    if (!door) { return null; }
    var b = { left: x0 + 1, right: x0 + 3, top: y0 + 1, bottom: y0 + 3, inside: [], doors: [door], kind: "gatehouse", name: "Gatehouse", district: "garrison" };
    for (x = x0; x <= x0 + 4; x++) {
      for (y = y0; y <= y0 + 4; y++) {
        var edge = x === x0 || y === y0 || x === x0 + 4 || y === y0 + 4;
        put(x, y, edge ? "cwall" : "tfloor");
        used[y * W + x] = 1;
        if (!edge) { b.inside.push([x, y]); }
      }
    }
    put(door[0], door[1], "bdoor");
    if (through !== null) { put(through % W, Math.floor(through / W), "cgate"); b.doorway = [through % W, Math.floor(through / W)]; }
    b.area = b.inside.length;
    return b;
  },
  // The gate a main road leaves the city by (the one facing the way the road goes).
  gateFor: function (city, exit) {
    var a = Math.atan2(exit.at[1] - city.center[1], exit.at[0] - city.center[0]);
    var gs = city.gates.filter(function (g) { return g.main; });
    if (!gs.length) { gs = city.gates; }
    return gs.slice().sort(function (p, q) { return Town._angle(p.angle, a) - Town._angle(q.angle, a); })[0] || null;
  },

  // Reserve up to n plots: a rectangle of free ground along a street, in the residential district,
  // with room for three buildings side by side (lot | house | lot) behind a fence and a front path.
  // Each plot: { rect, side (which side the street is on), slots: { office, house, addon } (outer
  // rects), gate, house (the building), bed, chestAt }.
  _plots: function (cells, W, H, rings, at, cx, cy, rectFree, take, street, districtAt, put, n) {
    var out = [], self = this;
    // A table of free ground (summed over rectangles), so every spot can be tried quickly.
    var S = new Int32Array((W + 1) * (H + 1)), free = function (x, y) { return rectFree(x, y, x, y); };
    for (var y = 0; y < H; y++) {
      var row = 0;
      for (var x = 0; x < W; x++) { row += free(x, y) ? 1 : 0; S[(y + 1) * (W + 1) + x + 1] = S[y * (W + 1) + x + 1] + row; }
    }
    var allFree = function (xa, ya, xb, yb) {
      if (xa < 1 || ya < 1 || xb > W - 2 || yb > H - 2) { return false; }
      var w = xb - xa + 1, h = yb - ya + 1;
      return S[(yb + 1) * (W + 1) + xb + 1] - S[ya * (W + 1) + xb + 1] - S[(yb + 1) * (W + 1) + xa] + S[ya * (W + 1) + xa] === w * h;
    };
    var count = function (xa, ya, xb, yb, side) {
      var k = 0, i;
      if (side === "N") { for (i = xa; i <= xb; i++) { if (street(i, ya - 1)) { k++; } } }
      if (side === "S") { for (i = xa; i <= xb; i++) { if (street(i, yb + 1)) { k++; } } }
      if (side === "W") { for (i = ya; i <= yb; i++) { if (street(xa - 1, i)) { k++; } } }
      if (side === "E") { for (i = ya; i <= yb; i++) { if (street(xb + 1, i)) { k++; } } }
      return k;
    };
    var sizes = [[30, 12], [28, 11], [26, 11], [26, 10]];
    for (var si = 0; si < sizes.length && out.length < n; si++) {
      var A = sizes[si][0], D = sizes[si][1], cands = [];
      [false, true].forEach(function (vert) {
        var w = vert ? D : A, h = vert ? A : D;
        for (var ya = 1; ya + h < H - 1; ya++) {
          for (var xa = 1; xa + w < W - 1; xa++) {
            var xb = xa + w - 1, yb = ya + h - 1;
            if (!allFree(xa, ya, xb, yb)) { continue; }
            var mx = Math.floor((xa + xb) / 2), my = Math.floor((ya + yb) / 2);
            var dist = districtAt(mx, my);
            if (dist !== "residential" && dist !== "trade") { continue; }
            (vert ? ["W", "E"] : ["N", "S"]).forEach(function (sd) {
              var k = count(xa, ya, xb, yb, sd);
              if (k >= A * 0.5) { cands.push({ rect: [xa, ya, xb, yb], side: sd, A: A, D: D, mid: [mx, my], k: k }); }
            });
          }
        }
      });
      cands = ROT.RNG.shuffle(cands);
      cands.forEach(function (c) {
        if (out.length >= n) { return; }
        var r = c.rect;
        if (!allFree(r[0], r[1], r[2], r[3]) || !rectFree(r[0], r[1], r[2], r[3])) { return; }
        // Spread them about the city.
        if (out.some(function (p) { return Math.abs(p.mid[0] - c.mid[0]) < 44 && Math.abs(p.mid[1] - c.mid[1]) < 16; })) { return; }
        take(r[0], r[1], r[2], r[3]);
        // (the summed table no longer knows about this one: rectFree checks it again)
        out.push(self._layPlot(cells, c, street, put));
      });
    }
    return out;
  },
  // Local plot coordinates: u along the street, v back from it (v = 0 is the fence on the street).
  plotXY: function (p, u, v) {
    var r = p.rect;
    if (p.side === "N") { return [r[0] + u, r[1] + v]; }
    if (p.side === "S") { return [r[0] + u, r[3] - v]; }
    if (p.side === "W") { return [r[0] + v, r[1] + u]; }
    return [r[2] - v, r[1] + u];
  },
  plotRect: function (p, u0, v0, u1, v1) {
    var a = this.plotXY(p, u0, v0), b = this.plotXY(p, u1, v1);
    return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
  },
  _layPlot: function (cells, p, street, put) {
    var self = this, A = p.A, D = p.D, pal = this.pal || this.GARDENS.temperate;
    // Gaps of garden between the buildings (wider on the big plots out of town), a front path.
    var gap = A >= 34 ? 3 : 1, F = D >= 13 ? 3 : 2;
    var parts = A - 2 - 2 * gap, slot = Math.floor(parts / 3), home = parts - 2 * slot, b = D - F - 1 - (D >= 13 ? 1 : 0);
    // Ground, fence and front path.
    for (var u = 0; u < A; u++) {
      for (var v = 0; v < D; v++) {
        var q = this.plotXY(p, u, v), fence = u === 0 || v === 0 || u === A - 1 || v === D - 1;
        put(q[0], q[1], fence ? "pfence" : v === F - 1 ? "patio" : pal.ground);
      }
    }
    var u0 = 1, u1 = 1 + slot + gap, u2 = u1 + home + gap;
    p.slots = { office: [u0, F, u0 + slot - 1, F + b - 1], house: [u1, F, u1 + home - 1, F + b - 1], addon: [u2, F, u2 + slot - 1, F + b - 1] };
    // The gate: on the fence in front of the house, where the street is.
    var mid = u1 + Math.floor(home / 2), gate = null;
    for (var d = 0; d < A && !gate; d++) {
      [mid - d, mid + d].forEach(function (gu) {
        if (gate || gu < 1 || gu > A - 2) { return; }
        var g = self.plotXY(p, gu, 0), s = self.plotXY(p, gu, -1);
        if (street(s[0], s[1])) { gate = g; }
      });
    }
    p.gate = gate || this.plotXY(p, mid, 0);
    put(p.gate[0], p.gate[1], "pgate");
    var gu0 = p.side === "N" || p.side === "S" ? p.gate[0] - p.rect[0] : p.gate[1] - p.rect[1];
    for (var gv = 1; gv < F - 1; gv++) { var gq = this.plotXY(p, gu0, gv); put(gq[0], gq[1], "patio"); }
    // Empty lots for the office and the add-on.
    ["office", "addon"].forEach(function (k) { self.fillLot(cells, p, k, put); });
    // The house: a door on the front path, a bed and a chest at the back.
    var hr = this.plotRect(p, p.slots.house[0], p.slots.house[1], p.slots.house[2], p.slots.house[3]);
    var hb = this._building(cells, hr[0], hr[1], hr[2], hr[3], "estate", "House for sale", put);
    var door = this.plotXY(p, u1 + Math.floor(home / 2), F);
    hb.doors = [door];
    put(door[0], door[1], "bdoor");
    hb.district = "estate";
    hb.plot = p;
    var back = function (du, dv) { return self.plotXY(p, du, F + b - 2 - dv); };
    p.bed = back(u1 + 1, 0);
    p.chestAt = back(u1 + home - 2, 0);
    put(p.bed[0], p.bed[1], "hbed");
    var tb = back(u1 + Math.floor(home / 2), 1);
    if (tb[0] !== door[0] || tb[1] !== door[1]) { put(tb[0], tb[1], "table"); }
    p.house = hb;
    p.buildings = {};
    return p;
  },
  // An empty lot: bare ground with a stake at each corner, waiting for a building.
  fillLot: function (cells, p, k, put) {
    var s = p.slots[k];
    for (var u = s[0]; u <= s[2]; u++) {
      for (var v = s[1]; v <= s[3]; v++) {
        var q = this.plotXY(p, u, v), corner = (u === s[0] || u === s[2]) && (v === s[1] || v === s[3]);
        put(q[0], q[1], corner ? "lotstake" : "lot");
      }
    }
  },

  // Fill the free ground left between the buildings: in the garrison, drill yards; in the production
  // district, work yards with crates; elsewhere gardens, groves, patios, fountains and statues, planted
  // for the land; scraps too small for anything get grass, flowers and the odd tree.
  _leftovers: function (cells, W, H, core, free, used, districtAt, city, put, fill) {
    var self = this, seen = new Uint8Array(W * H), green = 0;
    for (var y = core.top; y <= core.bottom; y++) {
      for (var x = core.left; x <= core.right; x++) {
        if (seen[y * W + x] || !free(x, y)) { continue; }
        var comp = [], queue = [[x, y]]; seen[y * W + x] = 1;
        while (queue.length) {
          var c = queue.pop(); comp.push(c);
          [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
            var nx = c[0] + d[0], ny = c[1] + d[1];
            if (!seen[ny * W + nx] && free(nx, ny)) { seen[ny * W + nx] = 1; queue.push([nx, ny]); }
          });
        }
        var district = districtAt(comp[0][0], comp[0][1]);
        var inComp = {}; comp.forEach(function (p) { inComp[p[0] + "," + p[1]] = true; });
        // A feature on a rectangle that fits inside the patch (a few tries for bigger patches).
        var tries = comp.length >= 20 ? Math.min(6, Math.floor(comp.length / 25) + 1) : 0;
        for (var t = 0; t < tries * 4; t++) {
          var s0 = comp[Math.floor(ROT.RNG.getUniform() * comp.length)], w = ROT.RNG.getUniformInt(4, 8), h = ROT.RNG.getUniformInt(3, 5);
          var ok = true;
          for (var ix = 0; ix < w && ok; ix++) { for (var iy = 0; iy < h && ok; iy++) { if (!inComp[(s0[0] + ix) + "," + (s0[1] + iy)]) { ok = false; } } }
          if (!ok) { continue; }
          var xa = s0[0], ya = s0[1], xb = xa + w - 1, yb = ya + h - 1;
          if (district === "garrison") { self._yard(cells, xa, ya, xb, yb, "garrison", city, put, fill); }
          else if (district === "production") { self._yard(cells, xa, ya, xb, yb, "production", city, put, fill); }
          else {
            var kinds = district === "trade" ? ["stalls", "fountain", "statue", "patio", "garden"] : district === "temple" ? ["garden", "grove", "statue"] : ["garden", "grove", "patio", "well", "fountain", "statue", "garden", "grove"];
            self.feature(cells, xa, ya, xb, yb, kinds[Math.floor(ROT.RNG.getUniform() * kinds.length)], put);
          }
          for (var ux = xa; ux <= xb; ux++) { for (var uy = ya; uy <= yb; uy++) { used[uy * W + ux] = 1; delete inComp[ux + "," + uy]; } }
          if (--tries <= 0) { break; }
        }
        Object.keys(inComp).forEach(function (k) {
          var q = k.split(",").map(Number);
          if (district === "production" || district === "garrison") { put(q[0], q[1], "yard"); }
          else { self._smallGap(cells, q[0], q[1], q[0], q[1], put); }
          used[q[1] * W + q[0]] = 1; green++;
        });
      }
    }
    city.green = green;
  },

  // A building on an outer rectangle (walls on its edge): the same shape Town uses.
  _building: function (cells, ox0, oy0, ox1, oy1, kind, name, put) {
    var b = { left: ox0 + 1, right: ox1 - 1, top: oy0 + 1, bottom: oy1 - 1, inside: [], doors: [], kind: kind };
    if (name) { b.name = name; }
    for (var x = ox0; x <= ox1; x++) {
      for (var y = oy0; y <= oy1; y++) {
        var inside = x > ox0 && x < ox1 && y > oy0 && y < oy1;
        put(x, y, inside ? "floor" : "bwall");
        if (inside) { b.inside.push([x, y]); }
      }
    }
    b.area = b.inside.length;
    return b;
  },
  _tint: function (cells, b, look) {
    for (var x = b.left - 1; x <= b.right + 1; x++) {
      for (var y = b.top - 1; y <= b.bottom + 1; y++) {
        var c = cells[x + "," + y];
        if (c && c.type === "bwall") { c.fg = look[0]; c.bg = look[1]; }
      }
    }
  },
  // An open lot: a garden with a well among the houses, a work yard with crates, a drill yard.
  _yard: function (cells, x0, y0, x1, y1, district, city, put, fill) {
    if (district === "residential" || district === "temple" || district === "trade") {
      var kinds = district === "trade" ? ["stalls", "fountain", "statue", "patio", "garden"] : district === "temple" ? ["garden", "grove", "statue", "garden"] : ["garden", "grove", "patio", "well", "fountain", "statue", "garden"];
      this.feature(cells, x0, y0, x1, y1, kinds[Math.floor(ROT.RNG.getUniform() * kinds.length)], put);
      city.yards.push([x0, y0, x1, y1]);
      return;
    }
    var type = "yard";
    fill(x0, y0, x1, y1, type);
    var mx = Math.floor((x0 + x1) / 2), my = Math.floor((y0 + y1) / 2);
    if (district === "production") { for (var x = x0 + 1; x < x1; x += 2) { put(x, y0 + 1, "crate"); } }
    if (district === "garrison") {
      for (var dx = x0 + 2; dx < x1 - 1; dx += 3) { put(dx, y0 + 1, "dummy"); }
      if (y1 - y0 >= 4) { put(x1 - 1, y1 - 1, "target"); }
      var inside = [];
      for (var x2 = x0; x2 <= x1; x2++) { for (var y2 = y0 + 2; y2 <= y1; y2++) { if (cells[x2 + "," + y2].passable) { inside.push([x2, y2]); } } }
      (city.drillYards = city.drillYards || []).push({ left: x0, right: x1, top: y0, bottom: y1, inside: inside, name: "Drill yard" });
    }
    city.yards.push([x0, y0, x1, y1]);
  },

  // A small open feature on a rectangle: a garden (hedged beds of flowers round a tree), a grove, a
  // patio with benches, a fountain or a statue on paving, a pair of market stalls, a well. Paths are
  // left round and through it, so it never shuts anything in.
  feature: function (cells, x0, y0, x1, y1, kind, put) {
    var w = x1 - x0 + 1, h = y1 - y0 + 1, mx = Math.floor((x0 + x1) / 2), my = Math.floor((y0 + y1) / 2);
    var rnd = function () { return ROT.RNG.getUniform(); };
    var P = this.pal || this.GARDENS.temperate;
    var x, y;
    if (w < 3 || h < 3) { this._smallGap(cells, x0, y0, x1, y1, put); return; }
    var paved = kind === "patio" || kind === "fountain" || kind === "statue" || kind === "stalls";
    for (x = x0; x <= x1; x++) { for (y = y0; y <= y1; y++) { put(x, y, paved ? "patio" : P.ground); } }
    if (kind === "garden") {
      for (x = x0 + 1; x < x1; x++) {
        for (y = y0 + 1; y < y1; y++) {
          var edge = x === x0 + 1 || x === x1 - 1 || y === y0 + 1 || y === y1 - 1;
          if (x === mx || y === my) { continue; } // paths cross the middle
          put(x, y, edge && w >= 7 && h >= 5 ? P.hedge : P.flower);
        }
      }
      if (w >= 5 && h >= 5) { put(mx, my, P.tree); }
    } else if (kind === "grove") {
      for (x = x0; x <= x1; x++) { for (y = y0; y <= y1; y++) { var r = rnd(); if (r < 0.2) { put(x, y, P.tree); } else if (r < 0.32) { put(x, y, P.plant); } else if (r < 0.45) { put(x, y, P.flower); } } }
    } else if (kind === "patio") {
      for (x = x0 + 1; x < x1; x += 2) { put(x, y0, "bench"); if (h >= 4) { put(x, y1, "bench"); } }
      put(x0, y0, P.flower); put(x1, y1, P.flower);
    } else if (kind === "fountain") {
      put(mx, my, "pfountain");
      [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].forEach(function (c) { put(c[0], c[1], P.flower); });
      if (w >= 5) { put(mx - 2, my, "bench"); put(mx + 2, my, "bench"); }
    } else if (kind === "statue") {
      put(mx, my, "cstatue");
      if (h >= 5) { put(mx, my - 2, P.flower); put(mx, my + 2, P.flower); }
      if (w >= 5) { put(mx - 2, my, "bench"); put(mx + 2, my, "bench"); }
    } else if (kind === "stalls") {
      for (x = x0 + 1; x + 1 < x1; x += 3) { put(x, my, "mstall"); put(x + 1, my, "mstall"); }
    } else if (kind === "well") {
      put(mx, my, "well");
      put(x0, y0, P.tree); put(x1, y1, P.tree);
    }
  },
  // A strip too small for much: grass, a few flowers, a bush or a tree (all of it walkable).
  _smallGap: function (cells, x0, y0, x1, y1, put, paved) {
    var P = this.pal || this.GARDENS.temperate;
    for (var x = x0; x <= x1; x++) {
      for (var y = y0; y <= y1; y++) {
        var r = ROT.RNG.getUniform();
        put(x, y, paved ? (r < 0.25 ? P.flower : "patio") : r < 0.12 ? P.tree : r < 0.3 ? P.flower : P.ground);
      }
    }
  },

  // Names and jobs once the city is built: the tavern and the store are the biggest trade buildings,
  // the forge, the stables and the town's businesses the biggest workshops. Returns what Town needs.
  assign: function (city, goods) {
    var by = function (d) { return city.buildings.filter(function (b) { return b.district === d; }).sort(function (a, b) { return b.area - a.area; }); };
    var trade = by("trade"), prod = by("production"), gar = by("garrison"), tem = by("temple"), res = by("residential");
    var big = function (list) { return list.filter(function (b) { return b.right - b.left >= 4 && b.bottom - b.top >= 3; }); };
    if (big(trade).length < 3 || big(prod).length < 2 + goods.length || !res.length) { City.why = 'assign ' + big(trade).length + '/' + big(prod).length; return null; }
    var tavern = big(trade)[0], store = big(trade)[1], steward = big(trade)[2];
    var smith = big(prod)[0], stables = big(prod)[1];
    var businesses = goods.map(function (g, i) {
      var b = big(prod)[2 + i], def = Town.BUSINESS[g];
      b.kind = def.kind; b.name = def.name; b.good = g;
      return b;
    });
    var used = [tavern, store, smith, stables, steward].concat(businesses);
    var pick = function (list, names) {
      var n = 0;
      list.forEach(function (b) { if (used.indexOf(b) < 0) { b.name = names[n % names.length]; n++; } });
    };
    pick(trade, this.NAMES.trade.slice().sort(function () { return ROT.RNG.getUniform() - 0.5; }));
    pick(prod, this.NAMES.production.slice().sort(function () { return ROT.RNG.getUniform() - 0.5; }));
    pick(gar, this.NAMES.garrison);
    pick(tem.filter(function (b) { return b.kind !== "temple"; }), this.NAMES.temple);
    // An inn on the square too (no beds to rent there: the tavern has them).
    var inn = trade.filter(function (b) { return used.indexOf(b) < 0; })[0];
    if (inn) { inn.name = "The Crowned Goose"; inn.kind = "inn"; }
    // Families live in some of the houses (the rest are lived in by people you don't meet).
    var homes = res.filter(function (b) { return b.right - b.left >= 3 && b.bottom - b.top >= 2; });
    homes.sort(function () { return ROT.RNG.getUniform() - 0.5; });
    homes = homes.slice(0, Town.CITY_HOMES);
    homes.forEach(function (h) { h.kind = "home"; h.cluster = "town"; });
    res.forEach(function (h) { if (h.kind !== "home") { h.kind = "house"; h.name = "Townhouse"; } });
    // Workplaces for the townsfolk: the shops and workshops (the tavern, store and forge are added by Town).
    var work = trade.concat(prod).filter(function (b) { return used.indexOf(b) < 0; }).slice(0, 14);
    if (city.temple) { work.push(city.temple); }
    return { tavern: tavern, store: store, steward: steward, smith: smith, stables: stables, businesses: businesses, homes: homes, houses: res, work: work };
  }
};

City.register();
