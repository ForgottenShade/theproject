// Upper floors, windows and lamplight.
//   - A building can have floors above the ground: houses (some), the tavern (rooms with beds), castle
//     keeps (two floors: the lord's chambers, then the roof), towers (a lookout platform on top) and the
//     wall-walks along castle and fortress walls. Each floor is its own level, the same size as the
//     settlement, so a square upstairs sits right above the same square downstairs.
//   - Stairs work like the dungeon's: < goes up (E on it), > comes back down, and you arrive on the
//     same square one floor up or down.
//   - Upstairs you only see what's in view (fog of war, like a dungeon), and through the windows (□),
//     over the battlements and from the wall-walks you see the settlement below: what's in sight now is
//     drawn as it is (with the people in it), what you saw before is dimmed. Other buildings' roofs
//     hide what's inside them.
//   - On the ground, houses have windows too. In the evening their lamps light up the ground just
//     outside each window (Floors.glowAt): a soft warm patch that fades with distance. Most homes put
//     their lamps out late at night; the tavern, castles and fortresses keep theirs burning.
// Town.js, Castle.js and Sites.js record plans (Floors.plan) while they build, add windows
// (Floors.windows), then call Floors.build(level) once the ground floor is finished.
var Floors = {
  TILES: {
    ustairs:  { ch: "<", fg: "#ffffff", bg: "#5a4228", passable: true, vary: 0, indoor: true, roof: true },
    dstairs:  { ch: ">", fg: "#ffffff", bg: "#5a4228", passable: true, vary: 0, indoor: true, roof: true },
    ufloor:   { ch: ".", fg: "#c8a070", bg: "#43301c", passable: true, vary: 6, alt: "_", indoor: true, roof: true },
    uwall:    { ch: "#", fg: "#d8c098", bg: "#64503a", passable: false, vary: 8, roof: true },
    uwindow:  { ch: "□", fg: "#bfe4ff", bg: "#64503a", passable: false, vary: 0, see: true, roof: true },
    udoor:    { ch: "+", fg: "#ffd080", bg: "#5a3410", passable: true, vary: 0, indoor: true, roof: true },
    ubed:     { ch: "Θ", fg: "#d0c8ff", bg: "#3a3060", passable: true, vary: 0, indoor: true, roof: true },
    shelf:    { ch: "≡", fg: "#d0a070", bg: "#43301c", passable: false, vary: 0, indoor: true, roof: true },
    // Wall-walks and the tops of towers and keeps: open to the sky.
    rampart:  { ch: ".", fg: "#c0c0c8", bg: "#4a4a52", passable: true, vary: 6, alt: "," },
    merlon:   { ch: "▪", fg: "#b0b0bc", bg: "#55555e", passable: false, vary: 6, see: true },
    // Ground floor: windows in the walls of houses (and castle buildings), lit from inside.
    bwindow:  { ch: "□", fg: "#ffe8a0", bg: "#5a4630", passable: false, vary: 0, see: true }
  },
  // What another building's roof looks like from upstairs.
  ROOF: { ch: "▒", fg: "#b0644a", bg: "#5a2e22" },
  WARM: [255, 196, 120],

  register: function () {
    for (var k in this.TILES) { Tiles[k] = Object.assign(Tiles[k] || {}, this.TILES[k]); }
  },

  // ---- Plans (recorded while the ground floor is built) ----
  //   { kind: "room", rect: [x0, y0, x1, y1] (outer walls), stairs: [x, y], floors: 1|2, top: "roof"|"room",
  //     beds: n, rentable: bool, split: bool, name }
  //   { kind: "tower", rect, stairs }            a lookout platform over the tower
  //   { kind: "walk", walk: [[x, y]..], parapet: [[x, y]..], stairs: [[x, y]..] }   a wall-walk
  plan: function (level, p) {
    (level.floorPlans = level.floorPlans || []).push(p);
    if (p.stairs && p.kind !== "walk") { level.cells[p.stairs.join(",")] = Tiles.make("ustairs", p.stairs[0], p.stairs[1]); }
    if (p.kind === "walk") { p.stairs.forEach(function (s) { level.cells[s.join(",")] = Tiles.make("ustairs", s[0], s[1]); }); }
    return p;
  },

  // Make the upper floors from the plans: level.floors = [ground, floor 1, floor 2...].
  build: function (level) {
    this.register();
    var plans = level.floorPlans || [];
    level.floors = [level];
    if (!plans.length) { return level.floors; }
    var grids = [null, {}, {}], self = this;
    var put = function (n, x, y, t, onlyEmpty) {
      var k = x + "," + y;
      if (onlyEmpty && grids[n][k]) { return; }
      grids[n][k] = t;
    };
    var ring = function (r, fn) {
      for (var x = r[0]; x <= r[2]; x++) { for (var y = r[1]; y <= r[3]; y++) {
        fn(x, y, x === r[0] || x === r[2] || y === r[1] || y === r[3], (x === r[0] || x === r[2]) && (y === r[1] || y === r[3]));
      } }
    };
    plans.forEach(function (p) {
      if (p.kind === "tower") {
        if (p.ring) { // a round tower: its own ring of battlements
          p.ring.forEach(function (c) { put(1, c[0], c[1], "merlon"); });
          p.inside.forEach(function (c) { put(1, c[0], c[1], "rampart"); });
        } else { ring(p.rect, function (x, y, edge) { put(1, x, y, edge ? "merlon" : "rampart"); }); }
        put(1, p.stairs[0], p.stairs[1], "dstairs");
      } else if (p.kind === "room") {
        var floors = p.floors || 1;
        for (var n = 1; n <= floors; n++) {
          var roof = n === floors && p.top === "roof";
          ring(p.rect, function (x, y, edge, corner) {
            if (roof) { put(n, x, y, edge ? "merlon" : "rampart"); return; }
            if (!edge) { put(n, x, y, "ufloor"); return; }
            var along = (y === p.rect[1] || y === p.rect[3]) ? x - p.rect[0] : y - p.rect[1];
            put(n, x, y, !corner && along % (y === p.rect[1] || y === p.rect[3] ? 4 : 3) === 2 ? "uwindow" : "uwall");
          });
          if (!roof && p.split) { self._split(grids[n], p.rect, n === 1 ? p.stairs : null); }
        }
        put(1, p.stairs[0], p.stairs[1], "dstairs");
        if (floors > 1) {
          // The stairs on up: the far corner from the ones you came up.
          var s2 = [p.stairs[0] < (p.rect[0] + p.rect[2]) / 2 ? p.rect[2] - 1 : p.rect[0] + 1, p.stairs[1] < (p.rect[1] + p.rect[3]) / 2 ? p.rect[3] - 1 : p.rect[1] + 1];
          put(1, s2[0], s2[1], "ustairs");
          put(2, s2[0], s2[1], "dstairs");
          p.stairs2 = s2;
          self._reach(grids[1], p.stairs, s2); // the partitions mustn't cut the stairs apart
        }
        // Beds along the walls (the tavern's can be rented like the ones downstairs).
        var spots = [];
        for (var bx = p.rect[0] + 1; bx < p.rect[2]; bx += 2) { spots.push([bx, p.rect[1] + 1]); }
        for (var by = p.rect[1] + 1; by < p.rect[3]; by += 2) { spots.push([p.rect[0] + 1, by]); }
        var made = 0;
        spots.forEach(function (s) {
          if (made >= (p.beds || 0)) { return; }
          var k = s.join(",");
          if (grids[1][k] !== "ufloor" || self._nearStairs(s, p)) { return; }
          grids[1][k] = p.rentable ? "bed" : "ubed";
          made++;
        });
        if (p.shelves) {
          for (var sx = p.rect[2] - 1; sx > p.rect[0] && p.shelves > 0; sx -= 2) {
            var sk = sx + "," + (p.rect[3] - 1);
            if (grids[1][sk] === "ufloor" && !self._nearStairs([sx, p.rect[3] - 1], p)) { grids[1][sk] = "shelf"; p.shelves--; }
          }
        }
      }
    });
    // Wall-walks last: they open into the tower tops they run through.
    plans.forEach(function (p) {
      if (p.kind !== "walk") { return; }
      p.walk.forEach(function (c) { var k = c.join(","), t = grids[1][k]; if (t !== "ufloor" && t !== "dstairs" && t !== "uwall" && t !== "uwindow") { grids[1][k] = "rampart"; } });
      p.parapet.forEach(function (c) { put(1, c[0], c[1], "merlon", true); });
      p.stairs.forEach(function (c) { grids[1][c.join(",")] = "dstairs"; });
    });
    for (var n2 = 1; n2 <= 2; n2++) {
      if (!Object.keys(grids[n2]).length) { break; }
      var up = this._level(level, n2, grids[n2]);
      level.floors.push(up);
    }
    return level.floors;
  },

  _nearStairs: function (s, p) {
    return [p.stairs, p.stairs2].some(function (t) { return t && Math.abs(t[0] - s[0]) <= 1 && Math.abs(t[1] - s[1]) <= 1; });
  },

  // Split a big room into smaller ones with a wall (and a door) across it.
  _split: function (grid, r, keep) {
    var w = r[2] - r[0], h = r[3] - r[1];
    if (w < 12) { return; }
    var walls = [];
    for (var x = r[0] + 6; x <= r[2] - 6; x += 8 + Math.floor(ROT.RNG.getUniform() * 4)) { walls.push(x); }
    walls.forEach(function (wx) {
      if (keep && Math.abs(keep[0] - wx) <= 1) { wx += 2; }
      if (wx >= r[2] - 1) { return; }
      for (var y = r[1] + 1; y < r[3]; y++) { grid[wx + "," + y] = "uwall"; }
      var dy = r[1] + 1 + Math.floor(ROT.RNG.getUniform() * Math.max(1, h - 1));
      grid[wx + "," + dy] = "udoor";
    });
  },
  // Make sure a and b are joined on this floor (open a door in the way if not).
  _reach: function (grid, a, b) {
    var path = [];
    new ROT.Path.AStar(b[0], b[1], function (x, y) { var t = grid[x + "," + y]; return !!t && t !== "uwindow" && t !== "merlon"; }, { topology: 4 })
      .compute(a[0], a[1], function (x, y) { path.push([x, y]); });
    path.forEach(function (c) { var k = c.join(","); if (grid[k] === "uwall") { grid[k] = "udoor"; } });
  },

  _level: function (ground, n, grid) {
    var cells = {};
    for (var k in grid) {
      var q = k.split(",").map(Number);
      cells[k] = Tiles.make(grid[k], q[0], q[1]);
    }
    return {
      name: "upper", floorNo: n, ground: ground, width: ground.width, height: ground.height, cells: cells, chests: {},
      fog: true, memory: {}, seen: {}, outdoor: true, minutesPerTurn: 1, exitOnEdge: false, beings: [],
      poi: ground.poi, townName: ground.townName, site: ground.site, glow: null
    };
  },

  // ---- Seeing out ----

  // What the player sees from (x, y) on an upper floor: this floor's rooms (walls block, windows and
  // battlements don't), and through them the floors below and the ground, much further than indoors.
  sight: function (level, x, y) {
    var all = {};
    if (typeof Dev !== "undefined" && Dev.on) {
      for (var dx = -70; dx <= 70; dx++) { for (var dy = -40; dy <= 40; dy++) { var dk = (x + dx) + "," + (y + dy); if (level.ground.cells[dk]) { all[dk] = true; } } }
      return all;
    }
    var here = level.cells[x + "," + y];
    var open = here && !Tiles[here.type].indoor; // on a wall-walk or a roof
    var fov = new ROT.FOV.PreciseShadowcasting(function (cx, cy) {
      var c = level.cells[cx + "," + cy];
      if (c) { return c.passable || !!Tiles[c.type].see; }
      return !!level.ground.cells[cx + "," + cy];
    });
    // Further from a wall-walk or a roof than through a window; an ellipse, since squares are twice as tall as wide.
    var rx = open ? 44 : 30, ry = open ? 22 : 15;
    fov.compute(x, y, rx, function (cx, cy) {
      var dx = (cx - x) / rx, dy = (cy - y) / ry;
      if (dx * dx + dy * dy <= 1) { all[cx + "," + cy] = true; }
    });
    return all;
  },

  // How the square `key` below an upper floor looks from up there: the top of a lower floor, a roof,
  // or the ground itself (with any chest on it).
  belowLook: function (level, key) {
    var floors = level.ground.floors || [level.ground];
    for (var m = level.floorNo - 1; m >= 1; m--) {
      var c = floors[m].cells[key];
      if (c) { return this._fromAbove(c); }
    }
    var g = level.ground.cells[key];
    if (!g) { return null; }
    var look = this._fromAbove(g);
    var chest = level.ground.chests[key];
    if (chest && look === g) { look = { ch: chest.glyph || "*", fg: chest.isEmpty() ? "#7a6a50" : "#ffd24a", bg: g.bg }; }
    return look;
  },
  _fromAbove: function (c) {
    var t = Tiles[c.type];
    if (t && (t.roof || (t.indoor && c.type !== "lava" && c.type !== "fire" && c.type !== "shroom" && c.type !== "embers") || c.type === "bwall" || c.type === "bwindow")) {
      return { ch: this.ROOF.ch, fg: this.ROOF.fg, bg: this.ROOF.bg };
    }
    return c;
  },
  // Is the ground square under `key` hidden from above by a lower floor or a roof?
  roofed: function (level, key) {
    var look = this.belowLook(level, key);
    return !look || look.ch === this.ROOF.ch && look.bg === this.ROOF.bg;
  },

  // ---- Windows and lamplight ----

  // Put windows in the walls of buildings ({ left, right, top, bottom } inside, walls one further out),
  // and work out the lamplight that falls outside them. late: lamps that burn all night.
  windows: function (level, buildings, late) {
    this.register();
    var cells = level.cells, self = this;
    level.glow = level.glow || {};
    level.glowLate = level.glowLate || {};
    buildings.forEach(function (b) {
      if (!b || b.left === undefined) { return; }
      var x0 = b.left - 1, x1 = b.right + 1, y0 = b.top - 1, y1 = b.bottom + 1;
      var sides = [
        { cells: [], out: [0, -1] }, { cells: [], out: [0, 1] }, { cells: [], out: [-1, 0] }, { cells: [], out: [1, 0] }
      ];
      for (var x = x0 + 1; x < x1; x++) { sides[0].cells.push([x, y0]); sides[1].cells.push([x, y1]); }
      for (var y = y0 + 1; y < y1; y++) { sides[2].cells.push([x0, y]); sides[3].cells.push([x1, y]); }
      var isLate = late || b.kind === "tavern" || b.late;
      sides.forEach(function (s) {
        var step = s.out[0] ? 3 : 4, off = 1 + Math.floor(ROT.RNG.getUniform() * 2);
        s.cells.forEach(function (c, i) {
          if ((i + off) % step) { return; }
          var k = c.join(","), w = cells[k];
          if (!w || (w.type !== "bwall" && w.type !== "cwall")) { return; }
          var o = cells[(c[0] + s.out[0]) + "," + (c[1] + s.out[1])], inn = cells[(c[0] - s.out[0]) + "," + (c[1] - s.out[1])];
          if (!o || o.indoor || !o.passable && !o.open || !inn || !inn.indoor) { return; }
          if ((b.doors || []).some(function (d) { return Math.abs(d[0] - c[0]) + Math.abs(d[1] - c[1]) <= 1; })) { return; }
          var win = Tiles.make("bwindow", c[0], c[1]);
          win.bg = w.bg;
          cells[k] = win;
          (b.windows = b.windows || []).push(c);
          self._glow(level, c, s.out, isLate);
        });
      });
    });
  },
  _glow: function (level, w, out, late) {
    var spots = [[1, 0, 1], [2, 0, 0.6], [3, 0, 0.3], [1, 1, 0.55], [1, -1, 0.55], [2, 1, 0.35], [2, -1, 0.35]];
    spots.forEach(function (s) {
      // s: [how far out, how far along the wall, brightness]
      var x = w[0] + out[0] * s[0] + (out[0] ? 0 : s[1]), y = w[1] + out[1] * s[0] + (out[1] ? 0 : s[1]);
      var k = x + "," + y, c = level.cells[k];
      if (!c || c.indoor || (!c.passable && !c.open)) { return; }
      level.glow[k] = Math.max(level.glow[k] || 0, s[2]);
      if (late) { level.glowLate[k] = Math.max(level.glowLate[k] || 0, s[2]); }
    });
  },
  // Which lamps are lit now: houses from dusk until about midnight (and before dawn), late ones all night.
  lamps: function (level) {
    var h = Clock.hour();
    if (h >= 7 && h < 16.5) { return null; }
    return (h >= 16.5 && h < 23.5) || (h >= 5 && h < 7) ? level.glow : level.glowLate;
  },
  // The light on a square outdoors with lamplight s (0-1) falling on it.
  glowLight: function (light, s) {
    var w = this.WARM;
    return [Math.max(light[0], Math.round(w[0] * s)), Math.max(light[1], Math.round(w[1] * s)), Math.max(light[2], Math.round(w[2] * s))];
  },

  // Climb the stairs at (x, y) of `level`: the level they lead to (or null).
  next: function (level, dir) {
    var ground = level.ground || level, floors = ground.floors || [ground];
    var n = (level.floorNo || 0) + dir;
    return n === 0 ? ground : floors[n] || null;
  }
};
