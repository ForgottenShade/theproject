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
//   - A capital is twice the area of a town, with a castle in the middle (src/game/Castle.js): moat,
//     towers, an outer bailey where the soldiers drill (one guard shown for every 4 soldiers), an inner
//     ward and a keep where the faction's leader sits on the throne.
// Upper floors, windows and lamplight: src/game/Floors.js.
var Town = {
  SIZE: [320, 320], // square; a capital is twice the area (sqrt 2 times as wide and as tall: 453 x 453)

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
    erg:        { ground: "sand", cover: "dune", fill: 0.35 },
    jhill:      { ground: "jgrass", cover: "jtree", fill: 0.42, cover2: "boulder", fill2: 0.05, field: "terrace" },
    shill:      { ground: "drygrass", cover: "boulder", fill: 0.07, cover2: "acacia", fill2: 0.04 },
    fhill:      { ground: "grass", cover: "tree", fill: 0.45, cover2: "boulder", fill2: 0.05 },
    thill:      { ground: "snow", cover: "pine", fill: 0.42, cover2: "boulder", fill2: 0.05 },
    uhill:      { ground: "snow", cover: "boulder", fill: 0.08, cover2: "shrub", fill2: 0.06, field: "frost" }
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
    City.setBiome(poi.biome); // gardens planted for the land (src/game/City.js)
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
    var castle = null, city = null, cityWork = [];
    if (poi.capital) {
      // A capital is a planned city round its castle (src/game/City.js): a central square, avenues,
      // streets and alleys, and districts for trade, homes, production, the garrison and the temples.
      var ccw = Math.round(W * 0.72), cch = Math.round(H * 0.76);
      var cox = Math.floor((W - ccw) / 2), coy = Math.floor((H - cch) / 2);
      var core = { left: cox, top: coy, right: cox + ccw - 1, bottom: coy + cch - 1 };
      city = City.build(cells, W, H, core, land);
      if (!city) { return null; }
      var parts = City.assign(city, goods);
      if (!parts) { return null; }
      var cr = city.castleRect;
      // The castle (src/game/Castle.js): a moat, curtain walls with towers, an outer bailey with its
      // own buildings, an inner ward and a keep with upper floors.
      castle = Castle.build(cells, cr[0], cr[1], cr[2], cr[3], { kind: "castle" });
      if (!castle) { return null; }
      var buildings = city.buildings, tavern = parts.tavern, smith = parts.smith, store = parts.store, businesses = parts.businesses;
      var stables = parts.stables, homes = parts.homes;
      cityWork = parts.work;
      buildings.forEach(function (b) {
        b.doors.forEach(function (d) { cells[d[0] + "," + d[1]] = Tiles.make("bdoor", d[0], d[1]); });
      });
      stables.kind = "stables"; stables.name = "Stables";
      tavern.kind = "tavern"; tavern.name = "The Prickly Pineapple";
      smith.kind = "blacksmith"; smith.name = "Forge";
      store.kind = "general"; store.name = "General Store";
      // The steward's office (src/systems/Estate.js): property in the city, and trade.
      var steward = parts.steward;
      steward.kind = "steward"; steward.name = "Steward's Office";
      // The plots for sale, with their houses (walled off from the rest; nobody lives there yet).
      city.plots.forEach(function (p) { buildings.push(p.house); });
    } else {
      var cw = Math.round(W * 0.55), ch = Math.round(H * 0.68);
      var ox = Math.floor((W - cw) / 2), oy = Math.floor((H - ch) / 2);
      var core = { left: ox, top: oy, right: ox + cw - 1, bottom: oy + ch - 1 };
      var digger = new ROT.Map.Digger(cw - 2, ch - 2, { roomWidth: [8, 15], roomHeight: [5, 9], corridorLength: [4, 16], dugPercentage: 0.24 });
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
      // Doors go in after all the walls.
      buildings.forEach(function (b) {
        b.doors.forEach(function (d) { cells[d[0] + "," + d[1]] = Tiles.make("bdoor", d[0], d[1]); });
      });

      buildings.sort(function (a, b) { return b.area - a.area; });
      var tavern = buildings[0], smith = buildings[1], store = buildings[2];
      if (buildings.length < 5 + goods.length) { return null; }
      var businesses = goods.map(function (g, i) {
        var b = buildings[3 + i];
        var def = Town.BUSINESS[g];
        b.kind = def.kind; b.name = def.name; b.good = g;
        return b;
      });
      // The stables (horses, donkeys, carts: src/systems/Vehicles.js): the next biggest building.
      var stables = buildings[3 + goods.length];
      stables.kind = "stables"; stables.name = "Stables";
      var homes = buildings.slice(4 + goods.length, 4 + goods.length + 12);
      tavern.kind = "tavern"; tavern.name = "The Prickly Pineapple";
      smith.kind = "blacksmith"; smith.name = "Forge";
      store.kind = "general"; store.name = "General Store";
      homes.forEach(function (h) { h.kind = "home"; h.cluster = "town"; });
    }

    var level = {
      name: "town", townName: name, width: W, height: H, cells: cells, chests: {}, fog: false, outdoor: true,
      minutesPerTurn: 1, exitOnEdge: true, beings: [], buildings: buildings, shops: {}, fields: [],
      poi: poi, castle: castle, businesses: businesses, city: city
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
    // The hiring board on the tavern wall (bottom-left corner inside).
    var nb = tavern.inside.filter(function (c) {
      return (c[0] === tavern.left || c[0] === tavern.right || c[1] === tavern.bottom) && !isDoorSide(tavern, c) && cells[c[0] + "," + c[1]].type === "floor";
    })[0];
    if (!nb) { return null; }
    furnish(tavern, "noticeboard", nb); tavern.board = nb;
    // Stables: stalls along the top wall, hay in a corner, the stablemaster's desk in the middle.
    for (var sx2 = stables.left; sx2 <= stables.right; sx2 += 2) {
      if (!isDoorSide(stables, [sx2, stables.top])) { furnish(stables, "stall", [sx2, stables.top]); }
    }
    var hy = [stables.right, stables.bottom];
    if (!isDoorSide(stables, hy)) { furnish(stables, "hay", hy); }
    var ac = [smith.left + 1, smith.top + 1];
    if (!isDoorSide(smith, ac)) { furnish(smith, "anvil", ac); }
    // Businesses: a row of their equipment (grain bins, stone blocks, furnaces, looms) along the top wall.
    businesses.forEach(function (b) {
      for (var fx2 = b.left + 1; fx2 < b.right; fx2 += 2) {
        var fc = [fx2, b.top];
        if (!isDoorSide(b, fc)) { furnish(b, Town.BUSINESS[b.good].tile, fc); }
      }
    });

    var desk = Town._centerSpot({ cells: cells }, stables);
    if (!desk) { return null; }
    furnish(stables, "stabledesk", desk);
    level.stables = { building: stables, desk: desk };
    var counters = city ? [tavern, smith, store, steward] : [tavern, smith, store];
    counters.forEach(function (b) {
      level.shops[b.kind] = Shops.create(b.kind, b.name, null); // the keeper is picked from the townsfolk below
      if ((b.kind === "general" || b.kind === "steward") && poi.stock) { Shops.withMarket(level.shops[b.kind], Economy.townMarket(poi)); }
    });
    if (city) {
      // The steward's desk across the middle of the office, the steward behind it.
      var sd = Town._centerSpot({ cells: cells }, steward);
      if (!sd) { return null; }
      steward.desk = [sd[0], sd[1] + (sd[1] + 1 <= steward.bottom ? 1 : -1)];
      if (!isDoorSide(steward, steward.desk)) { furnish(steward, "stewarddesk", steward.desk); }
      level.plots = city.plots;
      level.plots.forEach(function (p, i) { p.index = i; p.town = poi; });
    }

    // 4. Fields on open grass just round the town.
    var nFields = 2 * ((goods.indexOf("grain") >= 0 ? 5 : 2) + (land.fields || 0) + (poi.farmland > 4 && biome !== "farmland" ? 2 : 0));
    for (var f = 0; f < 300 && level.fields.length < nFields; f++) {
      var fw = ROT.RNG.getUniformInt(7, 13), fh = ROT.RNG.getUniformInt(3, 6);
      var fx = ROT.RNG.getUniformInt(Math.max(2, core.left - 28), Math.min(W - fw - 3, core.right + 8)),
        fy = ROT.RNG.getUniformInt(Math.max(2, core.top - 16), Math.min(H - fh - 3, core.bottom + 6));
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
    // Gardens, groves, wells, statues and little fountains in the open ground beside the streets.
    if (!city) { level.greens = this._townGreen(cells, core); }

    // 5. Hamlets (a few houses round a field or two) and lone farmsteads further out, each joined
    //    to the town by a road. Their people farm the fields next door.
    var out = this._outskirts(cells, W, H, core, poi.capital ? 7 : 5, poi.capital ? 5 : 4);
    if (out.homes.length < 3 || !out.fields.length) { return null; } // too cramped for the outskirts: try again
    out.fields.forEach(function (fl) { level.fields.push(fl); });
    out.homes.forEach(function (h) { homes.push(h); buildings.push(h); });
    level.clusters = out.clusters;

    // Townsfolk: a family in every home (src/systems/Social.js), working at a shop or in a field.
    // Three grown-ups from different families keep the tavern, the forge and the store.
    var jobs = level.fields.concat(counters).concat(businesses).concat(businesses).concat(cityWork);
    var people = Social.populate(level, homes, jobs);
    var keepers = [];
    counters.forEach(function (b) {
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
    if (keepers.length < counters.length) { return null; }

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
    // A port: a quay and piers with berths on the sea or a lake, or a jetty on the river, and a shipyard.
    if (poi.port && !this._harbour(level, cells, W, H, poi) && attempt < 25) { return null; }
    // Where your caravan waits in town: outside the stables door.
    level.stables.yard = this._outside(cells, stables);
    level.biome = biome;
    level.shore = poi.shore || null;
    // Fields look like the land's (terraces, rice paddies, irrigated plots...).
    var look = land.field && this.FIELD_LOOKS[land.field];
    if (look) {
      level.fields.forEach(function (f) { f.inside.forEach(function (c) { var fc = cells[c[0] + "," + c[1]]; fc.ch = look[0]; fc.fg = look[1]; fc.bg = look[2]; }); });
    }

    // 7. Upstairs and windows (src/game/Floors.js): some houses have a floor above (bedrooms), the
    //    tavern has rooms upstairs with beds to rent, the store a storeroom; the castle's towers, walls
    //    and keep have their own. Windows in every building; lamplight falls out of them at night.
    this._upstairs(level, cells, tavern, store, city ? homes.concat(city.buildings.filter(function (b) { return b.kind === "house"; })) : homes, poi);
    Floors.windows(level, level.buildings);
    if (castle) { Castle.floors(level, castle); }
    Floors.build(level);

    level.freeCellsAll = Object.keys(cells).filter(function (k) { return cells[k].passable; });
    return level;
  },

  // Which buildings get an upper floor, and where their stairs go (an inside corner away from the door).
  UPSTAIRS: 0.35, // the share of homes with an upper floor
  CITY_HOMES: 36, // families in a capital's houses (the other houses are lived in by people you don't meet)
  _upstairs: function (level, cells, tavern, store, homes, poi) {
    var pick = function (b) {
      var corners = [[b.right, b.top], [b.left, b.top], [b.right, b.bottom], [b.left, b.bottom], [b.right - 1, b.top], [b.left + 1, b.top]];
      return corners.filter(function (c) {
        var cell = cells[c[0] + "," + c[1]];
        return cell && cell.type === "floor" && !b.doors.some(function (d) { return Math.abs(d[0] - c[0]) <= 1 && Math.abs(d[1] - c[1]) <= 1; });
      })[0] || (function () { // corners full of furniture: any clear floor square away from the doors
        for (var y = b.top; y <= b.bottom; y++) { for (var x = b.right; x >= b.left; x--) {
          var cell = cells[x + "," + y];
          if (cell && cell.type === "floor" && !b.doors.some(function (d) { return Math.abs(d[0] - x) <= 1 && Math.abs(d[1] - y) <= 1; })) { return [x, y]; }
        } }
        return null;
      })();
    };
    var add = function (b, o) {
      if (b.right - b.left < 3 || b.bottom - b.top < 2) { return false; }
      var s = pick(b);
      if (!s) { return false; }
      b.upstairs = s;
      Floors.plan(level, Object.assign({ kind: "room", rect: [b.left - 1, b.top - 1, b.right + 1, b.bottom + 1], stairs: s, floors: 1, name: b.name || "House" }, o));
      return true;
    };
    add(tavern, { beds: 4, rentable: true, split: true, name: "Rooms above " + tavern.name });
    if (ROT.RNG.getUniform() < 0.5) { add(store, { shelves: 5, name: "Storeroom" }); }
    var share = this.UPSTAIRS * (poi.capital ? 1.3 : 1), n = 0;
    homes.forEach(function (h) { if (ROT.RNG.getUniform() < share && add(h, { beds: 2 + Math.floor(ROT.RNG.getUniform() * 2), split: h.right - h.left > 10 })) { n++; } });
    if (!n && homes.length) { homes.some(function (h) { return add(h, { beds: 2 }); }); } // at least one house in every town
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

  _townGreen: function (cells, core) {
    var kinds = ["garden", "grove", "well", "statue", "patio", "fountain", "garden", "grove", "garden", "well"], n = 0;
    var put = function (x, y, t) { cells[x + "," + y] = Tiles.make(t, x, y); };
    for (var t = 0; t < 600 && n < kinds.length; t++) {
      var w = ROT.RNG.getUniformInt(3, 7), h = ROT.RNG.getUniformInt(3, 4);
      var x0 = ROT.RNG.getUniformInt(core.left, core.right - w), y0 = ROT.RNG.getUniformInt(core.top, core.bottom - h);
      var ok = true, road = false;
      for (var x = x0 - 1; x <= x0 + w && ok; x++) {
        for (var y = y0 - 1; y <= y0 + h && ok; y++) {
          var c = cells[x + "," + y], rim = x < x0 || y < y0 || x >= x0 + w || y >= y0 + h;
          if (!c) { ok = false; } else if (!rim && !c.open) { ok = false; } else if (rim && c.type === "road") { road = true; } else if (rim && !c.open && !c.passable) { ok = false; }
        }
      }
      if (!ok || !road) { continue; }
      City.feature(cells, x0, y0, x0 + w - 1, y0 + h - 1, kinds[n], put);
      n++;
    }
    return n;
  },

  _street: function (c) { return c.type === "road" || c.type === "avenue" || c.type === "alley"; },

  // A free outdoor square just outside one of a building's doors.
  _outside: function (cells, b) {
    for (var i = 0; i < b.doors.length; i++) {
      for (var d = 0; d < 8; d++) {
        var x = b.doors[i][0] + ROT.DIRS[8][d][0], y = b.doors[i][1] + ROT.DIRS[8][d][1], c = cells[x + "," + y];
        if (c && c.passable && !c.indoor && c.type !== "bdoor") { return [x, y]; }
      }
    }
    return b.doors[0];
  },

  // A port (poi.port: "sea", "lake" or "river"). Along the waterline nearest the middle of town: a
  // stone quay; on the sea or a lake, wooden piers out into the deep water with berths beside them
  // (on a river, the berths are right along the quay). Behind it, a shipyard with a slipway. The quay
  // joins the town's roads. False if there's no room or it cuts something off.
  _harbour: function (level, cells, W, H, poi) {
    var river = poi.port.kind === "river", self = this;
    var wet = function (c) { return !!c && (river ? c.type === "triver" : c.type === "deepwater"); };
    var D4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    if (river ? level.water !== "river" : !level.shoreCells) { return false; }
    var cx = W / 2, cy = H / 2, line = [], onLine = {};
    for (var k in cells) {
      var c = cells[k];
      if (!c.open && c.type !== "road") { continue; }
      var p = k.split(",").map(Number);
      if (p[0] < 4 || p[1] < 4 || p[0] > W - 5 || p[1] > H - 5) { continue; }
      if (D4.some(function (d) { return wet(cells[(p[0] + d[0]) + "," + (p[1] + d[1])]); })) { line.push(p); onLine[k] = true; }
    }
    if (line.length < 10) { return false; }
    line.sort(function (a, b) { return (Math.abs(a[0] - cx) + 2 * Math.abs(a[1] - cy)) - (Math.abs(b[0] - cx) + 2 * Math.abs(b[1] - cy)); });
    // The quay: up to 18 squares of waterline, grown from the spot nearest the middle.
    var quay = [line[0]], seen = {};
    seen[line[0].join(",")] = true;
    for (var i = 0; i < quay.length && quay.length < 18; i++) {
      for (var d8 = 0; d8 < 8 && quay.length < 18; d8++) {
        var n = [quay[i][0] + ROT.DIRS[8][d8][0], quay[i][1] + ROT.DIRS[8][d8][1]], nk = n.join(",");
        if (onLine[nk] && !seen[nk]) { seen[nk] = true; quay.push(n); }
      }
    }
    if (quay.length < 8) { return false; }
    quay.forEach(function (q) { cells[q.join(",")] = Tiles.make("quay", q[0], q[1]); });
    // Berths: piers out into the sea or a lake; on a river, the water beside the quay.
    var berths = [], used = {}, piers = [];
    var addBerth = function (b) { var bk = b.join(","); if (!used[bk] && wet(cells[bk])) { used[bk] = true; berths.push(b); } };
    if (river) {
      quay.forEach(function (q, qi) { if (qi % 3 === 0) { D4.forEach(function (d) { addBerth([q[0] + d[0], q[1] + d[1]]); }); } });
    } else {
      var last = null;
      quay.forEach(function (q) {
        if (piers.length >= 3 || (last && Math.abs(last[0] - q[0]) + Math.abs(last[1] - q[1]) < 5)) { return; }
        var dir = D4.filter(function (d) { return wet(cells[(q[0] + d[0]) + "," + (q[1] + d[1])]); })[0];
        if (!dir) { return; }
        var len = 0, tip = null;
        for (var j = 1; j <= 5; j++) {
          var a = [q[0] + dir[0] * j, q[1] + dir[1] * j], b2 = [q[0] + dir[0] * (j + 1), q[1] + dir[1] * (j + 1)];
          if (!wet(cells[a.join(",")]) || !wet(cells[b2.join(",")])) { break; }
          cells[a.join(",")] = Tiles.make("pier", a[0], a[1]);
          tip = a; len = j;
        }
        if (len < 2) { return; }
        last = q;
        piers.push({ from: q, tip: tip, dir: dir });
        addBerth([tip[0] + dir[1], tip[1] + dir[0]]);
        addBerth([tip[0] - dir[1], tip[1] - dir[0]]);
        addBerth([tip[0] + dir[0], tip[1] + dir[1]]);
      });
      if (!piers.length) { return false; }
    }
    berths = berths.filter(function (b) { return wet(cells[b.join(",")]); }); // (a later pier may run over an earlier berth)
    if (!berths.length) { return false; }
    // The quay joins the town's roads.
    var mid = quay[Math.floor(quay.length / 2)];
    if (!this._link(cells, W, H, mid, seen)) { return false; }
    // The shipyard: a building behind the quay, as near the middle of it as there's room.
    var best = null, bd = Infinity;
    for (var dx = -18; dx <= 18; dx++) {
      for (var dy = -12; dy <= 12; dy++) {
        var x0 = mid[0] + dx, y0 = mid[1] + dy, w = 9, h = 6;
        if (x0 < 3 || y0 < 3 || x0 + w > W - 4 || y0 + h > H - 4) { continue; }
        var dist = Math.abs(dx) + Math.abs(dy);
        if (dist >= bd || !this._clear(cells, x0 - 1, y0 - 1, w + 2, h + 3)) { continue; }
        best = [x0, y0]; bd = dist;
      }
    }
    if (!best) { return false; }
    var yard = this._house(cells, best[0], best[1], 9, 6, "town");
    yard.kind = "shipyard"; yard.name = "Shipyard";
    var dk = this._centerSpot({ cells: cells }, yard);
    cells[dk.join(",")] = Tiles.make("yarddesk", dk[0], dk[1]);
    // Timber stacked along the back wall inside.
    for (var tx = yard.left; tx <= yard.right; tx += 2) { if (!(tx === dk[0] && yard.top === dk[1])) { cells[tx + "," + yard.top] = Tiles.make("timber", tx, yard.top); } }
    this._link(cells, W, H, yard.front, {});
    // A slipway (a hull on the stocks) on the quay nearest the yard.
    quay.slice().sort(function (a, b) { return (Math.abs(a[0] - yard.front[0]) + Math.abs(a[1] - yard.front[1])) - (Math.abs(b[0] - yard.front[0]) + Math.abs(b[1] - yard.front[1])); })
      .slice(0, 3).forEach(function (q) { if (cells[q.join(",")].type === "quay") { cells[q.join(",")] = Tiles.make("slipway", q[0], q[1]); } });
    level.buildings.push(yard);
    level.harbour = { quay: quay, berths: berths, piers: piers, yard: yard, desk: dk, kind: poi.port.kind };
    return this._allReachable(level, cells);
  },

  // A road from `from` to the nearest road square not in `skip` (around buildings, fields and water).
  _link: function (cells, W, H, from, skip) {
    var best = null, bd = Infinity;
    for (var k in cells) {
      var t = cells[k].type;
      if ((t !== "road" && t !== "bridge") || skip[k]) { continue; }
      var p = k.split(",");
      var d = Math.abs(p[0] - from[0]) + Math.abs(p[1] - from[1]);
      if (d < bd) { bd = d; best = [+p[0], +p[1]]; }
    }
    if (!best) { return false; }
    var path = [];
    new ROT.Path.AStar(best[0], best[1], function (x, y) {
      var c = cells[x + "," + y];
      return !!c && (c.passable || c.type === "road") && c.type !== "bdoor" && c.type !== "field" && !c.indoor && c.type !== "tstream" && c.type !== "pier";
    }, { topology: 4 }).compute(from[0], from[1], function (x, y) { path.push([x, y]); });
    if (!path.length) { return false; }
    path.forEach(function (p) { var c = cells[p[0] + "," + p[1]]; if (c.open) { cells[p[0] + "," + p[1]] = Tiles.make("road", p[0], p[1]); } });
    return true;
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
    var okType = function (c) { return c ? (c.open ? 1 : Town._street(c) ? 5 : 0) : 0; };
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
      if (kind === "stream") { if (!Town._street({ type: was })) { cells[wk2] = Tiles.make("tstream", q2[0], q2[1]); } } // fords where roads cross
      else { cells[wk2] = Tiles.make(Town._street({ type: was }) ? "bridge" : "triver", q2[0], q2[1]); }
    }
    level.water = kind;
    level.waterCells = Object.keys(wet);
    if (kind === "stream") { return true; }
    // Everything must still be reachable from the way in.
    return this._allReachable(level, cells);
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
    // In the castle courtyard, and (in a capital) on the garrison's drill yards.
    var areas = [castle.courtyard].concat(level.city && level.city.drillYards || []);
    var spotsOf = areas.map(function (a) { return a.inside.filter(function (c) { return !Game.beingAt(c[0], c[1], level); }); });
    while (castle.guards.length < want && spotsOf.some(function (l) { return l.length; })) {
      var ai = castle.guards.length % areas.length;
      if (!spotsOf[ai].length) { ai = 0; }
      if (!spotsOf[ai].length) { break; }
      var spots = spotsOf[ai], area = areas[ai];
      var c = spots.splice(Math.floor(ROT.RNG.getUniform() * spots.length), 1)[0];
      var guard = new Villager(c[0], c[1], { name: "Guard", role: "soldier", work: area, home: area, level: level, faction: f });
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
      var c = spot(14, 50);
      if (!c) { continue; }
      var name = names.splice(R(0, names.length - 1), 1)[0];
      var houses = place(R(2, 5), 9, name, c[0], c[1]);
      if (!houses.length) { continue; }
      centers.push(c);
      makeField(c[0], c[1], 12, name);
      makeField(c[0], c[1], 15, name);
      houses.forEach(function (hh) { homes.push(hh); });
      clusters.push({ name: name, center: c });
    }
    for (var j = 0; j < nFarms; j++) {
      var fc = spot(24, 36);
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
