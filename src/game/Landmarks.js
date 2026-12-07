// Terrain landmarks: places on the world map that come from the land itself, each with its own map
// the size of a town's when you go in (press E on it).
//   volcano      on the coastal ranges and island arcs where an ocean plate dives under (Tectonics)
//   canyon       in dry country, along a river or a rift
//   cave         in the hills at the foot of a range (organic caverns, monsters, treasure; dark)
//   outcrop      limestone tors on grassy hills (like Castle Hill), or round boulders on a beach (like Moeraki)
//   gorge        where a river cuts through hills
//   waterfall    where a river drops off the hills
//   bluehole     on warm coasts: a flooded sinkhole (a dungeon in blues for now; water mechanics later)
//   saltmarsh    on low temperate coasts: tidal creeks, salt pans
//   tower        a lone column of rock standing out of the plains (like Devils Tower)
//   mpass        on a mountain pass (Overworld._passes): a winding way through the peaks
//   eye          in the desert: great rings of rock several squares wide on the world map (like the Eye of the Sahara)
//   crater       in the desert: a gas crater that has been burning for years (like Darvasa)
// Landmarks.place puts them on the world map; Landmarks.generate makes the map inside, the first
// time you go in. Caves and blue holes are dark (fog) and you leave by the stairs; the others are
// open country you leave by walking off the edge (or X).
var Landmarks = {
  TYPES: {
    volcano:   { name: "Volcano",          ch: "▲", fg: "#ff7a3a", bg: "#4a1e14", names: ["Mount Ember", "The Ashen Cone", "Firepeak", "Mount Smolder", "The Red Throat"] },
    canyon:    { name: "Canyon",           ch: "∨", fg: "#ffa060", bg: "#7a3a1c", names: ["The Great Rift Canyon", "Redwall Canyon", "Painted Canyon", "Echo Canyon"] },
    cave:      { name: "Caves",            ch: "◘", fg: "#d8c8a8", bg: "#2a2420", names: ["Whispering Caves", "The Dripping Halls", "Batwing Grotto", "The Hollow Deep", "Glowworm Caves", "Stonehollow", "The Winding Dark"], dark: true },
    outcrop:   { name: "Rock outcrop",     ch: "●", fg: "#e8e0d0", bg: "#4a5a3a", names: ["The Tors", "Giant's Marbles", "Kura Stones", "The Grey Flock"] },
    gorge:     { name: "Gorge",            ch: "‖", fg: "#a8e0ff", bg: "#4a3a2a", names: ["Thunder Gorge", "The Narrows", "Raven Gorge", "Wolfjaw Gorge"] },
    waterfall: { name: "Waterfall",        ch: "¦", fg: "#e8f8ff", bg: "#2a6aa0", names: ["Silverveil Falls", "The Roaring Falls", "Bridal Falls", "Thousand Steps Falls"] },
    bluehole:  { name: "Blue hole",        ch: "◉", fg: "#50c0ff", bg: "#0a2a5a", names: ["The Blue Hole", "The Drowned Eye", "Abyss of Azure", "The Sapphire Well"], dark: true },
    saltmarsh: { name: "Salt marsh",       ch: "∷", fg: "#f0f8f0", bg: "#3a5a50", names: ["Saltings", "The Brine Flats", "Heron Marsh", "Glasswort Marsh"] },
    tower:     { name: "Rock tower",       ch: "Π", fg: "#e0c090", bg: "#5a4630", names: ["The Bear's Lodge", "Giant's Post", "The Pillar", "Mato Tipila"] },
    mpass:     { name: "Mountain pass",    ch: "Λ", fg: "#ffffff", bg: "#7a7068", names: ["Eagle's Col", "The Saddle", "Cloud Pass", "Frostgate", "The Notch"] },
    eye:       { name: "Ring structure", article: "a great", ch: "◎", fg: "#fff0c0", bg: "#a07838", names: ["The Eye of the Desert", "Richat Rings", "The Stone Eye"] },
    crater:    { name: "Gas crater",       ch: "☼", fg: "#ffd040", bg: "#6a2a0a", names: ["The Door to Hell", "The Burning Pit", "The Everfire", "Gates of Flame"] }
  },
  // What you see on the way in.
  INTRO: {
    volcano: "Ash crunches underfoot; lava glows in the crater and runs in red streams down the slopes.",
    canyon: "Walls of banded red rock drop away to a stream far below. Trails zigzag down.",
    cave: "Water drips somewhere in the dark. Pale mushrooms glow along the walls.",
    outcrop: "Great rounded stones lie scattered about as if a giant had been playing marbles.",
    gorge: "The river roars through a cleft between sheer cliffs. A narrow ledge follows it.",
    waterfall: "The river pours off the cliffs into a pool wrapped in spray.",
    bluehole: "A shaft of deep blue water drops away into nothing. The walls shimmer.",
    saltmarsh: "Flat salt meadows, white salt pans and creeks that fill and empty with the tide.",
    tower: "A column of grey rock towers over the woods, its sides fluted like the pipes of an organ.",
    mpass: "A narrow way winds between the peaks. The wind never stops up here.",
    eye: "Ridges of rock curve away in great rings round a low dome. From above, it must look like an eye.",
    crater: "A pit in the desert full of flames that never go out. The heat hits you from far away."
  },

  // How many of each to try for (at least one of each on your continent where the land allows).
  WANT: { volcano: 3, canyon: 2, cave: 5, outcrop: 2, gorge: 2, waterfall: 2, bluehole: 2, saltmarsh: 2, tower: 1, mpass: 2, eye: 1, crater: 1 },

  // Tiles inside the landmarks (and the Eye's rings on the world map). Glowing ones (lava, fire)
  // are "indoor": they keep their own light at night.
  TILES: {
    lava:      { ch: "≈", fg: "#ffd040", bg: "#c03010", passable: false, vary: 20, indoor: true },
    vent:      { ch: "°", fg: "#ffffff", bg: "#7a3a2a", passable: false, vary: 10, indoor: true },
    ash:       { ch: ".", fg: "#9a9490", bg: "#3a3634", passable: true, vary: 10, alt: ",", open: true },
    cinder:    { ch: ",", fg: "#d07050", bg: "#4a2a22", passable: true, vary: 12, alt: ".", open: true },
    obsidian:  { ch: ".", fg: "#8a80a0", bg: "#1a1620", passable: true, vary: 6, alt: ":", open: true },
    crag:      { ch: "^", fg: "#b0a8a0", bg: "#4a4440", passable: false, vary: 12 },
    cliff:     { ch: "#", fg: "#c08060", bg: "#7a4028", passable: false, vary: 10 },
    redsand:   { ch: ".", fg: "#f0b080", bg: "#8a4a26", passable: true, vary: 10, alt: ",", open: true },
    trail:     { ch: ":", fg: "#e8d0a8", bg: "#6a5038", passable: true, vary: 6, open: true },
    cavewall:  { ch: "#", fg: "#6a5c50", bg: "#1a1612", passable: false, vary: 14 },
    cavefloor: { ch: ".", fg: "#a89a88", bg: "#3e352c", passable: true, vary: 8, alt: "," },
    stalag:    { ch: "∆", fg: "#e0d0b8", bg: "#3e352c", passable: false, vary: 10 },
    shroom:    { ch: "♠", fg: "#60ffc0", bg: "#16201c", passable: true, vary: 20, indoor: true },
    cpool:     { ch: "~", fg: "#6aa0c8", bg: "#10283a", passable: false, vary: 8 },
    bluewall:  { ch: "#", fg: "#3a6a9a", bg: "#081428", passable: false, vary: 14 },
    bluefloor: { ch: ".", fg: "#8ac8f0", bg: "#1e4a7a", passable: true, vary: 8, alt: "," },
    coral:     { ch: "♣", fg: "#ff90b0", bg: "#1e4a7a", passable: true, vary: 30 },
    abyss:     { ch: "~", fg: "#2a70d0", bg: "#020a2a", passable: false, vary: 6 },
    brine:     { ch: "~", fg: "#80e0ff", bg: "#0a3a6a", passable: false, vary: 10 },
    tussock:   { ch: '"', fg: "#d8c888", bg: "#4a5a30", passable: true, vary: 12, alt: ".", open: true },
    limestone: { ch: "●", fg: "#e8e4da", bg: "#8a8a80", passable: false, vary: 10 },
    sphere:    { ch: "●", fg: "#8a7a68", bg: "#c8b088", passable: false, vary: 10 },
    rapids:    { ch: "≈", fg: "#ffffff", bg: "#4a90c8", passable: false, vary: 10 },
    falls:     { ch: "│", fg: "#ffffff", bg: "#80b8e8", passable: false, vary: 12 },
    mist:      { ch: ".", fg: "#d0e8f0", bg: "#3a5a6a", passable: true, vary: 10, alt: "'", open: true },
    saltgrass: { ch: '"', fg: "#a8c890", bg: "#34483a", passable: true, vary: 10, alt: ".", open: true },
    saltpan:   { ch: "░", fg: "#ffffff", bg: "#b8c0b8", passable: true, vary: 6, open: true },
    mudflat:   { ch: "~", fg: "#a09878", bg: "#4a4430", passable: true, vary: 10, open: true },
    tidal:     { ch: "~", fg: "#80c8d8", bg: "#1a4a5a", passable: false, vary: 10 },
    column:    { ch: "║", fg: "#d0b898", bg: "#6a5844", passable: false, vary: 10 },
    talus:     { ch: "o", fg: "#b8a890", bg: "#4a4238", passable: true, vary: 12, alt: ".", open: true },
    scree:     { ch: ",", fg: "#b8b0a8", bg: "#4e4a46", passable: true, vary: 10, alt: ".", open: true },
    cairn:     { ch: "∆", fg: "#ffffff", bg: "#4e4a46", passable: false, vary: 0 },
    ridge:     { ch: "░", fg: "#e0b070", bg: "#6a4220", passable: false, vary: 8 },
    rim:       { ch: ".", fg: "#d0a070", bg: "#5a3a20", passable: true, vary: 8, open: true },
    fire:      { ch: "∴", fg: "#ffe060", bg: "#d04010", passable: false, vary: 30, indoor: true },
    embers:    { ch: ".", fg: "#ff8040", bg: "#3a1408", passable: false, vary: 20, indoor: true },
    // World map: the rings of the Eye, several squares across.
    eyering:   { ch: "◦", fg: "#ffe0a0", bg: "#8a5a28", passable: true, vary: 6, minutes: 10 },
    eyesand:   { ch: ".", fg: "#fff0c0", bg: "#b89048", passable: true, vary: 6, minutes: 10 }
  },

  register: function () {
    for (var k in this.TILES) { Tiles[k] = Object.assign(Tiles[k] || {}, this.TILES[k]); }
    var self = this;
    Object.keys(this.TYPES).forEach(function (k) {
      var t = self.TYPES[k];
      Tiles["lm_" + k] = { ch: t.ch, fg: t.fg, bg: t.bg, passable: true, vary: 0, minutes: 10 };
    });
  },

  // ---- On the world map ----

  // Put the landmarks on the world map. `level` is the finished overworld (towns, roads and all),
  // T the plates (src/game/Tectonics.js), S the map scale. Each one is a poi { kind: "landmark", type }.
  place: function (level, T, S) {
    this.register();
    var W = level.width, H = level.height, N = W * H, cells = level.cells, KEYS = Overworld.keys(W, H), self = this;
    var ty = function (i) { return cells[KEYS[i]].type; };
    var lat = function (i) { var y = (i - i % W) / W; return Math.abs(y + 0.5 - H / 2) / (H / 2); };
    var isPeak = function (i) { return !!Tiles[ty(i)].peak; };
    var hilly = function (i) { return Tiles[ty(i)].elev === "hill"; };
    var wet = function (t) { return t === "water" || t === "lake"; };
    var flowT = function (t) { return t === "wriver" || t === "wstream"; };
    var nb = function (i, fn) {
      var x = i % W, y = (i - x) / W, n = 0;
      for (var d = 0; d < 8; d++) {
        var nx = x + ROT.DIRS[8][d][0], ny = y + ROT.DIRS[8][d][1];
        if (nx >= 0 && ny >= 0 && nx < W && ny < H && fn(ny * W + nx)) { n++; }
      }
      return n;
    };
    // Which walkable landmass each square is on (to know what you can reach from home).
    var masses = Overworld._landmasses(cells, W, H), mass = new Int16Array(N).fill(-1);
    var idx = {};
    for (var i0 = 0; i0 < N; i0++) { idx[KEYS[i0]] = i0; }
    masses.forEach(function (m, mi) { m.forEach(function (k) { mass[idx[k]] = mi; }); });
    var homeMass = mass[idx[level.start.join(",")]];
    var free = function (i) {
      var c = cells[KEYS[i]];
      if (c.road || level.pois[KEYS[i]] || c.landmark) { return false; }
      var x = i % W, y = (i - x) / W;
      return x > 2 && y > 2 && x < W - 3 && y < H - 3;
    };
    // The landmass you'd reach it from: its own, or a walkable neighbour's (volcanoes stand on peaks).
    var massOf = function (i) {
      if (mass[i] >= 0) { return mass[i]; }
      var x = i % W, y = (i - x) / W;
      for (var d = 0; d < 8; d++) { var n = (y + ROT.DIRS[8][d][1]) * W + x + ROT.DIRS[8][d][0]; if (mass[n] >= 0) { return mass[n]; } }
      return -1;
    };
    var DRY = { desert: 1, erg: 1, dhill: 1, steppe: 1, shill: 1, savannah: 1 };
    var LOW = { plain: 1, wetland: 1, swamp: 1, floodplain: 1, steppe: 1, tundra: 1, farmland: 1 };
    var volc = {};
    (T.volcanoes || []).forEach(function (v) { volc[v] = true; });
    var bType = function (i) { return T.other[i] >= 0 && T.dist[i] <= 3 * S ? T.info(T.plate[i], T.other[i]).kind : null; };
    var passMid = {};
    (Overworld.passes || []).forEach(function (line) { line.forEach(function (p, i) { passMid[p] = Math.abs(i - line.length / 2) <= line.length / 4 + 1; }); });
    // Where each kind can stand.
    var RULES = {
      volcano: function (i) { return volc[i] && (isPeak(i) || hilly(i)) && ty(i) !== "pass" && nb(i, function (n) { return mass[n] >= 0; }) > 0; },
      canyon: function (i) { return DRY[ty(i)] && (nb(i, function (n) { return flowT(ty(n)); }) > 0 || bType(i) === "divergent" || bType(i) === "transform"); },
      cave: function (i) { return hilly(i) && ty(i) !== "pass" && nb(i, isPeak) >= 2; },
      outcrop: function (i) { var t = ty(i); return (t === "hill" || t === "fhill" || t === "steppe" || t === "plain" || t === "tundra" || t === "uhill" || t === "shill") && lat(i) > 0.2; },
      gorge: function (i) { return hilly(i) && nb(i, function (n) { return flowT(ty(n)); }) > 0 && nb(i, function (n) { return hilly(n) || isPeak(n); }) >= 4; },
      waterfall: function (i) { return !isPeak(i) && !flowT(ty(i)) && nb(i, function (n) { return flowT(ty(n)); }) > 0 && nb(i, function (n) { return isPeak(n) || hilly(n); }) >= 2 && nb(i, function (n) { var t = ty(n); return !isPeak(n) && !hilly(n) && !flowT(t) && !wet(t); }) >= 2; },
      bluehole: function (i) { return !wet(ty(i)) && !isPeak(i) && !flowT(ty(i)) && lat(i) < 0.42 && nb(i, function (n) { return ty(n) === "water"; }) >= 2; },
      saltmarsh: function (i) { return LOW[ty(i)] && lat(i) > 0.22 && lat(i) < 0.75 && nb(i, function (n) { return ty(n) === "water"; }) >= 2; },
      tower: function (i) { var t = ty(i); return (t === "plain" || t === "steppe" || t === "taiga" || t === "savannah" || t === "hill" || t === "fhill" || t === "thill") && nb(i, function (n) { return wet(ty(n)); }) === 0; },
      mpass: function (i) { return passMid[i]; },
      eye: function (i) { var t = ty(i); return t === "desert" || t === "erg" || t === "steppe"; },
      crater: function (i) { var t = ty(i); return (t === "desert" || t === "erg" || t === "dhill" || t === "steppe") && lat(i) < 0.6; }
    };
    var placed = Object.keys(level.pois).map(function (k) { return k.split(",").map(Number); });
    var far = function (i, d) { var x = i % W, y = (i - x) / W; return placed.every(function (p) { return Math.max(Math.abs(p[0] - x), Math.abs(p[1] - y)) >= d; }); };
    var names = {};
    var out = [];
    var self2 = this;
    // The rarest kinds first, so the common ones don't take their spots.
    ["mpass", "eye", "waterfall", "crater", "gorge", "bluehole", "tower", "saltmarsh", "canyon", "outcrop", "volcano", "cave"].forEach(function (type) {
      var rule = RULES[type], cand = [];
      for (var i = 0; i < N; i++) { if (free(i) && rule(i) && massOf(i) >= 0) { cand.push(i); } }
      var want = self2.WANT[type], got = 0;
      var homeFirst = cand.filter(function (i) { return massOf(i) === homeMass; });
      for (var t = 0; t < 300 && got < want && cand.length; t++) {
        var list = !got && homeFirst.length ? homeFirst : cand;
        var i1 = list[Math.floor(ROT.RNG.getUniform() * list.length)];
        if (!free(i1) || !far(i1, t < 200 ? 5 * S : 2 * S)) { continue; } // (closer to others if it must)
        if (type === "eye" && !self2._eyeFits(level, i1, S)) { continue; }
        var poi = self2._put(level, i1, type, names, massOf(i1));
        if (type === "eye") { self2._eyeRings(level, poi, S); }
        placed.push(poi.pos);
        out.push(poi);
        got++;
      }
    });
    level.landmarks = out;
    return out;
  },

  _put: function (level, i, type, names, mass) {
    var W = level.width, x = i % W, y = (i - x) / W, key = x + "," + y, def = this.TYPES[type];
    var used = names[type] = names[type] || [];
    var pool = def.names.filter(function (n) { return used.indexOf(n) < 0; });
    var name = pool.length ? pool[Math.floor(ROT.RNG.getUniform() * pool.length)] : def.names[0] + " " + (used.length + 1);
    used.push(name);
    var under = level.cells[key];
    var poi = { kind: "landmark", type: type, name: name, biome: under.bridgeOver || under.type, pos: [x, y], mass: mass, dark: !!def.dark };
    // Near the sea? (Outcrops by the sea are boulder beaches; salt marshes and blue holes open onto it.)
    poi.shore = Biomes.shoreNear(level.cells, poi.pos, 2);
    var c = Tiles.make("lm_" + type, x, y);
    level.cells[key] = c;
    level.pois[key] = poi;
    return poi;
  },

  // The Eye: rings of rock and sand on the world map round the landmark, several squares across. All
  // the ring squares lead into it.
  EYE_R: function (S) { return Math.max(3, Math.round(1.6 * S)); },
  _eyeFits: function (level, i, S) {
    var W = level.width, x = i % W, y = (i - x) / W, R = this.EYE_R(S);
    for (var dx = -R * 2; dx <= R * 2; dx++) {
      for (var dy = -R; dy <= R; dy++) {
        if (dx * dx / 4 + dy * dy > R * R) { continue; }
        var k = (x + dx) + "," + (y + dy), c = level.cells[k];
        if (!c || !c.passable || c.road || level.pois[k] || c.landmark || /^w(river|stream)$/.test(c.type) || Tiles[c.type].elev) { return false; }
      }
    }
    return true;
  },
  _eyeRings: function (level, poi, S) {
    var R = this.EYE_R(S), x = poi.pos[0], y = poi.pos[1];
    poi.ring = [];
    for (var dx = -R * 2; dx <= R * 2; dx++) {
      for (var dy = -R; dy <= R; dy++) {
        var r = Math.sqrt(dx * dx / 4 + dy * dy);
        if (r > R || (!dx && !dy)) { continue; }
        var k = (x + dx) + "," + (y + dy);
        var band = Math.floor(r / R * 4 + 0.5) % 2;
        var c = Tiles.make(band ? "eyering" : "eyesand", x + dx, y + dy);
        c.landmark = poi;
        level.cells[k] = c;
        poi.ring.push([x + dx, y + dy]);
      }
    }
  },

  // ---- Inside ----

  SIZE: function () { return Town.SIZE; }, // the same size as a town's map

  // The map inside a landmark (made once, the first time you go in).
  generate: function (poi) {
    this.register();
    var W = this.SIZE()[0], H = this.SIZE()[1];
    for (var attempt = 0; attempt < 10; attempt++) {
      var g = new Array(W * H), look = {};
      var ctx = { W: W, H: H, g: g, look: look, poi: poi, land: Town.LANDS[poi.biome] || Town.LANDS.plain, attempt: attempt };
      var dark = !!this.TYPES[poi.type].dark;
      var made = this["_" + poi.type].call(this, ctx);
      if (made === false) { continue; }
      var level = this._finish(ctx, dark);
      if (level) { return level; }
    }
    throw new Error("Could not make the inside of " + poi.name);
  },

  // A noise field in [0, 1] (two octaves).
  _noise: function (scale) {
    var n = new ROT.Noise.Simplex();
    return function (x, y) { return (n.get(x / scale, y / scale) * 0.7 + n.get(x / (scale / 3) + 17, y / (scale / 3) + 5) * 0.3 + 1) / 2; };
  },
  // A smooth wiggle along one axis: f(t) in [0, 1], features about `scale` cells apart.
  _curve: function (scale) {
    var n = new ROT.Noise.Simplex(), off = ROT.RNG.getUniform() * 100;
    return function (t) { return (n.get(t / scale, off) * 0.8 + n.get(t / (scale / 4), off + 50) * 0.2 + 1) / 2; };
  },
  _ground: function (ctx, x, y, cover) {
    var l = ctx.land, r = ROT.RNG.getUniform();
    if (cover && l.cover && r < (l.fill >= 0.3 ? l.fill * 0.5 : l.fill)) { return l.cover; }
    if (cover && l.cover2 && r > 1 - (l.fill2 || 0)) { return l.cover2; }
    return l.ground;
  },
  _fill: function (ctx, fn) {
    for (var y = 0; y < ctx.H; y++) { for (var x = 0; x < ctx.W; x++) { ctx.g[y * ctx.W + x] = fn(x, y); } }
  },
  _disc: function (ctx, cx, cy, rx, ry, type, test) {
    for (var y = Math.floor(cy - ry); y <= cy + ry; y++) {
      for (var x = Math.floor(cx - rx); x <= cx + rx; x++) {
        if (x < 0 || y < 0 || x >= ctx.W || y >= ctx.H) { continue; }
        var dx = (x - cx) / rx, dy = (y - cy) / ry;
        if (dx * dx + dy * dy <= 1 && (!test || test(ctx.g[y * ctx.W + x]))) { ctx.g[y * ctx.W + x] = type; }
      }
    }
  },
  // A wandering line from (x0, y0) heading `ang` for `len` steps, painting width w.
  _wander: function (ctx, x0, y0, ang, len, w, type, test, wobble) {
    var x = x0, y = y0, path = [];
    for (var s = 0; s < len; s++) {
      ang += (ROT.RNG.getUniform() - 0.5) * (wobble || 0.5);
      x += Math.cos(ang); y += Math.sin(ang) * 0.6;
      if (x < 0 || y < 0 || x >= ctx.W || y >= ctx.H) { break; }
      path.push([Math.round(x), Math.round(y)]);
      var ww = typeof w === "function" ? w(s / len) : w;
      for (var ox = -ww; ox <= ww; ox++) {
        for (var oy = -Math.ceil(ww / 2); oy <= Math.ceil(ww / 2); oy++) {
          var px = Math.round(x) + ox, py = Math.round(y) + oy;
          if (px >= 0 && py >= 0 && px < ctx.W && py < ctx.H && (!test || test(ctx.g[py * ctx.W + px]))) { ctx.g[py * ctx.W + px] = type; }
        }
      }
    }
    return path;
  },
  _passable: function (t) { return !!(Tiles[t] && Tiles[t].passable); },

  // Join every sizeable walkable part to the part you arrive in, digging the shortest way: across
  // water a bridge, through rock a trail (or the theme's floor in caves).
  _connect: function (ctx, start, carve) {
    var W = ctx.W, H = ctx.H, N = W * H, g = ctx.g, self = this;
    for (var round = 0; round < 40; round++) {
      var reach = new Uint8Array(N), q = new Int32Array(N), qh = 0, qt = 0;
      reach[start] = 1; q[qt++] = start;
      while (qh < qt) {
        var j = q[qh++], x = j % W, y = (j - x) / W;
        for (var d = 0; d < 8; d++) {
          var nx = x + ROT.DIRS[8][d][0], ny = y + ROT.DIRS[8][d][1], n = ny * W + nx;
          if (nx >= 0 && ny >= 0 && nx < W && ny < H && !reach[n] && this._passable(g[n])) { reach[n] = 1; q[qt++] = n; }
        }
      }
      ctx.reach = reach;
      // The biggest walkable part not reached.
      var seen = new Uint8Array(N), best = null, bestN = 0;
      for (var s = 0; s < N; s++) {
        if (reach[s] || seen[s] || !this._passable(g[s])) { continue; }
        var comp = [s], h = 0;
        seen[s] = 1;
        while (h < comp.length) {
          var c = comp[h++], cx = c % W, cy = (c - cx) / W;
          for (var d2 = 0; d2 < 8; d2++) {
            var mx = cx + ROT.DIRS[8][d2][0], my = cy + ROT.DIRS[8][d2][1], m = my * W + mx;
            if (mx >= 0 && my >= 0 && mx < W && my < H && !seen[m] && !reach[m] && this._passable(g[m])) { seen[m] = 1; comp.push(m); }
          }
        }
        if (comp.length > bestN) { bestN = comp.length; best = comp; }
      }
      if (!best || bestN < 25) { return true; }
      // Shortest 4-way way from the reached part to it.
      var inBest = new Uint8Array(N);
      best.forEach(function (b) { inBest[b] = 1; });
      var prev = new Int32Array(N).fill(-2), q2 = new Int32Array(N), h2 = 0, t2 = 0, hit = -1;
      for (var r = 0; r < N; r++) { if (reach[r]) { prev[r] = -1; q2[t2++] = r; } }
      while (h2 < t2 && hit < 0) {
        var a = q2[h2++], ax = a % W, ay = (a - ax) / W;
        for (var d3 = 0; d3 < 8; d3 += 2) {
          var bx = ax + ROT.DIRS[8][d3][0], by = ay + ROT.DIRS[8][d3][1], b = by * W + bx;
          if (bx < 1 || by < 1 || bx >= W - 1 || by >= H - 1 || prev[b] !== -2) { continue; }
          prev[b] = a;
          if (inBest[b]) { hit = b; break; }
          q2[t2++] = b;
        }
      }
      if (hit < 0) { return false; }
      for (var p = prev[hit]; p >= 0 && !reach[p]; p = prev[p]) {
        if (!this._passable(g[p])) { g[p] = carve(g[p]); delete ctx.look[p]; }
      }
    }
    return true;
  },

  // Turn the plan (ctx.g) into a level: joined up, with chests, monsters and the way in.
  _finish: function (ctx, dark) {
    var W = ctx.W, H = ctx.H, N = W * H, g = ctx.g, poi = ctx.poi, self = this;
    // The way in: for open country, the west edge (near the middle); in the dark, stairs up near the west.
    var start = -1;
    if (ctx.start !== undefined) { start = ctx.start; }
    for (var dx = 0; dx < W && start < 0; dx++) {
      for (var dy = 0; dy < H / 2 && start < 0; dy++) {
        [Math.floor(H / 2) + dy, Math.floor(H / 2) - dy].forEach(function (y) {
          if (start < 0 && y >= 0 && y < H && self._passable(g[y * W + dx])) { start = y * W + dx; }
        });
      }
    }
    if (start < 0) { return null; }
    var carve = ctx.carve || function (t) {
      if (t === "lava" || t === "embers") { return "obsidian"; }
      if (/water|river|tidal|abyss|brine|rapids|cpool|falls/.test(t)) { return "bridge"; }
      if (dark) { return poi.type === "bluehole" ? "bluefloor" : "cavefloor"; }
      return "trail";
    };
    if (!this._connect(ctx, start, carve)) { return null; }
    var reach = ctx.reach;
    var cells = {};
    for (var i = 0; i < N; i++) {
      var x = i % W, y = (i - x) / W, c = Tiles.make(g[i], x, y), lk = ctx.look[i];
      if (lk) { if (lk.ch) { c.ch = lk.ch; } if (lk.fg) { c.fg = lk.fg; } if (lk.bg) { c.bg = lk.bg; } }
      cells[x + "," + y] = c;
    }
    var sx = start % W, sy = (start - sx) / W;
    var level = {
      name: dark ? "dungeon" : "landmark", landmark: poi, townName: poi.name, width: W, height: H, cells: cells, chests: {},
      fog: dark, memory: {}, outdoor: !dark, minutesPerTurn: 1, exitOnEdge: !dark, beings: [], depth: dark ? (poi.type === "bluehole" ? 3 : 2) : 1,
      dungeon: dark ? poi : null, start: [sx, sy]
    };
    if (dark) { cells[sx + "," + sy] = Tiles.make("stairsUp", sx, sy); }
    // Where things can go: reachable open ground, away from the way in.
    var spots = [];
    for (var k = 0; k < N; k++) {
      if (!reach[k] || !this._passable(g[k]) || g[k] === "bridge" || g[k] === "trail") { continue; }
      var kx = k % W, ky = (k - kx) / W;
      if (Math.abs(kx - sx) + Math.abs(ky - sy) >= 20 && kx > 1 && ky > 1 && kx < W - 2 && ky < H - 2) { spots.push(k); }
    }
    level.freeCellsAll = [];
    for (var f = 0; f < N; f++) { if (reach[f] && this._passable(g[f])) { level.freeCellsAll.push((f % W) + "," + ((f - f % W) / W)); } }
    if (spots.length < 40) { return null; }
    if (ctx.treasure) { ctx.treasure = ctx.treasure.filter(function (t) { return reach[t] && self._passable(g[t]) && g[t] !== "bridge"; }); }
    var take = function (pref) {
      var list = pref && pref.length ? pref : spots;
      var j = list[Math.floor(ROT.RNG.getUniform() * list.length)];
      var si = spots.indexOf(j);
      if (si >= 0) { spots.splice(si, 1); }
      if (pref) { var pi = pref.indexOf(j); if (pi >= 0) { pref.splice(pi, 1); } }
      return [j % W, (j - j % W) / W];
    };
    // Treasure: in the dark more, and better the deeper the place.
    var nChests = dark ? (poi.type === "bluehole" ? 9 : 7) : 3;
    for (var ch = 0; ch < nChests; ch++) {
      var p = take(ctx.treasure);
      var box = new Container(ctx.chestName || "Chest", 4, 2);
      Items.fillChest(box, level.depth + (dark ? 0 : 1));
      level.chests[p[0] + "," + p[1]] = box;
    }
    // Monsters: the caves and the blue hole are full of them; out in the open there are a few.
    var weights = dark ? GameMap.MONSTER_WEIGHTS[level.depth - 1] : { giant_rat: 3, goblin: 2 };
    var nMon = dark ? (poi.type === "bluehole" ? 14 : 11) : 3;
    for (var m = 0; m < nMon; m++) {
      var mp = take();
      level.beings.push(new Monster(mp[0], mp[1], ROT.RNG.getWeightedValue(weights), level));
    }
    level.freeCells = spots.map(function (s) { return (s % W) + "," + ((s - s % W) / W); });
    return level;
  },

  // ---- The landmarks, one by one. Each fills ctx.g (tile types) and may colour cells (ctx.look). ----

  _volcano: function (ctx) {
    var W = ctx.W, H = ctx.H, cx = W / 2 + (ROT.RNG.getUniform() - 0.5) * W * 0.1, cy = H / 2, n = this._noise(18), self = this;
    var R = H * 0.46, cold = ctx.land.ground === "snow" || ctx.land.ground === "ice";
    var vents = [];
    this._fill(ctx, function (x, y) {
      var dx = (x - cx) / 2, dy = y - cy, r = Math.sqrt(dx * dx + dy * dy) / R + (n(x, y) - 0.5) * 0.12;
      if (r < 0.07) { return "lava"; }
      if (r < 0.12) { return "cinder"; }
      if (r < 0.16) { return "crag"; }
      if (r < 0.62) {
        var u = ROT.RNG.getUniform();
        if (u < 0.04) { return "crag"; }
        if (u < 0.05) { vents.push(y * W + x); return "vent"; }
        return r < 0.4 ? "cinder" : (cold && r > 0.5 ? "snow" : "ash");
      }
      return r < 0.75 && ROT.RNG.getUniform() < 0.5 ? "ash" : self._ground(ctx, x, y, true);
    });
    // Two gaps in the crater rim, and lava flows down the slopes.
    for (var gap = 0; gap < 2; gap++) {
      var a = ROT.RNG.getUniform() * Math.PI * 2;
      for (var rr = 0.05; rr < 0.2; rr += 0.01) {
        var gx = Math.round(cx + Math.cos(a) * rr * R * 2), gy = Math.round(cy + Math.sin(a) * rr * R);
        for (var o = -1; o <= 1; o++) { var gi = gy * W + gx + o; if (ctx.g[gi] === "crag") { ctx.g[gi] = "cinder"; } }
      }
    }
    var flows = ROT.RNG.getUniformInt(3, 5);
    for (var f = 0; f < flows; f++) {
      var fa = ROT.RNG.getUniform() * Math.PI * 2;
      var p = this._wander(ctx, cx + Math.cos(fa) * 0.12 * R * 2, cy + Math.sin(fa) * 0.12 * R, fa, Math.round(R * (1.2 + ROT.RNG.getUniform())), function (t) { return t < 0.7 ? 1 : 0; }, "lava", function (t) { return t !== "crag"; }, 0.35);
      // Cooled black rock along the edges of the flow.
      p.forEach(function (q) {
        for (var ox = -2; ox <= 2; ox++) { for (var oy = -1; oy <= 1; oy++) {
          var k = (q[1] + oy) * W + q[0] + ox;
          if (k >= 0 && k < W * H && ctx.g[k] !== "lava" && ctx.g[k] !== "crag" && ROT.RNG.getUniform() < 0.6) { ctx.g[k] = "obsidian"; }
        } }
      });
    }
    // Treasure near the crater rim.
    ctx.treasure = [];
    for (var t = 0; t < W * H; t++) {
      var tx = t % W, ty = (t - tx) / W, td = Math.sqrt(Math.pow((tx - cx) / 2, 2) + Math.pow(ty - cy, 2)) / R;
      if (td > 0.17 && td < 0.3 && ctx.g[t] === "cinder") { ctx.treasure.push(t); }
    }
    ctx.chestName = "Obsidian cache";
  },

  // A winding canyon across the map, its walls striped in layers of rock, with trails down from the rim.
  _canyon: function (ctx) {
    var W = ctx.W, H = ctx.H, n = this._noise(40), m = this._noise(12), self = this, cv = this._curve(140), cw = this._curve(60);
    var STRATA = ["#7a3018", "#a04a24", "#c06a34", "#d89058", "#e8b478", "#b0582c", "#8a3a1c", "#d07c44"];
    var mid = function (x) { return H / 2 + (cv(x) - 0.5) * H * 0.9; };
    var floorW = function (x) { return 4 + 6 * cw(x); };
    var wallW = function (x) { return 16 + 12 * cw(x + 300); };
    // Side canyons: shorter branches off the main one, narrowing as they go.
    var sides = [];
    for (var s = 0; s < 4; s++) { var sx = Math.round(W * (0.12 + 0.76 * (s + ROT.RNG.getUniform() * 0.5) / 4)); sides.push({ x: sx, dir: s % 2 ? -1 : 1, len: ROT.RNG.getUniformInt(25, 45), c: this._curve(20) }); }
    this._fill(ctx, function (x, y) {
      var d = Math.abs(y - mid(x)) + (n(x, y) - 0.5) * 3;
      sides.forEach(function (sd) {
        var along = (y - mid(sd.x)) * sd.dir;
        if (along > 0 && along < sd.len + 20) { var cxs = sd.x + (sd.c(along) - 0.5) * 30; d = Math.min(d, Math.abs(x - cxs) * 0.7 + Math.max(0, along - sd.len) * 1.5 + along * 0.08); }
      });
      var fw = floorW(x), ww = wallW(x);
      if (d < 1.2) { return "tstream"; }
      if (d < fw) { return ROT.RNG.getUniform() < 0.04 ? "boulder" : "redsand"; }
      if (d < fw + ww) {
        ctx.look[y * W + x] = { bg: STRATA[Math.floor((d - fw) / 2.2 + n(x, y) * 3) % STRATA.length] };
        return "cliff";
      }
      var u = ROT.RNG.getUniform();
      return u < 0.03 ? "cactus" : u < 0.05 ? "boulder" : "redsand";
    });
    // Trails from the rim to the floor, zigzagging down the walls.
    for (var t = 0; t < 4; t++) {
      var tx = Math.round(W * (0.1 + 0.8 * (t + ROT.RNG.getUniform()) / 4)), side = t % 2 ? 1 : -1;
      var y0 = Math.round(mid(tx) + side * (floorW(tx) + wallW(tx) + 1)), y1 = Math.round(mid(tx));
      var x = tx, y = y0, dir = 1;
      while ((y - y1) * side > 0) {
        for (var z = 0; z < 4; z++) { var k = y * W + x; if (ctx.g[k] === "cliff") { ctx.g[k] = "trail"; delete ctx.look[k]; } x += dir; }
        y -= side; dir = -dir;
        var k2 = y * W + x; if (k2 >= 0 && k2 < W * H && ctx.g[k2] === "cliff") { ctx.g[k2] = "trail"; delete ctx.look[k2]; }
      }
    }
    ctx.treasure = [];
    for (var i = 0; i < W * H; i++) { if (ctx.g[i] === "redsand" && Math.abs((i - i % W) / W - mid(i % W)) < floorW(i % W)) { ctx.treasure.push(i); } }
    ctx.start = Math.round(mid(0) + 2) * W;
  },

  // Organic caverns (cellular automaton), with pools, stalagmites and glowing mushrooms.
  _cave: function (ctx) {
    return this._cavern(ctx, { wall: "cavewall", floor: "cavefloor", pool: "cpool", deco: "stalag", glow: "shroom", fill: 0.47 });
  },
  _bluehole: function (ctx) {
    var r = this._cavern(ctx, { wall: "bluewall", floor: "bluefloor", pool: "brine", deco: "coral", glow: "coral", fill: 0.45 });
    if (r === false) { return false; }
    // The hole itself: a great round shaft of deep water in the middle, ringed by ledges.
    var W = ctx.W, H = ctx.H, cx = W / 2, cy = H / 2;
    this._disc(ctx, cx, cy, 44, 21, "bluefloor");
    this._disc(ctx, cx, cy, 36, 17, "abyss");
    // Deeper toward the middle: darker and darker blue.
    for (var y = 0; y < H; y++) { for (var x = 0; x < W; x++) {
      var k = y * W + x;
      if (ctx.g[k] !== "abyss") { continue; }
      var r = Math.sqrt(Math.pow((x - cx) / 36, 2) + Math.pow((y - cy) / 17, 2));
      ctx.look[k] = { bg: ["#000210", "#020a2a", "#06184a", "#0c2a6a", "#14409a"][Math.min(4, Math.floor(r * 5))] };
    } }
    ctx.chestName = "Sunken chest";
  },
  _cavern: function (ctx, o) {
    var W = ctx.W, H = ctx.H, g = ctx.g;
    // Winding passages (where a noise field crosses zero: long worm-like lines), big chambers
    // (where another is high), then smoothed a few times so the walls are rounded.
    var tun = new ROT.Noise.Simplex(), tun2 = new ROT.Noise.Simplex(), ch = new ROT.Noise.Simplex();
    var open = new Uint8Array(W * H);
    for (var y1 = 0; y1 < H; y1++) {
      for (var x1 = 0; x1 < W; x1++) {
        var a = Math.abs(tun.get(x1 / 60, y1 / 24) + 0.2 * tun.get(x1 / 9, y1 / 5));
        var b = Math.abs(tun2.get(x1 / 45 + 40, y1 / 30) + 0.15 * tun2.get(x1 / 7, y1 / 4));
        var c = ch.get(x1 / 26, y1 / 13) + 0.2 * ch.get(x1 / 6, y1 / 4);
        open[y1 * W + x1] = (a < 0.1 || b < 0.065 || c > 0.6) ? 1 : 0;
      }
    }
    for (var it = 0; it < 2; it++) {
      var nx2 = new Uint8Array(W * H);
      for (var y2 = 1; y2 < H - 1; y2++) {
        for (var x2 = 1; x2 < W - 1; x2++) {
          var k2 = y2 * W + x2, cnt = 0;
          for (var dy2 = -1; dy2 <= 1; dy2++) { for (var dx2 = -1; dx2 <= 1; dx2++) { cnt += open[k2 + dy2 * W + dx2]; } }
          nx2[k2] = cnt >= 6 || (open[k2] && cnt >= 3) ? 1 : 0;
        }
      }
      open = nx2;
    }
    var n = this._noise(25);
    this._fill(ctx, function (x, y) {
      if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1 || !open[y * W + x]) { return o.wall; }
      var u = ROT.RNG.getUniform(), nv = n(x, y);
      if (nv > 0.8) { return o.pool; }
      if (u < 0.025) { return o.deco; }
      if (nv < 0.25 && u < 0.08) { return o.glow; }
      return o.floor;
    });
    // Arrive on the west side.
    for (var x0 = 2; x0 < W / 3; x0++) {
      for (var dy = 0; dy < H / 2; dy++) {
        var y0 = Math.floor(H / 2) + (dy % 2 ? -1 : 1) * Math.ceil(dy / 2);
        if (g[y0 * W + x0] === o.floor) { ctx.start = y0 * W + x0; return true; }
      }
    }
    return false;
  },

  // Limestone tors on a grassy hillside, or perfectly round boulders on a beach.
  _outcrop: function (ctx) {
    var W = ctx.W, H = ctx.H, self = this, beach = !!ctx.poi.shore;
    if (beach) {
      var n = this._noise(30);
      this._fill(ctx, function (x, y) {
        var sea = H * 0.72 + (n(x, 0) - 0.5) * 14;
        if (y > sea) { return "deepwater"; }
        if (y > sea - 16) { return ROT.RNG.getUniform() < 0.02 ? "shrub" : "sand"; }
        return self._ground(ctx, x, y, true);
      });
      // The boulders: round, scattered along the beach, some half in the surf.
      for (var b = 0; b < 46; b++) {
        var bx = ROT.RNG.getUniformInt(6, W - 7), r = ROT.RNG.getUniformInt(1, 3);
        var by = Math.round(H * 0.72 + (n(bx, 0) - 0.5) * 14 - ROT.RNG.getUniformInt(-2, 12));
        this._disc(ctx, bx, by, r * 1.8, r, "sphere");
      }
      ctx.chestName = "Washed-up chest";
    } else {
      this._fill(ctx, function (x, y) { return ROT.RNG.getUniform() < 0.03 ? "shrub" : "tussock"; });
      // Clusters of great rounded rocks, big ones in the middle of each cluster.
      for (var c = 0; c < 9; c++) {
        var cx = ROT.RNG.getUniformInt(30, W - 30), cy = ROT.RNG.getUniformInt(15, H - 15);
        for (var k = 0; k < 14; k++) {
          var rr = Math.max(1, Math.round(ROT.RNG.getUniformInt(1, 6) * (1 - k / 18)));
          this._disc(ctx, cx + ROT.RNG.getUniformInt(-26, 26), cy + ROT.RNG.getUniformInt(-11, 11), rr * 1.9, rr, "limestone");
        }
      }
    }
  },

  // A river in a deep narrow cleft between high cliffs; a ledge path along it and a rope bridge.
  _gorge: function (ctx) {
    var W = ctx.W, H = ctx.H, n = this._curve(110), m = this._noise(9), self = this;
    var mid = function (x) { return H / 2 + (n(x) - 0.5) * H * 0.6; };
    var bridges = [Math.round(W * 0.3 + ROT.RNG.getUniform() * W * 0.1), Math.round(W * 0.65 + ROT.RNG.getUniform() * W * 0.1)];
    this._fill(ctx, function (x, y) {
      var d = y - mid(x), ad = Math.abs(d), rw = 1.5 + m(x, 0) * 1.5;
      if (ad < rw) { return ROT.RNG.getUniform() < 0.15 ? "rapids" : "triver"; }
      if (d > rw && d < rw + 1.2) { return "trail"; } // the ledge, just above the water on the south side
      if (ad < rw + 14 + 8 * m(x, 40)) {
        var dk = Math.min(1, (ad - rw) / 14); // darker deeper down
        ctx.look[y * W + x] = { bg: ["#2a221c", "#3a3028", "#4a3e32", "#5a4c3e", "#6a5a4a"][Math.min(4, Math.floor(dk * 5))], fg: "#9a8a78" };
        return "cliff";
      }
      return self._ground(ctx, x, y, true);
    });
    bridges.forEach(function (bx) {
      var y0 = Math.round(mid(bx));
      for (var y = 0; y < H; y++) {
        var k = y * ctx.W + bx;
        if (/triver|rapids/.test(ctx.g[k])) { ctx.g[k] = "bridge"; }
      }
    });
    ctx.treasure = [];
    for (var i = 0; i < W * H; i++) { if (ctx.g[i] === "trail") { ctx.treasure.push(i); } }
    ctx.chestName = "Lost pack";
  },

  // A river runs south off a line of cliffs: the falls, a plunge pool in spray, the river below.
  _waterfall: function (ctx) {
    var W = ctx.W, H = ctx.H, n = this._curve(70), rc = this._curve(25), m = this._noise(8), self = this;
    var cliffY = function (x) { return H * 0.36 + (n(x) - 0.5) * 22; };
    var rx = W / 2 + (ROT.RNG.getUniform() - 0.5) * W * 0.2;
    var river = function (y) { var t = Math.abs(y - cliffY(rx) - 4) / 30; return rx + (rc(y) - 0.5) * 34 * Math.min(1, t); };
    var poolY = cliffY(rx) + 16;
    this._fill(ctx, function (x, y) {
      var cy = cliffY(x), dx = x - river(y);
      var pr = Math.sqrt(Math.pow((x - rx) / 2.2, 2) + Math.pow(y - poolY, 2));
      if (y >= cy - 3 && y <= cy + 6 + 4 * m(x, 0)) {
        if (Math.abs(x - rx) <= 5) { return "falls"; }
        ctx.look[y * W + x] = { bg: ["#6a5a4a", "#5a4c3e", "#4a3e32", "#3a3028"][Math.min(3, Math.floor((y - cy + 3) / 3))], fg: "#a89880" };
        return "cliff";
      }
      if (y < cy - 3 && ROT.RNG.getUniform() < 0.06) { return "boulder"; } // the rockier upland above the falls
      if (pr < 9) { return "deepwater"; }
      if (pr < 15 && y > cy) { return "mist"; }
      if (Math.abs(dx) < 2.2) { return "triver"; }
      return self._ground(ctx, x, y, true);
    });
    // A hollow behind the falls, with something in it.
    ctx.treasure = [];
    var hy = Math.round(cliffY(rx) + 1);
    for (var hx = Math.round(rx) - 4; hx <= Math.round(rx) + 4; hx++) { ctx.g[hy * W + hx] = "cavefloor"; ctx.treasure.push(hy * W + hx); }
    ctx.g[(hy + 1) * W + Math.round(rx) - 6] = "trail";
    for (var t = 0; t < 8; t++) { ctx.g[(hy + 1 + t) * W + Math.round(rx) - 6] = ctx.g[(hy + 1 + t) * W + Math.round(rx) - 6] === "deepwater" ? "deepwater" : "trail"; }
    // Bridges over the river above and below the falls.
    [Math.round(cliffY(rx) * 0.4), Math.round(H * 0.85)].forEach(function (by) {
      for (var x = 0; x < W; x++) { var k = by * W + x; if (ctx.g[k] === "triver") { ctx.g[k] = "bridge"; } }
    });
    // A switchback trail up the cliffs to one side.
    var tx = Math.round(rx + (ROT.RNG.getUniform() < 0.5 ? -1 : 1) * W * 0.25);
    for (var y = Math.round(cliffY(tx)) - 3; y <= Math.round(cliffY(tx)) + 8; y++) {
      var xx = tx + (y % 4 < 2 ? 0 : 1);
      if (ctx.g[y * W + xx] === "cliff") { ctx.g[y * W + xx] = "trail"; }
    }
    ctx.chestName = "Chest behind the falls";
  },

  // Flat salt meadows cut by branching tidal creeks, white salt pans, the sea along one side.
  _saltmarsh: function (ctx) {
    var W = ctx.W, H = ctx.H, n = this._noise(45), e = this._curve(60), self = this;
    var seaY = function (x) { return H * 0.84 + (e(x) - 0.5) * 14; };
    this._fill(ctx, function (x, y) {
      if (y > seaY(x)) { return "deepwater"; }
      if (y > seaY(x) - 6) { return "mudflat"; }
      var v = n(x, y);
      if (v > 0.7) { return "saltpan"; }
      if (v < 0.3) { return "reeds"; }
      return ROT.RNG.getUniform() < 0.05 ? "marsh" : "saltgrass";
    });
    // Creeks: from the sea inland, branching and narrowing.
    var self2 = this;
    var creek = function (x, y, ang, len, w, depth) {
      var p = self2._wander(ctx, x, y, ang, len, w, w >= 1 ? "tidal" : "mudflat", function (t) { return t !== "deepwater"; }, 0.6);
      p.forEach(function (q) { for (var ox = -w - 2; ox <= w + 2; ox++) { var k = q[1] * ctx.W + q[0] + ox; if (ctx.g[k] === "saltgrass" || ctx.g[k] === "saltpan") { ctx.g[k] = "mudflat"; } } }); // muddy banks
      if (depth > 0) {
        for (var b = 0; b < 2; b++) {
          var at = p[Math.floor(p.length * (0.3 + 0.4 * ROT.RNG.getUniform()))];
          if (at) { creek(at[0], at[1], ang + (b ? 0.9 : -0.9) + (ROT.RNG.getUniform() - 0.5) * 0.4, len * 0.6, Math.max(0, w - 1), depth - 1); }
        }
      }
    };
    for (var c = 0; c < 4; c++) {
      var cx = W * (0.12 + 0.76 * (c + ROT.RNG.getUniform() * 0.6) / 4);
      creek(cx, seaY(cx), -Math.PI / 2 + (ROT.RNG.getUniform() - 0.5) * 0.8, 90, 2, 3);
    }
    ctx.chestName = "Smuggler's cache";
  },

  // A great column of rock on a talus apron, pine woods and grassland round it.
  _tower: function (ctx) {
    var W = ctx.W, H = ctx.H, cx = W / 2, cy = H / 2, n = this._noise(14), self = this;
    var SHADES = ["#6a5844", "#7a6650", "#5e4e3c", "#86705a"];
    this._fill(ctx, function (x, y) {
      var r = Math.sqrt(Math.pow((x - cx) / 2, 2) + Math.pow(y - cy, 2)) + (n(x, y) - 0.5) * 3;
      if (r < 17) { ctx.look[y * W + x] = { bg: SHADES[Math.floor(x / 2) % SHADES.length] }; return "column"; }
      if (r < 27) { return ROT.RNG.getUniform() < 0.1 + (27 - r) / 60 ? "boulder" : "talus"; }
      if (r < 52 && ROT.RNG.getUniform() < 0.4) { return ctx.land.ground === "snow" ? "pine" : "tree"; }
      return self._ground(ctx, x, y, r > 60);
    });
    ctx.treasure = [];
    for (var i = 0; i < W * H; i++) { if (ctx.g[i] === "talus") { ctx.treasure.push(i); } }
    ctx.chestName = "Climber's cache";
  },

  // A narrow valley winding between the peaks from west to east, over a col with a cairn.
  _mpass: function (ctx) {
    var W = ctx.W, H = ctx.H, n = this._curve(120), m = this._noise(10), pk = this._noise(14), self = this;
    var mid = function (x) { return H / 2 + (n(x) - 0.5) * H * 0.6; };
    var col = Math.round(W * (0.4 + ROT.RNG.getUniform() * 0.2));
    this._fill(ctx, function (x, y) {
      var w = 3 + 7 * m(x, 0) * Math.min(1, Math.abs(x - col) / 50);
      var d = Math.abs(y - mid(x));
      var high = 1 - Math.abs(x - col) / W;
      if (d < w) { return ROT.RNG.getUniform() < 0.05 ? "boulder" : high > 0.8 ? "snow" : "scree"; }
      if (d < w + 3 && ROT.RNG.getUniform() < 0.5) { return "scree"; }
      // The peaks: grey rock, white with snow higher up (further from the way through).
      var hgt = (d - w) / 25 + (pk(x, y) - 0.5) * 0.6 + high * 0.4;
      if (hgt > 0.75) { ctx.look[y * W + x] = { bg: "#c8d0d8", fg: "#ffffff" }; }
      else if (hgt > 0.45) { ctx.look[y * W + x] = { bg: "#5a5a60", fg: "#c8c8d0" }; }
      else { ctx.look[y * W + x] = { bg: "#3a3634", fg: "#8a8078" }; }
      return "crag";
    });
    // Side valleys that go nowhere, frozen tarns, the cairn at the top.
    for (var s = 0; s < 5; s++) {
      var sx = ROT.RNG.getUniformInt(20, W - 20);
      this._wander(ctx, sx, mid(sx), (ROT.RNG.getUniform() < 0.5 ? -1 : 1) * Math.PI / 2 + (ROT.RNG.getUniform() - 0.5), ROT.RNG.getUniformInt(15, 35), 1, "scree", null, 0.4);
    }
    for (var t = 0; t < 3; t++) { var tx = ROT.RNG.getUniformInt(30, W - 30); this._disc(ctx, tx, mid(tx), 4, 2, "ice"); }
    var cy = Math.round(mid(col));
    ctx.g[(cy - 1) * W + col] = "cairn";
    ctx.treasure = [];
    for (var i = -8; i <= 8; i++) { var k = cy * W + col + i; if (Tiles[ctx.g[k]].passable) { ctx.treasure.push(k); } }
    ctx.chestName = "Traveller's cache";
    ctx.start = Math.round(mid(0)) * W;
  },

  // Rings of rock round a low dome, sand between; each ring has gaps worn through it.
  _eye: function (ctx) {
    var W = ctx.W, H = ctx.H, cx = W / 2, cy = H / 2, n = this._noise(20);
    var R = H * 0.46, gaps = [];
    for (var r = 0; r < 6; r++) { gaps.push([ROT.RNG.getUniform() * Math.PI * 2, ROT.RNG.getUniform() * Math.PI * 2]); }
    this._fill(ctx, function (x, y) {
      var dx = (x - cx) / 2, dy = y - cy, rr = Math.sqrt(dx * dx + dy * dy) / R + (n(x, y) - 0.5) * 0.04;
      if (rr < 0.06) { return "rock"; }
      if (rr > 1.02) { return ROT.RNG.getUniform() < 0.05 ? "dune" : "sand"; }
      var band = rr * 6, ring = Math.floor(band), frac = band - ring;
      if (frac > 0.62 && frac < 0.86) {
        var a = Math.atan2(dy, dx);
        var open = (gaps[ring] || []).some(function (ga) { var d = Math.abs(((a - ga + Math.PI * 3) % (Math.PI * 2)) - Math.PI); return d < 0.12; });
        return open ? "rim" : "ridge";
      }
      return ROT.RNG.getUniform() < 0.03 ? "boulder" : "sand";
    });
    ctx.treasure = [];
    for (var i = 0; i < W * H; i++) {
      var x = i % W, y = (i - x) / W, d = Math.sqrt(Math.pow((x - cx) / 2, 2) + Math.pow(y - cy, 2)) / R;
      if (d > 0.07 && d < 0.14 && ctx.g[i] === "sand") { ctx.treasure.push(i); }
    }
    ctx.chestName = "Ancient cache";
  },

  // A crater in the desert, full of fires that never go out.
  _crater: function (ctx) {
    var W = ctx.W, H = ctx.H, cx = W / 2, cy = H / 2, n = this._noise(6), self = this;
    this._fill(ctx, function (x, y) {
      var r = Math.sqrt(Math.pow((x - cx) / 2, 2) + Math.pow(y - cy, 2)) + (n(x, y) - 0.5) * 2.5;
      if (r < 16) { return ROT.RNG.getUniform() < 0.45 ? "fire" : "embers"; }
      if (r < 19) { return "crag"; }
      if (r < 25) { return ROT.RNG.getUniform() < 0.08 ? "boulder" : "rim"; }
      return ROT.RNG.getUniform() < 0.03 ? "boulder" : (ctx.land.ground === "snow" ? "steppegr" : "sand");
    });
    // Smaller collapsed pits nearby (cold ones, and one more that smoulders), and old tracks.
    for (var p = 0; p < 4; p++) {
      var px = cx + (ROT.RNG.getUniform() < 0.5 ? -1 : 1) * ROT.RNG.getUniformInt(60, 150), py = ROT.RNG.getUniformInt(20, H - 20), pr = ROT.RNG.getUniformInt(4, 8);
      this._disc(ctx, px, py, pr * 2 + 4, pr + 2, "rim");
      this._disc(ctx, px, py, pr * 2, pr, p ? "crag" : "embers");
    }
    this._wander(ctx, 0, cy + 20, 0, W, 0, "trail", function (t) { return t === "sand" || t === "steppegr"; }, 0.15);
    ctx.chestName = "Scorched chest";
  }
};
