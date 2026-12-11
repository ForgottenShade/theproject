// Climate and land on the world map. Overworld grows the landforms (sea, lowland, hills, peaks) and the
// rivers; then Biomes.apply turns them into kinds of land by temperature and moisture:
//   temperature: hottest at the equator (the middle row of the map), coldest at the top and bottom
//     edges (the poles); hills are a little cooler and peaks cooler still; a little noise.
//   moisture: noise, plus wet near the coast, near rivers and along the equator, and a dry belt
//     either side of the tropics (where the world's great deserts lie).
//   hot:       erg (extreme desert) < desert < savannah < jungle < swamp, from dry to wet;
//              desert hills and desert mountains where it's dry, terraced hills where it's wet
//   temperate: desert < steppe < grassland < wetland < swamp; terraced hills on warm wet hills
//   cold:      steppe < taiga < wetland
//   polar:     tundra, and glacier nearest the poles; snowy peaks
// Then: floodplains along the rivers (even through deserts), lakes (water that doesn't reach the
// map edge and isn't huge), tropical islands (small bits of land in warm seas; a few are raised if
// there are none), and farmland round the towns once they're placed (Biomes.farmland).
// Towns are built to match the land they stand on (Town.LANDS in src/game/Town.js).
var Biomes = {
  // Kinds of land on the world map. minutes: a step's time; block: how much it hides what's behind it
  // (Sight.world); town: a town can stand here; road: what building a road across it costs.
  LAND: {
    water:      { name: "Sea",              ch: "~", fg: "#5aa0e8", bg: "#12305a", vary: 18, passable: false },
    lake:       { name: "Lake",             ch: "~", fg: "#8ac8f0", bg: "#1c4a7a", vary: 14, passable: false },
    plain:      { name: "Grassland",        ch: ".", fg: "#8fd07a", bg: "#1d3a1a", vary: 10, alt: '"', minutes: 8, town: true },
    hill:       { name: "Hills",            ch: "n", fg: "#c8ac6a", bg: "#3a3418", vary: 12, minutes: 10, block: 0.5, town: true, road: 2.5, elev: "hill" },
    mountain:   { name: "Mountains",        ch: "^", fg: "#e8e8e8", bg: "#56524e", vary: 14, passable: false, block: 1, peak: true },
    desert:     { name: "Desert",           ch: ".", fg: "#f0d890", bg: "#8a7032", vary: 10, alt: ",", minutes: 10, town: true, road: 1.5 },
    erg:        { name: "Sand sea",         ch: "~", fg: "#ffe6a8", bg: "#b08a3c", vary: 10, minutes: 15, road: 3 },
    dhill:      { name: "Desert hills",     ch: "n", fg: "#f0c080", bg: "#7a5626", vary: 10, minutes: 13, block: 0.5, town: true, road: 2.5, elev: "hill" },
    dmountain:  { name: "Desert mountains", ch: "^", fg: "#f4dcb4", bg: "#7a5e3e", vary: 12, passable: false, block: 1, peak: true },
    savannah:   { name: "Savannah",         ch: '"', fg: "#e0c860", bg: "#5c5220", vary: 10, alt: "♣", minutes: 8, town: true },
    floodplain: { name: "Floodplain",       ch: '"', fg: "#a8e878", bg: "#2c5222", vary: 10, alt: ".", minutes: 8, town: true },
    jungle:     { name: "Jungle",           ch: "♣", fg: "#3ad050", bg: "#0e3a12", vary: 14, alt: "♠", minutes: 15, block: 0.25, town: true, road: 2.5 },
    terraced:   { name: "Terraced hills",   ch: "≡", fg: "#b0d870", bg: "#3c4c1c", vary: 10, minutes: 10, block: 0.5, town: true, road: 2, elev: "hill" },
    taiga:      { name: "Taiga",            ch: "♠", fg: "#4aa070", bg: "#18302a", vary: 12, minutes: 10, block: 0.25, town: true, road: 1.8 },
    tundra:     { name: "Tundra",           ch: ".", fg: "#d0d8d0", bg: "#4a5652", vary: 10, alt: "'", minutes: 8, town: true },
    glacier:    { name: "Glacier",          ch: "░", fg: "#f0f8ff", bg: "#9ab8d0", vary: 8, minutes: 20, road: 4 },
    snowpeak:   { name: "Snowy peaks",      ch: "^", fg: "#ffffff", bg: "#8a9ab0", vary: 10, passable: false, block: 1, peak: true },
    steppe:     { name: "Steppe",           ch: '"', fg: "#c8c488", bg: "#4a4a2a", vary: 10, alt: ".", minutes: 8, town: true },
    wetland:    { name: "Wetlands",         ch: '"', fg: "#78c8a8", bg: "#1e4238", vary: 12, alt: "~", minutes: 13, town: true, road: 2 },
    swamp:      { name: "Swamp",            ch: "~", fg: "#90b060", bg: "#1e301c", vary: 12, alt: "♣", minutes: 15, town: true, road: 3 },
    farmland:   { name: "Farmland",         ch: "≈", fg: "#e0c860", bg: "#3d3a16", vary: 10, minutes: 8, town: true },
    island:     { name: "Tropical island",  ch: ".", fg: "#ffe8a0", bg: "#8a7a40", vary: 10, alt: "♣", minutes: 8 },
    // Hill and mountain kinds for more climates (the plate boundaries raise hills everywhere).
    jhill:      { name: "Jungle hills",     ch: "n", fg: "#40d058", bg: "#174a18", vary: 12, alt: "♠", minutes: 18, block: 0.6, town: true, road: 3, elev: "hill" },
    shill:      { name: "Savannah hills",   ch: "n", fg: "#e0c060", bg: "#64541e", vary: 10, minutes: 10, block: 0.5, town: true, road: 2.5, elev: "hill" },
    fhill:      { name: "Wooded hills",     ch: "n", fg: "#5cc060", bg: "#24401c", vary: 12, alt: "♣", minutes: 13, block: 0.6, town: true, road: 2.5, elev: "hill" },
    thill:      { name: "Taiga hills",      ch: "n", fg: "#5aa880", bg: "#23382f", vary: 12, alt: "♠", minutes: 13, block: 0.6, town: true, road: 2.5, elev: "hill" },
    uhill:      { name: "Fells",            ch: "n", fg: "#d8e0d8", bg: "#57625c", vary: 10, minutes: 10, block: 0.5, town: true, road: 2.5, elev: "hill" },
    jmountain:  { name: "Cloud forest peaks", ch: "^", fg: "#90e8a0", bg: "#2e5a3a", vary: 12, passable: false, block: 1, peak: true },
    // A way over a mountain range (Overworld._passes): slow, steep, but you can cross.
    pass:       { name: "Mountain pass",    ch: "\u2229", fg: "#f0e8d8", bg: "#6a625a", vary: 8, minutes: 20, block: 0.5, road: 5, elev: "hill" }
  },

  // Put the kinds of land into Tiles, so Tiles.make knows them.
  register: function () {
    for (var k in this.LAND) {
      var d = this.LAND[k], t = Tiles[k] || {};
      Tiles[k] = Object.assign(t, d, { passable: d.passable !== false });
    }
  },

  name: function (type) { var d = this.LAND[type]; return d ? d.name : null; },

  // ty: the kinds of land by index (y * W + x): "water", "plain", "hill", "mountain", "pass" and the
  // rivers; changed in place.
  apply: function (ty, W, H, S) {
    this.register();
    var N = W * H;
    var noise = new ROT.Noise.Simplex();
    var n = function (x, y, sx, sy, off) { return noise.get(x / sx + off, y / sy + off); };

    // Seas and lakes: water that touches the edge of the map, or is huge, is sea.
    var form = new Uint8Array(N);
    for (var i = 0; i < N; i++) { form[i] = ty[i] === "water" ? 0 : 1; }
    var wc = Tectonics.waterComps(W, H, form);
    for (var j = 0; j < N; j++) { var c = wc.comp[j]; if (c >= 0 && !wc.edge[c] && wc.sizes[c] < 300 * S * S) { ty[j] = "lake"; } }

    // How far each cell is from water, and from a river.
    var D = Tectonics.distance;
    var toWater = D.call(Tectonics, W, H, function (k) { return ty[k] === "water" || ty[k] === "lake"; }, null, 6 * S);
    var toRiver = D.call(Tectonics, W, H, function (k) { return ty[k] === "wriver"; }, null, 2 * S);
    var toFlow = D.call(Tectonics, W, H, function (k) { return ty[k] === "wriver" || ty[k] === "wstream"; }, null, 2 * S);

    // World temperature and rainfall from the new game setup (src/game/WorldSetup.js).
    var SET = typeof WorldSetup !== "undefined" ? WorldSetup.get() : { temp: 0, rain: 0 };
    var dT = SET.temp * (typeof WorldSetup !== "undefined" ? WorldSetup.TEMP_BIOME : 0), dW = SET.rain * (typeof WorldSetup !== "undefined" ? WorldSetup.RAIN_BIOME : 0);
    for (var key = 0; key < N; key++) {
      var t0 = ty[key];
      if (t0 !== "plain" && t0 !== "hill" && t0 !== "mountain") { continue; }
      var x = key % W, y = (key - x) / W;
      var lat = Math.abs(y + 0.5 - H / 2) / (H / 2);
      var temp = 1 - lat * 0.98 + 0.1 * n(x, y, 22 * S, 14 * S, 50) - (t0 === "hill" ? 0.06 : t0 === "mountain" ? 0.14 : 0) + dT;
      var wet = 0.5 + 0.32 * n(x, y, 16 * S, 9 * S, 0)
        + 0.18 * Math.max(0, 1 - toWater[key] / (6 * S))
        + 0.12 * Math.max(0, 1 - toFlow[key] / (2 * S))
        + 0.18 * Math.max(0, 1 - lat / 0.22)
        - 0.34 * Math.max(0, 1 - Math.abs(lat - 0.32) / 0.17) + dW;
      var type = this.pick(t0, temp, wet);
      if (toRiver[key] <= 2 * S && t0 === "plain" && temp >= 0.4 && type !== "swamp") { type = "floodplain"; } // rivers flood their banks
      ty[key] = type;
    }
    this._islands(ty, W, H, S);
  },

  // The kind of land for a landform (plain / hill / mountain) at a temperature and moisture (0-1-ish).
  pick: function (form, temp, wet) {
    if (temp < 0.08) { return form === "mountain" ? "snowpeak" : "glacier"; }
    if (temp < 0.2) { return form === "mountain" ? "snowpeak" : form === "hill" ? "uhill" : "tundra"; }
    if (temp < 0.42) {
      if (form === "mountain") { return "snowpeak"; }
      if (form === "hill") { return wet < 0.45 ? "hill" : "thill"; }
      return wet < 0.32 ? "steppe" : wet < 0.72 ? "taiga" : "wetland";
    }
    if (temp < 0.68) {
      if (form === "mountain") { return wet < 0.3 ? "dmountain" : "mountain"; }
      if (form === "hill") { return wet < 0.26 ? "dhill" : wet > 0.62 && temp > 0.55 ? "terraced" : wet > 0.5 ? "fhill" : "hill"; }
      return wet < 0.2 ? "desert" : wet < 0.38 ? "steppe" : wet < 0.64 ? "plain" : wet < 0.8 || temp < 0.56 ? "wetland" : "swamp";
    }
    if (form === "mountain") { return wet < 0.36 ? "dmountain" : wet > 0.68 ? "jmountain" : "mountain"; }
    if (form === "hill") { return wet < 0.36 ? "dhill" : wet < 0.55 ? "shill" : wet > 0.74 ? "jhill" : "terraced"; }
    return wet < 0.16 ? "erg" : wet < 0.34 ? "desert" : wet < 0.55 ? "savannah" : wet < 0.82 ? "jungle" : "swamp";
  },

  // Small bits of land in warm seas are tropical islands. If there are none, raise a few.
  _islands: function (ty, W, H, S) {
    var N = W * H;
    var land = function (k) { return ty[k] !== "water" && ty[k] !== "lake"; };
    var seen = new Uint8Array(N), found = 0, q = new Int32Array(N);
    var warm = function (y) { return Math.abs(y + 0.5 - H / 2) / (H / 2) < 0.32; };
    for (var k = 0; k < N; k++) {
      if (!land(k) || seen[k]) { continue; }
      var qh = 0, qt = 0;
      seen[k] = 1; q[qt++] = k;
      while (qh < qt) {
        var j = q[qh++], x = j % W, y = (j - x) / W;
        for (var dy = -1; dy <= 1; dy++) { for (var dx = -1; dx <= 1; dx++) {
          var nx = x + dx, ny = y + dy, nk = ny * W + nx;
          if (nx >= 0 && ny >= 0 && nx < W && ny < H && !seen[nk] && land(nk)) { seen[nk] = 1; q[qt++] = nk; }
        } }
      }
      if (qt >= 80 * S * S || !warm((k - k % W) / W)) { continue; }
      for (var m = 0; m < qt; m++) { if (!Tiles[ty[q[m]]].peak && ty[q[m]] !== "pass") { ty[q[m]] = "island"; } }
      found++;
    }
    if (found >= 2) { return; }
    // Raise some: open warm sea at least 5 squares (x S) from any land.
    var toLand = Tectonics.distance(W, H, land, null, 6 * S);
    var sea = [];
    for (var s = 0; s < N; s++) {
      var sx = s % W, sy = (s - sx) / W;
      if (ty[s] === "water" && warm(sy) && toLand[s] >= 5 * S && sx > 4 * S && sx < W - 4 * S) { sea.push(s); }
    }
    for (var mm = 0; mm < 3 && sea.length; mm++) {
      var c0 = sea[Math.floor(ROT.RNG.getUniform() * sea.length)], cx = c0 % W, cy = (c0 - cx) / W;
      var r = ROT.RNG.getUniformInt(1, 2) * S;
      for (var ox = -r - 1; ox <= r + 1; ox++) {
        for (var oy = -r; oy <= r; oy++) {
          var ix = cx + ox, iy = cy + oy, ik = iy * W + ix;
          if (ix >= 0 && iy >= 0 && ix < W && iy < H && ty[ik] === "water" && ox * ox / 1.6 + oy * oy <= r * r + ROT.RNG.getUniform() * r) { ty[ik] = "island"; }
        }
      }
      sea = sea.filter(function (k3) { var x3 = k3 % W, y3 = (k3 - x3) / W; return Math.max(Math.abs(x3 - cx), Math.abs(y3 - cy)) > 12 * S; });
    }
  },

  // Fields round every town on good farming land, thinning out with distance.
  FERTILE: { plain: 1, floodplain: 1, savannah: 0.6, steppe: 0.6, wetland: 0.5, taiga: 0.3, hill: 0.4, fhill: 0.3, shill: 0.3 },
  farmland: function (cells, towns, S) {
    var R = 3 * S;
    var self = this;
    towns.forEach(function (t) {
      var made = 0;
      for (var dx = -R; dx <= R; dx++) {
        for (var dy = -R; dy <= R; dy++) {
          var k = (t.pos[0] + dx) + "," + (t.pos[1] + dy), c = cells[k];
          if (!c || c.road || !self.FERTILE[c.type] || (!dx && !dy)) { continue; }
          var dd = Math.max(Math.abs(dx), Math.abs(dy));
          if (ROT.RNG.getUniform() < self.FERTILE[c.type] * (0.85 - 0.6 * dd / R)) { cells[k] = Tiles.make("farmland", t.pos[0] + dx, t.pos[1] + dy); made++; }
        }
      }
      t.farmland = made;
    });
  },

  // A lake or the sea within r squares of a town: { kind: "lake" | "sea", side: "north" | ... } or null.
  shoreNear: function (cells, pos, r) {
    var best = null, bd = Infinity;
    for (var dx = -r; dx <= r; dx++) {
      for (var dy = -r; dy <= r; dy++) {
        var c = cells[(pos[0] + dx) + "," + (pos[1] + dy)];
        if (!c || (c.type !== "water" && c.type !== "lake")) { continue; }
        var d = Math.max(Math.abs(dx), Math.abs(dy));
        if (d < bd) { bd = d; best = { kind: c.type === "lake" ? "lake" : "sea", side: Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? "east" : "west") : (dy > 0 ? "south" : "north") }; }
      }
    }
    return best;
  }
};
Biomes.register();
