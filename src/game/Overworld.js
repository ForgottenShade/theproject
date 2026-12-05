// The overworld: terrain grown with cellular automata (ROT.Map.Cellular).
//   layer 1 decides land vs water: two continents (west and east), bays bitten out by the automaton, small lakes,
//   layer 2 raises some land into hills,
//   layer 3 pushes the highest hills up into mountains (which can't be crossed).
//   Then rivers and streams: springs in the hills by the mountains run down to the nearest sea or
//   lake (cheapest path over lumpy ground, so they wind); where three streams meet, or a stream meets a river, it's a river.
// Then the political map:
//   - 3 factions. Each has a capital (Ω, a big town with a castle) far from the other capitals,
//     and 3 regional towns (⌂) around it.
//   - Roads (cheapest paths, preferring plains, reusing roads already built) join every regional
//     town to its capital, and the capitals to each other.
//   - Every cell belongs to the faction of the nearest town (walking distance, mountains count).
//   - Two dungeons go far away from the towns (one holds the ananas), and five more lie a short walk from regional towns.
// The economy (goods, population, caravans, taxes) lives in src/systems/Economy.js.
var Overworld = {
  FACTIONS: 3,
  TOWNS_PER_FACTION: 3, // regional towns, besides the capital
  EXTRA_DUNGEONS: 5,
  DUNGEON_NAMES: ["The Sunken Crypt", "Goblin Warren", "The Barrow", "The Drowned Vault", "The Rat King's Tunnels", "The Hollow Hill", "Bandit Caves", "The Black Well"],
  TOWN_NAMES: ["Maracay", "Valencia", "Barquisimeto", "Merida", "Cumana", "Coro", "Barinas", "Maturin",
    "San Cristobal", "Puerto Cabello", "Los Teques", "Carora", "Tucupita", "Guanare", "El Tocuyo", "Calabozo"],

  generate: function (W, H) {
    for (var attempt = 0; attempt < 40; attempt++) {
      var level = this._try(W, H);
      if (level) { return level; }
    }
    throw new Error("Could not generate a usable overworld");
  },

  // Run a cellular automaton and return a lookup "x,y" -> true for live cells.
  _cellular: function (W, H, fill, iterations, options) {
    var alive = {};
    var cellular = new ROT.Map.Cellular(W, H, options);
    cellular.randomize(fill);
    for (var i = 0; i < iterations - 1; i++) { cellular.create(); }
    cellular.create(function (x, y, value) {
      if (value) { alive[x + "," + y] = true; }
    });
    return alive;
  },

  // Scale a half-resolution layer up by S, then smooth it twice (majority of the 3x3 around).
  _fine: function (coarse, W, H, S) {
    var a = {};
    for (var x = 0; x < W; x++) { for (var y = 0; y < H; y++) { if (coarse[Math.floor(x / S) + "," + Math.floor(y / S)]) { a[x + "," + y] = true; } } }
    if (S === 1) { return a; }
    for (var it = 0; it < 2; it++) {
      var b = {};
      for (var x2 = 0; x2 < W; x2++) {
        for (var y2 = 0; y2 < H; y2++) {
          var n = 0;
          for (var dx = -1; dx <= 1; dx++) { for (var dy = -1; dy <= 1; dy++) { if (a[(x2 + dx) + "," + (y2 + dy)]) { n++; } } }
          if (n >= 5) { b[x2 + "," + y2] = true; }
        }
      }
      a = b;
    }
    return a;
  },

  _cheb: function (a, b) {
    var p = a.split(",").map(Number), q = b.split(",").map(Number);
    return Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1]));
  },

  _try: function (W, H) {
    var smooth = { born: [5, 6, 7, 8], survive: [4, 5, 6, 7, 8] };
    // The landforms are grown at half resolution and scaled up (smoothed), so they keep the same
    // shapes on the bigger map (S = 2: 320 x 100).
    var S = this.SCALE = Math.max(1, Math.round(W / 160));
    var land = this._fine(this._continents(Math.ceil(W / S), Math.ceil(H / S), smooth), W, H, S);
    var high = this._fine(this._cellular(Math.ceil(W / S), Math.ceil(H / S), 0.45, 5, smooth), W, H, S);
    var peak = this._fine(this._cellular(Math.ceil(W / S), Math.ceil(H / S), 0.42, 4, smooth), W, H, S);
    var self = this;
    var rnd = function (list) { return list[Math.floor(ROT.RNG.getUniform() * list.length)]; };

    var cells = {};
    for (var x = 0; x < W; x++) {
      for (var y = 0; y < H; y++) {
        var key = x + "," + y;
        var type = "water";
        if (land[key]) {
          type = "plain";
          if (high[key]) { type = peak[key] ? "mountain" : "hill"; }
        }
        cells[key] = Tiles.make(type, x, y);
      }
    }

    this._capLakes(cells, W, H, S);
    this._rivers(cells, W, H);
    Biomes.apply(cells, W, H, S); // climate: deserts to glaciers (src/game/Biomes.js)

    // Two continents: the two biggest walkable landmasses. Each must be big enough for kingdoms.
    var comps = this._landmasses(cells, W, H);
    if (comps.length < 2 || comps[0].length < 1400 * S * S || comps[1].length < 900 * S * S) { return null; }
    var contOf = {};
    comps.slice(0, 2).forEach(function (comp, ci) { comp.forEach(function (k) { contOf[k] = ci; }); });
    var spotsOn = [0, 1].map(function (ci) {
      return comps[ci].filter(function (k) {
        var q = k.split(",").map(Number);
        return Tiles[cells[k].type].town && q[0] > 2 && q[1] > 2 && q[0] < W - 3 && q[1] < H - 3;
      });
    });
    if (spotsOn[0].length < 1000 * S * S || spotsOn[1].length < 500 * S * S) { return null; }
    var spots = spotsOn[0].concat(spotsOn[1]);

    // Kingdoms: the bigger continent holds the first two (the home kingdom among them), the other the third.
    var homeOf = [0, 0, 1];
    // Capitals: spread out, each as far as possible from the others on its continent.
    var capitals = [];
    for (var cf = 0; cf < this.FACTIONS; cf++) {
      var mine = spotsOn[homeOf[cf]], rivals = capitals.filter(function (c2, i2) { return homeOf[i2] === homeOf[cf]; });
      if (!rivals.length) {
        // Alone on its continent: somewhere in the middle of it.
        var mx = 0, my = 0;
        mine.forEach(function (k) { var q = k.split(",").map(Number); mx += q[0]; my += q[1]; });
        mx /= mine.length; my /= mine.length;
        var near = mine.filter(function (k) { var q = k.split(",").map(Number); return Math.abs(q[0] - mx) < 30 * S && Math.abs(q[1] - my) < 10 * S; });
        capitals.push(rnd(near.length ? near : mine));
        continue;
      }
      var best = null, bestScore = -1;
      for (var i = 0; i < mine.length; i += 2) {
        var score = Math.min.apply(null, rivals.map(function (c) { return self._cheb(c, mine[i]); })) + ROT.RNG.getUniform() * 8 * S;
        if (score > bestScore) { bestScore = score; best = mine[i]; }
      }
      capitals.push(best);
    }
    for (var a = 0; a < capitals.length; a++) {
      for (var b = a + 1; b < capitals.length; b++) { if (this._cheb(capitals[a], capitals[b]) < 36 * S) { return null; } }
    }

    // Regional towns around each capital: 10-26 squares away, nearer their own capital than any
    // other, and not too close to another town.
    var towns = capitals.map(function (c, f) { return { key: c, faction: f, capital: true }; });
    for (var f = 0; f < capitals.length; f++) {
      var cand = spotsOn[homeOf[f]].filter(function (k) {
        var d = self._cheb(k, capitals[f]);
        if (d < 10 * S || d > 26 * S) { return false; }
        for (var o = 0; o < capitals.length; o++) { if (o !== f && homeOf[o] === homeOf[f] && self._cheb(k, capitals[o]) <= d + 4 * S) { return false; } }
        return true;
      });
      for (var n = 0; n < this.TOWNS_PER_FACTION; n++) {
        cand = cand.filter(function (k) { return towns.every(function (t) { return self._cheb(t.key, k) >= 9 * S; }); });
        if (!cand.length) { return null; }
        // Towns like water: half the time, pick a spot beside a river or a stream if there is one.
        var wet = cand.filter(function (k) { return self._byWater(cells, k); });
        towns.push({ key: rnd(wet.length && ROT.RNG.getUniform() < 0.5 ? wet : cand), faction: f, capital: false });
      }
    }

    // The home town (Caracas) is a regional town of the first faction; you start a few steps away.
    var home = towns.filter(function (t) { return !t.capital && t.faction === 0; })[0];
    var fromHome = this._distances(cells, home.key, W, H);
    var near = Object.keys(fromHome).filter(function (k) {
      return fromHome[k] >= 3 * S && fromHome[k] <= 6 * S && Tiles[cells[k].type].town && towns.every(function (tw) { return tw.key !== k; });
    });
    if (!near.length) { return null; }
    var startKey = rnd(near);

    // Two dungeons, far from all towns and from each other.
    var placed = towns.map(function (t) { return t.key; });
    // (on your continent: there's no way across the sea yet)
    var far = function () {
      var best = null, bestScore = -1, home0 = spotsOn[0];
      for (var i = 0; i < home0.length; i += 3) {
        var score = Math.min.apply(null, placed.map(function (pk) { return self._cheb(pk, home0[i]); }));
        score = Math.min(score, 30 * S) + ROT.RNG.getUniform() * 6 * S;
        if (score > bestScore) { bestScore = score; best = home0[i]; }
      }
      placed.push(best);
      return best;
    };
    var dungeon1 = far(), dungeon2 = far();
    if (this._cheb(dungeon1, startKey) < 6 * S) { return null; }

    // More dungeons, each a short walk (5-12 squares) from a regional town, so every town has one
    // within reach (travelling adventurers sell maps of the nearest one).
    var extra = [];
    var regional = towns.filter(function (t) { return !t.capital; });
    for (var e = 0; e < this.EXTRA_DUNGEONS && regional.length; e++) {
      var t = regional.splice(Math.floor(ROT.RNG.getUniform() * regional.length), 1)[0];
      var near5 = spotsOn[contOf[t.key]].filter(function (k) {
        var d = self._cheb(k, t.key);
        return d >= 5 * S && d <= 12 * S && k !== startKey && placed.every(function (pk) { return self._cheb(pk, k) >= 5 * S; });
      });
      if (!near5.length) { continue; }
      var dk = rnd(near5);
      placed.push(dk);
      extra.push(dk);
    }

    // Names: Caracas for home, the rest from the list.
    var names = this.TOWN_NAMES.slice();
    var takeName = function () { return names.splice(Math.floor(ROT.RNG.getUniform() * names.length), 1)[0]; };
    var pois = {};
    var put = function (key, type, poi) {
      var q = key.split(",").map(Number);
      poi.biome = poi.biome || cells[key].type; // what the land is like there (towns are built to match)
      cells[key] = Tiles.make(type, q[0], q[1]);
      pois[key] = poi;
      poi.pos = q;
    };
    var townPois = towns.map(function (t, i) {
      var poi = { kind: "town", name: t === home ? "Caracas" : takeName(), faction: t.faction, capital: t.capital, index: i, continent: contOf[t.key] };
      put(t.key, t.capital ? "capital" : "town", poi);
      return poi;
    });
    Biomes.farmland(cells, townPois, S); // fields round the towns
    townPois.forEach(function (t) { t.shore = Biomes.shoreNear(cells, t.pos, 3 * S); });
    put(dungeon1, "entrance", { kind: "dungeon", name: "Pedro's Cellar", ananas: true });
    put(dungeon2, "entrance", { kind: "dungeon", name: "The Old Mine", ananas: false });
    var dnames = this.DUNGEON_NAMES.slice();
    extra.forEach(function (k) {
      put(k, "entrance", { kind: "dungeon", name: dnames.splice(Math.floor(ROT.RNG.getUniform() * dnames.length), 1)[0], ananas: false });
    });
    Object.keys(pois).forEach(function (k) { if (pois[k].continent === undefined) { pois[k].continent = contOf[k]; } });

    var level = {
      name: "overworld",
      width: W,
      height: H,
      cells: cells,
      chests: {},
      fog: false,
      outdoor: true,
      minutesPerTurn: Math.round(30 / S), // a step (each kind of land has its own time: Tiles minutes)
      roadMinutes: Math.round(16 / S),    // a step along a road
      beings: [],
      pois: pois,
      towns: townPois,
      start: startKey.split(",").map(Number),
      entrance: dungeon1.split(",").map(Number), // the dungeon with the ananas
      town: home.key.split(",").map(Number)      // the home town next to the start
    };

    // Roads: each regional town to its capital, then the capitals to each other.
    var roads = [];
    townPois.forEach(function (t) {
      if (!t.capital) { roads.push([t, townPois[t.faction]]); }
    });
    for (var c1 = 0; c1 < this.FACTIONS; c1++) {
      for (var c2 = c1 + 1; c2 < this.FACTIONS; c2++) { roads.push([townPois[c1], townPois[c2]]); }
    }
    roads.forEach(function (r) {
      var path = Overworld.cheapestPath(level, r[0].pos, r[1].pos, Overworld.buildCost);
      if (!path) { return; }
      path.forEach(function (p) {
        var k = p[0] + "," + p[1];
        if (!pois[k] && !cells[k].road) {
          var over = cells[k].type;
          cells[k] = Tiles.make(over === "wriver" || over === "wstream" ? "wbridge" : "wroad", p[0], p[1]);
          cells[k].road = true;
          if (over === "wriver" || over === "wstream") { cells[k].bridgeOver = over; }
        }
      });
    });
    if (townPois.some(function (t) { return !Overworld.cheapestPath(level, t.pos, townPois[t.faction].pos, Overworld.travelCost); })) { return null; }

    // Territory: every cell belongs to the faction of the nearest town (8-way steps over any ground).
    level.owner = this._territory(cells, townPois, W, H);
    return level;
  },

  // Land vs sea at half resolution: two continents (blobs round two centres, west and east, with a
  // ragged noisy coast), a sea all round and between them. The cellular layer bites bays out of the
  // coasts; a second noise makes a few inland lakes.
  _continents: function (W, H, smooth) {
    var cell = this._cellular(W, H, 0.6, 5, smooth);
    var noise = new ROT.Noise.Simplex(), lakes = new ROT.Noise.Simplex();
    var fbm = function (x, y) { return noise.get(x / 22, y / 22) * 0.6 + noise.get(x / 9 + 50, y / 9) * 0.3 + noise.get(x / 4 + 90, y / 4) * 0.15; };
    var j = function (a) { return (ROT.RNG.getUniform() - 0.5) * 2 * a; };
    var big = ROT.RNG.getUniform() < 0.5 ? 0 : 1; // which one is bigger
    var centres = [0, 1].map(function (i) {
      var size = i === big ? 1 : 0.8;
      return { x: W * (i ? 0.73 : 0.27) + j(W * 0.03), y: H * 0.5 + j(H * 0.08), rx: W * 0.22 * size * (1 + j(0.05)), ry: H * 0.45 * (i === big ? 1 : 0.9) };
    });
    var land = {};
    for (var x = 0; x < W; x++) {
      for (var y = 0; y < H; y++) {
        if (x < 3 || y < 1 || x > W - 4 || y > H - 2) { continue; }
        var e = Infinity;
        centres.forEach(function (c) { var dx = (x - c.x) / c.rx, dy = (y - c.y) / c.ry; e = Math.min(e, Math.sqrt(dx * dx + dy * dy)); });
        var v = 1 - e + 0.38 * fbm(x, y);
        var k = x + "," + y;
        if (v <= 0) { continue; }
        if (!cell[k] && v < 0.22) { continue; }                                // bays and coves
        if (v > 0.25 && lakes.get(x / 7, y / 7) > 0.72) { continue; }          // inland lakes
        land[k] = true;
      }
    }
    return land;
  },

  LAKE_MAX: 80, // squares, x S x S: a bigger enclosed lake shrinks to its deepest part

  _capLakes: function (cells, W, H, S) {
    var max = this.LAKE_MAX * S * S, seen = {};
    for (var k in cells) {
      if (cells[k].type !== "water" || seen[k]) { continue; }
      var comp = [k], edge = false;
      seen[k] = true;
      for (var i = 0; i < comp.length; i++) {
        var p = comp[i].split(",").map(Number);
        if (p[0] === 0 || p[1] === 0 || p[0] === W - 1 || p[1] === H - 1) { edge = true; }
        for (var d = 0; d < 8; d += 2) {
          var nk = (p[0] + ROT.DIRS[8][d][0]) + "," + (p[1] + ROT.DIRS[8][d][1]);
          if (cells[nk] && cells[nk].type === "water" && !seen[nk]) { seen[nk] = true; comp.push(nk); }
        }
      }
      if (edge || comp.length <= max) { continue; }
      // Keep the cells furthest from the shore (BFS inward from the shore cells).
      var inComp = {};
      comp.forEach(function (c) { inComp[c] = true; });
      var depth = {}, queue = [];
      comp.forEach(function (c) {
        var q = c.split(",").map(Number);
        if (ROT.DIRS[8].some(function (dd) { var n = (q[0] + dd[0]) + "," + (q[1] + dd[1]); return !inComp[n]; })) { depth[c] = 0; queue.push(c); }
      });
      for (var qi = 0; qi < queue.length; qi++) {
        var q2 = queue[qi].split(",").map(Number);
        for (var d2 = 0; d2 < 8; d2++) {
          var n2 = (q2[0] + ROT.DIRS[8][d2][0]) + "," + (q2[1] + ROT.DIRS[8][d2][1]);
          if (inComp[n2] && !(n2 in depth)) { depth[n2] = depth[queue[qi]] + 1; queue.push(n2); }
        }
      }
      comp.sort(function (a, b) { return depth[b] - depth[a]; });
      comp.slice(max).forEach(function (c) { var q3 = c.split(",").map(Number); cells[c] = Tiles.make("plain", q3[0], q3[1]); });
    }
  },

  // On the same continent? (There's no way across the sea between them.)
  sameLand: function (a, b) { return !a || !b || a.continent === b.continent; },

  // Walkable landmasses (8-way over passable land), biggest first.
  _landmasses: function (cells, W, H) {
    var seen = {}, out = [];
    for (var k in cells) {
      if (seen[k] || !cells[k].passable) { continue; }
      var d = this._distances(cells, k, W, H);
      var comp = Object.keys(d);
      comp.forEach(function (c) { seen[c] = true; });
      out.push(comp);
    }
    return out.sort(function (a, b) { return b.length - a.length; });
  },

  // Building a road: plains are cheapest, hills, streams and fords cost more, a bridge over a river
  // more still (so roads cross rivers rarely), existing roads are nearly free.
  buildCost: function (cell) {
    if (!cell.passable) { return 0; }
    if (cell.road) { return 0.3; }
    return { wstream: 2, wriver: 6 }[cell.type] || Tiles[cell.type].road || 1;
  },

  RIVERS: 4,   // springs whose water is a river from the start
  STREAMS: 16, // springs of streams (where three meet, or one meets a river, it's a river)

  _byWater: function (cells, k) {
    var q = k.split(",").map(Number);
    return ROT.DIRS[8].some(function (d) { var c = cells[(q[0] + d[0]) + "," + (q[1] + d[1])]; return c && (c.type === "wriver" || c.type === "wstream"); });
  },

  // Rivers and streams. One cost field from every water cell up into the land (lumpy, so the
  // courses wind); each spring follows it downhill to the water. Overlapping courses merge.
  _rivers: function (cells, W, H) {
    var lump = {}, dist = {}, next = {};
    var heap = new MinHeap();
    for (var k in cells) {
      lump[k] = 1 + ROT.RNG.getUniform() * 2.5;
      if (cells[k].type === "water") { dist[k] = 0; heap.push(0, k); }
    }
    var rise = { plain: 1, hill: 2.2 };
    while (heap.size()) {
      var top = heap.pop(), key = top.value;
      if (top.priority > dist[key]) { continue; }
      var p = key.split(",").map(Number);
      for (var i = 0; i < 8; i += 2) { // 4 directions: rivers run edge to edge
        var nk = (p[0] + ROT.DIRS[8][i][0]) + "," + (p[1] + ROT.DIRS[8][i][1]);
        var c = cells[nk];
        if (!c || !rise[c.type]) { continue; }
        var nd = dist[key] + rise[c.type] * lump[nk];
        if (!(nk in dist) || nd < dist[nk]) { dist[nk] = nd; next[nk] = key; heap.push(nd, nk); }
      }
    }
    // Springs: in the hills, far from the water (the furthest first), not too close to each other.
    var S = this.SCALE || 1;
    var springs = Object.keys(dist).filter(function (k) { return cells[k].type === "hill" && dist[k] >= 18 * S; });
    springs.sort(function (a, b) { return dist[b] - dist[a]; });
    springs = springs.slice(0, Math.max(40, Math.round(springs.length * 0.4)));
    var picked = [];
    var take = function () {
      for (var tries = 0; tries < 60 && springs.length; tries++) {
        var s = springs.splice(Math.floor(ROT.RNG.getUniform() * springs.length), 1)[0];
        if (picked.every(function (o) { return Overworld._cheb(o, s) >= 7 * S; })) { picked.push(s); return s; }
      }
      return null;
    };
    var flow = {};
    var run = function (s, river) {
      for (var k2 = s; k2 && cells[k2].type !== "water"; k2 = next[k2]) {
        flow[k2] = (flow[k2] || 0) + (river ? 3 : 1);
      }
    };
    for (var r = 0; r < this.RIVERS * S; r++) { var s1 = take(); if (s1) { run(s1, true); } }
    for (var t = 0; t < this.STREAMS * S; t++) { var s2 = take(); if (s2) { run(s2, false); } }
    for (var fk in flow) {
      var q2 = fk.split(",").map(Number);
      cells[fk] = Tiles.make(flow[fk] >= 3 ? "wriver" : "wstream", q2[0], q2[1]);
    }
  },

  // Travelling (caravans, the tax collector): roads are much quicker than open country.
  travelCost: function (cell) {
    if (!cell.passable) { return 0; }
    return cell.road ? 1 : 4;
  },

  // Dijkstra from `from` to `to` (8 directions), cost(cell) per step (0 = impassable).
  // Returns the list of cells from `from` to `to`, or null.
  cheapestPath: function (level, from, to, cost) {
    var tree = this.costTree(level, from, cost);
    var key = to[0] + "," + to[1];
    if (!(key in tree.dist)) { return null; }
    var path = [];
    while (key) { path.push(key.split(",").map(Number)); key = tree.prev[key]; }
    return path.reverse();
  },

  // All cheapest paths out of `from`: { dist: "x,y" -> cost, prev: "x,y" -> previous "x,y" }.
  costTree: function (level, from, cost) {
    var dist = {}, prev = {};
    var start = from[0] + "," + from[1];
    dist[start] = 0;
    var heap = new MinHeap();
    heap.push(0, start);
    while (heap.size()) {
      var top = heap.pop();
      var key = top.value;
      if (top.priority > dist[key]) { continue; }
      var p = key.split(",").map(Number);
      for (var i = 0; i < 8; i++) {
        var nx = p[0] + ROT.DIRS[8][i][0], ny = p[1] + ROT.DIRS[8][i][1];
        var nk = nx + "," + ny;
        var cell = level.cells[nk];
        if (!cell) { continue; }
        var c = cost(cell);
        if (!c) { continue; }
        if (i % 2) { c *= 1.01; } // prefer straight steps when it's a tie
        var nd = dist[key] + c;
        if (!(nk in dist) || nd < dist[nk]) {
          dist[nk] = nd;
          prev[nk] = key;
          heap.push(nd, nk);
        }
      }
    }
    return { dist: dist, prev: prev };
  },

  // Multi-source breadth-first search from every town over all cells: "x,y" -> faction index.
  _territory: function (cells, towns, W, H) {
    var owner = {};
    var queue = [];
    towns.forEach(function (t) { var k = t.pos[0] + "," + t.pos[1]; owner[k] = t.faction; queue.push(k); });
    for (var qi = 0; qi < queue.length; qi++) {
      var key = queue[qi];
      var p = key.split(",").map(Number);
      for (var i = 0; i < 8; i++) {
        var nk = (p[0] + ROT.DIRS[8][i][0]) + "," + (p[1] + ROT.DIRS[8][i][1]);
        if (nk in owner || !cells[nk]) { continue; }
        owner[nk] = owner[key];
        queue.push(nk);
      }
    }
    return owner;
  },

  // Breadth-first search over passable cells (8 directions). Returns "x,y" -> steps.
  _distances: function (cells, startKey, W, H) {
    var dist = {};
    dist[startKey] = 0;
    var queue = [startKey];
    for (var qi = 0; qi < queue.length; qi++) {
      var key = queue[qi];
      var p = key.split(",").map(Number);
      for (var i = 0; i < 8; i++) {
        var nx = p[0] + ROT.DIRS[8][i][0];
        var ny = p[1] + ROT.DIRS[8][i][1];
        var nk = nx + "," + ny;
        if (nk in dist || !cells[nk] || !cells[nk].passable) { continue; }
        dist[nk] = dist[key] + 1;
        queue.push(nk);
      }
    }
    return dist;
  }
};

// A small binary heap (lowest priority first) for the path searches.
var MinHeap = function () { this._items = []; };
MinHeap.prototype.size = function () { return this._items.length; };
MinHeap.prototype.push = function (priority, value) {
  var a = this._items;
  a.push({ priority: priority, value: value });
  var i = a.length - 1;
  while (i > 0) {
    var parent = (i - 1) >> 1;
    if (a[parent].priority <= a[i].priority) { break; }
    var t = a[parent]; a[parent] = a[i]; a[i] = t;
    i = parent;
  }
};
MinHeap.prototype.pop = function () {
  var a = this._items;
  var top = a[0];
  var last = a.pop();
  if (a.length) {
    a[0] = last;
    var i = 0;
    for (;;) {
      var l = 2 * i + 1, r = l + 1, m = i;
      if (l < a.length && a[l].priority < a[m].priority) { m = l; }
      if (r < a.length && a[r].priority < a[m].priority) { m = r; }
      if (m === i) { break; }
      var t = a[m]; a[m] = a[i]; a[i] = t;
      i = m;
    }
  }
  return top;
};
