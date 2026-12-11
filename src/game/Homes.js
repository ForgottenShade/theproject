// Homes: furniture, locks, keys, chests and searching.
//   - Every house is furnished (Homes.furnish, called at the end of Town._try): beds, a table with
//     chairs, wardrobes, cupboards, shelves, barrels and crates along the walls, a rug, sometimes a
//     hearth. Bigger houses get an inner wall with a bedroom behind its own door.
//   - Some houses keep their front door locked (level.locks: "x,y" -> { key, dc }), some inner doors
//     too, and most homes have a chest, often locked. A lock opens with the house's key (the people who
//     live there carry one: kill or rob them and it's yours) or by picking it (a lockpick, a Dex check
//     against the lock's DC, a few minutes a try; a bad fail breaks the pick).
//   - Wardrobes, cupboards, shelves, barrels, crates and dressers can be searched (a few minutes, and
//     it makes noise): sometimes coins or odds and ends, now and then a strongbox hidden at the back.
//   - Everything in a house belongs to someone: take it and it's stolen (src/systems/Crime.js).
// The right-click menu (src/ui/Interact.js) is where you pick locks and search; walking into a locked
// door with its key unlocks it.
var Homes = {
  TILES: {
    chair:    { ch: "h", fg: "#c89058", bg: "#3b2a18", passable: true, vary: 0, indoor: true },
    wardrobe: { ch: "▮", fg: "#b07840", bg: "#3b2a18", passable: false, vary: 0, indoor: true },
    cupboard: { ch: "◙", fg: "#c8a070", bg: "#3b2a18", passable: false, vary: 0, indoor: true },
    dresser:  { ch: "╥", fg: "#d0a878", bg: "#3b2a18", passable: false, vary: 0, indoor: true },
    barrel:   { ch: "θ", fg: "#b88a50", bg: "#3b2a18", passable: false, vary: 0, indoor: true },
    rug:      { ch: "░", fg: "#a84838", bg: "#4a2418", passable: true, vary: 0, indoor: true },
    plant:    { ch: "♣", fg: "#60b050", bg: "#3b2a18", passable: false, vary: 0, indoor: true },
    // Jails and the fence's den (src/game/Jail.js).
    cdoor:    { ch: "╫", fg: "#b8b8c0", bg: "#2a2a2c", passable: true, vary: 0, indoor: true },
    pbunk:    { ch: "─", fg: "#c8b890", bg: "#2a2a2c", passable: true, vary: 0, indoor: true },
    jailstairs: { ch: ">", fg: "#ffffff", bg: "#3a3a44", passable: true, vary: 0, indoor: true },
    jailup:   { ch: "<", fg: "#ffffff", bg: "#3a3a44", passable: true, vary: 0, indoor: true },
    trapdoor: { ch: "▤", fg: "#a08060", bg: "#3b2a18", passable: true, vary: 0, indoor: true }
  },
  // What a search can turn up, and how long it takes (minutes).
  SEARCH: { wardrobe: "wardrobe", cupboard: "cupboard", dresser: "dresser", barrel: "barrel", crate: "crate", shelf: "shelves", ubed: "bed" },
  SEARCH_MINUTES: 5,
  SEARCH_NOISE: 6,   // squares: searching is not quiet
  RESEARCH_DAYS: 3,  // a searched piece of furniture has nothing new for this many days
  PICK_MINUTES: 3,   // one try at a lock
  LOCKED_HOMES: 0.45,
  LOCKED_INNER: 0.3,
  CHEST: 0.75,
  LOCKED_CHEST: 0.45,
  STRONGBOX: 0.12,   // a search finds a hidden strongbox

  register: function () {
    for (var k in this.TILES) { Tiles[k] = Object.assign(Tiles[k] || {}, this.TILES[k]); }
  },

  isHome: function (b) { return !!b && (b.kind === "home" || b.kind === "house") && !b.plot && b.district !== "estate"; },

  // ---- Furnishing a settlement ----
  furnish: function (level) {
    this.register();
    Castle.register(); // tables, crates and shelves
    var self = this, cells = level.cells;
    level.locks = level.locks || {};
    level.homeAt = level.homeAt || {};
    level.searched = level.searched || {};
    level.stash = level.stash || {};
    var tag = (level.townName || "town") + "@" + (level.worldPos ? level.worldPos.join(",") : (level.poi && level.poi.pos ? level.poi.pos.join(",") : "?"));
    level.keyTag = tag;
    var plots = {};
    (level.plots || []).forEach(function (p) { if (p.house) { plots[level.buildings.indexOf(p.house)] = true; } });
    level.buildings.forEach(function (b, i) {
      if (!self.isHome(b) || plots[i] || !b.inside || !b.inside.length) { return; }
      b.hid = tag + "#" + i;
      b.inside.forEach(function (c) { level.homeAt[c[0] + "," + c[1]] = i; });
      b.doors.forEach(function (d) { level.homeAt[d[0] + "," + d[1]] = i; });
      self._room(level, b);
    });
  },

  // Who lives here: the family (Social), or nobody you'll meet (a city townhouse).
  family: function (level, b) {
    return level.social ? level.social.people.filter(function (p) { return p.alive && p.home === b; }) : [];
  },

  _floor: function (cells, x, y) { var c = cells[x + "," + y]; return !!c && c.type === "floor"; },

  _room: function (level, b) {
    var cells = level.cells, self = this, R = function (a, z) { return ROT.RNG.getUniformInt(a, z); }, P = function () { return ROT.RNG.getUniform(); };
    var w = b.right - b.left + 1, h = b.bottom - b.top + 1;
    var nearDoor = function (x, y) { return b.doors.some(function (d) { return Math.abs(d[0] - x) <= 1 && Math.abs(d[1] - y) <= 1; }); };
    var stairs = b.upstairs;
    var nearStairs = function (x, y) { return stairs && Math.abs(stairs[0] - x) <= 1 && Math.abs(stairs[1] - y) <= 1; };
    var free = function (x, y) { return self._floor(cells, x, y) && !nearDoor(x, y) && !nearStairs(x, y); };
    var edge = function (x, y) { return x === b.left || x === b.right || y === b.top || y === b.bottom; };
    var placed = [];
    // Everything left passable inside must still join up (the door, the stairs, every free square).
    var joined = function () {
      var start = null, need = 0;
      b.inside.forEach(function (c) { var cl = cells[c[0] + "," + c[1]]; if (cl.passable) { need++; if (!start && nearDoor(c[0], c[1])) { start = c; } } });
      if (!start) { return true; }
      var seen = {}, stack = [start], got = 0;
      seen[start.join(",")] = true;
      while (stack.length) {
        var q = stack.pop(); got++;
        for (var d = 0; d < 8; d += 2) {
          var nx = q[0] + ROT.DIRS[8][d][0], ny = q[1] + ROT.DIRS[8][d][1], nk = nx + "," + ny;
          if (seen[nk] || nx < b.left || nx > b.right || ny < b.top || ny > b.bottom) { continue; }
          var nc = cells[nk];
          if (nc && nc.passable) { seen[nk] = true; stack.push([nx, ny]); }
        }
      }
      return got >= need;
    };
    var put = function (x, y, t) {
      if (!free(x, y)) { return false; }
      var was = cells[x + "," + y];
      cells[x + "," + y] = Tiles.make(t, x, y);
      if (!Tiles[t].passable && !joined()) { cells[x + "," + y] = was; return false; }
      placed.push([x, y, t]);
      return true;
    };
    var walls = b.inside.filter(function (c) { return edge(c[0], c[1]); });
    var shuffle = function (a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(P() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; };

    // A bedroom behind an inner wall in the bigger houses (its own door, sometimes locked).
    var inner = null;
    if (w >= 9 && h >= 4 && P() < 0.7) {
      var wx = b.left + Math.floor(w * 0.6), ok = true;
      for (var y0 = b.top; y0 <= b.bottom; y0++) { if (!self._floor(cells, wx, y0) || nearDoor(wx, y0) || nearStairs(wx, y0)) { ok = false; } }
      if (ok) {
        var dy = b.top + Math.floor(h / 2), saved = {};
        for (var y1 = b.top; y1 <= b.bottom; y1++) { saved[y1] = cells[wx + "," + y1]; cells[wx + "," + y1] = Tiles.make(y1 === dy ? "bdoor" : "bwall", wx, y1); }
        if (joined()) {
          inner = [wx, dy];
          if (P() < this.LOCKED_INNER) { level.locks[wx + "," + dy] = { key: b.hid, dc: R(10, 14), inner: true }; }
          walls = b.inside.filter(function (c) { return edge(c[0], c[1]) || Math.abs(c[0] - wx) === 1; });
        } else { for (var y2 = b.top; y2 <= b.bottom; y2++) { cells[wx + "," + y2] = saved[y2]; } }
      }
    }
    var nearInner = function (x, y) { return inner && Math.abs(inner[0] - x) <= 1 && Math.abs(inner[1] - y) <= 1; };
    walls = walls.filter(function (c) { return !nearInner(c[0], c[1]) && !(inner && c[0] === inner[0]); });
    shuffle(walls);

    // Beds along the top wall (one per two people, at least one), then the rest along the walls.
    var people = Math.max(1, this.family(level, b).length);
    var beds = Math.min(4, Math.max(1, Math.ceil(people / 2)));
    var tops = walls.filter(function (c) { return c[1] === b.top; }).sort(function (a, z) { return (inner ? z[0] - a[0] : a[0] - z[0]); });
    for (var i = 0, n = 0; i < tops.length && n < beds; i += 2) { if (put(tops[i][0], tops[i][1], "ubed")) { n++; } }
    var kit = ["wardrobe", "cupboard", "barrel", "shelf", "dresser", "crate", "barrel", "plant", "wardrobe", "shelf"];
    var want = Math.min(kit.length, 2 + Math.floor(b.inside.length / 9));
    var k = 0;
    walls.forEach(function (c) { if (k < want && put(c[0], c[1], kit[k])) { k++; } });
    if (P() < 0.35) { var hc = walls.filter(function (c) { return c[1] === b.bottom; })[0]; if (hc) { put(hc[0], hc[1], "hearth"); } }
    // A table with chairs in the middle of the main room, and a rug.
    var mx = Math.floor((b.left + (inner ? inner[0] - 1 : b.right)) / 2), my = Math.floor((b.top + b.bottom) / 2);
    if (w >= 5 && h >= 3 && put(mx, my, "table")) {
      if (w >= 7) { put(mx + 1, my, "table"); }
      put(mx - 1, my, "chair"); put(mx + (w >= 7 ? 2 : 1), my, "chair");
      if (h >= 5) { put(mx, my - 1, "chair"); put(mx, my + 1, "chair"); }
    }
    var rx = inner ? Math.floor((inner[0] + 1 + b.right) / 2) : mx, ry = inner ? my : Math.min(b.bottom - 1, my + 1);
    put(rx, ry, "rug");
    // The family chest: on a free square along a wall (you stand on it to open it).
    if (P() < this.CHEST) {
      var spot = walls.filter(function (c) { return free(c[0], c[1]) && !level.chests[c[0] + "," + c[1]]; })[0];
      if (spot) {
        var chest = new Container("Chest", 4, 2);
        chest.owner = b.hid;
        chest.glyph = "▣";
        this.fill(chest, level);
        if (P() < this.LOCKED_CHEST) { chest.lock = { key: b.hid, dc: R(11, 16) }; }
        level.chests[spot[0] + "," + spot[1]] = chest;
      }
    }
    // Some front doors are locked.
    if (P() < this.LOCKED_HOMES) {
      var dc = R(10, 15);
      b.doors.forEach(function (d) { level.locks[d[0] + "," + d[1]] = { key: b.hid, dc: dc }; });
      b.locked = true;
    }
  },

  // What a family keeps in its chest (richer in a capital).
  fill: function (c, level, poor) {
    var rich = level && level.poi && level.poi.capital ? 2 : 1;
    if (ROT.RNG.getUniform() < 0.8) { c.add("gold", Dice.roll((poor ? 1 : 2) + "d" + (6 * rich)).total); }
    var odds = [["bread", 0.4, 2], ["cheese", 0.25, 1], ["dried_meat", 0.2, 2], ["torch", 0.3, 2], ["bandage", 0.25, 2], ["wine", 0.15, 1],
      ["rope", 0.1, 1], ["lockpick", 0.06, 1], ["potion_heal", 0.08, 1], ["dagger", 0.06, 1], ["silver_ring", 0.07 * rich, 1],
      ["ruby", 0.02 * rich, 1], ["emerald", 0.02 * rich, 1], ["sapphire", 0.02 * rich, 1]];
    odds.forEach(function (o) { if (Items.get(o[0]) && ROT.RNG.getUniform() < o[1] * (poor ? 0.5 : 1)) { c.add(o[0], ROT.RNG.getUniformInt(1, o[2])); } });
  },

  // ---- Locks and keys ----
  lockAt: function (level, key) { var l = level.locks && level.locks[key]; return l && !this.isOpenLock(l) ? l : null; },
  isOpenLock: function (lock) { return !!lock.open; },
  // The key that opens lock `lk`, if you carry it.
  hasKey: function (inv, lk) {
    if (!lk || !lk.key) { return false; }
    return inv.slots.some(function (s) { return s && s.id === "house_key" && s.key === lk.key; });
  },
  keyStack: function (keyId, label) { return { id: "house_key", qty: 1, key: keyId, label: label }; },
  keyLabel: function (level, b) {
    var fam = this.family(level, b);
    var sur = fam.length ? fam[0].surname : null;
    return "Key to " + (sur ? "the " + sur + " house" : b.name === "Townhouse" ? "a townhouse" : "a house") + " in " + (level.townName || "town");
  },
  unlock: function (lock) { lock.open = true; },
  // Owners lock up again overnight (at 6 in the morning a picked or opened lock is locked again).
  relock: function (level) {
    if (!level.locks) { return; }
    var day = Math.floor((Clock.minutes - 360) / 1440); // a new day for locks starts at 6 in the morning
    if (level._relocked === day) { return; }
    level._relocked = day;
    for (var k in level.locks) { var l = level.locks[k]; if (l.open && !l.broken) { l.open = false; } }
    for (var ck in level.chests) { var c = level.chests[ck]; if (c.lock && c.lock.open) { c.lock.open = false; } }
  },

  // A Dex check against a lock: d20 + Dex mod. A miss by 5 or more snaps the pick.
  pickRoll: function (lock) {
    var p = Game.player, mod = Combat.mod(p.stats.abilities.dex);
    var r = Dice.d20(), total = r + mod;
    return { ok: r !== 1 && (r === 20 || total >= lock.dc), roll: r, total: total, snap: r === 1 || total <= lock.dc - 5 };
  },

  // ---- Searching ----
  searchable: function (cell) { return !!cell && !!this.SEARCH[cell.type]; },
  searchedRecently: function (level, key) { var t = level.searched && level.searched[key]; return t !== undefined && Clock.minutes - t < this.RESEARCH_DAYS * 1440; },
  // What a search turns up: a container (left in level.stash at that square) or null.
  search: function (level, key) {
    level.searched = level.searched || {};
    level.searched[key] = Clock.minutes;
    var hi = level.homeAt ? level.homeAt[key] : undefined;
    var b = hi !== undefined ? level.buildings[hi] : null;
    var cell = level.cells[key];
    var c = level.stash[key];
    if (c && !c.isEmpty()) { return c; }
    var what = this.SEARCH[cell.type];
    var box = ROT.RNG.getUniform() < this.STRONGBOX;
    c = new Container(box ? "Strongbox (hidden in the " + what + ")" : "In the " + what, 4, 2);
    c.owner = b ? b.hid : (level.townName || "someone");
    if (box) {
      this.fill(c, level);
      c.add("gold", Dice.roll("3d10").total);
      if (ROT.RNG.getUniform() < 0.5) { c.lock = { key: b ? b.hid : null, dc: ROT.RNG.getUniformInt(12, 17) }; }
    } else if (ROT.RNG.getUniform() < 0.6) {
      this.fill(c, level, true);
    }
    if (c.isEmpty()) { return null; }
    level.stash[key] = c;
    return c;
  }
};
Homes.register();
