// A town level.
//   1. The background is grown with ROT.Map.Cellular: open grass with clumps of trees.
//   2. Streets (Town._townStreets): a main street winding across the town, a cross street meeting it
//      at a square with a well, and a few side lanes. The inn, forge, store and workshops stand round
//      the square; houses line the streets, doors on the street, set back a step or two more or less.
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
    // Where the world map's roads leave this square (Town.roadExits): the main roads run from those
    // points on the map's edge (where the next square's road comes in) into the middle of the place.
    var exits = this.roadExits(poi, W, H);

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

    // 2. Streets and buildings. The town proper is a cluster in the middle of the map (the core); hamlets and lone farms are
    //    scattered round it further out (step 5).
    var castle = null, city = null, cityWork = [];
    if (poi.capital) {
      // A capital is a planned city round its castle (src/game/City.js): a central square, avenues,
      // streets and alleys, and districts for trade, homes, production, the garrison and the temples.
      var ccw = Math.round(W * 0.72), cch = Math.round(H * 0.76);
      var cox = Math.floor((W - ccw) / 2), coy = Math.floor((H - cch) / 2);
      var core = { left: cox, top: coy, right: cox + ccw - 1, bottom: coy + cch - 1 };
      city = City.build(cells, W, H, core, land, exits);
      if (!city) { return null; }
      var parts = City.assign(city, goods);
      if (!parts) { return null; }
      // The castle (src/game/Castle.js): a moat, curtain walls with towers, an outer bailey with its
      // own buildings, an inner ward and a keep with upper floors.
      castle = city.castle; // built first, so the streets fit round it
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
      // The city wall's gatehouses (City.build): a guardroom either side of each gate.
      city.gateTowers.forEach(function (b) { buildings.push(b); });
      // The main roads: out of each gate to where the world map's road leaves the square.
      for (var gi = 0; gi < exits.length; gi++) {
        var gate = City.gateFor(city, exits[gi]);
        if (!gate || !this._carve(cells, W, H, exits[gi].at, gate.out, 2)) { return null; }
      }
    } else if (poi.small) {
      // A hamlet or a crossroads inn (src/game/Overworld.js): a few houses along a lane round an
      // inn, its stables, and sometimes a workshop for the good it makes with a store that sells it.
      var small = this._small(cells, W, H, poi, goods, exits);
      if (!small) { return null; }
      var core = small.core, buildings = small.buildings, tavern = small.tavern, smith = null, store = small.store;
      var businesses = small.businesses, stables = small.stables, homes = small.homes;
    } else {
      var cw = Math.round(W * 0.55), ch = Math.round(H * 0.68);
      var ox = Math.floor((W - cw) / 2), oy = Math.floor((H - ch) / 2);
      var core = { left: ox, top: oy, right: ox + cw - 1, bottom: oy + ch - 1 };
      // Streets (Town._townStreets): the main roads from the map's edges (where the world map's roads
      // come in) to a square with a well, streets of the town's own where no road comes in, and side lanes. The big buildings (inn, forge, store, stables, workshops) go round the
      // square; houses line the streets with their doors on them, set back a little more or less.
      var streets = this._townStreets(cells, W, H, core, exits);
      if (!streets) { return null; }
      var inCore = function (x0, y0, x1, y1) { return x0 >= core.left && y0 >= core.top && x1 <= core.right && y1 <= core.bottom; };
      var buildings = [];
      for (var bi = 0; bi < 4 + goods.length; bi++) {
        var big = this._nearest(cells, W, H, streets.list, streets.square, ROT.RNG.getUniformInt(12, 16), ROT.RNG.getUniformInt(8, 10), inCore, "town", 1);
        if (!big) { return null; }
        buildings.push(big);
      }
      var self = this, house = function () {
        return { w: ROT.RNG.getUniformInt(7, 11), d: ROT.RNG.getUniformInt(6, 7), back: ROT.RNG.getItem([0, 1, 1, 1, 2, 2, 3]), gap: ROT.RNG.getUniformInt(0, 2) };
      };
      streets.list.forEach(function (st) {
        [1, -1].forEach(function (side) { self._lineStreet(cells, W, H, st, side, house, inCore, "town", buildings); });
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
    // The city gates (capitals): a cell in the gate passage, a spot just inside, and the gate's name.
    if (city) { level.gates = city.gates.map(function (g) { return { x: g.at[0], y: g.at[1], inside: g.inside.slice(), name: g.name, angle: g.angle, towers: g.towers }; }); }
    level.exits = exits;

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
    var ac = smith && [smith.left + 1, smith.top + 1];
    if (smith && !isDoorSide(smith, ac)) { furnish(smith, "anvil", ac); }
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
    var counters = city ? [tavern, smith, store, steward] : poi.small ? [tavern].concat(store ? [store] : []) : [tavern, smith, store];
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
    if (poi.small) { nFields = Math.ceil(nFields / 3); }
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

    // Where you arrive from the world map: the main road coming in from the west, or else the first one.
    var arrive = exits.filter(function (e) { return e.d[0] === -1 && e.d[1] === 0; })[0] || exits[0];
    level.start = arrive.at.slice();
    if (!cells[level.start.join(",")].passable) { return null; }
    // Gardens, groves, wells, statues and little fountains in the open ground beside the streets.
    if (!city) { level.greens = this._townGreen(cells, core); }

    // 5. Hamlets (a few houses round a field or two) and lone farmsteads further out, each joined
    //    to the town by a road. Their people farm the fields next door.
    var out = poi.small ? this._outskirts(cells, W, H, core, 0, ROT.RNG.getUniformInt(0, 2)) : this._outskirts(cells, W, H, core, poi.capital ? 7 : 5, poi.capital ? 5 : 4);
    if (!poi.small && (out.homes.length < 3 || !out.fields.length)) { return null; } // too cramped for the outskirts: try again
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
    if (poi.small) {
      level.small = poi.small;
      level.shopNames = "Here: " + tavern.name + " (beds, food)" + (store ? ", the village store (it trades " + Economy.goodsText(poi) + ")" : "") + " and the stables";
    }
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
    // Furniture, locks and chests in the houses; the watch and the crowd in the streets; a capital's fence
    // (src/game/Homes.js, src/systems/Watch.js, src/game/Jail.js).
    Homes.furnish(level);
    Watch.setup(level);
    Jail.placeDen(level);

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
    if (store && ROT.RNG.getUniform() < 0.5) { add(store, { shelves: 5, name: "Storeroom" }); }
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

  // ---- Streets (ordinary towns, hamlets, crossroads and the hamlets round a town) ----
  // A street runs along an axis ("h": west to east, "v": north to south) from `from` to `to`, drifting
  // sideways in gentle bends (simplex noise: up to `amp` squares either way, a bend every `wave` or so)
  // so it never reads as a grid line. opts: base (the row or column it runs along), width, ends
  // ("fixed": back on `base` at both ends; "start": straight out of the street it leaves), anchor (a
  // spot along it that stays on `base`), join (stop on meeting another road), bounds, min (shortest
  // allowed; a shorter street is taken up again). It only crosses open ground and roads.
  // Returns { axis, lo, hi, p0, p1, cells, was, joined }: lo[p]..hi[p] is its sideways extent at p.
  _lay: function (cells, W, H, axis, from, to, opts) {
    var noise = new ROT.Noise.Simplex(), seed = ROT.RNG.getUniform() * 1000;
    var amp = opts.amp || 0, wave = opts.wave || 20, width = opts.width || 1, dir = to >= from ? 1 : -1, span = Math.abs(to - from) || 1;
    var bd = opts.bounds || { left: 1, top: 1, right: W - 2, bottom: H - 2 };
    var zero = opts.anchor !== undefined ? noise.get(opts.anchor / wave, seed) : 0;
    var key = function (p, l) { return axis === "h" ? p + "," + l : l + "," + p; };
    var st = { axis: axis, lo: {}, hi: {}, p0: from, p1: from, cells: [], was: {}, joined: false }, prev = null, last = null;
    for (var p = from; dir > 0 ? p <= to : p >= to; p += dir) {
      var t = Math.abs(p - from) / span;
      var env = opts.ends === "fixed" ? Math.sin(Math.PI * t) : opts.ends === "start" ? Math.min(1, Math.abs(p - from) / 8) : 1;
      var lat = opts.base + Math.round(amp * env * (noise.get(p / wave, seed) - zero));
      var a = prev === null ? lat : Math.min(prev, lat), b = (prev === null ? lat : Math.max(prev, lat)) + width - 1;
      var inB = axis === "h" ? p >= bd.left && p <= bd.right && a >= bd.top && b <= bd.bottom : p >= bd.top && p <= bd.bottom && a >= bd.left && b <= bd.right;
      if (!inB) { break; }
      var meet = false, blocked = false;
      for (var l = a; l <= b; l++) {
        var c = cells[key(p, l)];
        if (!c) { blocked = true; } else if (c.type === "road") { if (!(key(p, l) in st.was)) { meet = true; } } else if (!c.open) { blocked = true; }
      }
      if (blocked) { break; }
      for (l = a; l <= b; l++) {
        var k = key(p, l);
        if (!(k in st.was)) { st.was[k] = cells[k]; st.cells.push(k); }
        if (cells[k].type !== "road") { cells[k] = Tiles.make("road", axis === "h" ? p : l, axis === "h" ? l : p); }
      }
      st.lo[p] = a; st.hi[p] = b; last = p; prev = lat;
      if (meet && opts.join && Math.abs(p - from) > 1) { st.joined = true; break; }
    }
    if (last === null || Math.abs(last - from) + 1 < (opts.min || 1)) { this._unlay(cells, st); return null; }
    st.p0 = Math.min(from, last); st.p1 = Math.max(from, last);
    return st;
  },
  _unlay: function (cells, st) { st.cells.forEach(function (k) { cells[k] = st.was[k]; }); },

  // A spot for a building beside street `st` on `side` (+1: south of an "h" street, east of a "v"
  // one), its front `w` long from p0 along the street, `d` deep, with `back` squares of yard between
  // the street and its front wall and `gap` squares kept free at either end. `ok(x0, y0, x1, y1)`
  // vets the outer rectangle. Returns the spot or null if anything is in the way.
  _frontSpot: function (cells, W, H, st, side, p0, w, d, back, gap, ok) {
    var p1 = p0 + w - 1, e = null, p, l;
    for (p = p0 - 1; p <= p1 + 1; p++) {
      if (!(p in st.lo)) { if (p >= p0 && p <= p1) { return null; } continue; }
      var v = side > 0 ? st.hi[p] : st.lo[p];
      e = e === null ? v : side > 0 ? Math.max(e, v) : Math.min(e, v);
    }
    var l0 = side > 0 ? e + 1 + back : e - back - d, l1 = l0 + d - 1;
    var h = st.axis === "h";
    var x0 = h ? p0 : l0, y0 = h ? l0 : p0, x1 = h ? p1 : l1, y1 = h ? l1 : p1;
    if (x0 < 3 || y0 < 3 || x1 > W - 4 || y1 > H - 4 || (ok && !ok(x0, y0, x1, y1))) { return null; }
    var at = function (pp, ll) { return cells[h ? pp + "," + ll : ll + "," + pp]; };
    for (p = p0 - 1 - gap; p <= p1 + 1 + gap; p++) {
      for (l = l0 - 1; l <= l1 + 1; l++) {
        var c = at(p, l);
        if (!c) { return null; }
        var inner = p >= p0 && p <= p1 && l >= l0 && l <= l1;
        if (inner ? !c.open : !c.open && c.type !== "road") { return null; }
      }
    }
    var dp = Math.min(p1 - 1, Math.max(p0 + 1, p0 + Math.floor(w / 2) + ROT.RNG.getUniformInt(-1, 1)));
    var dl = side > 0 ? l0 : l1, strip = [];
    for (l = dl - side; l !== e; l -= side) {
      var sc = at(dp, l);
      if (!sc || (!sc.open && sc.type !== "road")) { return null; }
      strip.push(h ? [dp, l] : [l, dp]);
    }
    return { x0: x0, y0: y0, x1: x1, y1: y1, door: h ? [dp, dl] : [dl, dp], front: h ? [dp, dl - side] : [dl - side, dp], strip: strip };
  },
  // Builds at a spot from _frontSpot, with a path from the door to the street.
  _putFront: function (cells, s, cluster) {
    var b = this._box(cells, s.x0, s.y0, s.x1 - s.x0 + 1, s.y1 - s.y0 + 1, s.door, s.front, cluster);
    s.strip.forEach(function (q) { if (cells[q[0] + "," + q[1]].type !== "road") { cells[q[0] + "," + q[1]] = Tiles.make("road", q[0], q[1]); } });
    return b;
  },
  // Houses all along one side of a street: sizes and yards from pick() ({ w, d, back, gap }), now and
  // then a longer gap left as open ground.
  _lineStreet: function (cells, W, H, st, side, pick, ok, cluster, out) {
    var p = st.p0 + ROT.RNG.getUniformInt(0, 3);
    while (p <= st.p1) {
      if (ROT.RNG.getUniform() < 0.08) { p += ROT.RNG.getUniformInt(5, 12); continue; }
      var sz = pick(), s = this._frontSpot(cells, W, H, st, side, p, sz.w, sz.d, sz.back, sz.gap, ok);
      if (s) { out.push(this._putFront(cells, s, cluster)); p += sz.w + 1 + sz.gap + ROT.RNG.getUniformInt(0, 2); }
      else { p++; }
    }
  },
  // A building on the free street front nearest `at` (give or take a few squares). Null if none fits.
  _nearest: function (cells, W, H, streets, at, w, d, ok, cluster, gap) {
    var cands = [];
    streets.forEach(function (st) {
      [1, -1].forEach(function (side) {
        for (var p = st.p0; p + w - 1 <= st.p1; p++) {
          var m = p + Math.floor(w / 2), lat = side > 0 ? st.hi[m] : st.lo[m];
          if (lat === undefined) { continue; }
          var x = st.axis === "h" ? m : lat, y = st.axis === "h" ? lat : m;
          cands.push({ st: st, side: side, p: p, dist: Math.abs(x - at[0]) + Math.abs(y - at[1]) + ROT.RNG.getUniformInt(0, 6) });
        }
      });
    });
    cands.sort(function (a, b) { return a.dist - b.dist; });
    for (var i = 0; i < cands.length && i < 600; i++) {
      var c = cands[i], s = this._frontSpot(cells, W, H, c.st, c.side, c.p, w, d, ROT.RNG.getUniformInt(0, 2), gap, ok);
      if (s) { return this._putFront(cells, s, cluster); }
    }
    return null;
  },

  // ---- Main roads (every town, hamlet, crossroads and capital) ----
  // Where the world map's roads leave this place's square: [{ d: [dx, dy], at: [x, y] }], one for each
  // of the 8 squares round it that has a road (or a town) on it, the same rule the ground-level maps
  // use (src/game/Wilds.js). `at` is the point on this map's edge where the road on the next square
  // comes in (Wilds.edgePoint, scaled to this map's size; diagonal roads meet at the corner), so the
  // roads carry on seamlessly when you walk off the edge. A place with no road at all gets one from
  // the west, as before.
  roadExits: function (poi, W, H) {
    var out = [], ow = typeof Game !== "undefined" && Game.overworld;
    if (ow && poi && poi.pos && typeof Wilds !== "undefined" && Wilds.ow === ow) {
      var S = Wilds.size();
      ROT.DIRS[8].forEach(function (d) {
        var k = (poi.pos[0] + d[0]) + "," + (poi.pos[1] + d[1]), nc = ow.cells[k], np = ow.pois[k];
        if (!nc || !(nc.road || (np && np.kind === "town"))) { return; }
        var e = Wilds.edgePoint(poi.pos[0], poi.pos[1], d[0], d[1], 2);
        out.push({ d: d, at: [Math.round(e[0] / (S[0] - 1) * (W - 1)), Math.round(e[1] / (S[1] - 1) * (H - 1))] });
      });
    }
    if (!out.length) { out.push({ d: [-1, 0], at: [0, Math.floor(H / 2) + ROT.RNG.getUniformInt(-20, 20)], none: true }); }
    return out;
  },

  // A road from a to b as a street (the same shape _lay makes: { axis, lo, hi, p0, p1, cells, was }),
  // so houses can line it. It runs along whichever axis is longer, drifting from a's row (or column)
  // to b's, bending gently on the way (simplex noise, `amp` squares either way, a bend every `wave`);
  // both ends are exact. It's laid over whatever ground is there (roads come before buildings).
  _road: function (cells, W, H, a, b, opts) {
    var axis = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]) ? "h" : "v", P = axis === "h" ? 0 : 1, Lx = 1 - P;
    var from = a[P], to = b[P], dir = to >= from ? 1 : -1, span = Math.abs(to - from) || 1;
    var noise = new ROT.Noise.Simplex(), seed = ROT.RNG.getUniform() * 1000, amp = opts.amp || 0, wave = opts.wave || 30, width = opts.width || 1;
    var maxL = axis === "h" ? H - 1 : W - 1;
    var key = function (p, l) { return axis === "h" ? p + "," + l : l + "," + p; };
    var st = { axis: axis, lo: {}, hi: {}, p0: Math.min(from, to), p1: Math.max(from, to), cells: [], was: {}, road: true }, prev = null;
    for (var p = from; dir > 0 ? p <= to : p >= to; p += dir) {
      var t = Math.abs(p - from) / span;
      var lat = Math.round(a[Lx] + (b[Lx] - a[Lx]) * t + amp * Math.sin(Math.PI * t) * noise.get(p / wave, seed));
      var lo = prev === null ? lat : Math.min(prev, lat), hi = (prev === null ? lat : Math.max(prev, lat)) + width - 1;
      lo = Math.max(0, lo); hi = Math.min(maxL, hi);
      for (var l = lo; l <= hi; l++) {
        var k = key(p, l);
        if (!cells[k]) { continue; }
        if (!(k in st.was)) { st.was[k] = cells[k]; st.cells.push(k); }
        if (cells[k].type !== "road") { cells[k] = Tiles.make("road", axis === "h" ? p : l, axis === "h" ? l : p); }
      }
      st.lo[p] = lo; st.hi[p] = hi; prev = lat;
    }
    return st;
  },

  // A road from a to b (no houses along it: out in the country, or from a city gate), bending gently,
  // 4-connected, `width` 1 or 2. It goes round buildings, walls and fields (A* round anything in
  // the way). False if it can't get through.
  _carve: function (cells, W, H, a, b, width) {
    var ok = function (c) { return !!c && (c.open || Town._street(c) || c.type === "marsh" || c.type === "bridge" || c.type === "cgate" || c.type === "plaza"); };
    var dx = b[0] - a[0], dy = b[1] - a[1], len = Math.max(1, Math.sqrt(dx * dx + dy * dy));
    var noise = new ROT.Noise.Simplex(), seed = ROT.RNG.getUniform() * 1000;
    var bow = (ROT.RNG.getUniform() - 0.5) * Math.min(24, len * 0.16), wig = 2 + ROT.RNG.getUniform() * 3, wave = 26 + ROT.RNG.getUniform() * 20;
    var nx = -dy / len, ny = dx / len, steps = Math.ceil(len * 1.5), pts = [a.slice()];
    for (var i = 1; i <= steps; i++) {
      var t = i / steps, env = Math.sin(Math.PI * t), off = env * (bow + wig * noise.get(t * len / wave, seed));
      var tx = i === steps ? b[0] : Math.max(0, Math.min(W - 1, Math.round(a[0] + dx * t + nx * off)));
      var ty = i === steps ? b[1] : Math.max(0, Math.min(H - 1, Math.round(a[1] + dy * t + ny * off)));
      var last = pts[pts.length - 1];
      while (last[0] !== tx || last[1] !== ty) {
        var nxt = last.slice();
        if (Math.abs(tx - last[0]) >= Math.abs(ty - last[1])) { nxt[0] += tx > last[0] ? 1 : -1; } else { nxt[1] += ty > last[1] ? 1 : -1; }
        pts.push(nxt); last = nxt;
      }
    }
    // Round anything in the way: from the last good point before it to the first good one after.
    var path = [], i2 = 0;
    while (i2 < pts.length) {
      if (ok(cells[pts[i2].join(",")])) { path.push(pts[i2]); i2++; continue; }
      var j = i2;
      while (j < pts.length && !ok(cells[pts[j].join(",")])) { j++; }
      if (j >= pts.length || !path.length) { return false; }
      var from = path[path.length - 1], to = pts[j], detour = [];
      new ROT.Path.AStar(to[0], to[1], function (x, y) { return ok(cells[x + "," + y]); }, { topology: 4 })
        .compute(from[0], from[1], function (x, y) { detour.push([x, y]); });
      if (!detour.length) { return false; }
      for (var q = 1; q < detour.length - 1; q++) { path.push(detour[q]); }
      i2 = j;
    }
    var lay = function (x, y) {
      var c = cells[x + "," + y];
      if (c && (c.open || c.type === "marsh")) { cells[x + "," + y] = Tiles.make("road", x, y); }
    };
    var across = Math.abs(dx) >= Math.abs(dy) ? [0, 1] : [1, 0];
    path.forEach(function (p, n) {
      lay(p[0], p[1]);
      if (width > 1 && n > 2 && n < path.length - 3) { lay(p[0] + across[0], p[1] + across[1]); }
    });
    return true;
  },

  _angle: function (a, b) { var d = Math.abs(a - b) % (2 * Math.PI); return d > Math.PI ? 2 * Math.PI - d : d; },

  // The streets of an ordinary town: the main roads from where the world map's roads come in (the
  // map's edges) to the town square (a well in it), streets of the town's own out to the edge of the
  // town where no road comes in (so the town spreads every way from the square), and side lanes off
  // them (dead ends, or joining another street). Returns { list, square: [x, y] } or null.
  _townStreets: function (cells, W, H, core, exits) {
    var self = this, R = function (a, b) { return ROT.RNG.getUniformInt(a, b); };
    var sx = Math.round((core.left + core.right) / 2) + R(-14, 14), sy = Math.round((core.top + core.bottom) / 2) + R(-8, 8), hub = [sx, sy];
    var list = [], starts = [], angs = [];
    exits.forEach(function (e) {
      var st = self._road(cells, W, H, e.at, hub, { width: 2, amp: R(3, 6), wave: R(30, 46) });
      list.push(st); starts.push({ st: st, p: st.axis === "h" ? sx : sy });
      angs.push(Math.atan2(e.at[1] - sy, e.at[0] - sx));
    });
    var own = [[core.left, sy, Math.PI], [core.right, sy, 0], [sx, core.top, -Math.PI / 2], [sx, core.bottom, Math.PI / 2]];
    ROT.RNG.shuffle(own).forEach(function (o) {
      if (list.length >= 4 || angs.some(function (a) { return self._angle(a, o[2]) < Math.PI / 3; })) { return; }
      var st = self._road(cells, W, H, hub, [o[0], o[1]], { width: 2, amp: R(2, 5), wave: R(28, 42) });
      list.push(st); starts.push({ st: st, p: st.axis === "h" ? sx : sy }); angs.push(o[2]);
    });
    // The square where the streets meet, with a well.
    var hw = R(5, 7), hh = R(3, 4), sq = { axis: "h", lo: {}, hi: {}, p0: sx - hw, p1: sx + hw + 1 }, sqv = { axis: "v", lo: {}, hi: {}, p0: sy - hh, p1: sy + hh + 1 };
    for (var x = sx - hw; x <= sx + hw + 1; x++) {
      for (var y = sy - hh; y <= sy + hh + 1; y++) {
        var c = cells[x + "," + y];
        if (c && (c.open || c.type === "road")) { cells[x + "," + y] = Tiles.make("road", x, y); }
      }
      sq.lo[x] = sy - hh; sq.hi[x] = sy + hh + 1;
    }
    for (y = sy - hh; y <= sy + hh + 1; y++) { sqv.lo[y] = sx - hw; sqv.hi[y] = sx + hw + 1; }
    var wx = sx + (ROT.RNG.getUniform() < 0.5 ? -3 : 4), wy = sy + (ROT.RNG.getUniform() < 0.5 ? -2 : 3);
    cells[wx + "," + wy] = Tiles.make("well", wx, wy);
    // Side lanes, spaced out along whatever they leave so they don't run side by side.
    var inCore = function (x0, y0) { return x0 >= core.left + 4 && x0 <= core.right - 4 && y0 >= core.top + 4 && y0 <= core.bottom - 4; };
    var lanes = [], want = R(6, 10);
    for (var t = 0; t < 200 && lanes.length < want; t++) {
      var pool = list.concat(lanes), par = pool[R(0, pool.length - 1)];
      if (par.p1 - par.p0 < 24) { continue; }
      var p = R(par.p0 + 8, par.p1 - 8);
      if (!(p in par.lo) || !inCore(par.axis === "h" ? p : par.lo[p], par.axis === "h" ? par.lo[p] : p)) { continue; }
      if (starts.some(function (s) { return s.st === par && Math.abs(s.p - p) < 15; })) { continue; }
      var px = par.axis === "h" ? p : par.lo[p], py = par.axis === "h" ? par.lo[p] : p;
      if (Math.abs(px - sx) <= hw + 6 && Math.abs(py - sy) <= hh + 6) { continue; } // not out of the square
      var side = ROT.RNG.getUniform() < 0.5 ? 1 : -1, l = side > 0 ? par.hi[p] + 1 : par.lo[p] - 1;
      if (isNaN(l)) { continue; }
      var lane = this._lay(cells, W, H, par.axis === "h" ? "v" : "h", l, l + side * R(16, 42), { base: p, amp: R(1, 3), wave: R(10, 18), width: 1, ends: "start", join: true, bounds: core, min: 12 });
      if (!lane) { continue; }
      lanes.push(lane);
      starts.push({ st: par, p: p }, { st: lane, p: l }, { st: lane, p: side > 0 ? lane.p1 : lane.p0 });
    }
    return { list: [sq, sqv].concat(list, lanes), square: hub };
  },

  // ---- Hamlets and crossroads (poi.small) ----
  INNS: ["The Wayfarer's Rest", "The Plough and Harrow", "The Drover's Arms", "The Green Man", "The Old Oak", "The Barley Mow",
    "The Shepherd's Crook", "The Lantern", "The Fox and Hound", "The Weary Mule", "The Golden Sheaf", "The Milestone"],
  // Lays out a hamlet or a crossroads: the roads come in from where the world map's roads leave the
  // square and meet in the middle (a lone road runs on past it as a lane; a hamlet sometimes has a
  // short lane off it). At a crossroads the inn stands by the crossing. Every door has a short path
  // to the road. Returns { core, buildings, tavern, stables, store, businesses, homes } or null.
  _small: function (cells, W, H, poi, goods, exits) {
    var self = this, R = function (a, b) { return ROT.RNG.getUniformInt(a, b); };
    var cx = Math.floor(W / 2) + R(-6, 6), cy = Math.floor(H / 2) + R(-4, 4), cross = poi.small === "crossroads", hub = [cx, cy];
    var streets = exits.map(function (e) { return self._road(cells, W, H, e.at, hub, { width: 1, amp: R(3, 6), wave: R(24, 40) }); });
    if (streets.length === 1) { // a road that ends here: it carries on a little way as a lane
      var e0 = exits[0], ex = cx - e0.at[0], ey = cy - e0.at[1], el = Math.max(1, Math.sqrt(ex * ex + ey * ey)), run = R(28, 40);
      var to = [Math.max(4, Math.min(W - 5, Math.round(cx + ex / el * run))), Math.max(4, Math.min(H - 5, Math.round(cy + ey / el * run)))];
      streets.push(this._road(cells, W, H, hub, to, { width: 1, amp: R(2, 4), wave: R(14, 22) }));
    }
    if (!cross && ROT.RNG.getUniform() < 0.6) {
      var main = streets[0], P = main.axis === "h" ? cx : cy, lp = P + R(-10, 10), ls = ROT.RNG.getUniform() < 0.5 ? 1 : -1;
      var l0 = (lp in main.lo) ? (ls > 0 ? main.hi[lp] + 1 : main.lo[lp] - 1) : NaN;
      var side = !isNaN(l0) && this._lay(cells, W, H, main.axis === "h" ? "v" : "h", l0, l0 + ls * R(10, 18), { base: lp, amp: 1, wave: 10, width: 1, ends: "start", join: true, min: 8 });
      if (side) { streets.push(side); }
    }
    var buildings = [];
    // A building beside the road, as near the middle as there's room (a little apart from the next).
    var put = function (w, h) {
      var b = self._nearest(cells, W, H, streets, [cx, cy], w, h, null, "town", R(1, 3));
      if (b) { buildings.push(b); }
      return b;
    };
    var tavern = put(R(14, 17), R(8, 9));
    var stables = tavern && put(R(10, 12), 7);
    if (!tavern || !stables) { return null; }
    var store = null, businesses = [];
    if (poi.store !== false && goods.length) {
      store = put(R(9, 11), 6);
      var g = goods[0], def = this.BUSINESS[g], biz = store && put(R(11, 13), 7);
      if (!biz) { return null; }
      biz.kind = def.kind; biz.name = def.name; biz.good = g;
      businesses.push(biz);
    }
    var homes = [];
    for (var n = cross ? R(2, 4) : R(3, 6), i = 0; i < n; i++) { var hb = put(R(7, 9), R(5, 6)); if (hb) { homes.push(hb); } }
    if (homes.length < 2) { return null; }
    tavern.kind = "tavern"; tavern.name = cross ? "The Crossroads Inn" : ROT.RNG.getItem(this.INNS);
    stables.kind = "stables"; stables.name = "Stables";
    if (store) { store.kind = "general"; store.name = "Village Store"; }
    homes.forEach(function (h) { h.kind = "home"; h.cluster = "town"; });
    var xs = [], ys = [];
    buildings.forEach(function (b) { xs.push(b.left - 2, b.right + 2); ys.push(b.top - 2, b.bottom + 3); });
    var core = { left: Math.min.apply(null, xs), right: Math.max.apply(null, xs), top: Math.min.apply(null, ys), bottom: Math.max.apply(null, ys) };
    return { core: core, buildings: buildings, tavern: tavern, stables: stables, store: store, businesses: businesses, homes: homes };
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
    var outside = function (x0, y0, x1, y1) { return !(x0 <= core.right + 1 && x1 >= core.left - 1 && y0 <= core.bottom + 1 && y1 >= core.top - 1); };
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
      // A lane through the hamlet, its houses along it, and one road from it to the nearest road.
      var lane = self._lay(cells, W, H, "h", c[0] - R(8, 12), c[0] + R(8, 12), { base: c[1], amp: R(1, 2), wave: 12, width: 1, bounds: { left: 3, top: 3, right: W - 4, bottom: H - 4 }, min: 10 });
      if (!lane) { continue; }
      var houses = [];
      for (var hn = R(2, 5), hi = 0; hi < hn; hi++) {
        var hh0 = self._nearest(cells, W, H, [lane], c, R(6, 8), R(5, 6), outside, name, R(1, 3));
        if (hh0) { houses.push(hh0); }
      }
      if (!houses.length) { self._unlay(cells, lane); continue; }
      var ends = [[lane.p0, lane.lo[lane.p0]], [lane.p1, lane.lo[lane.p1]]], mid = centers[0];
      ends.sort(function (a, b) { return (Math.abs(a[0] - mid[0]) + Math.abs(a[1] - mid[1])) - (Math.abs(b[0] - mid[0]) + Math.abs(b[1] - mid[1])); });
      var skip = {};
      lane.cells.forEach(function (k) { skip[k] = true; });
      houses.forEach(function (hh) { var f = hh.front; for (var q = 0; q < 4; q++) { skip[f[0] + "," + (f[1] + (hh.front[1] > hh.bottom ? q : -q))] = true; } });
      self._link(cells, W, H, ends[0], skip);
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
    // Farmsteads: a track from the front door to the nearest road there is.
    homes.forEach(function (hh) { if (/^farm /.test(hh.cluster)) { self._roadFrom(cells, W, H, hh.front); } });
    return { homes: homes, fields: fields, clusters: clusters };
  },

  // A small house: walls round the edge of (x0, y0, w, h), floor inside, the door mid-way along the bottom.
  _house: function (cells, x0, y0, w, h, cluster) {
    var dx = x0 + Math.floor(w / 2), dy = y0 + h - 1;
    return this._box(cells, x0, y0, w, h, [dx, dy], [dx, dy + 1], cluster);
  },
  // A building: walls round the edge of (x0, y0, w, h), floor inside, a door at `door` (on a wall),
  // `front` the square just outside it.
  _box: function (cells, x0, y0, w, h, door, front, cluster) {
    var b = { left: x0 + 1, right: x0 + w - 2, top: y0 + 1, bottom: y0 + h - 2, inside: [], doors: [], kind: "home", cluster: cluster };
    for (var x = x0; x < x0 + w; x++) {
      for (var y = y0; y < y0 + h; y++) {
        var edge = x === x0 || y === y0 || x === x0 + w - 1 || y === y0 + h - 1;
        cells[x + "," + y] = Tiles.make(edge ? "bwall" : "floor", x, y);
        if (!edge) { b.inside.push([x, y]); }
      }
    }
    cells[door[0] + "," + door[1]] = Tiles.make("bdoor", door[0], door[1]);
    b.doors.push(door);
    b.front = front;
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
      return !!c && c.type !== "bwall" && c.type !== "cwall" && c.type !== "floor" && c.type !== "bdoor" && c.type !== "field" && !c.indoor;
    }, { topology: 4 }).compute(from[0], from[1], function (x, y) { path.push([x, y]); });
    path.forEach(function (p) { var c = cells[p[0] + "," + p[1]]; if (c.open || c.type === "marsh") { cells[p[0] + "," + p[1]] = Tiles.make("road", p[0], p[1]); } }); // (not over a city gate)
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
