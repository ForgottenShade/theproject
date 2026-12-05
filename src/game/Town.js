// A town level.
//   1. The background is grown with ROT.Map.Cellular: open grass with clumps of trees.
//   2. Buildings and roads use the same generator as the dungeon, ROT.Map.Digger: every Digger
//      room becomes a building (floor inside, walls around, its exits become doors) and every
//      Digger corridor becomes a dirt road, so all buildings are joined up.
//   3. The biggest building is the tavern (beds and a hearth), then the blacksmith (an anvil) and
//      the general store. Each has a shopkeeper. The other buildings are homes.
//   4. A few fields are laid out on open grass, and a road leads to the west edge of the map.
//   5. Round the town proper: hamlets (2-4 houses with their own fields) and lone farmsteads,
//      each joined to the town by a road. People work near home, so friendships cluster.
//   0. The land matches the town's square on the world map (Town.LANDS): sand and cacti in a desert,
//      dry grass and acacias on the savannah, dense jungle, snow and pines in the taiga, pools in
//      wetlands and swamps, terraces on terraced hills, irrigated fields on floodplains... Towns
//      among farmland get more fields; towns by a lake or the sea get its shore along that side.
//   6. A town on a river (or next to one) on the world map has it running across the map from north
//      to south: deep water with bridges wherever a road crosses. A town on a stream gets a stream
//      you can wade through.
// Villagers live in the homes and walk to work at the shops or in the fields (src/systems/NPC.js).
// Each home holds a family; relationships, ageing, births and deaths are in src/systems/Social.js.
// Walk off any edge of the map, or press X, to go back to the world map.
//
// Factions and trade (src/systems/Economy.js):
//   - Each town has businesses for the goods it makes: a granary (and more fields) for grain, a
//     stonecutter's yard for stone, a smelter for metal, a weavers' hall for luxury goods.
//   - The general store also buys and sells the four trade goods at the town's market price.
//   - A capital is twice the area of a town, with a walled castle in the middle: a courtyard where
//     the soldiers drill (one guard shown for every 4 soldiers) and a keep where the faction's
//     leader sits on the throne.
var Town = {
  SIZE: [200, 70], // a capital is twice the area (sqrt 2 times as wide and as tall)

  // What a town's land looks like, by the kind of land it stands on (Biomes.LAND).
  //   ground / cover: the base tile and what grows on it; fill: how much cover (0.3+ grows in clumps,
  //   less is scattered); pools: shallow water patches; field: how its fields look; fields: extra fields.
  LANDS: {
    plain:      { ground: "grass", cover: "tree", fill: 0.4 },
    hill:       { ground: "grass", cover: "boulder", fill: 0.08, cover2: "tree", fill2: 0.36 },
    farmland:   { ground: "grass", cover: "tree", fill: 0.33, fields: 3 },
    desert:     { ground: "sand", cover: "cactus", fill: 0.04, cover2: "dune", fill2: 0.1, field: "irrigated" },
    dhill:      { ground: "sand", cover: "boulder", fill: 0.1, cover2: "cactus", fill2: 0.03, field: "irrigated" },
    savannah:   { ground: "drygrass", cover: "acacia", fill: 0.05 },
    floodplain: { ground: "grass", cover: "tree", fill: 0.32, pools: 4, field: "irrigated", fields: 3 },
    jungle:     { ground: "jgrass", cover: "jtree", fill: 0.47, field: "paddy" },
    terraced:   { ground: "grass", cover: "tree", fill: 0.33, field: "terrace", fields: 4 },
    taiga:      { ground: "snow", cover: "pine", fill: 0.44 },
    tundra:     { ground: "snow", cover: "shrub", fill: 0.07, field: "frost" },
    steppe:     { ground: "steppegr", cover: "shrub", fill: 0.04 },
    wetland:    { ground: "grass", cover: "reeds", fill: 0.38, pools: 7 },
    swamp:      { ground: "mud", cover: "mangrove", fill: 0.42, pools: 10, pool: "marsh", field: "paddy" },
    island:     { ground: "sand", cover: "palm", fill: 0.1 },
    glacier:    { ground: "ice", cover: "snow", fill: 0.3 },
    erg:        { ground: "sand", cover: "dune", fill: 0.35 }
  },
  // How fields look in some lands: [ch, fg, bg].
  FIELD_LOOKS: {
    irrigated: ["\u2248", "#9ae060", "#2a4a1a"],
    paddy:     ["\u2248", "#a0e8a0", "#1e4a3a"],
    terrace:   ["\u2261", "#b0e070", "#3a5020"],
    frost:     ["\u2237", "#c8c8a0", "#4a4a3a"]
  },
  BUSINESS: {
    grain:  { kind: "granary",  name: "Granary",             tile: "granary" },
    stone:  { kind: "quarry",   name: "Stonecutter's Yard",  tile: "rock" },
    metal:  { kind: "smelter",  name: "Smelter",             tile: "furnace" },
    luxury: { kind: "weavers",  name: "Weavers' Hall",       tile: "loom" }
  },

  // `poi` is the town's entry on the world map (its goods, faction, whether it's a capital).
  generate: function (W, H, name, poi) {
    for (var attempt = 0; attempt < 30; attempt++) {
      var town = this._try(W, H, name, poi || {}, attempt);
      if (town) { return town; }
    }
    throw new Error("Could not generate a town");
  },

  _try: function (W, H, name, poi, attempt) {
    var cells = {};
    var goods = poi.goods || [];

    // 1. Background: the ground and what grows on it, for this town's kind of land.
    var biome = this.LANDS[poi.biome] ? poi.biome : "plain";
    if (biome === "plain" && poi.farmland > 4) { biome = "farmland"; } // a town among its fields
    var land = this.LANDS[biome];
    var cover = this._cover(W, H, land.fill), cover2 = land.cover2 ? this._cover(W, H, land.fill2) : {};
    for (var x = 0; x < W; x++) {
      for (var y = 0; y < H; y++) {
        var ck = x + "," + y;
        cells[ck] = Tiles.make(cover[ck] ? land.cover : cover2[ck] ? land.cover2 : land.ground, x, y);
      }
    }
    // Pools of shallow water (wetlands, swamps, floodplains).
    for (var pl = 0; pl < (land.pools || 0) * (poi.capital ? 2 : 1); pl++) {
      var px0 = ROT.RNG.getUniformInt(4, W - 5), py0 = ROT.RNG.getUniformInt(3, H - 4), pr = ROT.RNG.getUniformInt(2, 4);
      for (var pdx = -pr * 2; pdx <= pr * 2; pdx++) {
        for (var pdy = -pr; pdy <= pr; pdy++) {
          var pk = (px0 + pdx) + "," + (py0 + pdy);
          if (cells[pk] && pdx * pdx / 4 + pdy * pdy <= pr * pr - ROT.RNG.getUniform() * pr) { cells[pk] = Tiles.make(land.pool || "marsh", px0 + pdx, py0 + pdy); }
        }
      }
    }

    // 2. Buildings and roads from the Digger. Digger rooms can share walls, so each building is
    //    the room shrunk by one cell: its walls stand on the room's edge, and the room's old walls
    //    become a road all the way round. Each room exit becomes the building door next to it.
    //    The town proper is a cluster in the middle of the map (the core); hamlets and lone farms are
    //    scattered round it further out (step 5).
    var cw = Math.round(W * (poi.capital ? 0.6 : 0.55)), ch = Math.round(H * 0.68);
    var ox = Math.floor((W - cw) / 2), oy = Math.floor((H - ch) / 2);
    var core = { left: ox, top: oy, right: ox + cw - 1, bottom: oy + ch - 1 };
    var digger = new ROT.Map.Digger(cw - 2, ch - 2, { roomWidth: [7, 12], roomHeight: [5, 8], corridorLength: [3, 12], dugPercentage: 0.3 });
    var open = [];
    digger.create(function (x, y, v) { if (!v) { open.push([x + ox + 1, y + oy + 1]); } });
    open.forEach(function (p) { cells[p[0] + "," + p[1]] = Tiles.make("road", p[0], p[1]); });

    var rooms = digger.getRooms();
    if (rooms.length < 6) { return null; }
    var buildings = rooms.map(function (room) {
      var L = room.getLeft() + ox + 1, R = room.getRight() + ox + 1, T = room.getTop() + oy + 1, B = room.getBottom() + oy + 1;
      var b = { left: L + 1, right: R - 1, top: T + 1, bottom: B - 1, inside: [], doors: [] };
      for (var rx = L - 1; rx <= R + 1; rx++) {
        for (var ry = T - 1; ry <= B + 1; ry++) {
          var ring = rx < L || rx > R || ry < T || ry > B;
          var inside = rx >= b.left && rx <= b.right && ry >= b.top && ry <= b.bottom;
          var type = ring ? "road" : inside ? "floor" : "bwall";
          cells[rx + "," + ry] = Tiles.make(type, rx, ry);
          if (inside) { b.inside.push([rx, ry]); }
        }
      }
      room.getDoors(function (dx, dy) {
        var x = dx + ox + 1, y = dy + oy + 1;
        // One step in from the old door, onto the new wall; not on a corner.
        if (y < T) { y = T; } else if (y > B) { y = B; } else if (x < L) { x = L; } else if (x > R) { x = R; }
        if ((x === L || x === R) && (y === T || y === B)) {
          if (y === T || y === B) { x = Math.min(Math.max(x, L + 1), R - 1); }
        }
        b.doors.push([x, y]);
      });
      b.area = b.inside.length;
      return b;
    });
    // A capital: clear the middle of the map for the castle, with a road all round it.
    var castle = null;
    if (poi.capital) {
      var cw = 30, chh = 14;
      var x0 = Math.floor(W / 2 - cw / 2), y0 = Math.floor(H / 2 - chh / 2), x1 = x0 + cw - 1, y1 = y0 + chh - 1;
      var hit = function (b) { return b.right + 2 >= x0 - 2 && b.left - 2 <= x1 + 2 && b.bottom + 2 >= y0 - 2 && b.top - 2 <= y1 + 2; };
      buildings.filter(hit).forEach(function (b) {
        for (var gx = b.left - 2; gx <= b.right + 2; gx++) {
          for (var gy = b.top - 2; gy <= b.bottom + 2; gy++) { cells[gx + "," + gy] = Tiles.make(land.ground, gx, gy); }
        }
      });
      buildings = buildings.filter(function (b) { return !hit(b); });
      for (var zx = x0 - 2; zx <= x1 + 2; zx++) {
        for (var zy = y0 - 2; zy <= y1 + 2; zy++) { cells[zx + "," + zy] = Tiles.make("road", zx, zy); }
      }
      castle = this._castle(cells, x0, y0, x1, y1);
    }

    // Doors go in after all the walls.
    buildings.forEach(function (b) {
      b.doors.forEach(function (d) { cells[d[0] + "," + d[1]] = Tiles.make("bdoor", d[0], d[1]); });
    });

    buildings.sort(function (a, b) { return b.area - a.area; });
    var tavern = buildings[0], smith = buildings[1], store = buildings[2];
    if (buildings.length < 4 + goods.length) { return null; }
    var businesses = goods.map(function (g, i) {
      var b = buildings[3 + i];
      var def = Town.BUSINESS[g];
      b.kind = def.kind; b.name = def.name; b.good = g;
      return b;
    });
    var homes = buildings.slice(3 + goods.length, 3 + goods.length + (poi.capital ? 14 : 7));
    tavern.kind = "tavern"; tavern.name = "The Prickly Pineapple";
    smith.kind = "blacksmith"; smith.name = "Forge";
    store.kind = "general"; store.name = "General Store";
    homes.forEach(function (h) { h.kind = "home"; h.cluster = "town"; });

    var level = {
      name: "town", townName: name, width: W, height: H, cells: cells, chests: {}, fog: false, outdoor: true,
      minutesPerTurn: 1, exitOnEdge: true, beings: [], buildings: buildings, shops: {}, fields: [],
      poi: poi, castle: castle, businesses: businesses
    };

    // 3. Furniture and shopkeepers. A shopkeeper stands at a spot inside, near the middle.
    var furnish = function (b, tile, cell) { cells[cell[0] + "," + cell[1]] = Tiles.make(tile, cell[0], cell[1]); };
    var isDoorSide = function (b, c) {
      return b.doors.some(function (d) { return Math.abs(d[0] - c[0]) <= 1 && Math.abs(d[1] - c[1]) <= 1; });
    };
    // Tavern: beds along the top wall, a hearth in a bottom corner.
    tavern.beds = [];
    for (var bx2 = tavern.left; bx2 <= tavern.right && tavern.beds.length < 3; bx2 += 2) {
      var bc = [bx2, tavern.top];
      if (!isDoorSide(tavern, bc)) { furnish(tavern, "bed", bc); tavern.beds.push(bc); }
    }
    if (!tavern.beds.length) { return null; }
    var hc = [tavern.right, tavern.bottom];
    if (!isDoorSide(tavern, hc)) { furnish(tavern, "hearth", hc); }
    var ac = [smith.left + 1, smith.top + 1];
    if (!isDoorSide(smith, ac)) { furnish(smith, "anvil", ac); }
    // Businesses: a row of their equipment (grain bins, stone blocks, furnaces, looms) along the top wall.
    businesses.forEach(function (b) {
      for (var fx2 = b.left + 1; fx2 < b.right; fx2 += 2) {
        var fc = [fx2, b.top];
        if (!isDoorSide(b, fc)) { furnish(b, Town.BUSINESS[b.good].tile, fc); }
      }
    });

    [tavern, smith, store].forEach(function (b) {
      level.shops[b.kind] = Shops.create(b.kind, b.name, null); // the keeper is picked from the townsfolk below
      if (b.kind === "general" && poi.stock) { Shops.withMarket(level.shops[b.kind], Economy.townMarket(poi)); }
    });

    // 4. Fields on open grass just round the town.
    var nFields = (goods.indexOf("grain") >= 0 ? 5 : 2) + (land.fields || 0) + (poi.farmland > 4 && biome !== "farmland" ? 2 : 0);
    for (var f = 0; f < 150 && level.fields.length < nFields; f++) {
      var fw = ROT.RNG.getUniformInt(6, 10), fh = ROT.RNG.getUniformInt(3, 5);
      var fx = ROT.RNG.getUniformInt(Math.max(2, core.left - 14), Math.min(W - fw - 3, core.right + 4)),
        fy = ROT.RNG.getUniformInt(Math.max(2, core.top - 8), Math.min(H - fh - 3, core.bottom + 3));
      if (this._clear(cells, fx - 1, fy - 1, fw + 2, fh + 2)) {
        var field = { left: fx, top: fy, right: fx + fw - 1, bottom: fy + fh - 1, inside: [], cluster: "town" };
        for (var cx = fx; cx < fx + fw; cx++) {
          for (var cy = fy; cy < fy + fh; cy++) {
            cells[cx + "," + cy] = Tiles.make("field", cx, cy);
            field.inside.push([cx, cy]);
          }
        }
        level.fields.push(field);
      }
    }

    // A road from the west edge to the town's roads: that's where you arrive.
    var row = Math.floor(H / 2);
    var target = null;
    for (var tx = 0; tx < W && !target; tx++) {
      for (var dy2 = 0; dy2 < H / 2 && !target; dy2++) {
        [row + dy2, row - dy2].forEach(function (ty) {
          var c = cells[tx + "," + ty];
          if (!target && c && c.type === "road") { target = [tx, ty]; }
        });
      }
    }
    if (!target) { return null; }
    var path = [];
    var astar = new ROT.Path.AStar(target[0], target[1], function (px, py) {
      var c = cells[px + "," + py];
      return !!c && c.type !== "bwall" && c.type !== "floor" && c.type !== "bdoor" && !c.indoor;
    }, { topology: 4 });
    astar.compute(0, target[1], function (px, py) { path.push([px, py]); });
    if (!path.length) { return null; }
    path.forEach(function (p) { if (cells[p[0] + "," + p[1]].type !== "road") { cells[p[0] + "," + p[1]] = Tiles.make("road", p[0], p[1]); } });
    level.start = [0, target[1]];

    // 5. Hamlets (a few houses round a field or two) and lone farmsteads further out, each joined
    //    to the town by a road. Their people farm the fields next door.
    var out = this._outskirts(cells, W, H, core, poi.capital ? 4 : 3, poi.capital ? 3 : 2);
    if (out.homes.length < 3 || !out.fields.length) { return null; } // too cramped for the outskirts: try again
    out.fields.forEach(function (fl) { level.fields.push(fl); });
    out.homes.forEach(function (h) { homes.push(h); buildings.push(h); });
    level.clusters = out.clusters;

    // Townsfolk: a family in every home (src/systems/Social.js), working at a shop or in a field.
    // Three grown-ups from different families keep the tavern, the forge and the store.
    var jobs = level.fields.concat([tavern, smith, store]).concat(businesses).concat(businesses);
    var people = Social.populate(level, homes, jobs);
    var keepers = [];
    [tavern, smith, store].forEach(function (b) {
      var fit = people.filter(function (p) {
        var a = Social.age(p);
        return a >= 20 && a < 60 && p.role !== "shopkeeper" && !keepers.some(function (k) { return k.home === p.home; });
      });
      if (!fit.length) { fit = people.filter(function (p) { return Social.age(p) >= 16 && p.role !== "shopkeeper"; }); }
      var keeper = fit[Math.floor(ROT.RNG.getUniform() * fit.length)];
      var spot = Town._centerSpot(level, b);
      keeper.role = "shopkeeper"; keeper.shop = b.kind; keeper.work = b; keeper._color = Villager.COLORS.shopkeeper;
      keeper._moveTo(spot[0], spot[1]);
      level.shops[b.kind].keeper = keeper;
      b.keeper = keeper;
      keepers.push(keeper);
    });
    if (keepers.length < 3) { return null; }

    // The castle: the leader on the throne, and guards in the courtyard.
    if (castle) {
      var fac = Economy.faction(poi.faction);
      var leader = new Villager(castle.throneSpot[0], castle.throneSpot[1], { name: fac.leader, role: "leader", work: castle.keep, home: castle.keep, level: level, faction: fac });
      level.beings.push(leader);
      castle.leader = leader;
      castle.guards = [];
    }

    // 6. A river or a stream, if the world map has one here. (A river that would cut part of the town
    //    off makes us try again; after many tries it becomes a stream.)
    var water = this.waterAt(poi);
    if (water === "river" && attempt >= 20) { water = "stream"; }
    if (water && !this._river(level, cells, W, H, water)) { return null; }
    // A lake or the sea along one side, if the town is on the shore.
    if (poi.shore && attempt < 25 && !this._shore(level, cells, W, H, poi.shore)) { return null; }
    level.biome = biome;
    level.shore = poi.shore || null;
    // Fields look like the land's (terraces, rice paddies, irrigated plots...).
    var look = land.field && this.FIELD_LOOKS[land.field];
    if (look) {
      level.fields.forEach(function (f) { f.inside.forEach(function (c) { var fc = cells[c[0] + "," + c[1]]; fc.ch = look[0]; fc.fg = look[1]; fc.bg = look[2]; }); });
    }

    level.freeCellsAll = Object.keys(cells).filter(function (k) { return cells[k].passable; });
    return level;
  },

  // Where to put the cover: clumps grown with ROT.Map.Cellular for 0.3 and up, scattered below that.
  _cover: function (W, H, fill) {
    var on = {};
    if (!fill) { return on; }
    if (fill < 0.3) {
      for (var x = 0; x < W; x++) { for (var y = 0; y < H; y++) { if (ROT.RNG.getUniform() < fill) { on[x + "," + y] = true; } } }
      return on;
    }
    var cellular = new ROT.Map.Cellular(W, H, { born: [5, 6, 7, 8], survive: [4, 5, 6, 7, 8] });
    cellular.randomize(fill);
    for (var i = 0; i < 3; i++) { cellular.create(); }
    cellular.create(function (x2, y2, v) { if (v) { on[x2 + "," + y2] = true; } });
    return on;
  },

  // The shore: deep water along one edge (a ragged band 6-12 squares in from the east or west edge,
  // 4-7 from the north or south), over open ground only; roads that run into it become piers (bridge
  // tiles). False if it cut anything off from the way in.
  _shore: function (level, cells, W, H, shore) {
    var side = shore.side, depth = side === "east" || side === "west" ? [6, 12] : [4, 7];
    var noise = new ROT.Noise.Simplex();
    var along = side === "east" || side === "west" ? H : W;
    var wet = [];
    for (var a = 0; a < along; a++) {
      var d = Math.round(depth[0] + (depth[1] - depth[0]) * (0.5 + 0.5 * noise.get(a / 9, 3.7)));
      for (var i = 0; i < d; i++) {
        var x = side === "west" ? i : side === "east" ? W - 1 - i : a;
        var y = side === "north" ? i : side === "south" ? H - 1 - i : a;
        var c = cells[x + "," + y];
        if (!c) { continue; }
        if (c.open || c.type === "tstream" || c.type === "triver") { cells[x + "," + y] = Tiles.make("deepwater", x, y); wet.push(x + "," + y); }
        else if (c.type === "road") { cells[x + "," + y] = Tiles.make("bridge", x, y); wet.push(x + "," + y); }
      }
    }
    level.shoreCells = wet;
    return this._allReachable(level, cells);
  },

  // Can every building, field (and the castle) be reached from the way in?
  _allReachable: function (level, cells) {
    var seen = {}, queue = [level.start.join(",")];
    seen[queue[0]] = true;
    for (var qi = 0; qi < queue.length; qi++) {
      var pq = queue[qi].split(",").map(Number);
      for (var d = 0; d < 8; d++) {
        var n = (pq[0] + ROT.DIRS[8][d][0]) + "," + (pq[1] + ROT.DIRS[8][d][1]);
        if (seen[n] || !cells[n] || !cells[n].passable) { continue; }
        seen[n] = true; queue.push(n);
      }
    }
    var reach = function (c) { return seen[c[0] + "," + c[1]]; };
    return level.buildings.every(function (b) { return b.doors.some(reach); }) &&
      level.fields.every(function (f) { return f.inside.some(reach); }) &&
      (!level.castle || reach(level.castle.gate));
  },

  // "river", "stream" or null: what runs through (or right next to) the town's square on the world map.
  waterAt: function (poi) {
    if (!poi || !poi.pos || !Game.overworld) { return null; }
    var found = null;
    for (var dx = -1; dx <= 1; dx++) {
      for (var dy = -1; dy <= 1; dy++) {
        var c = Game.overworld.cells[(poi.pos[0] + dx) + "," + (poi.pos[1] + dy)];
        if (!c) { continue; }
        var t = c.bridgeOver || c.type;
        if (t === "wriver") { found = "river"; }
        else if (t === "wstream" && !found) { found = "stream"; }
      }
    }
    return found;
  },

  // Carve a river (3 wide, deep: bridges on the roads) or a stream (1 wide, shallow) from the top
  // edge to the bottom, winding round buildings, fields and the castle. False if a river cut
  // something off from the way in.
  _river: function (level, cells, W, H, kind) {
    var okType = function (c) { return c ? (c.open ? 1 : c.type === "road" ? 5 : 0) : 0; };
    var lump = {};
    var sx = ROT.RNG.getUniformInt(Math.round(W * 0.15), Math.round(W * 0.85));
    var ex = ROT.RNG.getUniformInt(Math.round(W * 0.15), Math.round(W * 0.85));
    var dist = {}, prev = {}, heap = new MinHeap();
    var start = sx + ",0", goal = ex + "," + (H - 1);
    if (!okType(cells[start])) { return false; }
    dist[start] = 0; heap.push(0, start);
    while (heap.size()) {
      var top = heap.pop(), key = top.value;
      if (top.priority > dist[key]) { continue; }
      if (key === goal) { break; }
      var p = key.split(",").map(Number);
      for (var i = 0; i < 8; i += 2) {
        var nk = (p[0] + ROT.DIRS[8][i][0]) + "," + (p[1] + ROT.DIRS[8][i][1]);
        var c = cells[nk];
        if (!okType(c)) { continue; }
        var ny = p[1] + ROT.DIRS[8][i][1], nx = p[0] + ROT.DIRS[8][i][0];
        if ((ny <= 0 || ny >= H - 1 || nx <= 1 || nx >= W - 2) && nk !== goal) { continue; } // not along the edges
        if (!(nk in lump)) { lump[nk] = 1 + ROT.RNG.getUniform() * 3; }
        var nd = dist[key] + okType(c) * lump[nk];
        if (!(nk in dist) || nd < dist[nk]) { dist[nk] = nd; prev[nk] = key; heap.push(nd, nk); }
      }
    }
    if (!(goal in dist)) { return false; }
    var course = [];
    for (var k = goal; k; k = prev[k]) { course.push(k.split(",").map(Number)); }
    var wet = {};
    course.forEach(function (q) {
      for (var w = kind === "river" ? -1 : 0; w <= (kind === "river" ? 1 : 0); w++) {
        var wk = (q[0] + w) + "," + q[1];
        if (okType(cells[wk])) { wet[wk] = true; }
      }
    });
    for (var wk2 in wet) {
      var q2 = wk2.split(",").map(Number), was = cells[wk2].type;
      if (kind === "stream") { if (was !== "road") { cells[wk2] = Tiles.make("tstream", q2[0], q2[1]); } } // fords where roads cross
      else { cells[wk2] = Tiles.make(was === "road" ? "bridge" : "triver", q2[0], q2[1]); }
    }
    level.water = kind;
    level.waterCells = Object.keys(wet);
    if (kind === "stream") { return true; }
    // Everything must still be reachable from the way in.
    return this._allReachable(level, cells);
  },

  // Build the castle in the rectangle (x0, y0)-(x1, y1): an outer wall with a gate in each side,
  // a cobbled courtyard, and a keep in the middle with the throne.
  _castle: function (cells, x0, y0, x1, y1) {
    var courtyard = { kind: "castle", name: "Castle courtyard", inside: [] };
    var keep = { kind: "keep", name: "Keep", inside: [] };
    var cx = Math.floor((x0 + x1) / 2), cy = Math.floor((y0 + y1) / 2);
    var kx0 = cx - 6, kx1 = cx + 6, ky0 = cy - 3, ky1 = cy + 3;
    for (var x = x0; x <= x1; x++) {
      for (var y = y0; y <= y1; y++) {
        var edge = x === x0 || x === x1 || y === y0 || y === y1;
        var inKeep = x >= kx0 && x <= kx1 && y >= ky0 && y <= ky1;
        var keepEdge = inKeep && (x === kx0 || x === kx1 || y === ky0 || y === ky1);
        var type = edge || keepEdge ? "cwall" : inKeep ? "floor" : "cobble";
        cells[x + "," + y] = Tiles.make(type, x, y);
        if (type === "cobble") { courtyard.inside.push([x, y]); }
        if (type === "floor") { keep.inside.push([x, y]); }
      }
    }
    // Gates in the outer wall, and the keep's door facing south.
    [[cx, y0], [cx, y1], [x0, cy], [x1, cy]].forEach(function (g) { cells[g[0] + "," + g[1]] = Tiles.make("cobble", g[0], g[1]); });
    cells[cx + "," + ky1] = Tiles.make("bdoor", cx, ky1);
    cells[cx + "," + (ky0 + 1)] = Tiles.make("throne", cx, ky0 + 1);
    keep.inside = keep.inside.filter(function (c) { return !(c[0] === cx && c[1] === ky0 + 1); });
    return { left: x0, right: x1, top: y0, bottom: y1, courtyard: courtyard, keep: keep, throneSpot: [cx, ky0 + 2], gate: [cx, y1] };
  },

  // One guard in the courtyard for every 4 soldiers the faction pays (fired soldiers go home).
  syncGuards: function (level) {
    var castle = level.castle;
    if (!castle) { return; }
    var f = Economy.faction(level.poi.faction);
    var want = Math.min(10, Math.ceil(f.soldiers / 4));
    while (castle.guards.length > want) {
      var g = castle.guards.pop();
      level.beings.splice(level.beings.indexOf(g), 1);
      if (level.scheduler) { level.scheduler.remove(g); }
    }
    var spots = castle.courtyard.inside.filter(function (c) { return !Game.beingAt(c[0], c[1], level); });
    while (castle.guards.length < want && spots.length) {
      var c = spots.splice(Math.floor(ROT.RNG.getUniform() * spots.length), 1)[0];
      var guard = new Villager(c[0], c[1], { name: "Guard", role: "soldier", work: castle.courtyard, home: castle.courtyard, level: level, faction: f });
      castle.guards.push(guard);
      level.beings.push(guard);
      if (level.scheduler) { level.scheduler.add(guard, true); }
    }
  },

  // A floor cell near the middle of a building that isn't furniture.
  _centerSpot: function (level, b) {
    var cx = (b.left + b.right) / 2, cy = (b.top + b.bottom) / 2;
    var best = null, bd = Infinity;
    b.inside.forEach(function (c) {
      var cell = level.cells[c[0] + "," + c[1]];
      if (cell.type !== "floor") { return; }
      var d = Math.abs(c[0] - cx) + Math.abs(c[1] - cy);
      if (d < bd) { bd = d; best = c; }
    });
    return best;
  },

  HAMLETS: ["Millbrook", "Oakhollow", "Ridgeway", "Fernside", "Stonecross", "Willowmere", "Brackenfield", "Highmoor"],

  // Hamlets and farmsteads outside the core. Returns { homes, fields, clusters }.
  _outskirts: function (cells, W, H, core, nHamlets, nFarms) {
    var self = this, R = function (a, b) { return ROT.RNG.getUniformInt(a, b); };
    var homes = [], fields = [], clusters = [{ name: "town", core: core }];
    var names = this.HAMLETS.slice();
    var centers = [[(core.left + core.right) / 2, (core.top + core.bottom) / 2]];
    var farFromCore = function (x, y, d) { return x < core.left - d || x > core.right + d || y < core.top - d || y > core.bottom + d; };
    var farFromOthers = function (x, y, d) { return centers.every(function (c) { return Math.abs(c[0] - x) + Math.abs(c[1] - y) > d; }); };
    var makeField = function (cx, cy, rad, cluster) {
      for (var t = 0; t < 40; t++) {
        var fw = R(5, 8), fh = R(3, 4), fx = cx + R(-rad, rad), fy = cy + R(-rad, rad);
        if (fx < 2 || fy < 2 || fx + fw > W - 3 || fy + fh > H - 3) { continue; }
        if (!self._clear(cells, fx - 1, fy - 1, fw + 2, fh + 2)) { continue; }
        var field = { left: fx, top: fy, right: fx + fw - 1, bottom: fy + fh - 1, inside: [], cluster: cluster };
        for (var x = fx; x < fx + fw; x++) { for (var y = fy; y < fy + fh; y++) { cells[x + "," + y] = Tiles.make("field", x, y); field.inside.push([x, y]); } }
        fields.push(field);
        return field;
      }
      return null;
    };
    var place = function (count, rad, cluster, cx, cy) {
      var made = [];
      for (var t = 0; t < 60 && made.length < count; t++) {
        var w = R(6, 8), h = R(5, 6), x0 = cx + R(-rad, rad), y0 = cy + R(-rad, rad);
        if (x0 < 3 || y0 < 3 || x0 + w > W - 4 || y0 + h > H - 4) { continue; }
        if (x0 <= core.right + 1 && x0 + w - 1 >= core.left - 1 && y0 <= core.bottom + 1 && y0 + h - 1 >= core.top - 1) { continue; } // outside the town proper
        if (!self._clear(cells, x0 - 1, y0 - 1, w + 2, h + 3)) { continue; }
        made.push(self._house(cells, x0, y0, w, h, cluster));
      }
      return made;
    };
    var spot = function (minCore, minOthers) {
      for (var t = 0; t < 300; t++) {
        var x = R(10, W - 11), y = R(7, H - 8);
        if (farFromCore(x, y, minCore) && farFromOthers(x, y, minOthers)) { return [x, y]; }
      }
      return null;
    };
    for (var i = 0; i < nHamlets; i++) {
      var c = spot(8, 30);
      if (!c) { continue; }
      var name = names.splice(R(0, names.length - 1), 1)[0];
      var houses = place(R(2, 4), 7, name, c[0], c[1]);
      if (!houses.length) { continue; }
      centers.push(c);
      makeField(c[0], c[1], 9, name);
      makeField(c[0], c[1], 11, name);
      houses.forEach(function (hh) { homes.push(hh); });
      clusters.push({ name: name, center: c });
    }
    for (var j = 0; j < nFarms; j++) {
      var fc = spot(14, 22);
      if (!fc) { continue; }
      var farm = place(1, 2, "farm " + (j + 1), fc[0], fc[1]);
      if (!farm.length) { continue; }
      centers.push(fc);
      makeField(fc[0], fc[1], 7, "farm " + (j + 1));
      homes.push(farm[0]);
      clusters.push({ name: "farm " + (j + 1), center: fc });
    }
    // Roads: from each front door to the nearest road there is (so hamlet roads join up).
    homes.forEach(function (hh) { self._roadFrom(cells, W, H, hh.front); });
    return { homes: homes, fields: fields, clusters: clusters };
  },

  // A small house: walls round the edge of (x0, y0, w, h), floor inside, the door mid-way along the bottom.
  _house: function (cells, x0, y0, w, h, cluster) {
    var b = { left: x0 + 1, right: x0 + w - 2, top: y0 + 1, bottom: y0 + h - 2, inside: [], doors: [], kind: "home", cluster: cluster };
    for (var x = x0; x < x0 + w; x++) {
      for (var y = y0; y < y0 + h; y++) {
        var edge = x === x0 || y === y0 || x === x0 + w - 1 || y === y0 + h - 1;
        cells[x + "," + y] = Tiles.make(edge ? "bwall" : "floor", x, y);
        if (!edge) { b.inside.push([x, y]); }
      }
    }
    var dx = x0 + Math.floor(w / 2), dy = y0 + h - 1;
    cells[dx + "," + dy] = Tiles.make("bdoor", dx, dy);
    b.doors.push([dx, dy]);
    b.front = [dx, dy + 1];
    b.area = b.inside.length;
    return b;
  },

  _roadFrom: function (cells, W, H, from) {
    var best = null, bd = Infinity;
    for (var k in cells) {
      if (cells[k].type !== "road") { continue; }
      var p = k.split(",");
      var d = Math.abs(p[0] - from[0]) + Math.abs(p[1] - from[1]);
      if (d < bd) { bd = d; best = [+p[0], +p[1]]; }
    }
    if (!best) { return; }
    var path = [];
    new ROT.Path.AStar(best[0], best[1], function (x, y) {
      var c = cells[x + "," + y];
      return !!c && c.type !== "bwall" && c.type !== "floor" && c.type !== "bdoor" && c.type !== "field" && !c.indoor;
    }, { topology: 4 }).compute(from[0], from[1], function (x, y) { path.push([x, y]); });
    path.forEach(function (p) { if (cells[p[0] + "," + p[1]].type !== "road") { cells[p[0] + "," + p[1]] = Tiles.make("road", p[0], p[1]); } });
  },

  // Is the rectangle all grass or trees (nothing built)?
  _clear: function (cells, x0, y0, w, h) {
    for (var x = x0; x < x0 + w; x++) {
      for (var y = y0; y < y0 + h; y++) {
        var c = cells[x + "," + y];
        if (!c || !c.open) { return false; }
      }
    }
    return true;
  }
};
