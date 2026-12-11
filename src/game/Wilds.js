// Ground level: every square of the world map has its own settlement-scale map (Town.SIZE, 320 x 320),
// the same scale as a town. Towns, capitals, sites and open-air landmarks keep their own maps; every
// other square is wild country made here, to match its land (Town.LANDS: sand and cacti in a desert,
// pines on snow in the taiga, pools in a swamp...).
//
// The maps tile: walk off the edge of one and you step onto the next one, and your square on the world
// map moves with you. That works because nothing in the terrain is decided per map. Every tile is a
// function of its position in one big grid that covers the whole world (gx = wx * W + x,
// gy = wy * H + y):
//   - which land a tile belongs to: the world square under it, after the position is pushed about by
//     low-frequency noise, so the border between grassland and forest wanders instead of following the
//     square's edge (and the neighbour computes exactly the same border from its side);
//   - what grows on it (clumps from noise, scattered things from a hash of the position);
//   - beaches where land meets sea or lake.
// Roads, rivers and trails go from the middle of a square to a point on each edge they cross. That
// point comes from a hash of the edge itself, so both squares beside an edge pick the same point.
// Trails are carved from the middle to every edge you can walk across (through rock, over fords), so
// you can always get through, from either side.
//
// Maps are made when you first step onto them (about 40-60 ms) and kept in a small cache (Wilds.CACHE);
// one you left long ago is thrown away and made again, identically, if you go back. Anything you left
// on the ground (chests, remains) is kept aside and put back. Bulk generation of all ~50,000 land
// squares at world creation would take minutes and gigabytes: see Wilds.bench and the README.
var Wilds = {
  CACHE: 16,        // ground-level maps kept in memory
  PREFETCH: true,   // make the squares beside you in idle time, so stepping over an edge is instant
  WARP: [0.275, 0.27], // how far a land border can wander from the square's edge (share of the map's width, height)
  cache: null,      // Map "wx,wy" -> level (oldest first)
  kept: {},         // "wx,wy" -> chests left on a map that was thrown away
  stats: null,

  reset: function (ow) {
    this.ow = ow;
    this.cache = new Map();
    this.kept = {};
    this.stats = { made: 0, ms: 0, hits: 0, prefetched: 0, evicted: 0, last: 0, max: 0 };
    this._land = null;
    this._noise = null;
    this._pending = [];
    if (ow && ow.seed === undefined) { ow.seed = Math.floor(ROT.RNG.getUniform() * 2147483647); }
  },

  size: function () { return Town.SIZE; },

  // ---- What's where on the world map ----

  // The land of a world square for ground-level terrain: a Town.LANDS kind, or "water", "lake", "peak".
  PEAKS: { mountain: 1, dmountain: 1, snowpeak: 1, jmountain: 1 },
  landOf: function (wx, wy) {
    var ow = this.ow, W = ow.width, H = ow.height;
    wx = wx < 0 ? 0 : wx >= W ? W - 1 : wx;
    wy = wy < 0 ? 0 : wy >= H ? H - 1 : wy;
    if (!this._land) { this._land = new Array(W * H); }
    var i = wy * W + wx, v = this._land[i];
    if (v === undefined) { v = this._land[i] = this._kind(wx, wy); }
    return v;
  },

  _kind: function (wx, wy) {
    var ow = this.ow, k = wx + "," + wy, c = ow.cells[k];
    if (!c) { return "water"; }
    var poi = ow.pois[k] || c.landmark;
    var t = poi && poi.biome ? poi.biome : c.bridgeOver || c.type;
    var direct = this._direct(t);
    if (direct) { return direct; }
    // Roads, rivers, harbours: the land most of the squares round it have.
    var count = {}, best = null;
    for (var r = 1; r <= 3 && !best; r++) {
      for (var dx = -r; dx <= r; dx++) {
        for (var dy = -r; dy <= r; dy++) {
          var n = ow.cells[(wx + dx) + "," + (wy + dy)];
          if (!n) { continue; }
          var p2 = ow.pois[(wx + dx) + "," + (wy + dy)];
          var d = this._direct(p2 && p2.biome ? p2.biome : n.type);
          if (d && d !== "water" && d !== "lake" && d !== "peak") { count[d] = (count[d] || 0) + 1; if (!best || count[d] > count[best]) { best = d; } }
        }
      }
    }
    return best || "plain";
  },

  _direct: function (t) {
    if (t === "water" || t === "lake") { return t; }
    if (this.PEAKS[t]) { return "peak"; }
    if (t === "pass") { return "pass"; }
    if (Town.LANDS[t]) { return t; }
    if (t === "hill") { return "hill"; }
    return null;
  },

  // Can you walk onto this world square at ground level?
  walkable: function (wx, wy) {
    var ow = this.ow;
    if (wx < 0 || wy < 0 || wx >= ow.width || wy >= ow.height) { return false; }
    var c = ow.cells[wx + "," + wy];
    return !!c && c.passable;
  },

  // The kinds of ground for the extra lands (Town.LANDS has the rest).
  EXTRA: {
    pass: { ground: "scree", cover: "rock", fill: 0.42, cover2: "boulder", fill2: 0.06 },
    peak: { ground: "scree", cover: "rock", fill: 0.68, cover2: "snowcap", fill2: 0.12 },
    water: { ground: "deepwater" },
    lake: { ground: "deepwater" },
    hill: { ground: "grass", cover: "boulder", fill: 0.08, cover2: "tree", fill2: 0.36 }
  },
  landDef: function (kind) { return this.EXTRA[kind] || Town.LANDS[kind] || Town.LANDS.plain; },
  BEACH: { taiga: "snow", tundra: "snow", thill: "snow", uhill: "snow", glacier: "ice", swamp: "mud", wetland: "mud", peak: "scree", pass: "scree" },

  // ---- Hashes and noise (everything is a function of the position in the world grid) ----

  _hash: function (x, y, s) {
    var h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul((s + this.ow.seed) | 0, 0x9e3779b1);
    h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
    return h >>> 0;
  },
  _r: function (x, y, s) { return this._hash(x, y, s) / 4294967296; },

  // Simplex noise made from the world's seed (so the same world always gets the same ground), and
  // the cut-offs that give each share of cover (measured once: noise isn't spread evenly).
  noise: function () {
    if (this._noise) { return this._noise; }
    var state = ROT.RNG.getState();
    ROT.RNG.setSeed(this.ow.seed);
    var n = { warpX: new ROT.Noise.Simplex(), warpY: new ROT.Noise.Simplex(), cover: new ROT.Noise.Simplex(), cover2: new ROT.Noise.Simplex(), pool: new ROT.Noise.Simplex() };
    ROT.RNG.setState(state);
    var self = this;
    n.clump = function (gx, gy) { return n.cover.get(gx / 7, gy / 3) * 0.8 + (self._r(gx, gy, 11) - 0.5) * 0.5; };
    n.clump2 = function (gx, gy) { return n.cover2.get(gx / 6, gy / 2.5) * 0.8 + (self._r(gx, gy, 12) - 0.5) * 0.5; };
    n.pools = function (gx, gy) { return n.pool.get(gx / 16, gy / 6) + (self._r(gx, gy, 13) - 0.5) * 0.15; };
    // Quantiles: cut[f] is the value that a share f of tiles lies above.
    var sample = function (fn) {
      var v = [];
      for (var i = 0; i < 6000; i++) { v.push(fn(Math.floor(self._r(i, 1, 21) * 100000), Math.floor(self._r(i, 2, 21) * 40000))); }
      return v.sort(function (a, b) { return a - b; });
    };
    var s1 = sample(n.clump), s2 = sample(n.clump2), s3 = sample(n.pools);
    var q = function (s) { return function (f) { return s[Math.max(0, Math.min(s.length - 1, Math.floor((1 - f) * s.length)))]; }; };
    n.cut1 = q(s1); n.cut2 = q(s2); n.cut3 = q(s3);
    this._noise = n;
    return n;
  },

  // The world square whose land a ground tile belongs to (after the border wanders).
  _warped: function (n, gx, gy, W, H) {
    // Noise scales are in squares (W, H), so the borders look the same whatever the map's shape.
    if (!W) { var S = this.size(); W = S[0]; H = S[1]; }
    var A = this.WARP, u = gx / W, v = gy / H;
    var wx = n.warpX.get(u / 0.575, v / 0.57) * 0.65 + n.warpX.get(u / 0.15 + 50, v / 0.15 + 50) * 0.25 + n.warpX.get(u / 0.035 + 90, v / 0.036 + 90) * 0.1;
    var wy = n.warpY.get(u / 0.575, v / 0.57) * 0.65 + n.warpY.get(u / 0.15 + 50, v / 0.15 + 50) * 0.25 + n.warpY.get(u / 0.035 + 90, v / 0.036 + 90) * 0.1;
    return [gx + wx * A[0] * W, gy + wy * A[1] * H];
  },

  // ---- Shared cells ----
  // Wild tiles never change, so every grass tile with the same shade is the same object (Tiles.SH^2
  // shades from the two colour-noise layers at the tile's world position, plus the alternative look).
  // A map is then 56,000 pointers, not 56,000 objects.
  _pools: {},
  cell: function (type, h, look, gx, gy) {
    var key = type + (look ? "|" + look.join() : "");
    var pool = this._pools[key], NS = Tiles.SH * Tiles.SH;
    if (!pool) {
      var t = Tiles[type], sh = t.vary ? Tiles.shades(type) : null;
      pool = [];
      for (var i = 0; i < NS * 2; i++) {
        var c = { type: type, ch: t.ch, fg: t.fg, bg: t.bg, passable: t.passable, indoor: !!t.indoor };
        if (t.minutes) { c.minutes = t.minutes; }
        if (t.open) { c.open = true; }
        if (sh) { c.fg = sh[i % NS][0]; c.bg = sh[i % NS][1]; }
        if (i >= NS && t.alt) { c.ch = t.alt; }
        if (look) { c.ch = look[0]; c.fg = look[1]; c.bg = look[2]; }
        c.wild = true;
        pool.push(c);
      }
      this._pools[key] = pool;
    }
    var t2 = Tiles[type];
    return pool[(gx === undefined ? h % NS : Tiles.tone(gx, gy)) + (t2.alt && ((h >>> 8) % 100) < 15 ? NS : 0)];
  },

  // ---- Edges ----

  // Where something (a road, a river, a trail) crosses the edge between world square (wx, wy) and the
  // next one in direction (dx, dy): a point on this map's edge. Both squares get the same point.
  // Diagonals cross at the corner.
  edgePoint: function (wx, wy, dx, dy, salt) {
    var S = this.size(), W = S[0], H = S[1];
    if (dx && dy) { return [dx > 0 ? W - 1 : 0, dy > 0 ? H - 1 : 0]; }
    if (dx) {
      var ex = dx > 0 ? wx : wx - 1; // the edge between ex and ex + 1
      return [dx > 0 ? W - 1 : 0, Math.floor(H * (0.22 + 0.56 * this._r(ex, wy, 100 + salt)))];
    }
    var ey = dy > 0 ? wy : wy - 1;
    return [Math.floor(W * (0.18 + 0.64 * this._r(wx, ey, 200 + salt))), dy > 0 ? H - 1 : 0];
  },

  // The middle of a square (where its roads meet): near the centre, nudged by a hash.
  hub: function (wx, wy) {
    var S = this.size();
    return [Math.floor(S[0] * (0.35 + 0.3 * this._r(wx, wy, 300))), Math.floor(S[1] * (0.35 + 0.3 * this._r(wx, wy, 301)))];
  },

  // A bendy line from a to b, 4-connected (no diagonal gaps), as [x, y] points. It bows to one side
  // by a hashed amount and wiggles a little; the ends are exact.
  line: function (a, b, seed) {
    var pts = [], dx = b[0] - a[0], dy = b[1] - a[1];
    var len = Math.max(1, Math.abs(dx) + Math.abs(dy));
    var bow = (this._r(seed, 7, 400) - 0.5) * 0.5 * len, wig = 2 + this._r(seed, 8, 400) * 3;
    var nx = -dy / len, ny = dx / len;
    var steps = Math.max(2, Math.ceil(len / 3)), prev = a.slice();
    pts.push(prev.slice());
    for (var i = 1; i <= steps; i++) {
      var t = i / steps, s = Math.sin(Math.PI * t);
      var off = bow * s + Math.sin(t * 9 + seed % 7) * wig * s;
      var tx = Math.round(a[0] + dx * t + nx * off * 2.2), ty = Math.round(a[1] + dy * t + ny * off * 0.8);
      var S = this.size();
      tx = Math.max(0, Math.min(S[0] - 1, tx)); ty = Math.max(0, Math.min(S[1] - 1, ty)); // (stays on the map)
      if (i === steps) { tx = b[0]; ty = b[1]; }
      while (prev[0] !== tx || prev[1] !== ty) {
        // Step along the axis that's further off (x first on ties), one tile at a time.
        if (Math.abs(tx - prev[0]) * 0.4 >= Math.abs(ty - prev[1]) && prev[0] !== tx) { prev[0] += tx > prev[0] ? 1 : -1; }
        else if (prev[1] !== ty) { prev[1] += ty > prev[1] ? 1 : -1; }
        else { prev[0] += tx > prev[0] ? 1 : -1; }
        pts.push(prev.slice());
      }
    }
    return pts;
  },

  _isRiver: function (c) { return !!c && (c.type === "wriver" || c.type === "wstream" || c.bridgeOver === "wriver" || c.bridgeOver === "wstream"); },
  _riverKind: function (c) { return c.type === "wriver" || c.bridgeOver === "wriver" ? "river" : "stream"; },

  // ---- Making a map ----

  // The ground-level map of world square (wx, wy). From the cache if it's there.
  get: function (wx, wy) {
    var key = wx + "," + wy, L = this.cache.get(key);
    if (L) { this.cache.delete(key); this.cache.set(key, L); this.stats.hits++; return L; }
    var t0 = performance.now();
    L = this.generate(wx, wy);
    var ms = performance.now() - t0;
    this.stats.made++; this.stats.ms += ms; this.stats.last = ms; this.stats.max = Math.max(this.stats.max, ms);
    if (this.kept[key]) { L.chests = this.kept[key]; delete this.kept[key]; }
    this.cache.set(key, L);
    this._trim();
    return L;
  },

  _trim: function () {
    var self = this;
    while (this.cache.size > this.CACHE) {
      var victim = null;
      this.cache.forEach(function (L, k) { if (!victim && L !== Game.level && !(Game.level && Game.level.ground === L)) { victim = k; } });
      if (!victim) { return; }
      var L = this.cache.get(victim);
      if (Object.keys(L.chests).length) { self.kept[victim] = L.chests; }
      this.cache.delete(victim);
      this.stats.evicted++;
    }
  },

  // Make the four squares beside (wx, wy) in idle time, one per tick.
  prefetch: function (wx, wy) {
    if (!this.PREFETCH) { return; }
    var self = this, ow = this.ow;
    this._pending = [[0, -1], [1, 0], [0, 1], [-1, 0]].map(function (d) { return [wx + d[0], wy + d[1]]; })
      .filter(function (p) { return self.walkable(p[0], p[1]) && !self.cache.has(p.join()) && !self.special(p[0], p[1]); });
    if (this._timer) { return; }
    var tick = function () {
      self._timer = null;
      if (self.ow !== ow || !self._pending.length) { return; }
      var p = self._pending.shift();
      if (!self.cache.has(p.join())) { self.get(p[0], p[1]); self.stats.prefetched++; }
      if (self._pending.length) { self._timer = setTimeout(tick, 30); }
    };
    this._timer = setTimeout(tick, 60);
  },

  // A square with a map of its own (a town, a site, an open-air landmark): not made here.
  special: function (wx, wy) {
    var ow = this.ow, k = wx + "," + wy, poi = ow.pois[k] || (ow.cells[k] && ow.cells[k].landmark);
    if (!poi) { return null; }
    if (poi.kind === "town" || poi.kind === "site" || (poi.kind === "landmark" && !poi.dark)) { return poi; }
    return null;
  },

  generate: function (wx, wy) {
    var S = this.size(), W = S[0], H = S[1], N = W * H, ow = this.ow, self = this;
    var n = this.noise();
    var gx0 = wx * W, gy0 = wy * H;
    var kind = new Array(N), beach = new Uint8Array(N);
    var defs = {};
    var def = function (k) { return defs[k] || (defs[k] = self.landDef(k)); };
    // 1. The land under every tile, and beaches.
    var bw = Math.max(2, Math.round(W * 0.0225)), bh = Math.max(2, Math.round(H * 0.0214)); // beach width
    for (var y = 0; y < H; y++) {
      for (var x = 0; x < W; x++) {
        var gx = gx0 + x, gy = gy0 + y, p = this._warped(n, gx, gy, W, H);
        var k = this.landOf(Math.floor(p[0] / W), Math.floor(p[1] / H)), i = y * W + x;
        kind[i] = k;
        if (k !== "water" && k !== "lake") {
          // A beach where water is a few steps away (in the warped grid).
          for (var b = 0; b < 4; b++) {
            var bx = p[0] + (b === 0 ? bw : b === 1 ? -bw : 0), by = p[1] + (b === 2 ? bh : b === 3 ? -bh : 0);
            var bk = this.landOf(Math.floor(bx / W), Math.floor(by / H));
            if (bk === "water" || bk === "lake") { beach[i] = 1; break; }
          }
        }
      }
    }
    // 2. Ground and cover.
    var cells = {}, keys = this._keys(W, H), types = new Array(N);
    for (var j = 0; j < N; j++) {
      var jx = j % W, jy = (j - jx) / W, gxx = gx0 + jx, gyy = gy0 + jy;
      var d = def(kind[j]), type = d.ground, look = null;
      if (beach[j]) { type = this.BEACH[kind[j]] || "sand"; }
      else if (d.cover) {
        if (d.pools && n.pools(gxx, gyy) > n.cut3(Math.min(0.3, d.pools * 0.014))) { type = d.pool || "marsh"; }
        else if (d.fill >= 0.3 ? n.clump(gxx, gyy) > n.cut1(d.fill) : this._r(gxx, gyy, 31) < d.fill) { type = d.cover; }
        else if (d.cover2 && (d.fill2 >= 0.3 ? n.clump2(gxx, gyy) > n.cut2(d.fill2) : this._r(gxx, gyy, 32) < d.fill2)) { type = d.cover2; }
        else if (d.fields && this._field(gxx, gyy, d.fields)) { type = "field"; look = d.field && Town.FIELD_LOOKS[d.field] || null; }
      }
      types[j] = type;
      cells[keys[j]] = this.cell(type, this._hash(gxx, gyy, 1), look, gxx, gyy);
    }
    var put = function (x2, y2, type2) {
      if (x2 < 0 || y2 < 0 || x2 >= W || y2 >= H) { return; }
      var i2 = y2 * W + x2;
      types[i2] = type2;
      cells[keys[i2]] = self.cell(type2, self._hash(gx0 + x2, gy0 + y2, 1), null, gx0 + x2, gy0 + y2);
    };
    var level = {
      name: "wilds", wilds: true, worldPos: [wx, wy], width: W, height: H, cells: cells, chests: {}, fog: false, memory: {},
      outdoor: true, minutesPerTurn: 1, exitOnEdge: true, beings: [], biome: this.landOf(wx, wy),
      townName: (Biomes.name(this.landOf(wx, wy)) || "Grassland")
    };
    var hub = this.hub(wx, wy), here = ow.cells[wx + "," + wy];
    var D8 = ROT.DIRS[8];
    // 3. Rivers and streams: from the hub out to each edge the world map's river crosses.
    if (this._isRiver(here)) {
      var rk = this._riverKind(here), width = rk === "river" ? 2 : 0;
      [[0, -1], [1, 0], [0, 1], [-1, 0]].forEach(function (dd) {
        var nc = ow.cells[(wx + dd[0]) + "," + (wy + dd[1])];
        if (!nc) { return; }
        var npoi = self.special(wx + dd[0], wy + dd[1]);
        if (!(self._isRiver(nc) || nc.type === "water" || nc.type === "lake" || (npoi && npoi.kind === "town" && Town.waterAt(npoi)))) { return; }
        var e = self.edgePoint(wx, wy, dd[0], dd[1], 1);
        self.line(e, hub, self._hash(wx, wy, 500 + dd[0] * 3 + dd[1])).forEach(function (q) {
          for (var w = -width; w <= width; w++) {
            var qx = q[0] + (dd[1] ? w : 0), qy = q[1] + (dd[0] ? Math.round(w / 2) : 0);
            if (qx < 0 || qy < 0 || qx >= W || qy >= H) { continue; }
            put(qx, qy, rk === "river" ? "triver" : "tstream");
          }
        });
      });
    }
    // 4. Roads: from the hub to each neighbour on the road (8 ways: diagonals meet at the corner).
    var roadHere = here.road || (ow.pois[wx + "," + wy] && ow.pois[wx + "," + wy].kind === "town");
    var road = function (q) {
      var c = types[q[1] * W + q[0]];
      put(q[0], q[1], c === "triver" || c === "deepwater" ? "bridge" : "road");
    };
    if (here.road) {
      D8.forEach(function (dd) {
        var k2 = (wx + dd[0]) + "," + (wy + dd[1]), nc = ow.cells[k2], np = ow.pois[k2];
        if (!nc || !(nc.road || (np && np.kind === "town"))) { return; }
        var e = self.edgePoint(wx, wy, dd[0], dd[1], 2);
        self.line(e, hub, self._hash(wx, wy, 600 + dd[0] * 3 + dd[1])).forEach(road);
      });
    }
    // 5. Trails: from the hub to every edge you can walk across, carved through rock, water and
    //    thick cover only where they're in the way (out in the open they're just the ground).
    var carve = function (q) {
      var i3 = q[1] * W + q[0], c = cells[keys[i3]];
      if (c.passable) { return; }
      var t3 = types[i3];
      put(q[0], q[1], t3 === "triver" || t3 === "deepwater" ? "ford" : "wtrail");
    };
    for (var e4 = 0; e4 < 4; e4++) {
      var dd4 = [[0, -1], [1, 0], [0, 1], [-1, 0]][e4];
      if (!this.walkable(wx + dd4[0], wy + dd4[1])) { continue; }
      this.line(this.edgePoint(wx, wy, dd4[0], dd4[1], 3), hub, this._hash(wx, wy, 700 + e4)).forEach(carve);
    }
    carve(hub);
    // 6. A dungeon or a cave here: its way in, at the hub.
    var poi = ow.pois[wx + "," + wy] || (here.landmark && here.landmark.dark ? here.landmark : null);
    if (poi && (poi.kind === "dungeon" || (poi.kind === "landmark" && poi.dark))) {
      for (var cx = -2; cx <= 2; cx++) { for (var cy = -1; cy <= 1; cy++) { if (!cells[keys[(hub[1] + cy) * W + hub[0] + cx]].passable) { put(hub[0] + cx, hub[1] + cy, "wtrail"); } } }
      put(hub[0], hub[1], "entrance");
      level.portal = { pos: hub.slice(), poi: poi };
    }
    level.start = hub.slice();
    return level;
  },

  // Fields in farmland: a patchwork of plots with lanes between them.
  _field: function (gx, gy, many) {
    var px = Math.floor(gx / 22), py = Math.floor(gy / 8);
    if (gx % 22 < 2 || gy % 8 < 1) { return false; }
    return this._r(px, py, 41) < Math.min(0.75, 0.15 * many);
  },

  _keys: function (W, H) {
    if (!this._keyCache || this._keyCache.W !== W) {
      var k = new Array(W * H);
      for (var y = 0; y < H; y++) { for (var x = 0; x < W; x++) { k[y * W + x] = x + "," + y; } }
      k.W = W; k.H = H;
      this._keyCache = k;
    }
    return this._keyCache;
  },

  // ---- Time ----

  // Minutes for one turn at ground level: the time a step onto this square takes on the world map (the
  // land's minutes, or the road's on a road), divided by the map's width for a step east or west and by
  // its height for a step north or south (or a diagonal, or anything that isn't a step: waiting, a swing).
  // About 1.5 seconds on grass (8 min / 320 tiles).
  stepMinutes: function (cell, dir) {
    var L = Game.level, ow = this.ow;
    if (!L || !L.wilds || !ow) { return 1; }
    var kind = this.landOf(L.worldPos[0], L.worldPos[1]);
    var sq = cell && (cell.type === "road" || cell.type === "bridge") && ow.roadMinutes ? ow.roadMinutes :
      (Tiles[kind] && Tiles[kind].minutes) || ow.minutesPerTurn || 8;
    var across = dir && dir[0] && !dir[1] ? L.width : L.height;
    // The weather on this square slows you as it does on the world map (src/game/Weather.js).
    return sq * (typeof Weather !== "undefined" ? Weather.travelFactor(L.worldPos[0], L.worldPos[1], false) : 1) / across;
  },

  // ---- Moving between maps ----

  // The world square you're on (from any level).
  worldPos: function () {
    var L = Game.level;
    if (!L) { return null; }
    if (L === Game.overworld) { return [Game.player.getX(), Game.player.getY()]; }
    var g = L.ground || L;
    if (g.worldPos) { return g.worldPos.slice(); }
    if (g.dungeon && g.dungeon.pos) { return g.dungeon.pos.slice(); }
    if (g.site && g.site.pos) { return g.site.pos.slice(); }
    return null;
  },

  // The nearest tile to `at` that you can stand on (searching outwards), or null.
  spotNear: function (L, at) {
    for (var r = 0; r < 40; r++) {
      for (var dy = -r; dy <= r; dy++) {
        for (var dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) { continue; }
          var c = L.cells[(at[0] + dx) + "," + (at[1] + dy)];
          if (c && c.passable && !Game.beingAt(at[0] + dx, at[1] + dy, L)) { return [at[0] + dx, at[1] + dy]; }
        }
      }
    }
    return null;
  },

  // Walking off the edge of a ground-level map (a wild square, a town, a site, a landmark) at (nx, ny),
  // just outside it: on to the next square at ground level. True if you moved.
  cross: function (nx, ny) {
    var L = Game.level, W = L.width, H = L.height;
    var sx = nx < 0 ? -1 : nx >= W ? 1 : 0, sy = ny < 0 ? -1 : ny >= H ? 1 : 0;
    var from = this.worldPos();
    if (!from || (!sx && !sy)) { return false; }
    var tx = from[0] + sx, ty = from[1] + sy;
    // A landmark many squares wide (the Eye): step on past its other squares.
    var lm = L.landmark;
    for (var g = 0; lm && g < 12 && this._landmarkAt(tx, ty) === lm; g++) { tx += sx; ty += sy; }
    if (!this.walkable(tx, ty)) {
      var c = this.ow.cells[tx + "," + ty];
      UI.show(!c ? "That's the edge of the world." : c.type === "water" ? "The sea. You'd need a ship (find one in a port)." :
        c.type === "lake" ? "A lake, too deep to wade." : "The mountains are too steep to climb.");
      return false;
    }
    // Where you come in: the opposite edge, the same distance along it.
    var fx = Math.max(0, Math.min(1, nx / (W - 1))), fy = Math.max(0, Math.min(1, ny / (H - 1)));
    var at = function (TW, TH) {
      return [sx > 0 ? 0 : sx < 0 ? TW - 1 : Math.round(fx * (TW - 1)), sy > 0 ? 0 : sy < 0 ? TH - 1 : Math.round(fy * (TH - 1))];
    };
    this.go(tx, ty, at, from);
    return true;
  },

  _landmarkAt: function (x, y) {
    var c = this.ow.cells[x + "," + y];
    return (c && c.landmark) || (this.ow.pois[x + "," + y] && this.ow.pois[x + "," + y].kind === "landmark" ? this.ow.pois[x + "," + y] : null);
  },

  // Go to world square (tx, ty) at ground level. `at(W, H)` gives the tile to arrive on (default: the
  // middle of a wild square, or the usual way into a town).
  go: function (tx, ty, at, from) {
    var p = Game.player, special = this.special(tx, ty);
    p.stopListening();
    if (from) { this._carry(from, [tx, ty]); }
    this._reveal(tx, ty);
    if (special) {
      var where = function (L) { var s = at ? at(L.width, L.height) : null; return s ? (Wilds.spotNear(L, s) || L.start) : null; };
      if (special.kind === "town") { Game.enterTown([tx, ty], false, where); }
      else if (special.kind === "site") { Game.enterSite([tx, ty], where); }
      else { Game.enterLandmark([tx, ty], where); }
      return;
    }
    var L = this.get(tx, ty);
    if (!L.scheduler) { Game._newScheduler(L); }
    var spot = at ? this.spotNear(L, at(L.width, L.height)) : this.spotNear(L, L.start);
    var prev = Game.level, fresh = prev === Game.overworld || !(prev && prev.wilds);
    if (fresh || L.portal || prev.townName !== L.townName) {
      UI.show(this.intro(L, fresh)); // (said again only when the land changes)
    }
    Game._switchTo(L, spot || L.start);
    this.prefetch(tx, ty);
  },

  intro: function (L, fresh) {
    var land = (L.townName || "open country").toLowerCase();
    var t = fresh ? "You're on the ground: " + land + ", one square of the world map. Walk off any edge onto the next square; X goes back to the world map." :
      "You walk on into the " + land + ".";
    if (L.portal) {
      var poi = L.portal.poi;
      t += " " + poi.name + " is here: the way in (>) is near the middle. Press E on it to go in.";
    }
    return t;
  },

  // Your caravan, if it was waiting for you at the square you left, follows you to the next one.
  _carry: function (from, to) {
    if (typeof Vehicles === "undefined" || !Vehicles.outfits) { return; }
    Vehicles.outfits.forEach(function (o) {
      if (o.kind !== "land" || !o._auto || o.stay || !o.pos || o.pos[0] !== from[0] || o.pos[1] !== from[1]) { return; }
      if (o.state !== "parked" && o.state !== "stabled") { return; }
      o.state = "parked"; o.town = null; o.pos = to.slice();
    });
  },

  // You've been here: the square and the ones round it show on the world map.
  _reveal: function (wx, wy) {
    var ow = this.ow;
    if (!ow || !ow.memory) { return; }
    for (var dx = -1; dx <= 1; dx++) {
      for (var dy = -1; dy <= 1; dy++) {
        var k = (wx + dx) + "," + (wy + dy), c = ow.cells[k];
        if (c && !ow.memory[k]) { ow.memory[k] = { ch: c.ch, fg: c.fg, bg: c.bg }; }
      }
    }
    if (typeof Game !== "undefined" && Game.lookChanged) { Game.lookChanged(ow); }
  },

  // E on the world map, on a square with no town or dungeon: down to the ground there.
  enter: function (wx, wy) {
    if (!this.walkable(wx, wy)) { return false; }
    this.go(wx, wy, null, null);
    return true;
  },

  // ---- Bulk vs on demand ----

  // Make `n` maps (spread over the land), keep them all, and report the time and memory (heap
  // before/after, if the page can measure it). `compact`: keep only a byte per tile (the tile kind),
  // the cheapest way to store a whole pre-made world.
  bench: function (n, compact) {
    var ow = this.ow, land = [];
    for (var k in ow.cells) { var q = k.split(",").map(Number); if (this.walkable(q[0], q[1]) && !this.special(q[0], q[1])) { land.push(q); } }
    var step = Math.max(1, Math.floor(land.length / n)), kept = [], times = [];
    var heap = function () { if (window.gc) { window.gc(); window.gc(); } return performance.memory ? performance.memory.usedJSHeapSize : 0; };
    var saved = this.cache, savedStats = this.stats;
    this.cache = new Map();
    var h0 = heap(), t0 = performance.now(), ids = {}, nid = 0;
    for (var i = 0; i < land.length && kept.length < n; i += step) {
      var t1 = performance.now(), L = this.generate(land[i][0], land[i][1]);
      times.push(performance.now() - t1);
      if (compact) {
        var S = this.size(), a = new Uint8Array(S[0] * S[1]), keys = this._keys(S[0], S[1]);
        for (var j = 0; j < a.length; j++) { var ty = L.cells[keys[j]].type; a[j] = ids[ty] || (ids[ty] = ++nid); }
        kept.push(a);
      } else { kept.push(L); }
    }
    var total = performance.now() - t0, h1 = heap();
    times.sort(function (a, b) { return a - b; });
    var res = {
      maps: kept.length, landSquares: land.length, compact: !!compact,
      msTotal: Math.round(total), msEach: +(total / kept.length).toFixed(1),
      msMedian: +times[Math.floor(times.length / 2)].toFixed(1), msP95: +times[Math.floor(times.length * 0.95)].toFixed(1),
      bytesEach: h1 && h0 ? Math.round((h1 - h0) / kept.length) : null,
      heapBefore: h0, heapAfter: h1
    };
    res.projectedSeconds = Math.round(res.msEach * land.length / 1000);
    res.projectedMB = res.bytesEach ? Math.round(res.bytesEach * land.length / 1048576) : null;
    kept.length = 0;
    this.cache = saved; this.stats = savedStats;
    return res;
  }
};

// Tiles for the wild country.
Tiles.scree = { ch: ".", fg: "#b8b0a0", bg: "#4a4642", passable: true, vary: 10, alt: ",", open: true };
Tiles.snowcap = { ch: "*", fg: "#ffffff", bg: "#8a9ab0", passable: false, vary: 8 };
Tiles.wtrail = { ch: ".", fg: "#d0b890", bg: "#4a3c2a", passable: true, vary: 8, alt: ":" };
Tiles.ford = { ch: "~", fg: "#d8f4ff", bg: "#3a8aa0", passable: true, vary: 8 };
