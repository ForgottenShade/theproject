// The watch and the crowd: the people in the streets of a settlement.
//   - The crowd (Passerby): simple townsfolk who walk a planned loop through the streets from their
//     front door (a townhouse in a capital, an empty house in a town) by way of a couple of busy spots
//     and back. The route is worked out once when the town is made; each turn a passer-by just takes
//     the next square of it, so a big crowd costs next to nothing. Where they are on it follows the
//     clock, so when you come back to town they're wherever their walk has got to. They're out from
//     morning to evening and indoors at night (hidden). The detailed families (src/systems/Social.js)
//     live alongside them.
//   - The watch (Guard): a capital has a captain and a sergeant at the central guard post (the
//     Guardhouse in the garrison district), patrols of two guards walking a loop through each section
//     of the city, and two guards at each gatehouse when the city has walls (level.gates). A town has a
//     sergeant and a guard at its watch house and a couple of guards on patrol; a hamlet or a
//     crossroads inn has one guard by the inn. Guards are level 3, sergeants and captains level 5
//     (stat blocks in src/systems/Crime.js); the castle's soldiers count as guards too.
//   - Crime (src/systems/Crime.js) takes over anyone who has something to do about you: running to
//     the guards, going to see what the noise was, chasing you, fighting.
// Routes and posts are on the level (level.watch, level.crowd), so they're saved with it.
var Passerby = function (x, y, opts) {
  Villager.call(this, x, y, { name: opts.name, role: "crowd", work: null, home: opts.home, level: opts.level, faction: opts.faction });
  this._color = opts.color;
  this.route = opts.route;   // [x + y * W, ...] a closed loop
  this.ri = 0;
  this.out = opts.out;       // [start hour, end hour]
  this.offset = opts.offset; // minutes into the walk at the start hour
  this.hidden = true;
  this.key = opts.key || null; // the key to their house, if it locks
};
Passerby.prototype = Object.create(Villager.prototype);
Passerby.prototype.constructor = Passerby;

var Guard = function (x, y, opts) {
  Villager.call(this, x, y, { name: opts.name, role: "guard", work: null, home: null, level: opts.level, faction: opts.faction });
  this.rank = opts.rank;     // guard | sergeant | captain | jailer
  this._color = Watch.COLORS[opts.rank] || Watch.COLORS.guard;
  this.route = opts.route || null; // patrol loop, or null for a post
  this.ri = opts.ri || 0;
  this.post = opts.post || null;   // [x, y] where they stand
  this.station = opts.station || "post"; // post | patrol | gate | jail
  this.watchman = true;
};
Guard.prototype = Object.create(Villager.prototype);
Guard.prototype.constructor = Guard;

var Watch = {
  STREETS: { road: 1, avenue: 1, alley: 1, cobble: 1, bridge: 1, patio: 1, quay: 1, pier: 1, cgate: 1, yard: 1, dbridge: 1, portcullis: 1 },
  COLORS: { guard: "#8fb0ff", sergeant: "#b0c8ff", captain: "#d8e6ff", jailer: "#9aa0b8" },
  CROWD_COLORS: ["#c8b8a0", "#b8a890", "#d0c0a8", "#a8b0b8", "#c0a8a0", "#b0b898", "#c8c0d0"],
  CROWD: { capital: 60, town: 16, small: 3 },
  SECTIONS: { capital: 6, town: 2, small: 0 },
  LINES: ["Can't stop, I'm late.", "Morning.", "Mind the cart!", "Fresh bread at the market today.", "Excuse me.", "Lovely day.",
    "The watch were asking questions down by the square.", "Busy, busy.", "Have you seen the prices?", "Out of the way, please."],
  TITLES: { guard: "Guard", sergeant: "Sergeant", captain: "Captain", jailer: "Jailer" },

  kindOf: function (level) { var p = level.poi || {}; return p.capital ? "capital" : p.small ? "small" : "town"; },
  isGuard: function (b) { return !!b && (b.watchman || b.role === "soldier"); },
  isStreet: function (c) { return !!c && c.passable && !c.indoor && !!this.STREETS[c.type]; },

  // ---- Setting up (end of Town._try) ----
  setup: function (level) {
    var poi = level.poi || {};
    if (poi.faction === undefined) { return; }
    var kind = this.kindOf(level), W = level.width, self = this;
    level.crowd = [];
    level.crime = { known: false, unsolved: [], reported: {}, resisted: false };
    var w = level.watch = { guards: [], post: null, postName: null, jail: null, centre: null };
    var fac = Economy.faction(poi.faction);
    var R = function (a, b) { return ROT.RNG.getUniformInt(a, b); };
    var centreB = level.city ? null : level.buildings.filter(function (b) { return b.kind === "tavern"; })[0];
    var sq = level.city && level.city.square;
    var centre = sq ? [Math.round((sq.left + sq.right) / 2), Math.round((sq.top + sq.bottom) / 2)] :
      centreB ? [Math.round((centreB.left + centreB.right) / 2), Math.round((centreB.top + centreB.bottom) / 2)] : [Math.floor(W / 2), Math.floor(level.height / 2)];
    w.centre = centre;

    // The central post: the Guardhouse (capital), a watch house (town), the inn (hamlet).
    var postB = null;
    if (kind === "capital") {
      var gar = level.buildings.filter(function (b) { return b.district === "garrison" && b.inside && b.inside.length; });
      postB = gar.filter(function (b) { return b.name === "Guardhouse"; })[0] || gar[0] || null;
    } else if (kind === "town") {
      var empty = level.buildings.filter(function (b) { return b.kind === "home" && b.inside && b.inside.length >= 12 && !Homes.family(level, b).length && !b.upstairs; });
      empty.sort(function (a, b) { return self._d(a, centre) - self._d(b, centre); });
      postB = empty[0] || null;
      if (postB) { postB.kind = "watch"; postB.name = "Watch House"; }
    } else {
      postB = centreB;
    }
    if (!postB) { postB = centreB || level.buildings[0]; }
    w.postName = postB.name || "the inn";
    w.post = Town._outside(level.cells, postB);
    w.postB = level.buildings.indexOf(postB);
    // The way down to the cells: in the watch house, or under the castle keep.
    if (kind === "town") { w.jail = this._stairsIn(level, postB); }
    if (kind === "capital" && level.castle && level.castle.keep) { w.jail = this._stairsIn(level, level.castle.keep); }
    if (w.jail) { level.cells[w.jail.join(",")] = Tiles.make("jailstairs", w.jail[0], w.jail[1]); }

    // Street trees from a few hubs (the middle, and spots far from it): crowd routes are walks from
    // home to one hub, on to another, and back.
    var hubs = this._hubs(level, centre, kind === "capital" ? 5 : kind === "town" ? 3 : 2);
    var trees = hubs.map(function (h) { return self._tree(level, h); });

    // The watch.
    var name = function (rank) { return self.TITLES[rank] + " " + ROT.RNG.getItem(Social.SURNAMES); };
    var add = function (rank, x, y, o) {
      var spot = self._free(level, [x, y]);
      if (!spot) { return null; }
      var g = new Guard(spot[0], spot[1], Object.assign({ name: name(rank), rank: rank, level: level, faction: fac }, o));
      w.guards.push(g); level.beings.push(g);
      return g;
    };
    if (kind === "capital") {
      add("captain", w.post[0], w.post[1], { post: w.post.slice(), station: "post" });
      add("sergeant", w.post[0], w.post[1], { post: w.post.slice(), station: "post" });
      add("guard", w.post[0], w.post[1], { post: w.post.slice(), station: "post" });
    } else if (kind === "town") {
      add("sergeant", w.post[0], w.post[1], { post: w.post.slice(), station: "post" });
      add("guard", w.post[0], w.post[1], { post: w.post.slice(), station: "post" });
    } else {
      add("guard", w.post[0], w.post[1], { post: w.post.slice(), station: "post" });
    }
    var S = this.SECTIONS[kind];
    for (var s = 0; s < S; s++) {
      var route = null;
      for (var tr = 0; tr < 4 && !route && trees.length; tr++) { route = this._patrol(level, centre, s, S, kind === "capital" ? 0.5 : 0.45, trees[0]); }
      if (!route) { continue; }
      var per = kind === "capital" ? 2 : 1;
      for (var g = 0; g < per; g++) {
        var ri = Math.floor(g * route.length / per), at = route[ri];
        add("guard", at % W, Math.floor(at / W), { route: route, ri: ri, station: "patrol" });
      }
    }
    (level.gates || []).forEach(function (gt) {
      var spot = gt.inside || [gt.x, gt.y];
      add("guard", spot[0], spot[1], { post: spot.slice(), station: "gate" });
      add("guard", spot[0], spot[1], { post: spot.slice(), station: "gate" });
    });

    // The crowd.
    var homes = level.buildings.filter(function (b) { return Homes.isHome(b) && b.doors && b.doors.length && !Homes.family(level, b).length && b.kind !== "watch"; });
    if (!homes.length) { homes = level.buildings.filter(function (b) { return Homes.isHome(b) && b.doors && b.doors.length; }); }
    var N = this.CROWD[kind];
    for (var i = 0; i < N && homes.length && trees.length; i++) {
      var home = homes[i % homes.length];
      var door = this._streetNear(level, Town._outside(level.cells, home), trees[0]);
      if (door === null) { continue; }
      var a = R(0, trees.length - 1), b2 = (a + R(1, Math.max(1, trees.length - 1))) % trees.length;
      var loop = this._loop(trees, door, a, b2);
      if (!loop || loop.length < 8) { continue; }
      var sex = ROT.RNG.getUniform() < 0.5 ? "m" : "f";
      var who = ROT.RNG.getItem(sex === "m" ? Social.MALE : Social.FEMALE) + " " + ROT.RNG.getItem(Social.SURNAMES);
      var start = 7 + ROT.RNG.getUniform() * 3, end = 17 + ROT.RNG.getUniform() * 4;
      var lk = home.doors[0] && level.locks && level.locks[home.doors[0].join(",")];
      var p = new Passerby(door % W, Math.floor(door / W), {
        name: who, home: home, level: level, faction: fac, route: loop, out: [start, end], offset: R(0, loop.length - 1),
        color: ROT.RNG.getItem(this.CROWD_COLORS), key: lk ? lk.key : null
      });
      p.sex = sex;
      level.crowd.push(p);
      level.beings.push(p);
    }
  },

  _d: function (b, c) { return Math.abs((b.left + b.right) / 2 - c[0]) + Math.abs((b.top + b.bottom) / 2 - c[1]); },

  // A free floor square inside building b, against a wall, away from its doors.
  _stairsIn: function (level, b) {
    var near = function (x, y) { return (b.doors || []).some(function (d) { return Math.abs(d[0] - x) <= 1 && Math.abs(d[1] - y) <= 1; }); };
    var spots = (b.inside || []).filter(function (c) {
      var cl = level.cells[c[0] + "," + c[1]];
      return cl && (cl.type === "floor" || cl.type === "tfloor") && !near(c[0], c[1]) && !level.chests[c[0] + "," + c[1]] &&
        (c[0] === b.left || c[0] === b.right || c[1] === b.top || c[1] === b.bottom);
    });
    return spots.length ? spots[spots.length - 1].slice() : null;
  },

  // The street square nearest (x, y) that the tree reaches, as an index.
  _streetNear: function (level, at, tree) {
    var W = level.width;
    for (var r = 0; r < 12; r++) {
      for (var dx = -r; dx <= r; dx++) {
        for (var dy = -r; dy <= r; dy++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) { continue; }
          var x = at[0] + dx, y = at[1] + dy;
          if (x < 0 || y < 0 || x >= W || y >= level.height) { continue; }
          var i = y * W + x;
          if (tree.parent[i] >= 0 || tree.root === i) { return i; }
        }
      }
    }
    return null;
  },

  // A few hubs on the streets: the middle, then the street squares furthest from the hubs so far.
  _hubs: function (level, centre, n) {
    var W = level.width, H = level.height, streets = [];
    for (var k in level.cells) {
      if (!this.isStreet(level.cells[k])) { continue; }
      var c = k.indexOf(","), x = +k.slice(0, c), y = +k.slice(c + 1);
      streets.push([x, y]);
    }
    if (!streets.length) { return []; }
    // Only the biggest joined-up street network (a yard or patio cut off from the rest is no hub).
    var idx = {}, comp = {}, best = -1, bestN = 0, cid = 0;
    streets.forEach(function (s) { idx[s[1] * W + s[0]] = 1; });
    streets.forEach(function (s) {
      var i0 = s[1] * W + s[0]; if (comp[i0] !== undefined) { return; }
      var q = [i0], n = 0; comp[i0] = cid;
      while (q.length) {
        var i = q.pop(), x = i % W, y = (i - x) / W; n++;
        for (var d = 0; d < 8; d++) { var nx = x + ROT.DIRS[8][d][0], ny = y + ROT.DIRS[8][d][1], j = ny * W + nx;
          if (nx >= 0 && ny >= 0 && nx < W && ny < H && idx[j] && comp[j] === undefined) { comp[j] = cid; q.push(j); } }
      }
      if (n > bestN) { bestN = n; best = cid; }
      cid++;
    });
    streets = streets.filter(function (s) { return comp[s[1] * W + s[0]] === best; });
    var nearest = function (p) { var best = null, bd = Infinity; streets.forEach(function (s) { var d = Math.abs(s[0] - p[0]) + Math.abs(s[1] - p[1]); if (d < bd) { bd = d; best = s; } }); return best; };
    var hubs = [nearest(centre)];
    // Hubs within the busy part of town (not out among the farms): the half of the street squares nearest the middle.
    var dist = function (s) { return Math.abs(s[0] - centre[0]) + Math.abs(s[1] - centre[1]); };
    var inner = streets.slice().sort(function (a, b) { return dist(a) - dist(b); }).slice(0, Math.max(10, Math.floor(streets.length * 0.6)));
    var sample = inner.filter(function (s, i) { return i % 7 === 0; });
    while (hubs.length < n && sample.length) {
      var best = null, bd = -1;
      sample.forEach(function (s) {
        var d = Infinity;
        hubs.forEach(function (h) { d = Math.min(d, Math.abs(s[0] - h[0]) + Math.abs(s[1] - h[1])); });
        if (d > bd) { bd = d; best = s; }
      });
      if (!best || bd < 12) { break; }
      hubs.push(best);
    }
    return hubs.map(function (h) { return h[1] * W + h[0]; });
  },

  // Breadth-first over the streets from a hub: each square's next step towards it.
  _tree: function (level, hub) {
    var W = level.width, H = level.height, N = W * H, parent = new Int32Array(N).fill(-1), q = new Int32Array(N), qh = 0, qt = 0, cells = level.cells;
    var street = new Uint8Array(N);
    for (var k in cells) { if (this.isStreet(cells[k])) { var c = k.indexOf(","), x0 = +k.slice(0, c), y0 = +k.slice(c + 1); street[y0 * W + x0] = 1; } }
    parent[hub] = hub; q[qt++] = hub;
    while (qh < qt) {
      var i = q[qh++], x = i % W, y = (i - x) / W;
      for (var d = 0; d < 8; d++) {
        var nx = x + ROT.DIRS[8][d][0], ny = y + ROT.DIRS[8][d][1];
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) { continue; }
        var n = ny * W + nx;
        if (parent[n] >= 0 || !street[n]) { continue; }
        parent[n] = i; q[qt++] = n;
      }
    }
    return { root: hub, parent: parent };
  },
  _up: function (tree, from) {
    var path = [from], i = from, guard = 0;
    while (i !== tree.root && guard++ < 100000) { i = tree.parent[i]; if (i < 0) { return null; } path.push(i); }
    return path;
  },
  // home -> hub a -> hub b -> home.
  _loop: function (trees, home, a, b) {
    var p1 = this._up(trees[a], home), p2 = this._up(trees[b], trees[a].root), p3 = this._up(trees[b], home);
    if (!p1 || !p2 || !p3) { return null; }
    return p1.concat(p2.slice(1)).concat(p3.reverse().slice(1, -1));
  },

  // A patrol loop through one section of the town: four street squares in that slice round the middle,
  // joined by the shortest street paths (A*).
  _patrol: function (level, centre, s, S, reach, tree) {
    var W = level.width, H = level.height, self = this, cells = level.cells;
    var R0 = Math.min(W, H) * reach / 2;
    var a0 = s / S * Math.PI * 2, a1 = (s + 1) / S * Math.PI * 2;
    var pts = [];
    for (var t = 0; t < 4; t++) {
      var a = a0 + (a1 - a0) * (0.2 + 0.6 * ROT.RNG.getUniform()), r = R0 * (t % 2 ? 0.75 : 0.35) * (0.8 + 0.4 * ROT.RNG.getUniform());
      var p = [Math.round(centre[0] + Math.cos(a) * r), Math.round(centre[1] + Math.sin(a) * r)];
      var near = null;
      for (var rr = 0; rr < 25 && !near; rr++) {
        for (var dx = -rr; dx <= rr && !near; dx++) {
          for (var dy = -rr; dy <= rr && !near; dy++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== rr) { continue; }
            var qx = p[0] + dx, qy = p[1] + dy;
            if (qx >= 0 && qy >= 0 && qx < W && qy < H && tree.parent[qy * W + qx] >= 0 && self.isStreet(cells[qx + "," + qy])) { near = [qx, qy]; }
          }
        }
      }
      if (near) { pts.push(near); }
    }
    if (pts.length < 2) { return null; }
    // In order round the middle, then join them up.
    pts.sort(function (p, q) { return Math.atan2(p[1] - centre[1], p[0] - centre[0]) - Math.atan2(q[1] - centre[1], q[0] - centre[0]); });
    var route = [];
    for (var i = 0; i < pts.length; i++) {
      var from = pts[i], to = pts[(i + 1) % pts.length], leg = [];
      var astar = new ROT.Path.AStar(to[0], to[1], function (x, y) { return self.isStreet(cells[x + "," + y]); }, { topology: 8 });
      astar.compute(from[0], from[1], function (x, y) { leg.push(y * W + x); });
      if (!leg.length) { return null; }
      route = route.concat(leg.slice(0, -1));
    }
    return route.length >= 6 ? route : null;
  },

  _free: function (level, at) {
    var c = level.cells[at[0] + "," + at[1]];
    if (c && c.passable && !Game.beingAt(at[0], at[1], level)) { return at; }
    return Companion._spotNear(level, at);
  },

  // ---- Coming back to town ----
  sync: function (level) {
    if (!level.watch) { return; }
    Homes.relock(level);
    (level.crowd || []).forEach(function (p) { if (!p.cs) { p.placeForTime(); } });
  },

  // ---- Moving ----
  // One step along a loop; passers-by and guards walk round each other (they swap places), and wait
  // for anyone else (up to a few turns, then they step aside).
  walkRoute: function (b) {
    var W = b.level.width, n = b.route.length;
    var next = b.route[(b.ri + 1) % n], nx = next % W, ny = Math.floor(next / W);
    if (Math.max(Math.abs(nx - b._x), Math.abs(ny - b._y)) > 1) {
      // Off the route (pushed aside, or back from something): head for the nearest square of it.
      this.rejoin(b);
      return;
    }
    var other = Game.beingAt(nx, ny, b.level);
    var me = Game.player;
    if (Game.level === b.level && me.getX() === nx && me.getY() === ny) { other = me; }
    if (other && other !== me && (other instanceof Passerby || other instanceof Guard) && !other.cs) {
      other._moveTo(b._x, b._y); // swap
    } else if (other) {
      b._wait = (b._wait || 0) + 1;
      if (b._wait > 3) { b._wait = 0; this.sidestep(b); }
      return;
    }
    b._wait = 0;
    b.ri = (b.ri + 1) % n;
    b._moveTo(nx, ny);
  },
  sidestep: function (b) {
    var L = b.level;
    for (var d = 0; d < 8; d++) {
      var x = b._x + ROT.DIRS[8][d][0], y = b._y + ROT.DIRS[8][d][1], c = L.cells[x + "," + y];
      if (c && c.passable && !c.indoor && !Game.beingAt(x, y, L) && !(Game.player.getX() === x && Game.player.getY() === y)) { b._moveTo(x, y); return; }
    }
  },
  // Back onto the route: the nearest square of it, walked to.
  rejoin: function (b) {
    var W = b.level.width, best = 0, bd = Infinity;
    for (var i = 0; i < b.route.length; i += 2) {
      var r = b.route[i], d = Math.max(Math.abs(r % W - b._x), Math.abs(Math.floor(r / W) - b._y));
      if (d < bd) { bd = d; best = i; }
    }
    var t = b.route[best];
    if (bd <= 1) { if (!Game.beingAt(t % W, Math.floor(t / W), b.level)) { b._moveTo(t % W, Math.floor(t / W)); } b.ri = best; return; }
    Crime.stepTo(b, t % W, Math.floor(t / W), 1);
  }
};

// ---- Passers-by ----
Passerby.prototype.isOut = function () {
  var h = Clock.hour();
  return h >= this.out[0] && h < this.out[1];
};
Passerby.prototype.placeForTime = function () {
  if (this.dead) { return; }
  this.cs = null; this.hostile = false;
  if (!this.isOut()) { this.hidden = true; var r0 = this.route[0], W0 = this.level.width; this._moveTo(r0 % W0, Math.floor(r0 / W0)); return; }
  var W = this.level.width, mins = Math.floor((Clock.hour() - this.out[0]) * 60) + this.offset;
  this.ri = mins % this.route.length;
  var r = this.route[this.ri];
  var x = r % W, y = Math.floor(r / W);
  if (Game.beingAt(x, y, this.level)) { var s = Companion._spotNear(this.level, [x, y]); if (s) { x = s[0]; y = s[1]; } }
  this._moveTo(x, y);
  this.hidden = false;
};
Passerby.prototype.act = function () {
  if (this.dead || !Game.running || Game.level !== this.level) { return; }
  if (this.cs && Crime.act(this)) { return; }
  var out = this.isOut();
  if (this.hidden) { if (out) { this.placeForTime(); } return; }
  if (!out) {
    // Home time: once they're back at their door they go in.
    var r0 = this.route[0], W = this.level.width;
    if (this.ri === 0 || (this._x === r0 % W && this._y === Math.floor(r0 / W))) { this.hidden = true; return; }
  }
  Watch.walkRoute(this);
};
Passerby.prototype.interact = function () {
  if (this.cs && this.cs.m === "report") { UI.show(this.name + " pushes past you, shouting for the watch!"); return; }
  UI.show(this.name + ": “" + ROT.RNG.getItem(Watch.LINES) + "”");
};

// ---- Guards ----
Guard.prototype.placeForTime = function () {
  if (this.dead || this.cs) { return; }
  if (this.station === "patrol" && this.route) {
    var W = this.level.width, r = this.route[this.ri % this.route.length], x = r % W, y = Math.floor(r / W);
    if (!Game.beingAt(x, y, this.level)) { this._moveTo(x, y); }
  }
};
Guard.prototype.act = function () {
  if (this.dead || !Game.running || (Game.level !== this.level && Game.level.ground !== this.level)) { return; }
  if (this.cs && Crime.act(this)) { return; }
  if (Crime.spot(this)) { return; } // a wanted face, or someone breaking the law in front of them
  if (this.station === "patrol" && this.route) { Watch.walkRoute(this); return; }
  // On post: stand there, now and then a step and back.
  var p = this.post;
  if (p && (this._x !== p[0] || this._y !== p[1]) && Math.max(Math.abs(this._x - p[0]), Math.abs(this._y - p[1])) > 2) { Crime.stepTo(this, p[0], p[1], 1); }
};
Guard.prototype.interact = function () { Crime.talkToGuard(this); };
