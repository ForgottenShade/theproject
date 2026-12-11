// The overworld: terrain from plate tectonics (src/game/Tectonics.js), then rivers and streams:
// springs in the hills run down to the nearest sea or lake (cheapest path over lumpy ground, so they
// wind); where three streams meet, or a stream meets a river, it's a river.
// Then the political map:
//   - Kingdoms scale with the land: each landmass big enough holds one for about every KINGDOM_LAND
//     squares of land fit to build on (MAX_PER_LAND at most), and a kingdom keeps to its landmass.
//     Each has a capital (Ω, a big town with a castle) in the middle of its share of the land,
//     2-5 regional towns (⌂) and a handful of hamlets and crossroads inns.
//   - Roads (cheapest paths, preferring plains, reusing roads already built) join every regional
//     town to its capital, each capital to its nearest capitals on the same landmass, and each hamlet
//     to the nearest place of its kingdom. Crossroads inns stand where roads meet.
//   - Borders: every holding claims the land round it out to its reach (REACH: capitals furthest,
//     hamlets least). Hills, rivers and above all mountains use up the reach faster, so borders follow
//     ridges and rivers; the sea is only claimed near a port. Land nobody reaches is unclaimed.
//   - Two dungeons go far away from the towns (one holds the ananas), and more lie a short walk from regional towns.
// The economy (goods, population, caravans, taxes) lives in src/systems/Economy.js.
var Overworld = {
  FACTIONS: 3,          // (how many the last world made)
  KINGDOM_LAND: 500,    // squares (x S x S) of building land per kingdom
  MIN_KINGDOM_LAND: 150, // a landmass smaller than this (x S x S) has no kingdom
  MAX_PER_LAND: 5,
  MAX_FACTIONS: 10,
  TOWN_LAND: 160,       // squares (x S x S) of a kingdom's land per regional town
  // How far each kind of holding's claim reaches over open plains (x S), and over the sea from a port.
  REACH: { capital: 15, town: 9, hamlet: 4.5, crossroads: 4, sea: 2.5 },
  // Fiefs (sub-factions): a kingdom with at least FIEF_LAND (x S x S) squares of land and a regional
  // town to seat a lord splits in two; with 1.6 times that and 2+ regional towns, in three. The land
  // between the seats is shared out by the cheapest way to it, where a river costs FIEF_COST.wriver
  // steps to cross, so the borders between fiefs run along rivers and streams wherever there are any.
  FIEF_LAND: 430,
  FIEF_CROWN: 1.3, // (the crown's land costs this much more to spread over, so the capital's fief doesn't swallow the rest)
  FIEF_COST: { wriver: 90, wbridge: 90, wstream: 30, hill: 1.3, mountain: 3, water: 3 },
  // What a step costs out of the reach, by the land stepped onto (anything else costs 1).
  CLAIM_COST: { hill: 1.6, mountain: 5, pass: 2.5, wriver: 2.5, wstream: 1.3, wbridge: 1, marsh: 1.4 },
  EXTRA_DUNGEONS: 5,
  DUNGEON_NAMES: ["The Sunken Crypt", "Goblin Warren", "The Barrow", "The Drowned Vault", "The Rat King's Tunnels", "The Hollow Hill", "Bandit Caves", "The Black Well",
    "The Weeping Pit", "Serpent Hole", "The Bone Cellars", "The Smugglers' Den", "The Old Cistern", "Gravel Deeps", "The Mould Halls", "The Sinkhole",
    "Kobold Burrows", "The Forgotten Tomb", "The Echoing Mine", "The Toad Grotto"],
  TOWN_NAMES: ["Maracay", "Valencia", "Barquisimeto", "Merida", "Cumana", "Coro", "Barinas", "Maturin",
    "San Cristobal", "Puerto Cabello", "Los Teques", "Carora", "Tucupita", "Guanare", "El Tocuyo", "Calabozo",
    "Acarigua", "Upata", "Cabimas", "Ciudad Bolivar", "Punto Fijo", "San Fernando", "Valera", "Trujillo",
    "Puerto Ayacucho", "La Asuncion", "Porlamar", "Barcelona", "Guatire", "Charallave", "San Carlos", "Tinaquillo",
    "Ocumare", "Rubio", "El Vigia", "Tovar", "Ejido", "Bocono", "Quibor", "Siquisique",
    "Araure", "Ospino", "Zaraza", "Altagracia", "Caripe", "Carupano", "Rio Caribe", "Guiria",
    "Clarines", "Anaco", "El Tigre", "Cantaura", "Aragua", "Mucuchies", "Timotes", "Escuque",
    "Tucacas", "Chichiriviche", "Higuerote", "Choroni", "Petare", "Baruta", "Cagua", "Turmero"],
  // Hamlets and crossroads (more come from hamletName when these run out).
  SMALL_NAMES: ["Millbrook", "Oakhollow", "Ridgeway", "Fernside", "Stonecross", "Willowmere", "Brackenfield", "Highmoor",
    "Ashford", "Thornbury", "Hazelwick", "Crowmere", "Elmstead", "Redhill", "Coldwell", "Blackthorn",
    "Barrowby", "Hollins", "Marlow End", "Fallowfield", "Greystone", "Whitford", "Bramblegate", "Larkholm",
    "Rookdale", "Sallow Green", "Kettleby", "Dunmore", "Heathcote", "Pennywell", "Mossgill", "Foxley"],
  hamletName: function () {
    var a = ["Oak", "Mill", "Stone", "Fern", "Ash", "Bram", "Wil", "High", "Low", "Red", "Black", "Cold", "Elm", "Thorn", "Hazel", "Crow", "Moss", "Fox", "Wolf", "Hare"],
      b = ["brook", "hollow", "ridge", "side", "cross", "mere", "field", "moor", "ford", "stead", "wick", "ton", "by", "holm", "dale", "well", "gate", "ley"];
    return ROT.RNG.getItem(a) + ROT.RNG.getItem(b);
  },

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

    // ---- The political map (see the notes at the top) ----
    // Landmasses: every walkable landmass, biggest first (poi.continent is the index). Kingdoms only
    // go on the bigger ones, and each kingdom keeps to its own landmass.
    var comps = this._landmasses(cells, W, H);
    if (!comps.length || comps[0].length < 1000 * S * S) { Overworld.why = 'small continents ' + comps.slice(0, 3).map(function (c) { return c.length; }); return null; }
    var contOf = {};
    comps.forEach(function (comp, ci) { comp.forEach(function (k) { contOf[k] = ci; }); });
    var P = function (k) { var i = k.indexOf(","); return [+k.slice(0, i), +k.slice(i + 1)]; };
    var spotOk = function (k) { var q = P(k); return Tiles[cells[k].type].town && q[0] > 2 && q[1] > 2 && q[0] < W - 3 && q[1] < H - 3; };
    var spotsOn = comps.map(function (comp, ci) { return comp.length >= self.MIN_KINGDOM_LAND * S * S || ci === 0 ? comp.filter(spotOk) : []; });
    if (spotsOn[0].length < 700 * S * S) { Overworld.why = 'few town spots'; return null; }
    var dist2 = function (a, b) { var dx = a[0] - b[0], dy = a[1] - b[1]; return dx * dx + dy * dy; };

    // How many kingdoms each landmass holds: one for about every KINGDOM_LAND squares of land fit to
    // build on, at least one on any landmass big enough for a kingdom, MAX_PER_LAND at most.
    var plan = [];
    spotsOn.forEach(function (sp, ci) {
      if (sp.length < self.MIN_KINGDOM_LAND * S * S * 0.6) { return; }
      plan.push({ mass: ci, spots: sp, n: Math.max(1, Math.min(self.MAX_PER_LAND, Math.round(sp.length / (self.KINGDOM_LAND * S * S)))) });
    });
    for (var tot = plan.reduce(function (s, p) { return s + p.n; }, 0); tot > this.MAX_FACTIONS; tot--) {
      plan.slice().sort(function (a, b) { return b.n - a.n; })[0].n--; // too many: the landmass with the most gives one up
    }

    // Capitals: spread over each landmass (farthest-point seeds, then a few rounds of moving each to
    // the middle of the land nearest it), so every kingdom gets its own share of the land.
    // Each kingdom's region: the building land on its landmass nearer its capital than any other.
    var kingdoms = []; // { capital: key, mass, region: [keys] }
    plan.forEach(function (p) {
      var pts = p.spots.map(P), seeds = [];
      if (p.n === 1) {
        var mx = 0, my = 0;
        pts.forEach(function (q) { mx += q[0]; my += q[1]; });
        seeds.push([mx / pts.length, my / pts.length]);
      } else {
        seeds.push(pts[Math.floor(ROT.RNG.getUniform() * pts.length)]);
        while (seeds.length < p.n) {
          var bi = 0, bd = -1;
          for (var i = 0; i < pts.length; i += 2) {
            var d = Infinity;
            seeds.forEach(function (s) { d = Math.min(d, dist2(s, pts[i])); });
            if (d > bd) { bd = d; bi = i; }
          }
          seeds.push(pts[bi]);
        }
      }
      var owner = new Int32Array(pts.length);
      for (var round = 0; round < 6; round++) {
        var sum = seeds.map(function () { return [0, 0, 0]; });
        for (var j = 0; j < pts.length; j++) {
          var best = 0, bd2 = Infinity;
          for (var s = 0; s < seeds.length; s++) { var d2 = dist2(seeds[s], pts[j]); if (d2 < bd2) { bd2 = d2; best = s; } }
          owner[j] = best; sum[best][0] += pts[j][0]; sum[best][1] += pts[j][1]; sum[best][2]++;
        }
        seeds = sum.map(function (sm, s) { return sm[2] ? [sm[0] / sm[2], sm[1] / sm[2]] : seeds[s]; });
      }
      // Each capital: the building spot nearest the middle of its share (with a little wobble).
      seeds.forEach(function (sd, s) {
        var region = [], best = null, bd3 = Infinity;
        for (var j2 = 0; j2 < pts.length; j2++) {
          if (owner[j2] !== s) { continue; }
          region.push(p.spots[j2]);
          var d3 = dist2(sd, pts[j2]) * (0.8 + ROT.RNG.getUniform() * 0.4);
          if (d3 < bd3) { bd3 = d3; best = p.spots[j2]; }
        }
        if (best && region.length >= self.MIN_KINGDOM_LAND * S * S * 0.5) { kingdoms.push({ capital: best, mass: p.mass, region: region }); }
      });
    });
    if (kingdoms.length < 3 || kingdoms[0].mass !== 0) { Overworld.why = Overworld.why || 'no home kingdom'; return null; }
    for (var a = 0; a < kingdoms.length; a++) {
      for (var b = a + 1; b < kingdoms.length; b++) { if (this._cheb(kingdoms[a].capital, kingdoms[b].capital) < 18 * S) { Overworld.why = Overworld.why || 'capitals too close'; return null; } }
    }

    // Regional towns: 9-24 squares from their capital, in its region, 9 squares or more from any
    // other town; one per TOWN_LAND squares of the region (2-5). Each kingdom's first regional town is
    // a sea port if it can be (ships, src/systems/Vehicles.js); half the others like a river or stream.
    var towns = [];
    var allKeys = function () { return towns.map(function (t) { return t.key; }); };
    var farFromAll = function (k, d) { return towns.every(function (t) { return self._cheb(t.key, k) >= d; }); };
    kingdoms.forEach(function (kg, f) {
      towns.push({ key: kg.capital, faction: f, capital: true });
      kg.size = Math.max(2, Math.min(5, Math.round(kg.region.length / (self.TOWN_LAND * S * S))));
    });
    kingdoms.forEach(function (kg, f) {
      var cand = kg.region.filter(function (k) { var d = self._cheb(k, kg.capital); return d >= 9 * S && d <= 24 * S; });
      for (var n = 0; n < kg.size; n++) {
        cand = cand.filter(function (k) { return farFromAll(k, 9 * S); });
        if (!cand.length) { break; }
        var wet = cand.filter(function (k) { return self._byWater(cells, k); });
        if (n === 0) {
          var coast = cand.filter(function (k) { var sh = Biomes.shoreNear(cells, P(k), 2 * S); return sh && sh.kind === "sea"; });
          if (coast.length) { towns.push({ key: rnd(coast), faction: f, capital: false, port: true }); continue; }
        }
        towns.push({ key: rnd(wet.length && ROT.RNG.getUniform() < 0.5 ? wet : cand), faction: f, capital: false });
      }
    });
    if (!towns.some(function (t) { return !t.capital && t.faction === 0; }) ||
      kingdoms.some(function (kg, f) { return !towns.some(function (t) { return !t.capital && t.faction === f; }); })) { Overworld.why = Overworld.why || 'step 3'; return null; }
    // Hamlets: a few houses round an inn, out in the country between the towns (5+ squares from any
    // other place, at most 28 from the capital). (Crossroads come after the roads.)
    kingdoms.forEach(function (kg, f) {
      var want = kg.size + 1 + Math.floor(ROT.RNG.getUniform() * 3);
      var cand = kg.region.filter(function (k) { return self._cheb(k, kg.capital) <= 28 * S && !cells[k].road; });
      for (var n = 0; n < want; n++) {
        cand = cand.filter(function (k) { return farFromAll(k, 5 * S); });
        if (!cand.length) { break; }
        towns.push({ key: rnd(cand), faction: f, capital: false, small: "hamlet" });
      }
    });

    // The home town (Caracas) is a regional town of the first faction; you start a few steps away.
    var home = towns.filter(function (t) { return !t.capital && !t.small && t.faction === 0; })[0];
    var fromHome = this._distances(cells, home.key, W, H);
    var near = Object.keys(fromHome).filter(function (k) {
      return fromHome[k] >= 3 * S && fromHome[k] <= 6 * S && Tiles[cells[k].type].town && towns.every(function (tw) { return tw.key !== k; });
    });
    if (!near.length) { Overworld.why = Overworld.why || 'step 4'; return null; }
    var startKey = rnd(near);

    // Two dungeons on your landmass, far from all towns and from each other.
    var placed = allKeys();
    var far = function () {
      var best = null, bestScore = -1, home0 = spotsOn[0];
      for (var i = 0; i < home0.length; i += 3) {
        var score = Infinity, q = P(home0[i]);
        for (var pi = 0; pi < placed.length && score > 0; pi++) { var pq = P(placed[pi]); score = Math.min(score, Math.max(Math.abs(pq[0] - q[0]), Math.abs(pq[1] - q[1]))); }
        score = Math.min(score, 30 * S) + ROT.RNG.getUniform() * 6 * S;
        if (score > bestScore) { bestScore = score; best = home0[i]; }
      }
      placed.push(best);
      return best;
    };
    var dungeon1 = far(), dungeon2 = far();
    if (this._cheb(dungeon1, startKey) < 6 * S) { Overworld.why = Overworld.why || 'step 5'; return null; }

    // More dungeons, each a short walk (5-12 squares) from a regional town, so towns have one
    // within reach (travelling adventurers sell maps of the nearest one): about one for every two towns.
    var extra = [];
    var regional = towns.filter(function (t) { return !t.capital && !t.small; });
    var nExtra = Math.max(this.EXTRA_DUNGEONS, Math.ceil(regional.length * 0.6));
    for (var e = 0; e < nExtra && regional.length; e++) {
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

    // Names: Caracas for home, the rest from the lists.
    var names = this.TOWN_NAMES.slice(), small = this.SMALL_NAMES.slice();
    var takeName = function (list) { return list.length ? list.splice(Math.floor(ROT.RNG.getUniform() * list.length), 1)[0] : Overworld.hamletName(); };
    var pois = {};
    var put = function (key, type, poi) {
      var q = P(key);
      poi.biome = poi.biome || cells[key].type; // what the land is like there (towns are built to match)
      var road = cells[key].road;
      cells[key] = Tiles.make(type, q[0], q[1]);
      if (road) { cells[key].road = true; } // (a crossroads stays part of the road)
      pois[key] = poi;
      poi.pos = q;
    };
    var townPois = [];
    var addTown = function (t) {
      var poi = { kind: "town", name: t === home ? "Caracas" : takeName(t.small ? small : names), faction: t.faction, capital: t.capital, index: townPois.length, continent: contOf[t.key] };
      if (t.small) { poi.small = t.small; }
      put(t.key, t.capital ? "capital" : t.small || "town", poi);
      townPois.push(poi);
      return poi;
    };
    towns.forEach(addTown);
    put(dungeon1, "entrance", { kind: "dungeon", name: "Pedro's Cellar", ananas: true });
    put(dungeon2, "entrance", { kind: "dungeon", name: "The Old Mine", ananas: false });
    var dnames = this.DUNGEON_NAMES.slice();
    extra.forEach(function (k) {
      put(k, "entrance", { kind: "dungeon", name: dnames.length ? dnames.splice(Math.floor(ROT.RNG.getUniform() * dnames.length), 1)[0] : "The Deep Hole", ananas: false });
    });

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
      factionCount: kingdoms.length,
      start: P(startKey),
      entrance: P(dungeon1), // the dungeon with the ananas
      town: P(home.key)      // the home town next to the start
    };

    // Roads: each regional town to its capital, each capital to the two nearest capitals on its
    // landmass, each hamlet to the nearest town (or road-side place) of its kingdom.
    var road = function (from, to) {
      var path = Overworld.cheapestPath(level, from.pos, to.pos, Overworld.buildCost);
      if (!path) { return false; }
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
      return true;
    };
    var capitalOf = function (t) { return townPois[t.faction]; };
    townPois.forEach(function (t) { if (!t.capital && !t.small) { road(t, capitalOf(t)); } });
    var joined = {};
    townPois.filter(function (t) { return t.capital; }).forEach(function (c) {
      townPois.filter(function (o) { return o.capital && o !== c && o.continent === c.continent; })
        .sort(function (p, q) { return dist2(p.pos, c.pos) - dist2(q.pos, c.pos); }).slice(0, 2).forEach(function (o) {
          var id = Math.min(c.index, o.index) + ":" + Math.max(c.index, o.index);
          if (!joined[id]) { joined[id] = true; road(c, o); }
        });
    });
    townPois.forEach(function (t) {
      if (!t.small) { return; }
      var to = townPois.filter(function (o) { return o !== t && o.faction === t.faction && (!o.small || o.index < t.index); })
        .sort(function (p, q) { return dist2(p.pos, t.pos) - dist2(q.pos, t.pos); })[0];
      road(t, to);
    });
    // Crossroads: an inn where roads meet (or, failing that, half-way along a long road), out
    // between the towns of a kingdom: 1-2 per kingdom.
    var roadAt = function (x, y) { var c = cells[x + "," + y]; return c && c.road ? 1 : 0; };
    kingdoms.forEach(function (kg, f) {
      var want = 1 + (ROT.RNG.getUniform() < 0.5 ? 1 : 0), inRegion = {};
      kg.region.forEach(function (k) { inRegion[k] = true; });
      var cand = [], junctions = [];
      Object.keys(inRegion).forEach(function (k) {
        if (!cells[k].road || pois[k] || !Tiles[cells[k].type] || cells[k].type === "wbridge") { return; }
        var q = P(k), dirs = 0;
        for (var d = 0; d < 8; d++) { dirs += roadAt(q[0] + ROT.DIRS[8][d][0], q[1] + ROT.DIRS[8][d][1]); }
        cand.push(k);
        if (dirs >= 3) { junctions.push(k); }
      });
      for (var n = 0; n < want; n++) {
        var ok = function (k) { return !pois[k] && townPois.every(function (o) { return self._cheb(o.pos.join(","), k) >= 4 * S; }); };
        var list = junctions.filter(ok);
        if (!list.length) { list = cand.filter(ok); }
        if (!list.length) { break; }
        var ck = rnd(list), q2 = P(ck);
        var under = "plain"; // the land round the road, for the look of the place
        for (var d2 = 0; d2 < 8; d2++) { var nc = cells[(q2[0] + ROT.DIRS[8][d2][0]) + "," + (q2[1] + ROT.DIRS[8][d2][1])]; if (nc && !nc.road && Tiles[nc.type] && Tiles[nc.type].town) { under = nc.type; break; } }
        cells[ck] = Tiles.make(under, q2[0], q2[1]);
        cells[ck].road = true;
        addTown({ key: ck, faction: f, capital: false, small: "crossroads" });
      }
    });
    if (townPois.some(function (t) { return !Overworld.cheapestPath(level, t.pos, capitalOf(t).pos, Overworld.travelCost); })) { Overworld.why = Overworld.why || 'step 6'; return null; }
    Biomes.farmland(cells, townPois.filter(function (t) { return !t.small; }), S); // fields round the towns
    Biomes.farmland(cells, townPois.filter(function (t) { return t.small; }), Math.max(1, S / 2)); // (a few round the hamlets)
    townPois.forEach(function (t) { t.shore = Biomes.shoreNear(cells, t.pos, 3 * S); });
    Object.keys(pois).forEach(function (k) { if (pois[k].continent === undefined) { pois[k].continent = contOf[k]; } });
    this.FACTIONS = kingdoms.length;

    // Territory: each holding claims the land round it out to its reach (Overworld.REACH), less far
    // over hills, rivers and mountains; the sea only near a port. Unclaimed land between.
    level.owner = this._territory(level, townPois, S);
    // Fiefs: the bigger kingdoms are split between 2-3 lords, along rivers where it can be.
    this._fiefs(level, townPois, S);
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

  // Borders. Each holding (capital, town, hamlet, crossroads) claims the land round it out to its
  // reach (REACH x S over plains). A step costs CLAIM_COST by the land stepped onto (hills, rivers,
  // and mountains most: borders follow ridges and rivers), x1.41 on the diagonal. Only a holding on
  // the shore claims water, out to REACH.sea, and a claim never steps from water back onto land or
  // onto another landmass, so a kingdom stays on its own. Where two claims overlap, the land goes to
  // the one with the most reach to spare (the smallest share of its reach used). "x,y" -> faction
  // index; unclaimed land has none.
  _territory: function (level, towns, S) {
    var W = level.width, H = level.height, cells = level.cells, N = W * H, KEYS = this.keys(W, H), self = this;
    var mass = new Int32Array(N).fill(-1), kind = new Uint8Array(N), step = new Float32Array(N);
    this._landmasses(cells, W, H).forEach(function (m, mi) { m.forEach(function (k) { var i = k.indexOf(","); mass[+k.slice(i + 1) * W + +k.slice(0, i)] = mi; }); });
    for (var i = 0; i < N; i++) {
      var c = cells[KEYS[i]], t = Tiles[c.type] || {};
      if (c.type === "water" || c.type === "lake") { kind[i] = 2; step[i] = 1; continue; } // water
      kind[i] = 1;
      step[i] = this.CLAIM_COST[c.type] || (t.peak || !c.passable ? this.CLAIM_COST.mountain : t.elev === "hill" ? this.CLAIM_COST.hill : 1);
    }
    var best = new Float32Array(N).fill(2), own = new Int16Array(N).fill(-1);
    var dist = new Float64Array(N).fill(Infinity), touched = [];
    towns.forEach(function (t) {
      var R = (t.capital ? self.REACH.capital : t.small ? self.REACH[t.small] : self.REACH.town) * S;
      var seaR = !t.small && t.shore ? self.REACH.sea * S : 0;
      var start = t.pos[1] * W + t.pos[0], home = mass[start], tx = t.pos[0], ty = t.pos[1], wetMax = 0;
      if (seaR) {
        // Out to sea only off its own shore: no further from the town than its shore plus the sea reach.
        var shoreD = Infinity;
        for (var r0 = 1; r0 <= 3 * S + 1 && shoreD === Infinity; r0++) {
          for (var ex = -r0; ex <= r0; ex++) { for (var ey = -r0; ey <= r0; ey++) {
            var sx = tx + ex, sy = ty + ey;
            if ((Math.abs(ex) === r0 || Math.abs(ey) === r0) && sx >= 0 && sy >= 0 && sx < W && sy < H && kind[sy * W + sx] === 2) { shoreD = r0; }
          } }
        }
        wetMax = shoreD === Infinity ? 0 : shoreD + seaR;
        if (!wetMax) { seaR = 0; }
      }
      for (var u = 0; u < touched.length; u++) { dist[touched[u]] = Infinity; }
      touched = [start];
      dist[start] = 0;
      var heap = new MinHeap();
      heap.push(0, start);
      while (heap.size()) {
        var top = heap.pop(), j = top.value;
        if (top.priority > dist[j]) { continue; }
        var share = dist[j] / R;
        if (share < best[j]) { best[j] = share; own[j] = t.faction; }
        var x = j % W, y = (j - x) / W, wet = kind[j] === 2;
        for (var d = 0; d < 8; d++) {
          var nx = x + ROT.DIRS[8][d][0], ny = y + ROT.DIRS[8][d][1];
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) { continue; }
          var n = ny * W + nx, cost;
          if (kind[n] === 2) {
            if (!seaR || Math.max(Math.abs(nx - tx), Math.abs(ny - ty)) > wetMax) { continue; }
            cost = R / seaR; // the sea: only so far out from a port
          } else {
            if (wet) { continue; }                          // no landing on other shores
            if (mass[n] >= 0 && home >= 0 && mass[n] !== home) { continue; } // nor over the mountains onto another landmass
            cost = step[n];
          }
          var nd = dist[j] + cost * (d % 2 ? 1.41 : 1);
          if (nd > R || nd >= dist[n]) { continue; }
          if (dist[n] === Infinity) { touched.push(n); }
          dist[n] = nd;
          heap.push(nd, n);
        }
      }
    });
    var owner = {};
    for (var k = 0; k < N; k++) { if (own[k] >= 0) { owner[KEYS[k]] = own[k]; } }
    return owner;
  },

  // Fiefs: some kingdoms are shared between 2-3 lords, the crown keeping the capital's share and
  // each other fief seated at a regional town. The bigger half of the kingdoms that split stay
  // together as vassal realms (the lords hold their fiefs from the crown); the rest have broken up
  // into separate factions (BREAKUP): each fief's seat becomes a capital with a castle and a ruler
  // of its own. Either way they share a culture (level.cultures, faction.culture in Economy) and the
  // same land with no mountains or sea between, so they have reasons to quarrel. Seats are
  // chosen as far apart as they can be (counting each river crossed as a long way), and each square
  // goes to the seat it's cheapest to reach, so borders follow rivers. Sets level.fief ("x,y" ->
  // fief index), level.fiefs ([{ index, faction, seat, crown, towns, land, borders }]) and poi.fief.
  // Economy.init names them and their lords. Kingdoms not split have no fiefs.
  _fiefs: function (level, towns, S) {
    var W = level.width, H = level.height, cells = level.cells, N = W * H, KEYS = this.keys(W, H), self = this;
    var C = this.FIEF_COST, own = new Int16Array(N).fill(-1), step = new Float32Array(N), river = new Uint8Array(N);
    var count = level.factionCount, land = [];
    for (var f0 = 0; f0 < count; f0++) { land.push(0); }
    for (var i = 0; i < N; i++) {
      var k = KEYS[i], o = level.owner[k];
      if (o === undefined) { continue; }
      own[i] = o;
      var c = cells[k], t = Tiles[c.type] || {}, wet = c.type === "water" || c.type === "lake";
      if (!wet) { land[o]++; }
      var under = c.bridgeOver ? "wbridge" : c.type;
      river[i] = under === "wriver" || under === "wbridge" ? 2 : under === "wstream" ? 1 : 0;
      step[i] = C[under] || (wet ? C.water : t.peak || !c.passable ? C.mountain : t.elev === "hill" ? C.hill : 1);
    }
    // Cheapest way from the seeds over kingdom f's own squares: [cost, seed index].
    var spread = function (f, seeds, weights) {
      var dist = new Float64Array(N).fill(Infinity), by = new Int16Array(N).fill(-1), heap = new MinHeap();
      seeds.forEach(function (s, si) { var j = s.pos[1] * W + s.pos[0]; dist[j] = 0; by[j] = si; heap.push(0, j); });
      while (heap.size()) {
        var top = heap.pop(), j = top.value;
        if (top.priority > dist[j]) { continue; }
        var x = j % W, y = (j - x) / W;
        for (var d = 0; d < 8; d++) {
          var nx = x + ROT.DIRS[8][d][0], ny = y + ROT.DIRS[8][d][1];
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) { continue; }
          var n = ny * W + nx;
          if (own[n] !== f) { continue; }
          var nd = dist[j] + step[n] * (d % 2 ? 1.41 : 1) * (weights ? weights[by[j]] : 1);
          if (nd < dist[n]) { dist[n] = nd; by[n] = by[j]; heap.push(nd, n); }
        }
      }
      return [dist, by];
    };
    var fiefOf = {}, fiefs = [];
    var MIN = this.FIEF_LAND * S * S;
    // Biggest kingdoms first; at least the biggest one is split if it has a town to seat a lord.
    var order = [];
    for (var f1 = 0; f1 < count; f1++) { order.push(f1); }
    order.sort(function (a, b) { return land[b] - land[a]; });
    var most = Math.max(1, Math.round(count * 0.65)), splits = 0; // (the smallest third or so stay whole)
    order.forEach(function (f, rank) {
      if (splits >= most) { return; }
      var capital = towns.filter(function (t) { return t.faction === f && t.capital; })[0];
      var home = level.town && level.town.join(",");
      var regional = towns.filter(function (t) { return t.faction === f && !t.capital && !t.small && t.pos.join(",") !== home; }); // (not the home town)
      if (!capital || !regional.length) { return; }
      var n = land[f] >= 1.6 * MIN && regional.length >= 2 ? 3 : land[f] >= MIN || rank === 0 ? 2 : 1;
      if (n < 2) { return; }
      // Seats: the regional towns (n - 1 of them) that are, with the capital, furthest apart by the
      // cheapest way (rivers count as far).
      var from = [capital].concat(regional).map(function (t) { return spread(f, [t])[0]; });
      var at = function (t) { return t.pos[1] * W + t.pos[0]; };
      var gap = function (a, b) { var v = from[a][at(b === 0 ? capital : regional[b - 1])]; return v === Infinity ? 0 : v; };
      var best = null;
      for (var tries = n; tries >= 2 && !best; tries--) {
        var combos = [];
        for (var a = 1; a <= regional.length; a++) {
          if (tries === 2) { combos.push([0, a]); continue; }
          for (var b = a + 1; b <= regional.length; b++) { combos.push([0, a, b]); }
        }
        var bestScore = -1;
        combos.forEach(function (cb) {
          var score = Infinity;
          for (var p = 0; p < cb.length; p++) { for (var q = p + 1; q < cb.length; q++) { score = Math.min(score, gap(cb[p], cb[q])); } }
          score *= 0.85 + ROT.RNG.getUniform() * 0.3;
          if (score > bestScore) { bestScore = score; best = cb; }
        });
        // Each fief needs a fair share (a fifth of the land per fief, roughly): else try one fewer.
        if (best) {
          var seeds = best.map(function (si) { return si === 0 ? capital : regional[si - 1]; });
          var got = spread(f, seeds, seeds.map(function (sd, si) { return si === 0 ? self.FIEF_CROWN : 1; })), by = got[1], share = seeds.map(function () { return 0; });
          for (var j = 0; j < N; j++) { if (by[j] >= 0 && own[j] === f) { share[by[j]]++; } }
          if (share.some(function (sz) { return sz < land[f] / (best.length * 2.5); })) { best = null; continue; }
          var base = fiefs.length;
          splits++;
          seeds.forEach(function (sd, si) { fiefs.push({ index: base + si, faction: f, seat: sd, crown: si === 0, towns: [], land: 0, borders: {} }); });
          // Squares no seat reached (cut off within the kingdom) go with the nearest place that has a fief.
          var mine = towns.filter(function (t) { return t.faction === f; }), left = [];
          for (var j2 = 0; j2 < N; j2++) {
            if (own[j2] !== f) { continue; }
            if (by[j2] >= 0) { fiefOf[KEYS[j2]] = base + by[j2]; } else { left.push(j2); }
          }
          var placed = mine.filter(function (t) { return fiefOf[t.pos.join(",")] !== undefined; });
          left.forEach(function (j3) {
            var x2 = j3 % W, y2 = (j3 - x2) / W, bd = Infinity, bt = null;
            placed.forEach(function (t) { var dd = Math.max(Math.abs(t.pos[0] - x2), Math.abs(t.pos[1] - y2)); if (dd < bd) { bd = dd; bt = t; } });
            fiefOf[KEYS[j3]] = bt ? fiefOf[bt.pos.join(",")] : base;
          });
          for (var j4 = 0; j4 < N; j4++) {
            var fk = own[j4] === f ? fiefOf[KEYS[j4]] : undefined;
            if (fk !== undefined && cells[KEYS[j4]].type !== "water" && cells[KEYS[j4]].type !== "lake") { fiefs[fk].land++; }
          }
          mine.forEach(function (t) { t.fief = fiefOf[t.pos.join(",")]; if (t.fief !== undefined) { fiefs[t.fief].towns.push(t); } });
        }
      }
    });
    // Borders between fiefs: how long, and how much of it runs along a river or stream.
    for (var y = 0; y < H; y++) {
      for (var x = 0; x < W; x++) {
        var j3 = y * W + x, a3 = fiefOf[KEYS[j3]];
        if (a3 === undefined) { continue; }
        [[1, 0], [0, 1]].forEach(function (dv) {
          var nx = x + dv[0], ny = y + dv[1];
          if (nx >= W || ny >= H) { return; }
          var n3 = ny * W + nx, b3 = fiefOf[KEYS[n3]];
          if (b3 === undefined || b3 === a3 || fiefs[b3].faction !== fiefs[a3].faction) { return; }
          var wet = river[j3] || river[n3] ? 1 : 0;
          [[a3, b3], [b3, a3]].forEach(function (pr) {
            var e = fiefs[pr[0]].borders[pr[1]] || (fiefs[pr[0]].borders[pr[1]] = { length: 0, river: 0 });
            e.length++; e.river += wet;
          });
        });
      }
    }
    level.fief = fiefOf;
    level.fiefs = fiefs;
    this._breakUp(level, towns, S);
  },

  // Some of the split kingdoms have broken up: of the kingdoms with fiefs, biggest first, every other
  // one that can (each part has a town besides its seat and a hamlet, and MAX_FACTIONS allows) becomes
  // separate factions; the biggest always stays together. Each
  // non-crown fief becomes a faction of its own (its seat a capital), its land and places renumbered;
  // the old kingdom keeps the crown's share. Fiefs left in level.fiefs belong to vassal realms only.
  // level.cultures: [{ factions: [indices], name }], one for every split kingdom (vassal or broken up).
  _breakUp: function (level, towns, S) {
    var fiefs = level.fiefs, cells = level.cells, byKingdom = {}, order = [], self = this;
    fiefs.forEach(function (fi) { if (!byKingdom[fi.faction]) { byKingdom[fi.faction] = []; order.push(fi.faction); } byKingdom[fi.faction].push(fi); });
    var size = function (f) { return byKingdom[f].reduce(function (s, fi) { return s + fi.land; }, 0); };
    order.sort(function (a, b) { return size(b) - size(a); });
    var names = this.CULTURES.slice(), cultures = [], parent = level.factionParent = level.factionParent || {};
    var keep = [], renum = {};
    // A fief can only go its own way with a town besides its seat and a hamlet (and the crown's
    // share keeps a regional town and a hamlet too), and while there's room for more factions.
    var whole = function (fi) {
      var big = fi.towns.filter(function (t) { return !t.small; }).length, ham = fi.towns.some(function (t) { return t.small === "hamlet"; });
      return big >= 2 && ham;
    };
    var turn = 0; // (of the kingdoms that could break up, after the biggest: every other one does, the first of them included)
    order.forEach(function (f, i) {
      var parts = byKingdom[f], room = level.factionCount + parts.length - 1 <= self.MAX_FACTIONS;
      var can = i > 0 && room && parts.every(whole);
      var culture = { factions: [f], name: names.length ? names.splice(Math.floor(ROT.RNG.getUniform() * names.length), 1)[0] : "Old " + parts[0].seat.name,
        vassals: !can || turn++ % 2 === 1 };
      cultures.push(culture);
      if (culture.vassals) { keep = keep.concat(byKingdom[f]); return; }
      byKingdom[f].forEach(function (fi) {
        if (fi.crown) { fi.towns.forEach(function (t) { delete t.fief; }); return; }
        var nf = level.factionCount++;
        parent[nf] = f;
        culture.factions.push(nf);
        renum[fi.index] = nf;
        fi.towns.forEach(function (t) { t.faction = nf; delete t.fief; });
        var seat = fi.seat, k = seat.pos.join(","), road = cells[k].road;
        seat.capital = true;
        cells[k] = Tiles.make("capital", seat.pos[0], seat.pos[1]);
        if (road) { cells[k].road = true; }
      });
    });
    // Squares: the broken-up fiefs' land goes to their new factions; fief numbers close up.
    var newIndex = {};
    keep.forEach(function (fi, i) { newIndex[fi.index] = i; });
    var fiefOf = {};
    for (var k2 in level.fief) {
      var old = level.fief[k2];
      if (renum[old] !== undefined) { level.owner[k2] = renum[old]; }
      else if (newIndex[old] !== undefined) { fiefOf[k2] = newIndex[old]; }
    }
    // The sea off a broken-up kingdom's coast goes with the nearest port of that people (within a
    // port's reach of the sea), or no one.
    var moved = {};
    cultures.forEach(function (cu) { if (!cu.vassals) { cu.factions.forEach(function (f) { moved[f] = cu; }); } });
    var R = this.REACH.sea * S + 3 * S + 1;
    for (var k3 in level.owner) {
      var cu3 = moved[level.owner[k3]], c3 = cells[k3];
      if (!cu3 || (c3.type !== "water" && c3.type !== "lake")) { continue; }
      var i3 = k3.indexOf(","), x3 = +k3.slice(0, i3), y3 = +k3.slice(i3 + 1), bd = Infinity, bf;
      towns.forEach(function (t) {
        if (t.small || !t.shore || cu3.factions.indexOf(t.faction) < 0) { return; }
        var dd = Math.max(Math.abs(t.pos[0] - x3), Math.abs(t.pos[1] - y3));
        if (dd <= R && dd < bd) { bd = dd; bf = t.faction; }
      });
      if (bf === undefined) { delete level.owner[k3]; } else { level.owner[k3] = bf; }
    }
    keep.forEach(function (fi) {
      var b = {};
      for (var o in fi.borders) { if (newIndex[o] !== undefined) { b[newIndex[o]] = fi.borders[o]; } }
      fi.borders = b;
      fi.index = newIndex[fi.index];
      fi.towns.forEach(function (t) { t.fief = fi.index; });
    });
    level.fief = fiefOf;
    level.fiefs = keep;
    level.cultures = cultures;
    this.FACTIONS = level.factionCount;
  },

  // Names of the peoples that share a culture across a split kingdom.
  CULTURES: ["Aldren", "Brakka", "Cendrin", "Dorvai", "Eskeri", "Farrow", "Galdrin", "Hollmark", "Ivrani", "Jessar", "Korvane", "Lothen"],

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
