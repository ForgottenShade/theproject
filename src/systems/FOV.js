// Line of sight and fog of war (used in the dungeon).
// Each turn we compute what the player can see with ROT.FOV.PreciseShadowcasting.
// Everything seen is copied into the level's memory exactly as it looked; cells that
// are remembered but not visible now are drawn from memory, dimmed. Pedro is only
// drawn when he is actually in view, because memory only keeps the scenery.
var Sight = {
  RADIUS: 9,

  // Returns a set ("x,y" -> true) of the cells the player can see right now.
  compute: function (level, x, y, radius) {
    var visible = {};
    var fov = new ROT.FOV.PreciseShadowcasting(function (cx, cy) {
      var cell = level.cells[cx + "," + cy];
      return !!(cell && cell.passable); // walls block sight, floors and open doors don't
    });
    fov.compute(x, y, radius || this.RADIUS, function (cx, cy) {
      visible[cx + "," + cy] = true;
    });
    return visible;
  },

  // Can someone standing at (fx, fy) see (tx, ty)? Same walls-block-sight rule, used by monsters.
  canSee: function (level, fx, fy, tx, ty, radius) {
    if (Math.max(Math.abs(fx - tx), Math.abs(fy - ty)) > radius) { return false; }
    var seen = this.compute(level, fx, fy, radius);
    return !!seen[tx + "," + ty];
  },

  // On the world map: a small radius, and hills and mountains get in the way. Each square between
  // you and a cell adds its occlusion (hill 0.5, mountain 1); the cell is seen while
  // the total stays below 1. So one hill doesn't hide what's behind it, two do, and a mountain does.
  // The hills and mountains themselves are seen. Standing on a hill you see further (WORLD_HILL).
  WORLD_RADIUS: 20, // squares (the world map is 640 x 200)
  WORLD_HILL: 30,
  // Occlusion per square comes from the kind of land (Biomes.LAND block): hills 0.5, mountains 1,
  // jungle and taiga forest 0.25.

  world: function (level, x, y) {
    var here = level.cells[x + "," + y];
    var r = (here && Tiles[here.type] && Tiles[here.type].elev === "hill" ? this.WORLD_HILL : this.WORLD_RADIUS) + (typeof Vehicles !== "undefined" ? Vehicles.sightBonus() : 0);
    var visible = {};
    for (var dy = -r; dy <= r; dy++) {
      for (var dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy > r * r + r) { continue; }
        var tx = x + dx, ty = y + dy;
        if (!level.cells[tx + "," + ty]) { continue; }
        if (this._worldRay(level, x, y, tx, ty) < 1) { visible[tx + "," + ty] = true; }
      }
    }
    return visible;
  },

  // Occlusion along the line from (x0, y0) to (x1, y1), not counting either end.
  _worldRay: function (level, x0, y0, x1, y1) {
    var n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)), sum = 0;
    for (var i = 1; i < n; i++) {
      var cx = Math.round(x0 + (x1 - x0) * i / n), cy = Math.round(y0 + (y1 - y0) * i / n);
      var c = level.cells[cx + "," + cy];
      sum += (c && Tiles[c.type] && Tiles[c.type].block) || 0;
      if (sum >= 1) { return sum; }
    }
    return sum;
  },

  // What the player sees on `level` from (x, y): the world map has its own rule; dev mode sees everything.
  forPlayer: function (level, x, y) {
    if (level.ground) { return Floors.sight(level, x, y); } // upstairs: out of the windows (src/game/Floors.js)
    if (typeof Dev !== "undefined" && Dev.on) {
      var all = {};
      for (var k in level.cells) { all[k] = true; }
      return all;
    }
    return level === Game.overworld ? this.world(level, x, y) : this.compute(level, x, y);
  },

  // How a remembered cell is drawn: same character, colours faded towards dark blue-grey.
  _dimCache: {}, _dimN: 0,
  dim: function (look) {
    // The same colours come up again and again: work each pair out once.
    var key = look.fg + "|" + look.bg, d = this._dimCache[key];
    if (!d) {
      if (++this._dimN > 30000) { this._dimCache = {}; this._dimN = 0; }
      var fog = [10, 12, 22];
      var fg = ROT.Color.interpolate(ROT.Color.fromString(look.fg), [70, 74, 90], 0.65);
      var bg = ROT.Color.interpolate(ROT.Color.fromString(look.bg), fog, 0.75);
      d = this._dimCache[key] = [ROT.Color.toHex(fg), ROT.Color.toHex(bg)];
    }
    return { ch: look.ch, fg: d[0], bg: d[1] };
  }
};
