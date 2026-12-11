// Places on the world map that people built: fortresses, ruins, crypts and monuments.
//   Ħ fortress  each kingdom keeps one on its marches, joined to its towns by a road: a star-shaped fort
//              (src/game/Castle.js) with a garrison drilling on the parade ground, sentries on the walls, a
//              commander in the hall (who pays a bounty for clearing out bandits) and a quartermaster who
//              sells arms. Camp followers' tents outside the walls.
//   ¤ ruins     an old town gone to rubble and weeds, with a bandit camp in it (bandits, their chief, their
//              stash) and rats in the cellars.
//   † crypt     a walled graveyard with a chapel and the caretaker's lodge (two storeys); the mausoleum leads
//              down into the vaults, two dark levels of tombs full of the restless dead, the crypt lord at
//              the bottom with the grave goods.
//   Φ monument  an obelisk, a colossus, a stone circle, a step pyramid or a triumphal arch on a plaza, with
//              pilgrims, a keeper, a pedlar's stall, a plaque to read (E) and a shrine to pray at (E, once a
//              day: your wounds close and you feel rested).
// Sites.place puts them on the world map (after the landmarks); Sites.generate makes the map inside the
// first time you go in (E on the square). Walk off the edge or press X to leave, like a town.
var Sites = {
  TYPES: {
    fortress: { name: "Fortress", ch: "Ħ", fg: "#f0f0ff", bg: "#4a4a5a", names: ["Greywatch", "Ironhold", "Fort Stormgate", "Hawkspire", "Fort Valour", "Wolfguard", "Fort Bastion", "Redcliff Fort"] },
    ruins:    { name: "Ruins", ch: "¤", fg: "#d8c8a8", bg: "#4a4034", names: ["Ruins of Old Tarsis", "The Broken Halls", "Ashenford Ruins", "The Sunken Abbey", "Kel Dara", "The Toppled Spire", "Ruins of Vael", "The Old Citadel"] },
    crypt:    { name: "Crypt", ch: "†", fg: "#e0d8ff", bg: "#2e2840", names: ["The Bone Crypt", "Crypt of the Nine Kings", "Barrowmere", "The Quiet Tombs", "Mausoleum of Saint Aldo", "The Catacombs of Lumen"] },
    monument: { name: "Monument", ch: "Φ", fg: "#fff4c8", bg: "#6a6048", names: {
      obelisk: ["The Needle of Dawn", "The Sun Obelisk", "Obelisk of the Founders"], statue: ["The Colossus", "The Watcher", "The Stone King"],
      circle: ["The Standing Stones", "The Ring of Elders", "The Grey Circle"], pyramid: ["The Step Pyramid", "The House of the Sun", "Pyramid of the Twin Moons"],
      arch: ["The Arch of Victory", "The Triumphal Gate", "The Arch of Peace"] } }
  },
  WANT: { ruins: 5, crypt: 4, monument: 4 }, // plus one fortress per kingdom
  SIZE: { fortress: [200, 200], ruins: [136, 136], crypt: [126, 126], monument: [106, 106] }, // square (cells are square now); about the old areas, the fortress a bit more for its camp
  VAULTS: 2, // levels under a crypt

  TILES: {
    rwall:    { ch: "#", fg: "#a89c88", bg: "#4a4238", passable: false, vary: 14 },
    rubble:   { ch: ",", fg: "#b0a490", bg: "#3e382e", passable: true, vary: 14, alt: "o", open: true },
    rfloor:   { ch: ".", fg: "#9a9488", bg: "#34302a", passable: true, vary: 12, alt: "'", open: true },
    tent:     { ch: "▲", fg: "#e8d8b0", bg: "#4a3a26", passable: false, vary: 10 },
    campfire: { ch: "&", fg: "#ffb040", bg: "#4a1a08", passable: false, vary: 0, indoor: true },
    grave:    { ch: "†", fg: "#c8c8d0", bg: "#26301e", passable: false, vary: 8 },
    gwall:    { ch: "#", fg: "#9a9aa4", bg: "#3a3a42", passable: false, vary: 8 },
    yew:      { ch: "♠", fg: "#2a6a3a", bg: "#16261a", passable: true, vary: 10 },
    vwall:    { ch: "#", fg: "#6a6478", bg: "#1a1822", passable: false, vary: 12 },
    vfloor:   { ch: ".", fg: "#8a8698", bg: "#26242e", passable: true, vary: 8, alt: "," },
    niche:    { ch: "▯", fg: "#d8d0c0", bg: "#1a1822", passable: false, vary: 6 },
    sarcoph:  { ch: "▭", fg: "#e0d8c8", bg: "#3a3448", passable: false, vary: 6 },
    plaza:    { ch: ".", fg: "#e0d8c0", bg: "#6a6250", passable: true, vary: 6, alt: ":" },
    monstone: { ch: "█", fg: "#f0e8d0", bg: "#a09878", passable: false, vary: 6 },
    menhir:   { ch: "█", fg: "#a8a8a0", bg: "#3a4030", passable: false, vary: 10 },
    pstep:    { ch: "▄", fg: "#e8c880", bg: "#8a6a38", passable: false, vary: 6 },
    pstair:   { ch: "≡", fg: "#fff0c0", bg: "#a08048", passable: true, vary: 0 },
    statue:   { ch: "@", fg: "#f0f0e8", bg: "#6a6250", passable: false, vary: 0 },
    plaque:   { ch: "▬", fg: "#ffe080", bg: "#6a6250", passable: false, vary: 0 },
    shrine:   { ch: "∩", fg: "#a0e0ff", bg: "#3a3a5a", passable: false, vary: 0 }
  },
  register: function () {
    var self = this;
    for (var k in this.TILES) { Tiles[k] = Object.assign(Tiles[k] || {}, this.TILES[k]); }
    Object.keys(this.TYPES).forEach(function (t) {
      var d = self.TYPES[t];
      Tiles["site_" + t] = { ch: d.ch, fg: d.fg, bg: d.bg, passable: true, vary: 0, minutes: 10 };
    });
    // Monsters for the ruins and the vaults (5e SRD stat blocks), added to the bestiary.
    var M = Combat.MONSTERS;
    M.bandit = M.bandit || { name: "Bandit", cls: "Humanoid, CR 1/8", ch: "b", color: "#d0a060",
      abilities: { str: 11, dex: 12, con: 12, int: 10, wis: 10, cha: 10 }, maxHp: 11, ac: 12, acNote: "leather",
      attack: { name: "scimitar", bonus: 3, dice: "1d6+1", type: "slashing" }, drops: ["scimitar", "leather_armor", "light_crossbow"] };
    M.bandit_chief = M.bandit_chief || { name: "Bandit chief", cls: "Humanoid, CR 1", ch: "B", color: "#ff9040",
      abilities: { str: 15, dex: 16, con: 14, int: 14, wis: 11, cha: 14 }, maxHp: 27, ac: 15, acNote: "studded leather",
      attack: { name: "scimitar", bonus: 5, dice: "1d6+3", type: "slashing" },
      heavy: { name: "two-handed cut", bonus: 5, dice: "2d6+3", type: "slashing" }, drops: ["scimitar", "studded_leather"] };
    M.zombie = M.zombie || { name: "Zombie", cls: "Undead, CR 1/4", ch: "z", color: "#90b070",
      abilities: { str: 13, dex: 6, con: 16, int: 3, wis: 6, cha: 5 }, maxHp: 22, ac: 8, acNote: "",
      attack: { name: "slam", bonus: 3, dice: "1d6+1", type: "bludgeoning" }, drops: [] };
    M.ghoul = M.ghoul || { name: "Ghoul", cls: "Undead, CR 1", ch: "G", color: "#b0c0a0",
      abilities: { str: 13, dex: 15, con: 10, int: 7, wis: 10, cha: 6 }, maxHp: 22, ac: 12, acNote: "",
      attack: { name: "claws", bonus: 4, dice: "2d4+2", type: "slashing" }, drops: [] };
    M.crypt_lord = M.crypt_lord || { name: "Crypt lord", cls: "Undead, CR 2", ch: "L", color: "#d0a0ff",
      abilities: { str: 16, dex: 12, con: 16, int: 12, wis: 12, cha: 14 }, maxHp: 45, ac: 16, acNote: "ancient plate",
      attack: { name: "longsword", bonus: 5, dice: "1d8+3", type: "slashing" },
      heavy: { name: "grave cleave", bonus: 5, dice: "2d10+3", type: "necrotic" }, drops: ["longsword", "plate_armor"], boss: true };
  },

  // ---- On the world map ----

  place: function (level, S) {
    this.register();
    var W = level.width, H = level.height, cells = level.cells, self = this;
    var KEYS = Overworld.keys(W, H);
    var masses = Overworld._landmasses(cells, W, H), massOf = {};
    masses.forEach(function (m, i) { if (m.length >= 100 * S * S || i < 2) { m.forEach(function (k) { massOf[k] = i; }); } }); // (the landmasses with room for kingdoms)
    var placed = Object.keys(level.pois).map(function (k) { return k.split(",").map(Number); });
    (level.landmarks || []).forEach(function (lm) { (lm.ring || []).forEach(function (r) { placed.push(r); }); });
    var far = function (k, d) { var q = k.split(",").map(Number); for (var i = 0; i < placed.length; i++) { var p = placed[i]; if (Math.abs(p[0] - q[0]) < d && Math.abs(p[1] - q[1]) < d) { return false; } } return true; };
    var ok = function (k) {
      var c = cells[k], q = k.split(",").map(Number);
      return massOf[k] !== undefined && c && c.passable && !c.road && !c.landmark && !level.pois[k] && Tiles[c.type] && Tiles[c.type].town &&
        q[0] > 3 && q[1] > 3 && q[0] < W - 4 && q[1] < H - 4;
    };
    var land = KEYS.filter(ok);
    var rnd = function (list) { return list[Math.floor(ROT.RNG.getUniform() * list.length)]; };
    var names = {};
    var out = [];
    var put = function (k, type, extra) {
      var q = k.split(",").map(Number), d = self.TYPES[type], under = cells[k];
      var poi = Object.assign({ kind: "site", type: type, pos: q, biome: under.type, continent: massOf[k], faction: level.owner ? level.owner[k] : undefined }, extra || {});
      if (!poi.name) {
        var used = names[type] = names[type] || [];
        var pool = d.names.filter(function (n) { return used.indexOf(n) < 0; });
        poi.name = pool.length ? rnd(pool) : d.names[0] + " " + (used.length + 1);
        used.push(poi.name);
      }
      poi.shore = Biomes.shoreNear(cells, q, 2);
      cells[k] = Tiles.make("site_" + type, q[0], q[1]);
      level.pois[k] = poi;
      placed.push(q);
      out.push(poi);
      return poi;
    };
    // A fortress for each kingdom on its marches: in its own land, near another kingdom's (or the coast),
    // well away from its towns. A road joins it to the nearest of them.
    (level.towns || []).filter(function (t) { return t.capital; }).forEach(function (cap) {
      var f = cap.faction;
      var home = massOf[cap.pos.join()];
      var mine = land.filter(function (k) { return level.owner[k] === f && far(k, 4 * S) && (home === undefined || massOf[k] === home); });
      var border = mine.filter(function (k) {
        var q = k.split(",").map(Number);
        for (var d = 0; d < 8; d++) {
          var o = level.owner[(q[0] + ROT.DIRS[8][d][0] * 5 * S) + "," + (q[1] + ROT.DIRS[8][d][1] * 5 * S)];
          if (o !== undefined && o !== f) { return true; }
        }
        return false;
      });
      var list = border.length ? border : mine.filter(function (k) { var q = k.split(",").map(Number); var dd = Math.max(Math.abs(q[0] - cap.pos[0]), Math.abs(q[1] - cap.pos[1])); return dd > 10 * S && dd < 26 * S; });
      if (!list.length) { list = mine; }
      for (var t = 0; t < 40 && list.length; t++) {
        var k = rnd(list);
        if (!far(k, 4 * S)) { continue; }
        var before = cells[k];
        var poi = put(k, "fortress", { faction: f, garrison: 10 + Math.floor(ROT.RNG.getUniform() * 7) });
        if (self._road(level, poi, f)) { return; }
        cells[k] = before; delete level.pois[k]; placed.pop(); out.pop(); names.fortress.pop(); // no way to it: try another spot
        level._costCache = null;
      }
    });
    // Monuments: near each capital, and one more out in the country.
    var caps = (level.towns || []).filter(function (t) { return t.capital; });
    for (var m = 0; m < Math.max(this.WANT.monument, caps.length + 1); m++) {
      var cap2 = caps[m];
      var cand = land.filter(function (k) {
        if (!far(k, 4 * S)) { return false; }
        if (!cap2) { return true; }
        var q = k.split(",").map(Number), dd = Math.max(Math.abs(q[0] - cap2.pos[0]), Math.abs(q[1] - cap2.pos[1]));
        return dd >= 3 * S && dd <= 9 * S;
      });
      if (cand.length) {
        var mk = rnd(cand), mv = { variant: this._variant(cells[mk].type, Biomes.shoreNear(cells, mk.split(",").map(Number), 2)) };
        mv.name = this._monumentName(mv, names);
        put(mk, "monument", mv);
      }
    }
    // Crypts: a few hours' walk from a town. Ruins: anywhere, well away from everything.
    var towns = (level.towns || []).filter(function (t) { return !t.small; });
    for (var c = 0; c < Math.max(this.WANT.crypt, Math.round(towns.length / 6)); c++) {
      var tw = towns[Math.floor(ROT.RNG.getUniform() * towns.length)];
      var cc = land.filter(function (k) { if (!far(k, 4 * S)) { return false; } var q = k.split(",").map(Number); var dd = Math.max(Math.abs(q[0] - tw.pos[0]), Math.abs(q[1] - tw.pos[1])); return dd >= 4 * S && dd <= 10 * S; });
      if (cc.length) { put(rnd(cc), "crypt"); }
    }
    for (var r = 0; r < Math.max(this.WANT.ruins, caps.length + 2); r++) {
      var rc = land.filter(function (k) { return far(k, 8 * S); });
      if (!rc.length) { rc = land.filter(function (k) { return far(k, 4 * S); }); }
      if (rc.length) { put(rnd(rc), "ruins"); }
    }
    level.sites = out;
    level._costCache = null;
    return out;
  },

  // A road from a fortress to the nearest town of its kingdom (on the world map).
  _road: function (level, poi, f) {
    var best = null, bd = Infinity;
    level.towns.forEach(function (t) {
      if (t.faction !== f || (poi.continent !== undefined && t.continent !== undefined && t.continent !== poi.continent)) { return; }
      var d = Math.abs(t.pos[0] - poi.pos[0]) + Math.abs(t.pos[1] - poi.pos[1]);
      if (d < bd) { bd = d; best = t; }
    });
    if (!best) { return false; }
    level._costCache = null;
    var path = Overworld.cheapestPath(level, poi.pos, best.pos, Overworld.buildCost);
    if (!path) { return false; }
    path.forEach(function (p) {
      var k = p[0] + "," + p[1], c = level.cells[k];
      if (level.pois[k] || c.road || c.landmark) { return; }
      var over = c.type;
      if (over === "water" || over === "lake") { return; }
      level.cells[k] = Tiles.make(over === "wriver" || over === "wstream" ? "wbridge" : "wroad", p[0], p[1]);
      level.cells[k].road = true;
      if (over === "wriver" || over === "wstream") { level.cells[k].bridgeOver = over; }
    });
    level._costCache = null;
    return ROT.DIRS[8].some(function (d) { var c = level.cells[(poi.pos[0] + d[0]) + "," + (poi.pos[1] + d[1])]; return c && c.road; });
  },

  _variant: function (biome, shore) {
    var hot = { desert: 1, dhill: 1, erg: 1, savannah: 1, jungle: 1, jhill: 1, shill: 1 };
    var cold = { taiga: 1, tundra: 1, thill: 1, uhill: 1, steppe: 1, hill: 1, fhill: 1, wetland: 1 };
    if (hot[biome]) { return ROT.RNG.getUniform() < 0.7 ? "pyramid" : "obelisk"; }
    if (shore) { return "statue"; }
    if (cold[biome]) { return ROT.RNG.getUniform() < 0.7 ? "circle" : "arch"; }
    return ["obelisk", "statue", "arch", "circle"][Math.floor(ROT.RNG.getUniform() * 4)];
  },
  _monumentName: function (poi, names) {
    var used = names.monument = names.monument || [];
    var pool = this.TYPES.monument.names[poi.variant].filter(function (n) { return used.indexOf(n) < 0; });
    var n = pool.length ? pool[Math.floor(ROT.RNG.getUniform() * pool.length)] : this.TYPES.monument.names[poi.variant][0] + " " + (used.length + 1);
    used.push(n);
    return n;
  },
  VARIANT_NAMES: { obelisk: "an obelisk", statue: "a colossal statue", circle: "a circle of standing stones", pyramid: "a step pyramid", arch: "a triumphal arch" },

  // ---- Inside ----

  generate: function (poi) {
    this.register();
    Castle.register();
    var size = this.SIZE[poi.type];
    for (var attempt = 0; attempt < 20; attempt++) {
      var level = this._base(poi, size[0], size[1]);
      if (this["_" + poi.type].call(this, level, poi, attempt) === false) { continue; }
      if (!this._finish(level, poi)) { continue; }
      return level;
    }
    throw new Error("Could not make " + poi.name);
  },

  // The land round it, like a town's (Town.LANDS), and an empty level.
  _base: function (poi, W, H) {
    var land = Town.LANDS[poi.biome] || Town.LANDS.plain, cells = {};
    var cover = Town._cover(W, H, land.fill), cover2 = land.cover2 ? Town._cover(W, H, land.fill2) : {};
    for (var x = 0; x < W; x++) { for (var y = 0; y < H; y++) { var k = x + "," + y; cells[k] = Tiles.make(cover[k] ? land.cover : cover2[k] ? land.cover2 : land.ground, x, y); } }
    return {
      name: "site", site: poi, townName: poi.name, width: W, height: H, cells: cells, chests: {}, fog: false, outdoor: true,
      minutesPerTurn: 1, exitOnEdge: true, beings: [], buildings: [], shops: {}, depth: poi.type === "ruins" ? 2 : 1, land: land
    };
  },
  _set: function (level, x, y, t) { if (x >= 0 && y >= 0 && x < level.width && y < level.height) { level.cells[x + "," + y] = Tiles.make(t, x, y); } },
  _rect: function (level, x0, y0, x1, y1, fn) { for (var x = x0; x <= x1; x++) { for (var y = y0; y <= y1; y++) { var t = fn(x, y); if (t) { this._set(level, x, y, t); } } } },
  // A road from the middle of the west edge to `to`, over open ground.
  _roadIn: function (level, to) {
    var cells = level.cells, H = level.height, path = [];
    var from = [0, Math.floor(H / 2)];
    new ROT.Path.AStar(to[0], to[1], function (x, y) {
      var c = cells[x + "," + y];
      return !!c && (c.open || c.type === "road" || c.type === "dbridge" || c.type === "plaza" || c.type === "garden" || (x === to[0] && y === to[1]));
    }, { topology: 4 }).compute(from[0], from[1], function (x, y) { path.push([x, y]); });
    if (!path.length) { return false; }
    path.forEach(function (p) { var c = cells[p[0] + "," + p[1]]; if (c.open) { cells[p[0] + "," + p[1]] = Tiles.make("road", p[0], p[1]); } });
    level.start = from;
    return true;
  },
  _person: function (level, x, y, role, opts) {
    var sex = ROT.RNG.getUniform() < 0.5 ? "m" : "f";
    var name = opts.name || (Social.MALE ? (sex === "m" ? Social.MALE : Social.FEMALE)[Math.floor(ROT.RNG.getUniform() * (sex === "m" ? Social.MALE : Social.FEMALE).length)] + " " + Social.SURNAMES[Math.floor(ROT.RNG.getUniform() * Social.SURNAMES.length)] : role);
    var v = new Villager(x, y, Object.assign({ name: name, role: role, level: level }, opts, { name: opts.title ? opts.title + " " + name : name }));
    if (opts.color) { v._color = opts.color; }
    level.beings.push(v);
    return v;
  },
  _spot: function (level, area) {
    var free = area.inside.filter(function (c) { var cell = level.cells[c[0] + "," + c[1]]; return cell && cell.passable && cell.type !== "ustairs" && !Game.beingAt(c[0], c[1], level); });
    return free.length ? free[Math.floor(ROT.RNG.getUniform() * free.length)] : null;
  },

  // A fortress: the star fort, the garrison, the camp outside.
  _fortress: function (level, poi) {
    var W = level.width, H = level.height;
    // The star fort (112 x 72) in the upper middle; the road runs south from its gate, the camp beside it.
    var X0 = Math.round(W / 2 - 56), Y0 = Math.max(6, Math.round(H / 2 - 48)), X1 = X0 + 111, Y1 = Y0 + 71;
    City.setBiome(poi.biome);
    var fort = Castle.build(level.cells, X0, Y0, X1, Y1, { kind: "fortress", outside: level.land.ground, level: level });
    if (!fort) { return false; }
    level.castle = fort;
    // The road in, down from the gate and round to the west edge.
    var gx = fort.gate[0], gy = fort.gate[1];
    var end = gy + 1;
    while (level.cells[gx + "," + (end + 1)] && level.cells[gx + "," + (end + 1)].type === "dbridge") { end++; }
    for (var ry = end + 1; ry < H - 1; ry++) { this._set(level, gx, ry, "road"); }
    if (!this._roadIn(level, [gx, H - 2])) { return false; }
    // Camp followers' tents by the road, with a fire.
    var tents = 0;
    for (var t = 0; t < 200 && tents < 7; t++) {
      var tx = ROT.RNG.getUniformInt(gx - 30, gx + 30), ty = ROT.RNG.getUniformInt(Y1 + 8, Math.min(H - 6, Y1 + 40));
      var c = level.cells[tx + "," + ty];
      if (!c || !c.open || Math.abs(tx - gx) < 3) { continue; }
      this._set(level, tx, ty, tents ? "tent" : "campfire");
      tents++;
    }
    Castle.floors(level, fort);
    return true;
  },

  // Ruins: Digger rooms gone to rubble, a broken tower, weeds, a bandit camp.
  _ruins: function (level, poi) {
    var W = level.width, H = level.height, cells = level.cells, self = this, land = level.land;
    var cw = Math.round(W * 0.6), ch = Math.round(H * 0.7), ox = Math.floor((W - cw) / 2), oy = Math.floor((H - ch) / 2);
    var digger = new ROT.Map.Digger(cw, ch, { roomWidth: [6, 13], roomHeight: [4, 8], corridorLength: [3, 10], dugPercentage: 0.3 });
    var open = {};
    digger.create(function (x, y, v) { if (!v) { open[(x + ox) + "," + (y + oy)] = true; } });
    for (var k in open) { var q = k.split(",").map(Number); cells[k] = Tiles.make(ROT.RNG.getUniform() < 0.25 ? "rubble" : "rfloor", q[0], q[1]); }
    // Walls round the rooms and passages, half of them fallen.
    for (var k2 in open) {
      var p = k2.split(",").map(Number);
      for (var d = 0; d < 8; d++) {
        var wx = p[0] + ROT.DIRS[8][d][0], wy = p[1] + ROT.DIRS[8][d][1], wk = wx + "," + wy;
        if (open[wk] || !cells[wk] || cells[wk].type === "rwall" || cells[wk].type === "rubble") { continue; }
        cells[wk] = Tiles.make(ROT.RNG.getUniform() < 0.55 ? "rwall" : "rubble", wx, wy);
      }
    }
    // Weeds and saplings through the floors.
    for (var k3 in open) { if (ROT.RNG.getUniform() < 0.08 && land.cover) { var q3 = k3.split(",").map(Number); cells[k3] = Tiles.make(land.cover, q3[0], q3[1]); } }
    // A broken tower.
    var tcx = ox + Math.round(cw * (ROT.RNG.getUniform() < 0.5 ? 0.15 : 0.85)), tcy = oy + Math.round(ch * 0.3);
    this._rect(level, tcx - 5, tcy - 3, tcx + 5, tcy + 3, function (x, y) {
      var r = Math.pow((x - tcx) / 5, 2) + Math.pow((y - tcy) / 3, 2);
      return r > 1.05 ? null : r > 0.55 ? (ROT.RNG.getUniform() < 0.7 ? "rwall" : "rubble") : "rubble";
    });
    // The bandits' camp in the biggest room.
    var rooms = digger.getRooms().slice().sort(function (a, b) { return (b.getRight() - b.getLeft()) * (b.getBottom() - b.getTop()) - (a.getRight() - a.getLeft()) * (a.getBottom() - a.getTop()); });
    if (rooms.length < 4) { return false; }
    var camp = rooms[0], cx = Math.round((camp.getLeft() + camp.getRight()) / 2) + ox, cy = Math.round((camp.getTop() + camp.getBottom()) / 2) + oy;
    this._set(level, cx, cy, "campfire");
    [[-3, -1], [3, -1], [-3, 1], [3, 1]].forEach(function (o) { var c = cells[(cx + o[0]) + "," + (cy + o[1])]; if (c && c.passable) { self._set(level, cx + o[0], cy + o[1], "tent"); } });
    level.camp = [cx, cy];
    level.stashes = [];
    for (var s = 0; s < 3; s++) {
      var room = rooms[s], sx = room.getLeft() + ox, sy = room.getTop() + oy;
      var box = new Container(s ? "Hidden cache" : "Bandits' stash", 4, 2);
      Items.fillChest(box, 2 + (s ? 0 : 1));
      box.add("gold", 10 + Math.floor(ROT.RNG.getUniform() * 30));
      level.chests[sx + "," + sy] = box;
      level.stashes.push([sx, sy]);
    }
    if (!this._roadIn(level, [ox + 1, Math.floor(H / 2)])) {
      // (no open way to the ruins' west side: lay one through)
      for (var x = 0; x <= ox; x++) { this._set(level, x, Math.floor(H / 2), "road"); }
      level.start = [0, Math.floor(H / 2)];
    }
    level.ruinRooms = rooms.map(function (r) { return { inside: (function () { var a = []; for (var x2 = r.getLeft(); x2 <= r.getRight(); x2++) { for (var y2 = r.getTop(); y2 <= r.getBottom(); y2++) { a.push([x2 + ox, y2 + oy]); } } return a; })() }; });
    return true;
  },

  // A crypt: a walled graveyard with a chapel, the caretaker's lodge and the mausoleum over the vaults.
  _crypt: function (level, poi) {
    var W = level.width, H = level.height, self = this, cells = level.cells;
    var x0 = Math.round(W / 2 - 45), y0 = Math.round(H / 2 - 20), x1 = x0 + 90, y1 = y0 + 40, my = Math.round((y0 + y1) / 2);
    this._rect(level, x0 - 2, y0 - 2, x1 + 2, y1 + 2, function (x, y) {
      if (x < x0 || x > x1 || y < y0 || y > y1) { return level.land.ground; }
      if (x === x0 || x === x1 || y === y0 || y === y1) { return x === x0 && Math.abs(y - my) <= 1 ? "road" : "gwall"; }
      return "grass";
    });
    // Paths: along the middle and round the inside.
    this._rect(level, x0 + 1, my - 1, x1 - 1, my + 1, function () { return "road"; });
    // Rows of graves, with yews here and there.
    for (var gx = x0 + 3; gx < x1 - 34; gx += 3) {
      for (var gy = y0 + 2; gy < y1 - 1; gy += 2) {
        if (Math.abs(gy - my) <= 2) { continue; }
        this._set(level, gx, gy, ROT.RNG.getUniform() < 0.08 ? "yew" : "grave");
      }
    }
    // The mausoleum (east end): stone, columns, the stairs down in the middle.
    var mx0 = x1 - 16, mx1 = x1 - 3, my0 = my - 5, my1 = my + 5;
    this._rect(level, mx0, my0, mx1, my1, function (x, y) { return x === mx0 || x === mx1 || y === my0 || y === my1 ? "cwall" : "tfloor"; });
    this._set(level, mx0, my, "bdoor");
    this._set(level, mx0 + 2, my - 3, "sarcoph"); this._set(level, mx0 + 2, my + 3, "sarcoph");
    this._set(level, mx1 - 2, my, "stairsDown");
    level.vaultStairs = [mx1 - 2, my];
    // The chapel (north) and the caretaker's lodge (south, with a floor upstairs).
    var chapel = Castle._building(cells, x1 - 31, y0 + 3, 11, 7, "chapel", "Chapel", [x1 - 26, my], function () { return null; });
    var lodge = Castle._building(cells, x1 - 31, y1 - 9, 9, 6, "home", "Caretaker's lodge", [x1 - 27, my], function () { return null; });
    lodge.late = false;
    level.buildings.push(chapel, lodge);
    this._link(level, chapel.doors[0], my);
    this._link(level, lodge.doors[0], my);
    var ls = [lodge.right, lodge.top];
    if (cells[ls.join(",")].type === "floor") { Floors.plan(level, { kind: "room", rect: [lodge.left - 1, lodge.top - 1, lodge.right + 1, lodge.bottom + 1], stairs: ls, floors: 1, beds: 1, shelves: 2, name: "Caretaker's lodge" }); }
    level.lodge = lodge; level.chapel = chapel;
    level.graveyard = { inside: [] };
    for (var px = x0 + 1; px < x1 - 32; px++) { for (var py = my - 1; py <= my + 1; py++) { level.graveyard.inside.push([px, py]); } }
    Floors.windows(level, [chapel, lodge]);
    if (!this._roadIn(level, [x0, my])) { return false; }
    return true;
  },
  // A path from a door to the graveyard's middle row.
  _link: function (level, door, my) {
    var x = door[0], y = door[1], dir = my > y ? 1 : -1;
    for (var yy = y + dir; yy !== my; yy += dir) { var c = level.cells[x + "," + yy]; if (c && (c.type === "grass" || c.type === "grave" || c.type === "yew")) { this._set(level, x, yy, "road"); } }
  },

  // A monument on a plaza, with a shrine, a plaque, a hostel for pilgrims and a pedlar's stall.
  _monument: function (level, poi) {
    var W = level.width, H = level.height, self = this, cx = Math.round(W / 2), cy = Math.round(H / 2), v = poi.variant || "obelisk";
    var rx = 30, ry = 22; // a round plaza (square cells)
    this._rect(level, cx - rx, cy - ry, cx + rx, cy + ry, function (x, y) {
      var r = Math.pow((x - cx) / rx, 2) + Math.pow((y - cy) / ry, 2);
      return r <= 1 ? "plaza" : r <= 1.35 ? (ROT.RNG.getUniform() < 0.3 ? "garden" : "plaza") : null;
    });
    var put = function (x, y, t, ch) { self._set(level, x, y, t); if (ch) { level.cells[x + "," + y].ch = ch; } };
    if (v === "obelisk") {
      this._rect(level, cx - 3, cy - 3, cx + 3, cy + 2, function (x, y) { return Math.abs(x - cx) <= 3 && y >= cy + 1 ? "monstone" : Math.abs(x - cx) <= 1 ? "monstone" : null; });
      put(cx, cy - 4, "monstone", "▲");
    } else if (v === "statue") {
      var fig = ["  O  ", " /|\\ ", "/ | \\", "  |  ", " / \\ ", "#####"];
      fig.forEach(function (row, i) { for (var j = 0; j < row.length; j++) { if (row[j] !== " ") { put(cx - 2 + j, cy - 4 + i, row[j] === "#" ? "monstone" : "statue", row[j] === "#" ? null : row[j]); } } });
    } else if (v === "circle") {
      for (var a = 0; a < 12; a++) { var ang = a / 12 * Math.PI * 2; put(Math.round(cx + Math.cos(ang) * 13), Math.round(cy + Math.sin(ang) * 11), "menhir"); }
      put(cx, cy, "monstone", "▄");
    } else if (v === "pyramid") {
      for (var st = 0; st < 5; st++) {
        this._rect(level, cx - 14 + st * 2, cy - 7 + st, cx + 14 - st * 2, cy + 5 - st, function (x, y) { return x === cx ? null : "pstep"; });
      }
      for (var sy = cy - 2; sy <= cy + 5; sy++) { put(cx, sy, "pstair"); }
      this._rect(level, cx - 14, cy - 7, cx + 14, cy + 5, function (x, y) { var c = level.cells[x + "," + y]; if (c.type === "pstep") { var lvl = Math.min(x - (cx - 14), (cx + 14) - x, (y - (cy - 7)) * 2, ((cy + 5) - y) * 2); c.bg = ["#6a5028", "#7a5c2e", "#8a6a38", "#9a7842", "#aa864c"][Math.min(4, Math.floor(lvl / 2.2))]; } return null; });
    } else {
      [[cx - 6, cx - 4], [cx + 4, cx + 6]].forEach(function (pc) { self._rect(level, pc[0], cy - 4, pc[1], cy + 2, function () { return "monstone"; }); });
      this._rect(level, cx - 6, cy - 6, cx + 6, cy - 5, function () { return "monstone"; });
    }
    // The shrine (for a pyramid: on top, up the stairs), and the plaque in front.
    var shrine = v === "pyramid" ? [cx, cy - 3] : v === "circle" ? [cx, cy - 1] : [cx + 8, cy + 3];
    put(shrine[0], shrine[1], "shrine");
    var plaque = v === "pyramid" ? [cx + 2, cy + 7] : [cx, cy + 4];
    if (v === "statue") { plaque = [cx, cy + 3]; }
    put(plaque[0], plaque[1], "plaque");
    level.shrine = shrine; level.plaque = plaque;
    // The pilgrims' hostel and the pedlar's stall by the plaza.
    var hostel = Castle._building(level.cells, cx - 8, cy + ry + 3, 16, 7, "home", "Pilgrims' hostel", [cx, cy], function () { return null; });
    level.buildings.push(hostel);
    for (var hy = cy + ry - 1; hy < hostel.doors[0][1]; hy++) { var hc = level.cells[hostel.doors[0][0] + "," + hy]; if (hc && hc.type !== "plaza") { this._set(level, hostel.doors[0][0], hy, "road"); } }
    Floors.plan(level, { kind: "room", rect: [hostel.left - 1, hostel.top - 1, hostel.right + 1, hostel.bottom + 1], stairs: [hostel.right, hostel.top], floors: 1, beds: 5, rentable: true, split: true, name: "Hostel rooms" });
    Floors.windows(level, [hostel], true);
    level.hostel = hostel;
    level.plazaArea = { inside: [] };
    for (var x = cx - rx; x <= cx + rx; x++) { for (var y = cy - ry; y <= cy + ry; y++) { var c = level.cells[x + "," + y]; if (c && c.type === "plaza") { level.plazaArea.inside.push([x, y]); } } }
    if (!this._roadIn(level, [cx - rx + 1, cy])) { return false; }
    return true;
  },

  // People, monsters, the upper floors; check you can get everywhere.
  _finish: function (level, poi) {
    var self = this;
    Floors.build(level);
    // Everything that matters must be reachable from the way in.
    var seen = {}, q = [level.start.join(",")];
    seen[q[0]] = true;
    for (var i = 0; i < q.length; i++) {
      var p = q[i].split(",").map(Number);
      for (var d = 0; d < 8; d++) {
        var nk = (p[0] + ROT.DIRS[8][d][0]) + "," + (p[1] + ROT.DIRS[8][d][1]);
        if (!seen[nk] && level.cells[nk] && level.cells[nk].passable) { seen[nk] = true; q.push(nk); }
      }
    }
    var reach = function (c) { return !!c && !!seen[c.join(",")]; };
    var near = function (c) { return !!c && ROT.DIRS[8].some(function (dd) { return seen[(c[0] + dd[0]) + "," + (c[1] + dd[1])]; }); };
    level.reach = seen;
    if (poi.type === "fortress" && !reach(level.castle.gateOutside)) { return false; }
    if (poi.type === "crypt" && !reach(level.vaultStairs)) { return false; }
    if (poi.type === "monument" && !(near(level.shrine) && near(level.plaque) && level.hostel.doors.some(reach))) { return false; }
    if (poi.type === "ruins" && !level.stashes.every(reach)) { return false; }
    level.freeCellsAll = Object.keys(level.cells).filter(function (k) { return level.cells[k].passable; });
    this["_people_" + poi.type].call(this, level, poi);
    return true;
  },

  _people_fortress: function (level, poi) {
    var fort = level.castle, f = Economy.faction(poi.faction), self = this;
    var cmd = fort.office[Math.floor(fort.office.length / 2)];
    var commander = this._person(level, cmd[0], cmd[1], "leader", { title: "Commander", work: fort.hall, home: fort.hall, faction: f, color: "#ffd24a" });
    commander.talk = function () { Sites.commanderTalk(poi, commander); };
    level.commander = commander;
    var armoury = fort.buildings.filter(function (b) { return b.kind === "armoury"; })[0];
    if (armoury) {
      var qs = Town._centerSpot(level, armoury) || armoury.inside[0];
      var qm = this._person(level, qs[0], qs[1], "shopkeeper", { title: "Quartermaster", work: armoury, home: armoury, shop: "blacksmith", faction: f });
      level.shops.blacksmith = Shops.create("blacksmith", "Quartermaster's stores", qm);
      level.quartermaster = qm;
    }
    var barracks = fort.buildings.filter(function (b) { return b.kind === "barracks"; });
    for (var i = 0; i < (poi.garrison || 12); i++) {
      var area = i % 3 === 2 && barracks.length ? barracks[i % barracks.length] : i % 2 ? fort.parade : fort.courtyard;
      var s = this._spot(level, area);
      if (!s) { continue; }
      var sol = this._person(level, s[0], s[1], "soldier", { name: "Soldier", work: area, home: area, faction: f });
      sol.talk = function () { UI.show(Sites.soldierLine(poi)); };
    }
    // Sentries up on the wall-walk.
    var walk = level.floors[1];
    if (walk) {
      var path = { inside: Object.keys(walk.cells).filter(function (k) { return walk.cells[k].type === "rampart"; }).map(function (k) { return k.split(",").map(Number); }) };
      for (var j = 0; j < 4 && path.inside.length; j++) {
        var c = path.inside[Math.floor(ROT.RNG.getUniform() * path.inside.length)];
        var sen = this._person(walk, c[0], c[1], "soldier", { name: "Sentry", work: path, home: path, faction: f });
        sen.talk = function () { UI.show("Sentry: “Eyes on the road. " + (Sites.nearestSite(poi, "ruins") ? "Smoke over " + Sites.nearestSite(poi, "ruins").name + " again last night." : "Quiet out there.") + "”"); };
      }
    }
  },

  _people_ruins: function (level, poi) {
    var self = this, cx = level.camp[0], cy = level.camp[1];
    var spots = [];
    for (var dx = -8; dx <= 8; dx++) { for (var dy = -4; dy <= 4; dy++) { var c = level.cells[(cx + dx) + "," + (cy + dy)]; if (c && c.passable && level.reach[(cx + dx) + "," + (cy + dy)]) { spots.push([cx + dx, cy + dy]); } } }
    var take = function (list) { var i = Math.floor(ROT.RNG.getUniform() * list.length); return list.splice(i, 1)[0]; };
    var add = function (kind, at) { if (!at) { return; } level.beings.push(new Monster(at[0], at[1], kind, level)); };
    add("bandit_chief", spots.length ? take(spots) : null);
    for (var b = 0; b < 4; b++) { add("bandit", spots.length ? take(spots) : null); }
    var all = level.freeCellsAll.filter(function (k) { return level.reach[k]; });
    for (var r = 0; r < 4; r++) { add("bandit", all.length ? take(all).split(",").map(Number) : null); }
    for (var g = 0; g < 4; g++) { add("giant_rat", all.length ? take(all).split(",").map(Number) : null); }
  },

  _people_crypt: function (level, poi) {
    var lodge = level.lodge, s = Town._centerSpot(level, lodge) || lodge.inside[0];
    var keeper = this._person(level, s[0], s[1], "elder", { title: "Old", work: level.graveyard, home: lodge });
    keeper.talk = function () { UI.show(Sites.caretakerLine(poi)); };
    level.caretaker = keeper;
  },

  _people_monument: function (level, poi) {
    var self = this, h = level.hostel;
    var ks = level.plazaArea.inside.filter(function (c) { return Math.abs(c[0] - level.shrine[0]) <= 3 && Math.abs(c[1] - level.shrine[1]) <= 2 && level.reach[c.join(",")]; })[0] || this._spot(level, level.plazaArea);
    var keeper = this._person(level, ks[0], ks[1], "elder", { title: "Keeper", work: level.plazaArea, home: h });
    keeper.talk = function () { UI.show(Sites.keeperLine(poi)); };
    var stall = level.plazaArea.inside.filter(function (c) { return c[1] === level.plaque[1] + 3 && c[0] > level.plaque[0] + 10; })[0] || level.plazaArea.inside[0];
    var ped = this._person(level, stall[0], stall[1], "shopkeeper", { title: "Pedlar", work: { inside: [stall] }, home: { inside: [stall] }, shop: "general" });
    level.shops.general = Shops.create("general", "Pedlar's cart", ped);
    var n = 3 + Math.floor(ROT.RNG.getUniform() * 4);
    for (var i = 0; i < n; i++) {
      var sp = this._spot(level, level.plazaArea);
      if (!sp) { continue; }
      var pil = this._person(level, sp[0], sp[1], "helper", { title: "Pilgrim", work: level.plazaArea, home: h });
      pil.talk = function () { UI.show(Sites.PILGRIM[Math.floor(ROT.RNG.getUniform() * Sites.PILGRIM.length)].replace("%M", poi.name)); };
    }
  },

  // ---- When you go in ----

  onEnter: function (poi) {
    var level = poi.level;
    // Sentries on the walls share the fortress's turn order.
    if (!level._upstairsScheduled) {
      level._upstairsScheduled = true;
      (level.floors || []).slice(1).forEach(function (f) { f.beings.forEach(function (b) { level.scheduler.add(b, true); }); });
    }
    level.beings.forEach(function (b) { if (b.placeForTime && !b.hostile) { b.placeForTime(); } });
    poi.visited = true;
  },

  intro: function (poi) {
    var L = poi.level, f = poi.faction !== undefined && Economy.factions.length ? Economy.faction(poi.faction) : null;
    if (poi.type === "fortress") {
      return poi.name + ", a fortress of the " + (f ? f.name : "realm") + ". A ditch and a star of thick walls; the garrison drills on the parade ground. The commander is in the hall to the north, the quartermaster in the armoury. Stone steps (<) lead up onto the walls. X leaves.";
    }
    if (poi.type === "ruins") {
      return "The " + poi.name.replace(/^The /, "") + ": broken walls and rubble overgrown with weeds. Smoke rises from a campfire: bandits have made their camp here. X leaves.";
    }
    if (poi.type === "crypt") {
      return poi.name + ": a walled graveyard with a chapel and the caretaker's lodge. Stairs (>) in the mausoleum at the east end lead down into the vaults. X leaves.";
    }
    return poi.name + ", " + this.VARIANT_NAMES[poi.variant] + " on a paved plaza. Pilgrims come from far away. Read the plaque (E next to ▬), pray at the shrine (E next to ∩). X leaves.";
  },

  // Descriptions of the special squares you walk onto (Player._describeHere), and E next to a plaque or shrine.
  describe: function (cell) {
    if (!cell) { return null; }
    return { pstair: "Steps up the side of the pyramid.", cot: "A soldier's cot.", pew: "A wooden pew.", dbridge: "The bridge over the ditch.", portcullis: "Under the raised portcullis." }[cell.type] || null;
  },
  // E: read a plaque or pray at a shrine next to you. True if something happened.
  use: function (cell, player) {
    var L = Game.level;
    if (!L || !L.site || L.name === "dungeon") { return false; }
    var near = function (t) { return ROT.DIRS[8].some(function (d) { var c = L.cells[(player.getX() + d[0]) + "," + (player.getY() + d[1])]; return c && c.type === t; }); };
    if (near("plaque")) { UI.show(this.inscription(L.site)); return true; }
    if (near("shrine")) {
      var day = Clock.day();
      if (L.site.prayed === day) { UI.show("You've prayed here today. The shrine is quiet."); return true; }
      L.site.prayed = day;
      player.stats.hp = player.stats.maxHp;
      player.fatigue = Math.max(0, player.fatigue - 30);
      UI.show("You kneel at the shrine and pray. Your wounds close and a calm comes over you (HP full, less tired).");
      return true;
    }
    return false;
  },

  // ---- Talk ----

  nearestSite: function (from, type) {
    var ow = Game.overworld, best = null, bd = Infinity;
    (ow && ow.sites || []).forEach(function (s) {
      if (s.type !== type || s === from || !Overworld.sameLand(s, from)) { return; }
      var d = Math.abs(s.pos[0] - from.pos[0]) + Math.abs(s.pos[1] - from.pos[1]);
      if (d < bd) { bd = d; best = s; }
    });
    return best;
  },
  direction: function (from, to) {
    var dx = to.pos[0] - from.pos[0], dy = to.pos[1] - from.pos[1];
    var a = Math.round(Math.atan2(dx, -dy * 2) / (Math.PI / 4));
    return Vehicles.DIR_NAMES[(a + 8) % 8];
  },
  // Have all the bandits (and rats) in some ruins been dealt with?
  cleared: function (poi) {
    if (!poi || !poi.level) { return false; }
    return !poi.level.beings.some(function (b) { return b.hostile && b.isAlive(); });
  },
  BOUNTY: 60,
  commanderTalk: function (poi, who) {
    var f = Economy.faction(poi.faction), r = this.nearestSite(poi, "ruins");
    var text = who.name + " of the " + f.name + ": “" + (poi.garrison || 12) + " soldiers hold " + poi.name + " for " + f.leader + ".";
    if (r && this.cleared(r) && !r.bountyPaid) {
      r.bountyPaid = true;
      Game.player.inventory.add("gold", this.BOUNTY);
      InventoryUI.refresh();
      text += " You cleared the bandits out of " + r.name + "? Good work. Here's the bounty: " + this.BOUNTY + " gold.”";
    } else if (r && !r.bountyPaid) {
      text += " Bandits are camped in " + r.name + ", to the " + this.direction(poi, r) + ". Clear them out and there's " + this.BOUNTY + " gold in it for you.”";
    } else {
      text += " The roads are quiet, for now.”";
    }
    UI.show(text);
  },
  soldierLine: function (poi) {
    var f = Economy.faction(poi.faction), lines = [
      "Drill at dawn, drill at noon, drill at dusk. Then guard duty.",
      "Wages from " + f.capital.name + " came late again. " + (f.unpaid ? "And some lads didn't get any." : "But they came."),
      "The quartermaster will sell you a blade, if your purse is fat enough.",
      "Climb the steps by the wall and you can see half the " + f.name.replace(/^the /i, "") + " from up there.",
      "Keep out of the crypts after dark. I mean it."
    ];
    return "Soldier: “" + lines[Math.floor(ROT.RNG.getUniform() * lines.length)] + "”";
  },
  caretakerLine: function (poi) {
    var lines = [
      "I tend the graves and I keep the gate shut at night. What's below the mausoleum, I leave alone.",
      "The old families are buried down in the vaults with their grave goods. Some of them don't rest easy.",
      "Something walks down there. Bones that won't stay put. If you go down, take a light and a stout blade.",
      poi.vaults && poi.vaults[1] && poi.vaults[1].lord && !poi.vaults[1].lord.isAlive() ? "It's quiet below since you went down. Thank you." : "They say a lord of the old kingdom lies at the bottom, still in his armour."
    ];
    return "The caretaker: “" + lines[Math.floor(ROT.RNG.getUniform() * lines.length)] + "”";
  },
  keeperLine: function (poi) {
    return "The keeper: “Welcome to " + poi.name + ". Read the plaque, and if you're weary, pray at the shrine. It asks nothing of you.”";
  },
  PILGRIM: ["I walked forty days to see %M. It was worth every blister.", "My grandmother came here, and her mother before her.",
    "They say whoever prays at the shrine is healed. My knee feels better already.", "The hostel's cheap and the soup's warm."],
  inscription: function (poi) {
    var f = Economy.factions.length ? Economy.faction(poi.faction !== undefined ? poi.faction : 0) : null;
    var hero = Social.MALE[Math.floor(this._hash(poi.name) % Social.MALE.length)] + " " + Social.SURNAMES[Math.floor(this._hash(poi.name + "x") % Social.SURNAMES.length)];
    var year = 100 + this._hash(poi.name) % 700;
    var deeds = ["who drove the orcs from the hills", "who brought the rivers to the fields", "who held the pass for nine days", "who made peace between the kingdoms", "who founded the first towns"];
    return "The plaque reads: “Raised in the year " + year + " in honour of " + hero + ", " + deeds[this._hash(poi.name + "d") % deeds.length] + "." +
      (f ? " Kept by the " + f.name + "." : "") + "”";
  },
  _hash: function (s) { var h = 7; for (var i = 0; i < s.length; i++) { h = (h * 31 + s.charCodeAt(i)) % 100003; } return h; },

  // ---- The vaults under a crypt (dark, like a dungeon) ----

  takeStairs: function (level, dir) {
    var poi = level.site, depth = (level.vault ? level.depth : 0) + dir;
    if (depth <= 0) {
      UI.show("You climb back up into the mausoleum.");
      Game._switchTo(poi.level, poi.level.vaultStairs);
      return;
    }
    poi.vaults = poi.vaults || [];
    if (!poi.vaults[depth - 1]) {
      var v = this._vault(poi, depth);
      Game._newScheduler(v);
      poi.vaults[depth - 1] = v;
    }
    var next = poi.vaults[depth - 1];
    UI.show(dir > 0 ? (depth === 1 ? "You go down into the vaults. It's cold, and something shuffles in the dark." : "Further down: the oldest tombs.") : "You climb up to the upper vaults.");
    Game._switchTo(next, dir > 0 ? next.start : next.down);
  },

  _vault: function (poi, depth) {
    this.register();
    var W = 160, H = 60, cells = {}, free = [];
    var map = new ROT.Map.Uniform(W, H, { roomWidth: [5, 11], roomHeight: [4, 7], roomDugPercentage: 0.3 });
    map.create(function (x, y, v) { if (!v) { cells[x + "," + y] = Tiles.make("vfloor", x, y); free.push(x + "," + y); } });
    for (var k in Object.assign({}, cells)) {
      var p = k.split(",").map(Number);
      for (var d = 0; d < 8; d++) {
        var wx = p[0] + ROT.DIRS[8][d][0], wy = p[1] + ROT.DIRS[8][d][1], wk = wx + "," + wy;
        if (!cells[wk]) { cells[wk] = Tiles.make(d % 2 === 0 && ROT.RNG.getUniform() < 0.18 ? "niche" : "vwall", wx, wy); }
      }
    }
    var level = {
      name: "dungeon", width: W, height: H, cells: cells, chests: {}, fog: true, memory: {}, depth: depth, dungeon: poi, site: poi,
      minutesPerTurn: 1, beings: [], vault: true
    };
    var take = function () { return free.splice(Math.floor(ROT.RNG.getUniform() * free.length), 1)[0].split(",").map(Number); };
    level.start = take();
    cells[level.start.join(",")] = Tiles.make("stairsUp", level.start[0], level.start[1]);
    var deepest = depth >= this.VAULTS;
    if (!deepest) {
      level.down = GameMap._farFrom(free, level.start, 50);
      cells[level.down.join(",")] = Tiles.make("stairsDown", level.down[0], level.down[1]);
    }
    // Sarcophagi in the rooms; some hold grave goods.
    map.getRooms().forEach(function (room, i) {
      var sx = Math.round((room.getLeft() + room.getRight()) / 2), sy = Math.round((room.getTop() + room.getBottom()) / 2), sk = sx + "," + sy;
      if (cells[sk] && cells[sk].type === "vfloor" && !(sx === level.start[0] && sy === level.start[1]) && !(level.down && sx === level.down[0] && sy === level.down[1])) {
        if (i % 3 === 0) {
          var box = new Container("Sarcophagus", 4, 2);
          Items.fillChest(box, depth + 2);
          box.glyph = "▭";
          level.chests[sk] = box;
        } else { cells[sk] = Tiles.make("sarcoph", sx, sy); }
      }
    });
    level.freeCellsAll = free.slice();
    var weights = depth === 1 ? { skeleton: 4, zombie: 4, giant_rat: 2 } : { skeleton: 3, zombie: 3, ghoul: 3 };
    for (var m = 0; m < (depth === 1 ? 12 : 15); m++) {
      var mp = GameMap._hiddenCell(level, free);
      level.beings.push(new Monster(mp[0], mp[1], ROT.RNG.getWeightedValue(weights), level));
    }
    if (deepest) {
      var lp = GameMap._farFrom(free, level.start, 60);
      var lord = new Monster(lp[0], lp[1], "crypt_lord", level);
      level.beings.push(lord);
      level.lord = lord;
      var hoard = new Container("Grave goods", 4, 2);
      Items.fillChest(hoard, 5);
      hoard.add("gold", 60 + Math.floor(ROT.RNG.getUniform() * 60));
      var hp = GameMap._farFrom(free, level.start, 40);
      level.chests[hp.join(",")] = hoard;
    }
    return level;
  }
};

// The new tiles and monsters exist from the start (the first town is built before any castle or site).
Castle.register();
Sites.register();
