// Terrain relief: light falls from the upper left (north-west), so ground facing it is a little
// brighter, ground facing away a little darker, and tall things cast a short shadow down and to the
// right onto lower ground. Game.render multiplies each square's colours by Terrain.shade(level).
//   World map: a height for every square, from the plates' elevation and relief (Tectonics) and the
//     kind of land (plains low, hills higher, peaks highest); water is flat.
//   Towns, ground level, sites and open landmarks: tall features only. Trees, rocks, boulders, crags,
//     hedges and buildings (walls and roofs) stand up from flat ground.
var Terrain = {
  // Height of a tall feature on a local map, in squares (how far its shadow reaches, roughly).
  TALL: {
    tree: 1.2, jtree: 1.5, pine: 1.4, palm: 1.3, acacia: 1.1, mangrove: 1, ptree: 1.1, yew: 1.1, shroom: 0.6,
    rock: 1.3, crag: 1.8, cliff: 2, snowcap: 1.6, limestone: 1.6, ridge: 1.4, stalag: 1, column: 2, menhir: 1.6, monstone: 1.6,
    boulder: 0.6, cactus: 0.7, hedge: 0.8, talus: 0.3, tent: 0.8, mstall: 0.6, cstatue: 1.2, statue: 1.2, timber: 0.5,
    grave: 0.4, sphere: 1.2
  },
  WALL: 2.2,   // walls and roofs of buildings
  LIGHT: 0.16, // how much a slope brightens or darkens (world map)
  SHADOW: 0.3, // how dark a full shadow is

  reset: function (level) { if (level) { level._shade = null; } },
  applies: function (level) { return !!level && (level === Game.overworld || (level.outdoor && !level.fog && !level.ground)); },

  // Heights for a level, by index (y * W + x).
  heights: function (level) {
    var W = level.width, H = level.height, h = new Float32Array(W * H), self = this;
    if (level === Game.overworld) {
      var T = level.tect;
      for (var i = 0; i < W * H; i++) {
        var x = i % W, c = level.cells[x + "," + ((i - x) / W)];
        if (!c) { continue; }
        var t = Tiles[c.type] || {};
        if (c.type === "water" || c.type === "lake" || c.type === "wriver" || c.type === "wstream") { continue; }
        var base = t.peak ? 1.8 : c.type === "pass" ? 1 : t.elev === "hill" ? 0.8 : 0.25;
        h[i] = base + (T ? 0.9 * Math.max(0, T.relief[i]) + 0.5 * Math.max(0, T.elev[i]) : 0);
      }
      return h;
    }
    var R = typeof Roofs !== "undefined" && Roofs.applies(level) ? Roofs.of(level) : null;
    for (var key in level.cells) {
      var cell = level.cells[key], p = key.split(","), j = (+p[1]) * W + (+p[0]);
      var v = this.TALL[cell.type] || 0;
      if (R && (R.room[key] !== undefined || R.walls[key] || R.doors[key])) { v = this.WALL; }
      else if (!v && (cell.type === "bwall" || cell.type === "cwall" || cell.type === "bwindow")) { v = this.WALL; }
      h[j] = v;
    }
    return h;
  },

  // Brightness factor per square (1 = as is), worked out once per level.
  shade: function (level) {
    if (level._shade) { return level._shade; }
    var W = level.width, H = level.height, h = this.heights(level), f = new Float32Array(W * H).fill(1);
    var world = level === Game.overworld;
    var at = function (x, y) { return x < 0 || y < 0 || x >= W || y >= H ? 0 : h[y * W + x]; };
    for (var y = 0; y < H; y++) {
      for (var x = 0; x < W; x++) {
        var i = y * W + x, me = h[i], v = 1;
        if (world) {
          // Slope towards the light: higher up-left than down-right means facing away from it.
          var slope = (at(x - 1, y - 1) + at(x - 1, y) + at(x, y - 1)) / 3 - (at(x + 1, y + 1) + at(x + 1, y) + at(x, y + 1)) / 3;
          v -= Math.max(-1, Math.min(1, slope)) * this.LIGHT * 2;
        } else if (me > 0) {
          v += 0.08; // the lit top of a tall thing
        }
        // Shadow: something up-left taller than this square by more than how far away it is.
        var sh = 0;
        for (var k = 1; k <= 3; k++) {
          var o = at(x - k, y - k), o2 = at(x - k, y - k + 1);
          var d = Math.max(o - me - (k - 1) * 0.7, o2 - me - (k - 0.5) * 0.7);
          if (d > sh) { sh = d; }
        }
        v -= Math.min(1, sh / (world ? 1.2 : 1)) * this.SHADOW;
        f[i] = Math.round(Math.max(0.55, Math.min(1.3, v)) * 25) / 25; // in steps of 0.04
      }
    }
    level._shade = f;
    return f;
  },

  _cache: {}, _n: 0,
  // A colour at brightness factor s.
  tint: function (color, s) {
    if (s === 1 || !color) { return color; }
    var key = color + s, c = this._cache[key];
    if (!c) {
      if (++this._n > 40000) { this._cache = {}; this._n = 0; }
      var rgb = ROT.Color.fromString(color);
      c = this._cache[key] = ROT.Color.toHex([Math.min(255, Math.round(rgb[0] * s)), Math.min(255, Math.round(rgb[1] * s)), Math.min(255, Math.round(rgb[2] * s))]);
    }
    return c;
  }
};
