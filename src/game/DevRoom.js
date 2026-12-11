// The dev test room (Esc > Options > Dev mode > "Dev test room"). A walled room away from the world:
//   - The hall (left): one chest per kind of item (weapons, armour, potions...), each holding one of
//     every item of that kind (a full stack of the stackable ones). Restocked every time you come in.
//     The ananas is left out: picking it up would win the game.
//   - A test dummy in the hall: hit it (F, or walk into it) and it keeps a tally of your swings, hits
//     and damage. It never fights back and never breaks.
//   - The arena (right): walk into the summoning stone (☼) to pick any enemy in the game and spawn it
//     at the far end of the arena; the same list clears the arena, resets the dummy's tally and sets its AC.
//   - X takes you back to exactly where you were when you first pressed the button.
// The room is never saved: saving in here saves you (and your companions) back where you came from,
// so loading puts you there (Save.snapshot calls DevRoom.outForSave).
var DevRoom = {
  W: 72,
  H: 31,
  HALL: [1, 1, 28, 29],    // x0, y0, x1, y1 (floor)
  ARENA: [30, 1, 70, 29],
  DOORS: [[29, 8], [29, 22]],
  ALTAR: [32, 15],         // the summoning stone, just inside the arena
  DUMMY: [14, 21],
  DUMMY_ACS: [10, 13, 15, 18, 20],
  level: null,   // the room, built afresh each time you come in
  back: null,    // { level, pos }: where X takes you
  dummy: null,

  register: function () {
    Tiles.devaltar = { ch: "☼", fg: "#ffb040", bg: "#3a2410", passable: false, vary: 0 };
    if (typeof MapUI !== "undefined" && MapUI.TILE_NAMES) { MapUI.TILE_NAMES.devaltar = "Summoning stone"; }
  },

  isIn: function () { return !!this.level && Game.level === this.level; },

  // The Options button.
  enter: function () {
    if (!Game.running || !Game.player) { return false; }
    var p = Game.player;
    if (!this.isIn()) { this.back = { level: Game.level, pos: [p.getX(), p.getY()] }; } // (pressing it again in here keeps the way back)
    if (typeof Menu !== "undefined" && Menu.isOpen()) { Menu.close(); }
    InventoryUI.closeChest(); InventoryUI.closeShop();
    if (Dialogue.isOpen()) { Dialogue.close(); }
    p.stopListening();
    var L = this.build();
    UI.show("The dev test room. Chests (E) hold every item, one chest per kind. Hit the dummy (&) to test damage. " +
      "Walk into the summoning stone (☼) in the arena to spawn any enemy. X takes you back.");
    Game._switchTo(L, L.start);
    return true;
  },

  // X: back to where you pressed the button.
  leave: function () {
    var b = this.back;
    this.back = null;
    if (!b || !b.level) { b = { level: Game.overworld, pos: Game.overworld.start }; }
    UI.show("You leave the dev test room.");
    var L = b.level;
    if (L.wilds && L.worldPos && Wilds.ow === Game.overworld) {
      // A ground-level square: through Wilds.go, so it's the current copy of that square.
      var pos = b.pos;
      Wilds.go(L.worldPos[0], L.worldPos[1], function () { return pos; }, null);
    } else {
      if (L.ground) { L.scheduler = L.ground.scheduler; } // upstairs shares the floor below's turns
      if (!L.scheduler) { Game._newScheduler(L); }
      Game._switchTo(L, b.pos);
    }
    this.level = null;
    this.dummy = null;
    return true;
  },

  // ---- The room ----

  build: function () {
    var W = this.W, H = this.H, cells = {}, self = this;
    var set = function (x, y, t) { cells[x + "," + y] = Tiles.make(t, x, y); };
    for (var x = 0; x < W; x++) { for (var y = 0; y < H; y++) { set(x, y, "wall"); } }
    var carve = function (r, t) { for (var x = r[0]; x <= r[2]; x++) { for (var y = r[1]; y <= r[3]; y++) { set(x, y, t); } } };
    carve(this.HALL, "wood");
    carve(this.ARENA, "stone");
    this.DOORS.forEach(function (d) { set(d[0], d[1], "door"); });
    set(this.ALTAR[0], this.ALTAR[1], "devaltar");

    var level = {
      name: "devroom", devRoom: true, width: W, height: H, cells: cells, chests: {}, fog: false, memory: {},
      minutesPerTurn: 1, beings: [], depth: 1, start: [14, 12]
    };

    // A chest per kind of item, along the top of the hall.
    var groups = this.groups(), cx = 3;
    groups.forEach(function (g) {
      var cols = 6, rows = Math.max(2, Math.ceil(g.items.length / cols));
      var chest = new Container(g.category + " chest", cols, rows);
      g.items.forEach(function (it) { chest.add(it.id, it.maxStack); });
      level.chests[cx + ",3"] = chest;
      cx += 2;
      if (cx > self.HALL[2] - 1) { cx = 4; } // (a second row would start here; there are only ~12 kinds)
    });

    // Where spawned enemies wander before they see you (Monster._wander): the arena.
    level.freeCellsAll = [];
    for (var ax = this.ARENA[0]; ax <= this.ARENA[2]; ax++) {
      for (var ay = this.ARENA[1]; ay <= this.ARENA[3]; ay++) { if (cells[ax + "," + ay].passable) { level.freeCellsAll.push(ax + "," + ay); } }
    }

    this.dummy = new Dummy(this.DUMMY[0], this.DUMMY[1], level);
    level.beings.push(this.dummy);
    level.scheduler = new ROT.Scheduler.Simple();
    level.scheduler.add(Game.player, true);
    level.beings.forEach(function (b) { level.scheduler.add(b, true); });
    this.level = level;
    return level;
  },

  // Every item kind (Items.category) and its items, in the order they're listed. No ananas.
  groups: function () {
    var by = {}, order = [];
    Items.list.forEach(function (it) {
      if (it.id === "ananas") { return; }
      if (!by[it.category]) { by[it.category] = []; order.push(it.category); }
      by[it.category].push(it);
    });
    return order.map(function (c) { return { category: c, items: by[c] }; });
  },

  // Every enemy kind: the bestiary (Combat.MONSTERS, with the ruins' and vaults' ones) and Pedro.
  monsterKinds: function () {
    return Object.keys(Combat.MONSTERS).concat(["pedro"]);
  },

  // ---- The summoning stone ----

  // Walking into a dev room tile. True if it did something.
  use: function (cell) {
    if (!cell || cell.type !== "devaltar") { return false; }
    this.menu();
    return true;
  },

  menu: function (said) {
    var self = this, L = this.level;
    var foes = L.beings.filter(function (b) { return b instanceof Monster && b.isAlive(); });
    var choices = this.monsterKinds().map(function (k) {
      var s = k === "pedro" ? Combat.orc() : Combat.MONSTERS[k];
      return { label: "Spawn: " + s.name, note: s.cls + ", HP " + s.maxHp + ", AC " + s.ac,
        act: function () { var m = self.spawn(k); self.menu(m ? s.name + " appears at the far end of the arena." : "There's no room left in the arena."); } };
    });
    choices.push({ label: "Clear the arena", note: foes.length + " here", disabled: !foes.length, act: function () { self.clear(); self.menu("The arena is empty."); } });
    var d = this.dummy;
    if (d) {
      var nextAc = this.DUMMY_ACS[(this.DUMMY_ACS.indexOf(d.stats.ac) + 1) % this.DUMMY_ACS.length];
      choices.push({ label: "Dummy AC " + d.stats.ac + ": change to " + nextAc, act: function () { d.stats.ac = nextAc; self.menu("The dummy's AC is now " + nextAc + "."); } });
      choices.push({ label: "Reset the dummy's tally", act: function () { d.reset(); self.menu("Tally cleared."); } });
    }
    choices.push({ label: "Done", act: function () { Dialogue.close(); } });
    Dialogue.show("Summoning stone", said || "Pick an enemy to spawn at the far end of the arena. Spawn as many as you like.",
      "Dummy: " + (d ? d.summary() : "gone"), choices);
  },

  // A monster of `kind` on a free arena cell, as far from you as there is room.
  spawn: function (kind) {
    var L = this.level, p = Game.player, A = this.ARENA, best = null, bd = -1;
    for (var x = A[0]; x <= A[2]; x++) {
      for (var y = A[1]; y <= A[3]; y++) {
        var c = L.cells[x + "," + y];
        if (!c || !c.passable || Game.beingAt(x, y, L) || (x === p.getX() && y === p.getY())) { continue; }
        var dist = Math.max(Math.abs(x - p.getX()), Math.abs(y - p.getY())) + ROT.RNG.getUniform();
        if (dist > bd) { bd = dist; best = [x, y]; }
      }
    }
    if (!best) { return null; }
    var m = new Monster(best[0], best[1], kind, L);
    L.beings.push(m);
    L.scheduler.add(m, true);
    Game.render();
    return m;
  },

  clear: function () {
    var L = this.level;
    L.beings.filter(function (b) { return b instanceof Monster; }).forEach(function (m) {
      L.scheduler.remove(m);
      L.beings.splice(L.beings.indexOf(m), 1);
    });
    Game.render();
  },

  // ---- Saving ----

  // Called by Save.snapshot: while you're in here, put you (and your companions) back where you came
  // from for the save. Returns a function that undoes it, or null.
  outForSave: function () {
    if (!this.isIn() || !this.back) { return null; }
    var b = this.back, p = Game.player, room = Game.level, ow = Game.overworld;
    var was = { level: room, x: p._x, y: p._y, comps: [] };
    Game.level = b.level;
    p._x = b.pos[0]; p._y = b.pos[1];
    Companion.list.forEach(function (c) {
      was.comps.push({ c: c, level: c.level, x: c._x, y: c._y });
      var i = room.beings.indexOf(c);
      if (i >= 0) { room.beings.splice(i, 1); }
      c.level = b.level;
      if (b.level !== ow) {
        var spot = Companion._spotNear(b.level, b.pos);
        if (spot) { c._x = spot[0]; c._y = spot[1]; b.level.beings.push(c); }
      }
    });
    return function () {
      was.comps.forEach(function (w) {
        var i = b.level.beings.indexOf(w.c);
        if (i >= 0 && b.level !== ow) { b.level.beings.splice(i, 1); }
        w.c.level = w.level; w.c._x = w.x; w.c._y = w.y;
        if (room.beings.indexOf(w.c) < 0) { room.beings.push(w.c); }
      });
      Game.level = was.level;
      p._x = was.x; p._y = was.y;
    };
  }
};

// The test dummy: a hostile being that never acts and never breaks. It counts what you do to it.
var Dummy = function (x, y, level) {
  Entity.call(this, x, y, "&", "#e8c070");
  this.level = level;
  this.hostile = true;
  this.dummy = true;
  this.stats = {
    name: "Test dummy", cls: "Straw and sacking",
    abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    maxHp: 9999, hp: 9999, prof: 0, ac: 10, acNote: "straw", kind: "dummy"
  };
  this.reset();
};
Dummy.prototype = Object.create(Entity.prototype);
Dummy.prototype.constructor = Dummy;

Dummy.prototype.act = function () {};
Dummy.prototype.reset = function () { this.tally = { swings: 0, hits: 0, total: 0, max: 0 }; };
Dummy.prototype.takeDamage = function (amount) {
  var t = this.tally;
  t.hits++;
  t.total += amount;
  t.max = Math.max(t.max, amount);
  this.stats.hp = this.stats.maxHp; // never breaks
};
// Called after each of your attacks on it, hit or miss (Player.attackTarget).
Dummy.prototype.noticeAttack = function () {
  this.tally.swings++;
  UI.log("Dummy: " + this.summary(), "info");
};
Dummy.prototype.summary = function () {
  var t = this.tally;
  if (!t.swings && !t.hits) { return "AC " + this.stats.ac + ", no hits yet."; }
  var sw = Math.max(t.swings, t.hits);
  return "AC " + this.stats.ac + ". " + sw + " swing" + (sw === 1 ? "" : "s") + ", " + t.hits + " hit" + (t.hits === 1 ? "" : "s") +
    " (" + Math.round(100 * t.hits / sw) + "%), " + t.total + " damage in all, " + (t.total / sw).toFixed(1) + " a swing, " +
    (t.hits ? (t.total / t.hits).toFixed(1) : "0") + " a hit, biggest " + t.max + ".";
};

DevRoom.register();
