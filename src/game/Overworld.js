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

  _cheb: function (a, b) {
    var i = a.indexOf(","), j = b.indexOf(",");
    return Math.max(Math.abs(+a.slice(0, i) - +b.slice(0, j)), Math.abs(+a.slice(i + 1) - +b.slice(j + 1)));
  },

  // "x,y" keys for every cell of a W x H map, by index (y * W + x); made once per map size.
  keys: function (W, H) {
    if (!this._keys || this._keys.W !== W || this._keys.H !== H) {
      var k = new Array(W * H);
      for (var y = 0; y < H; y++) { for (var x = 0; x < W; x++) { k[y * W + x] = x + "," + y; } }
      k.W = W; k.H = H;
      this._keys = k;
    }
    return this._keys;
  },

  _try: function (W, H) {
    // The land comes from plate tectonics (src/game/Tectonics.js): continents, the inland sea,
    // mountain ranges along the plate boundaries, fjords. S: map squares per square of the
    // original 160 x 50 map (S = 4 on the 640 x 200 map); distances below are x S.
    var S = this.SCALE = Math.max(1, Math.round(W / 160));
    var T = Tectonics.generate(W, H, S);
    if (!T) { Overworld.why = Overworld.why || 'step 1'; return null; }
    var self = this, N = W * H, KEYS = this.keys(W, H);
    var rnd = function (list) { return list[Math.floor(ROT.RNG.getUniform() * list.length)]; };
    var FORMS = ["water", "plain", "hill", "mountain"];
    var ty = new Array(N);
    for (var i0 = 0; i0 < N; i0++) { ty[i0] = FORMS[T.form[i0]]; }
    this._passes(ty, W, H, S, T);   // ways through the ranges, so no part of a continent is cut off
    this._capLakes(ty, W, H, S);
    this._rivers(ty, W, H, S, T);
    var bio = Biomes.apply(ty, W, H, S); // climate: deserts to glaciers (src/game/Biomes.js)
    var fjord = {}, strait = {};
    T.fjords.forEach(function (fi) { fjord[fi] = true; });
    (T.strait || []).forEach(function (si) { strait[si] = true; });
    var cells = {};
    for (var i1 = 0; i1 < N; i1++) {
      var x1 = i1 % W, c1 = Tiles.make(ty[i1], x1, (i1 - x1) / W);
      if (fjord[i1] && ty[i1] === "water") { c1.fjord = true; c1.bg = "#0e2a4c"; }
      if (strait[i1] && ty[i1] === "water") { c1.strait = true; }
      cells[KEYS[i1]] = c1;
    }
    this.tect = T;
    this._seas(cells, ty, W, H, S, T, KEYS); // coastal waters, deep ocean and trenches

    // Two continents: the two biggest walkable landmasses. Each must be big enough for kingdoms.
    var comps = this._landmasses(cells, W, H);
    if (comps.length < 2 || comps[0].length < 1000 * S * S || comps[1].length < 400 * S * S) { Overworld.why = 'small continents ' + comps.slice(0, 3).map(function (c) { return c.length; }); return null; }
    var contOf = {};
    comps.slice(0, 2).forEach(function (comp, ci) { comp.forEach(function (k) { contOf[k] = ci; }); });
    var spotsOn = [0, 1].map(function (ci) {
      return comps[ci].filter(function (k) {
        var q = k.split(",").map(Number);
        return Tiles[cells[k].type].town && q[0] > 2 && q[1] > 2 && q[0] < W - 3 && q[1] < H - 3;
      });
    });
    if (spotsOn[0].length < 700 * S * S || spotsOn[1].length < 300 * S * S) { Overworld.why = 'few town spots'; return null; }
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
      for (var i = 0; i < mine.length; i += S) {
        var score = Math.min.apply(null, rivals.map(function (c) { return self._cheb(c, mine[i]); })) + ROT.RNG.getUniform() * 8 * S;
        if (score > bestScore) { bestScore = score; best = mine[i]; }
      }
      capitals.push(best);
    }
    for (var a = 0; a < capitals.length; a++) {
      for (var b = a + 1; b < capitals.length; b++) { if (this._cheb(capitals[a], capitals[b]) < 30 * S) { Overworld.why = Overworld.why || 'step 2'; return null; } }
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
        if (!cand.length) { Overworld.why = Overworld.why || 'step 3'; return null; }
        // Towns like water: half the time, pick a spot beside a river or a stream if there is one.
        var wet = cand.filter(function (k) { return self._byWater(cells, k); });
        // Each kingdom's first regional town is a sea port if it can be (ships, src/systems/Vehicles.js).
        if (n === 0) {
          var coast = cand.filter(function (k) { var sh = Biomes.shoreNear(cells, k.split(",").map(Number), 2 * S); return sh && sh.kind === "sea"; });
          if (coast.length) { towns.push({ key: rnd(coast), faction: f, capital: false, port: true }); continue; }
        }
        towns.push({ key: rnd(wet.length && ROT.RNG.getUniform() < 0.5 ? wet : cand), faction: f, capital: false });
      }
    }

    // The home town (Caracas) is a regional town of the first faction; you start a few steps away.
    var home = towns.filter(function (t) { return !t.capital && t.faction === 0; })[0];
    var fromHome = this._distances(cells, home.key, W, H);
    var near = Object.keys(fromHome).filter(function (k) {
      return fromHome[k] >= 3 * S && fromHome[k] <= 6 * S && Tiles[cells[k].type].town && towns.every(function (tw) { return tw.key !== k; });
    });
    if (!near.length) { Overworld.why = Overworld.why || 'step 4'; return null; }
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
    if (this._cheb(dungeon1, startKey) < 6 * S) { Overworld.why = Overworld.why || 'step 5'; return null; }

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
      tect: T, // plate heights, for the relief shading (src/game/Terrain.js)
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
          if (level._costCache && level._costCache.fn === Overworld.buildCost) { level._costCache[p[1] * W + p[0]] = Overworld.buildCost(cells[k]); } // the new road is cheap now
        }
      });
    });
    if (townPois.some(function (t) { return !Overworld.cheapestPath(level, t.pos, townPois[t.faction].pos, Overworld.travelCost); })) { Overworld.why = Overworld.why || 'step 6'; return null; }

    // Territory: every cell belongs to the faction of the nearest town (8-way steps over any ground).
    level.owner = this._territory(cells, townPois, W, H);
    level._costCache = null;
    // Terrain landmarks (src/game/Landmarks.js): volcanoes, canyons, caves, waterfalls...
    Landmarks.place(level, T, S).forEach(function (lm) { lm.continent = lm.mass; });
    // Fortresses, ruins, crypts and monuments (src/game/Sites.js).
    Sites.place(level, S);
    // Ports: towns on the sea, a lake or a river get a harbour square (\u222a) where ships put in.
    Vehicles.markPorts(level);
    return level;
  },

  LAKE_MAX: 80, // squares, x S x S: a bigger enclosed lake shrinks to its deepest part

  // ty: kinds of land by index. Water cut off from the map edge and bigger than LAKE_MAX keeps only
  // its deepest part (furthest from the shore); the rest becomes plain.
  _capLakes: function (ty, W, H, S) {
    var N = W * H, form = new Uint8Array(N);
    for (var i = 0; i < N; i++) { form[i] = ty[i] === "water" ? 0 : 1; }
    var wc = Tectonics.waterComps(W, H, form), max = this.LAKE_MAX * S * S;
    var big = wc.sizes.map(function (n, id) { return !wc.edge[id] && n > max; });
    if (!big.some(Boolean)) { return; }
    var depth = Tectonics.distance(W, H, function (j) { return form[j] === 1; });
    var members = {};
    for (var j = 0; j < N; j++) { var c = wc.comp[j]; if (c >= 0 && big[c]) { (members[c] = members[c] || []).push(j); } }
    for (var id in members) {
      var m = members[id];
      m.sort(function (a, b) { return depth[b] - depth[a]; });
      m.slice(max).forEach(function (k) { ty[k] = "plain"; });
    }
  },

  // Mountain passes. Where a range cuts a continent into parts you can't walk between, the cheapest
  // way over (fewest mountain squares) becomes a pass; a few long ranges get an extra pass anyway.
  // Each pass is a line of "pass" squares (slow going), remembered in this.passes.
  _passes: function (ty, W, H, S, T) {
    var N = W * H, self = this;
    this.passes = [];
    var walk = function (j) { return ty[j] !== "water" && ty[j] !== "mountain"; };
    for (var round = 0; round < 12; round++) {
      // Walkable parts (8-way).
      var comp = new Int32Array(N).fill(-1), sizes = [], q = new Int32Array(N);
      for (var i = 0; i < N; i++) {
        if (!walk(i) || comp[i] >= 0) { continue; }
        var id = sizes.length, qh = 0, qt = 0;
        comp[i] = id; q[qt++] = i;
        while (qh < qt) {
          var j = q[qh++], x = j % W, y = (j - x) / W;
          for (var dy = -1; dy <= 1; dy++) { for (var dx = -1; dx <= 1; dx++) {
            var nx = x + dx, ny = y + dy, n = ny * W + nx;
            if (nx >= 0 && ny >= 0 && nx < W && ny < H && comp[n] < 0 && walk(n)) { comp[n] = id; q[qt++] = n; }
          } }
        }
        sizes.push(qt);
      }
      // A sizeable part that touches a mountain: find the shortest way over the mountains to a
      // different sizeable part, if there is one within 10 squares (x S / 2).
      var minPart = 60 * S * S, done = false;
      var order = sizes.map(function (n, k) { return k; }).filter(function (k) { return sizes[k] >= minPart; });
      for (var oi = 0; oi < order.length && !done; oi++) {
        var src = order[oi];
        var dist = new Int32Array(N).fill(-1), prev = new Int32Array(N).fill(-1), qq = [], qh2 = 0;
        for (var s0 = 0; s0 < N; s0++) {
          if (comp[s0] !== src) { continue; }
          var sx = s0 % W, sy = (s0 - sx) / W;
          for (var d0 = 0; d0 < 8; d0++) {
            var mx = sx + ROT.DIRS[8][d0][0], my = sy + ROT.DIRS[8][d0][1], m0 = my * W + mx;
            if (mx >= 0 && my >= 0 && mx < W && my < H && ty[m0] === "mountain" && dist[m0] < 0) { dist[m0] = 1; prev[m0] = s0; qq.push(m0); }
          }
        }
        var maxLen = 6 * S, hit = -1;
        while (qh2 < qq.length && hit < 0) {
          var c = qq[qh2++], cx = c % W, cy = (c - cx) / W;
          if (dist[c] > maxLen) { break; }
          for (var d1 = 0; d1 < 8; d1 += (S > 1 ? 2 : 1)) {
            var ex = cx + ROT.DIRS[8][d1][0], ey = cy + ROT.DIRS[8][d1][1], e = ey * W + ex;
            if (ex < 0 || ey < 0 || ex >= W || ey >= H || dist[e] >= 0) { continue; }
            if (ty[e] === "mountain") { dist[e] = dist[c] + 1; prev[e] = c; qq.push(e); }
            else if (comp[e] >= 0 && comp[e] !== src && sizes[comp[e]] >= minPart) { prev[e] = c; hit = e; break; }
          }
        }
        if (hit < 0) { continue; }
        var line = [];
        for (var p = prev[hit]; p >= 0 && ty[p] === "mountain"; p = prev[p]) { ty[p] = "pass"; line.push(p); }
        this.passes.push(line);
        done = true;
      }
      if (!done) { break; }
    }
    // A pass over one or two of the bigger ranges even if there's a way round.
    var extra = ROT.RNG.getUniformInt(1, 2);
    for (var t = 0; t < 400 && extra > 0; t++) {
      var a = Math.floor(ROT.RNG.getUniform() * N);
      if (ty[a] !== "mountain") { continue; }
      var ax = a % W, ay = (a - ax) / W;
      // Straight across, horizontally or vertically: walkable land both ends, 3-10 mountains between.
      var dirs = ROT.RNG.getUniform() < 0.5 ? [[1, 0], [0, 1]] : [[0, 1], [1, 0]];
      for (var di = 0; di < 2; di++) {
        var dd = dirs[di], l1 = 0, l2 = 0;
        while (ty[(ay + dd[1] * (l1 + 1)) * W + ax + dd[0] * (l1 + 1)] === "mountain" && l1 < 12 * S) { l1++; }
        while (ty[(ay - dd[1] * (l2 + 1)) * W + ax - dd[0] * (l2 + 1)] === "mountain" && l2 < 12 * S) { l2++; }
        var len = l1 + l2 + 1;
        var e1 = (ay + dd[1] * (l1 + 1)) * W + ax + dd[0] * (l1 + 1), e2 = (ay - dd[1] * (l2 + 1)) * W + ax - dd[0] * (l2 + 1);
        if (len < 3 || len > 3 * S + 2 || !walk(e1) || !walk(e2) || ty[e1] === "pass" || ty[e2] === "pass") { continue; }
        var line2 = [];
        for (var o = -l2; o <= l1; o++) { var pk = (ay + dd[1] * o) * W + ax + dd[0] * o; ty[pk] = "pass"; line2.push(pk); }
        this.passes.push(line2);
        extra--;
        break;
      }
    }
  },

  // On the same continent? (There's no way across the sea between them.)
  sameLand: function (a, b) { return !a || !b || a.continent === b.continent; },

  // ---- The sea: coastal waters, deep ocean, trenches ----
  // Every sea square (not lakes) is one of three kinds (cell.sea; cell.type stays "water"):
  //   coast   shallow water: within 2 squares of land, and out over the continental shelf (where the
  //           plates' height is only a little below sea level), at most 3 world squares out. Shallow-
  //           draft ships (keelboats, longships, galleys, the corbita) keep to it (Vehicles.navigable).
  //   ocean   deep water: everything else.
  //   trench  an ocean trench: a few long, narrow canyons along plate boundaries out in the deep
  //           ocean (Tectonics), deepest in the middle and shallowing towards both ends and both
  //           sides; cell.depth 0-1, shown by how dark the water is.
  SEAS: { coast: "Coastal waters", ocean: "Deep ocean", trench: "Ocean trench" },
  _seas: function (cells, ty, W, H, S, T, KEYS) {
    var N = W * H, R = ROT.RNG.clone(); // (its own random numbers: the rest of the world comes out the same)
    var sea = function (i) { return ty[i] === "water"; };
    var toLand = Tectonics.distance(W, H, function (i) { return !sea(i) && ty[i] !== "lake"; }, null, 40 * S);
    var kind = new Array(N), depth = new Float32Array(N);
    for (var i = 0; i < N; i++) {
      if (!sea(i)) { continue; }
      var d = toLand[i];
      kind[i] = d <= 2 || (d <= 3 * S && T.elev[i] > -0.17) ? "coast" : "ocean";
    }
    // Trenches: boundary cells between two plates, out in the deep ocean, grouped by the pair of plates.
    var byPair = {};
    for (var j = 0; j < N; j++) {
      var jx = j % W, jy = (j - jx) / W;
      if (kind[j] !== "ocean" || T.dist[j] !== 0 || T.other[j] < 0 || toLand[j] < 2 * S || jx < 8 * S || jx >= W - 8 * S || jy < 3 * S || jy >= H - 3 * S) { continue; }
      var a = T.plate[j], b = T.other[j], key = a < b ? a + ":" + b : b + ":" + a;
      (byPair[key] = byPair[key] || []).push(j);
    }
    var runs = [];
    for (var pk in byPair) {
      // The longest connected stretch of this boundary.
      var set = {}, list = byPair[pk];
      list.forEach(function (c) { set[c] = true; });
      var seen = {}, best = null;
      for (var li = 0; li < list.length; li++) {
        if (seen[list[li]]) { continue; }
        var comp = [], st = [list[li]];
        seen[list[li]] = true;
        while (st.length) {
          var c0 = st.pop(), cx = c0 % W, cy = (c0 - cx) / W;
          comp.push(c0);
          for (var dy = -2; dy <= 2; dy++) {
            for (var dx = -2; dx <= 2; dx++) {
              var nx = cx + dx, ny = cy + dy, n = ny * W + nx;
              if (nx < 0 || ny < 0 || nx >= W || ny >= H || seen[n] || !set[n]) { continue; }
              seen[n] = true; st.push(n);
            }
          }
        }
        if (!best || comp.length > best.length) { best = comp; }
      }
      if (best && best.length >= 8 * S) {
        var info = T.info(+pk.split(":")[0], +pk.split(":")[1]);
        var pref = info.kind === "convergent" ? 3 : info.kind === "transform" ? 2 : 1;
        runs.push({ cells: best, score: pref * 1000 + best.length + R.getUniform() * 400 });
      }
    }
    runs.sort(function (p, q) { return q.score - p.score; });
    var want = 3 + Math.floor(R.getUniform() * 3), made = [];
    runs.slice(0, want).forEach(function (run) {
      // The axis: the line through the stretch (its principal direction); u runs 0-1 along it.
      var mx = 0, my = 0, n0 = run.cells.length;
      run.cells.forEach(function (c) { mx += c % W; my += (c - c % W) / W; });
      mx /= n0; my /= n0;
      var sxx = 0, syy = 0, sxy = 0;
      run.cells.forEach(function (c) { var x = c % W - mx, y = (c - c % W) / W - my; sxx += x * x; syy += y * y; sxy += x * y; });
      var ang = 0.5 * Math.atan2(2 * sxy, sxx - syy), ax = Math.cos(ang), ay = Math.sin(ang);
      var proj = run.cells.map(function (c) { return (c % W - mx) * ax + ((c - c % W) / W - my) * ay; });
      var lo = Math.min.apply(null, proj), hi = Math.max.apply(null, proj);
      var len = Math.min(hi - lo, (14 + R.getUniform() * 12) * S); // 14-26 world squares long at most
      var start = lo + R.getUniform() * (hi - lo - len);
      var axis = [], us = [];
      run.cells.forEach(function (c, k) { if (proj[k] >= start && proj[k] <= start + len) { axis.push(c); us.push((proj[k] - start) / Math.max(1, len)); } });
      if (axis.length < 4 * S) { return; }
      var hw = 1.5 + R.getUniform() * 1.5 + S / 4, max = 0.5 + R.getUniform() * 0.5;
      // Out from the axis: each cell takes the u of the nearest axis cell and its distance across.
      var dist = {}, uOf = {}, q = axis.slice();
      axis.forEach(function (c, k) { dist[c] = 0; uOf[c] = us[k]; });
      for (var h = 0; h < q.length; h++) {
        var c1 = q[h], x1 = c1 % W, y1 = (c1 - x1) / W;
        for (var e = 0; e < 8; e++) {
          var d8 = ROT.DIRS[8][e], x2 = x1 + d8[0], y2 = y1 + d8[1], c2 = y2 * W + x2;
          if (x2 < 0 || y2 < 0 || x2 >= W || y2 >= H || dist[c2] !== undefined || kind[c2] !== "ocean" && kind[c2] !== "trench") { continue; }
          var nd = dist[c1] + (d8[0] && d8[1] ? 1.41 : 1);
          if (nd > hw + 1) { continue; }
          dist[c2] = nd; uOf[c2] = uOf[c1]; q.push(c2);
        }
      }
      var count = 0;
      for (var ck in dist) {
        var u = uOf[ck], across = dist[ck] / (hw + 1);
        var dep = max * Math.pow(Math.sin(Math.PI * Math.max(0, Math.min(1, u))), 0.6) * (1 - across * across);
        if (dep < 0.08) { continue; }
        if (kind[ck] !== "trench" || dep > depth[ck]) { kind[ck] = "trench"; depth[ck] = dep; count++; }
      }
      if (count) { made.push({ length: Math.round(len), depth: max }); }
    });
    // The cells: the look of each kind; trenches darker the deeper they are.
    var ABYSS = [2, 6, 22], ABYSS_FG = [40, 70, 140];
    for (var m = 0; m < N; m++) {
      if (!kind[m]) { continue; }
      var x3 = m % W, old = cells[KEYS[m]], c3 = Tiles.make(kind[m], x3, (m - x3) / W);
      c3.type = "water"; c3.sea = kind[m];
      if (old.fjord) { c3.fjord = true; c3.bg = old.bg; }
      if (old.strait) { c3.strait = true; }
      if (kind[m] === "trench") {
        var dd = depth[m];
        c3.depth = Math.round(dd * 100) / 100;
        c3.bg = ROT.Color.toHex(ROT.Color.interpolate(ROT.Color.fromString(c3.bg), ABYSS, Math.min(1, dd * 1.1)));
        c3.fg = ROT.Color.toHex(ROT.Color.interpolate(ROT.Color.fromString(c3.fg), ABYSS_FG, dd * 0.8));
      }
      cells[KEYS[m]] = c3;
    }
    this.trenches = made;
  },

  // Walkable landmasses (8-way over passable land), biggest first: lists of "x,y" keys.
  _landmasses: function (cells, W, H) {
    var N = W * H, KEYS = this.keys(W, H), ok = new Uint8Array(N), comp = new Int32Array(N).fill(-1), q = new Int32Array(N), out = [];
    for (var i = 0; i < N; i++) { var c = cells[KEYS[i]]; ok[i] = c && c.passable ? 1 : 0; }
    for (var s = 0; s < N; s++) {
      if (!ok[s] || comp[s] >= 0) { continue; }
      var qh = 0, qt = 0;
      comp[s] = out.length; q[qt++] = s;
      while (qh < qt) {
        var j = q[qh++], x = j % W, y = (j - x) / W;
        for (var dy = -1; dy <= 1; dy++) { for (var dx = -1; dx <= 1; dx++) {
          var nx = x + dx, ny = y + dy, n = ny * W + nx;
          if (nx >= 0 && ny >= 0 && nx < W && ny < H && ok[n] && comp[n] < 0) { comp[n] = out.length; q[qt++] = n; }
        } }
      }
      var list = new Array(qt);
      for (var k = 0; k < qt; k++) { list[k] = KEYS[q[k]]; }
      out.push(list);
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
  // ty: kinds of land by index (changed in place).
  _rivers: function (ty, W, H, S, T) {
    var N = W * H, dist = new Float64Array(N).fill(Infinity), next = new Int32Array(N).fill(-1);
    var heap = new MinHeap(), lump = new Float32Array(N), wn = new ROT.Noise.Simplex();
    for (var i = 0; i < N; i++) {
      var lx = i % W, ly = (i - lx) / W;
      // Lumpy ground: random per square plus broad swells, so the courses wind and meander.
      lump[i] = (0.7 + ROT.RNG.getUniform() * 0.6) * Math.exp(2.2 * wn.get(lx / (4 * S), ly / (4 * S)) + 0.8 * wn.get(lx / (1.3 * S) + 30, ly / (1.3 * S)))
        * (T ? 1 + 8 * Math.max(0, T.height[i]) + 6 * T.relief[i] : 1); // water runs down the valleys between the ranges
      if (ty[i] === "water") { dist[i] = 0; heap.push(0, i); }
    }
    var rise = { plain: 1, hill: 2.2 };
    while (heap.size()) {
      var top = heap.pop(), j = top.value;
      if (top.priority > dist[j]) { continue; }
      var x = j % W, y = (j - x) / W;
      for (var d = 0; d < 4; d++) { // 4 directions: rivers run edge to edge
        var nx = x + (d === 0 ? 1 : d === 1 ? -1 : 0), ny = y + (d === 2 ? 1 : d === 3 ? -1 : 0);
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) { continue; }
        var n = ny * W + nx, r = rise[ty[n]];
        if (!r) { continue; }
        var nd = dist[j] + r * lump[n];
        if (nd < dist[n]) { dist[n] = nd; next[n] = j; heap.push(nd, n); }
      }
    }
    // Springs: in the hills, far from the water (the furthest first), not too close to each other.
    var springs = [];
    for (var s = 0; s < N; s++) { if (ty[s] === "hill" && dist[s] < Infinity) { springs.push(s); } }
    // (the far half of the hills from the water)
    springs.sort(function (a, b) { return dist[b] - dist[a]; });
    springs = springs.slice(0, Math.round(springs.length * 0.5));
    var picked = [];
    var take = function () {
      for (var tries = 0; tries < 60 && springs.length; tries++) {
        var sp = springs.splice(Math.floor(ROT.RNG.getUniform() * springs.length), 1)[0];
        var sx = sp % W, sy = (sp - sx) / W;
        if (picked.every(function (o) { return Math.max(Math.abs(o[0] - sx), Math.abs(o[1] - sy)) >= 4 * S; })) { picked.push([sx, sy]); return sp; }
      }
      return -1;
    };
    var flow = new Uint8Array(N);
    var run = function (sp, river) {
      for (var k = sp; k >= 0 && ty[k] !== "water"; k = next[k]) { flow[k] = Math.min(250, flow[k] + (river ? 3 : 1)); }
    };
    // The land is S x S times the original map, but there's as much of it per continent; more
    // rivers for more land.
    for (var r1 = 0; r1 < this.RIVERS * S; r1++) { var a1 = take(); if (a1 >= 0) { run(a1, true); } }
    for (var t1 = 0; t1 < this.STREAMS * S; t1++) { var a2 = take(); if (a2 >= 0) { run(a2, false); } }
    for (var f = 0; f < N; f++) { if (flow[f]) { ty[f] = flow[f] >= 3 ? "wriver" : "wstream"; } }
  },

  // Travelling (caravans, the tax collector): roads are much quicker than open country.
  travelCost: function (cell) {
    if (!cell.passable) { return 0; }
    return cell.road ? 1 : 4;
  },

  // Dijkstra from `from` to `to` (8 directions), cost(cell) per step (0 = impassable).
  // Returns the list of cells from `from` to `to`, or null.
  cheapestPath: function (level, from, to, cost) {
    return this.costTree(level, from, cost, to).path(to);
  },

  // All cheapest paths out of `from` (or until `stopAt` is reached): { dist, prev } by index
  // (y * width + x), with .reach([x, y]) and .path([x, y]).
  costTree: function (level, from, cost, stopAt) {
    var W = level.width, H = level.height, N = W * H, KEYS = this.keys(W, H);
    if (!level._costCache || level._costCache.fn !== cost) {
      // The cost of each cell, read once (the map's cells don't change after it's made, apart from roads).
      var cc = new Float32Array(N);
      for (var i = 0; i < N; i++) { var c0 = level.cells[KEYS[i]]; cc[i] = c0 ? (cost(c0) || 0) : 0; }
      cc.fn = cost;
      if (level.pois) { level._costCache = cc; }
      var costs = cc;
    } else { costs = level._costCache; }
    var dist = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1);
    var start = from[1] * W + from[0], stop = stopAt ? stopAt[1] * W + stopAt[0] : -1;
    dist[start] = 0;
    var heap = new MinHeap();
    heap.push(0, start);
    while (heap.size()) {
      var top = heap.pop(), j = top.value;
      if (top.priority > dist[j]) { continue; }
      if (j === stop) { break; } // (a path search: no need to look further)
      var x = j % W, y = (j - x) / W;
      for (var d = 0; d < 8; d++) {
        var nx = x + ROT.DIRS[8][d][0], ny = y + ROT.DIRS[8][d][1];
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) { continue; }
        var n = ny * W + nx, c = costs[n];
        if (!c) { continue; }
        if (d % 2) { c *= 1.01; } // prefer straight steps when it's a tie
        var nd = dist[j] + c;
        if (nd < dist[n]) { dist[n] = nd; prev[n] = j; heap.push(nd, n); }
      }
    }
    return {
      dist: dist, prev: prev,
      reach: function (p) { return dist[p[1] * W + p[0]] < Infinity; },
      path: function (p) {
        var k = p[1] * W + p[0];
        if (!(dist[k] < Infinity)) { return null; }
        var out = [];
        for (; k >= 0; k = prev[k]) { out.push([k % W, (k - k % W) / W]); }
        return out.reverse();
      }
    };
  },

  // Multi-source breadth-first search from every town over all cells: "x,y" -> faction index.
  _territory: function (cells, towns, W, H) {
    var N = W * H, KEYS = this.keys(W, H), own = new Int8Array(N).fill(-1), q = new Int32Array(N), qt = 0;
    towns.forEach(function (t) { var k = t.pos[1] * W + t.pos[0]; own[k] = t.faction; q[qt++] = k; });
    for (var qh = 0; qh < qt; qh++) {
      var j = q[qh], x = j % W, y = (j - x) / W;
      for (var d = 0; d < 8; d++) {
        var nx = x + ROT.DIRS[8][d][0], ny = y + ROT.DIRS[8][d][1];
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) { continue; }
        var n = ny * W + nx;
        if (own[n] < 0) { own[n] = own[j]; q[qt++] = n; }
      }
    }
    var owner = {};
    for (var i = 0; i < N; i++) { if (own[i] >= 0) { owner[KEYS[i]] = own[i]; } }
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

// The kinds of sea (Overworld._seas). Cells keep type "water"; these give them their look.
Tiles.coast = { ch: "~", fg: "#7cc4f0", bg: "#1f5c8c", passable: false, vary: 14 };
Tiles.ocean = { ch: "~", fg: "#4a8ad8", bg: "#0f2852", passable: false, vary: 14 };
Tiles.trench = { ch: "~", fg: "#3a6ab8", bg: "#0a1e44", passable: false, vary: 8 };
