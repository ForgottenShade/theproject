// Town folk.
//   Shopkeepers stand in their shop and sell to you: walk into one (or click them) to trade.
//   Villagers have a home and a job. From 7:00 to 18:00 they walk to work (a field, or one of
//   the shops) and potter about there; the rest of the time they walk home and stay in.
//   Walk into a villager to say hello.
// One step per turn, along an A* path (diagonals allowed) that goes around other people.
var Villager = function (x, y, opts) {
  var role = opts.role;
  Entity.call(this, x, y, "@", Villager.COLORS[role] || Villager.COLORS.helper);
  this.name = opts.name;
  this.role = role;        // adventurer | shopkeeper | farmer | helper | child | elder | leader | soldier
  this.faction = opts.faction || null;
  this.shop = opts.shop || null;
  this.work = opts.work;   // { inside: [[x, y]...] } a building or a field
  this.home = opts.home;
  this.level = opts.level;
  this.hostile = false;
  this.stats = { name: opts.name };
  this.goal = null;
  this.path = null;
};
Villager.prototype = Object.create(Entity.prototype);
Villager.prototype.constructor = Villager;

Villager.COLORS = { adventurer: "#ffa040", shopkeeper: "#ff8adf", farmer: "#9adf6a", helper: "#7fd0ff", child: "#bfe8ff", elder: "#b8a8d8", leader: "#ffd24a", soldier: "#c8d0e0" };
Villager.JOBS = { child: "a child", elder: "retired" };

Villager.WORK_START = 7;
Villager.WORK_END = 18;

Villager.LINES = [
  "Lovely weather for it.",
  "Mind the orcs if you go down any cellars.",
  "The blacksmith's prices are a crime, but her blades are good.",
  "They say Pedro guards a golden pineapple down in his cellar.",
  "Back to work, back to work...",
  "The stew at the tavern will fix whatever's wrong with you.",
  "Get some sleep, traveller. You look dreadful."
];

// Anyone can be killed (src/systems/Crime.js): until then they have no hit points to speak of.
Villager.prototype.isAlive = function () { return !this.dead && !(this.stats && this.stats.maxHp && this.stats.hp <= 0 && !this.companion); };

// Where this person should be at the given hour: "work" or "home".
Villager.prototype.placeFor = function (hour) {
  if (this.role === "shopkeeper" || this.role === "leader" || this.role === "soldier") { return "work"; }
  return hour >= Villager.WORK_START && hour < Villager.WORK_END ? "work" : "home";
};

Villager.prototype._area = function () {
  return this.placeFor(Game.hour()) === "work" ? this.work : this.home;
};

Villager.prototype._inArea = function (area) {
  var x = this._x, y = this._y;
  return area.inside.some(function (c) { return c[0] === x && c[1] === y; });
};

// Put them straight where they'd be at this time (when you arrive in town, or after sleeping).
Villager.prototype.placeForTime = function () {
  if (this.companion || this.captive || this.dead) { return; }
  if (this.cs) { Crime.calm(this); } // back in town: whatever they were doing about you is over
  if (this.role === "shopkeeper" || this.role === "leader") { return; }
  var area = this._area();
  var level = this.level;
  var free = area.inside.filter(function (c) {
    var cell = level.cells[c[0] + "," + c[1]];
    return cell.passable && !Game.beingAt(c[0], c[1], level);
  });
  if (free.length) {
    var c = free[Math.floor(ROT.RNG.getUniform() * free.length)];
    this._moveTo(c[0], c[1]);
  }
  this.goal = null;
  this.path = null;
};

Villager.prototype.act = function () {
  if (this.companion) { Companion.act(this); return; }
  if (this.captive) { return; } // tied up until you free them (src/systems/Quests.js)
  if (!Game.running || (Game.level !== this.level && Game.level.ground !== this.level)) { return; } // (they carry on while you're upstairs)
  if (this.dead) { return; }
  if (this.cs && Crime.act(this)) { return; } // running for the watch, going to look, fighting (src/systems/Crime.js)
  if (this.role === "soldier" && Crime.spot(this)) { return; } // the castle's soldiers keep the peace too
  if (this.role === "shopkeeper" || this.role === "leader") { return; } // they mind the counter (or the throne)
  var area = this._area();
  if (this._inArea(area)) {
    this.path = null;
    // Potter about: now and then, a step to a random spot nearby in the same area.
    if (ROT.RNG.getUniform() < 0.2) {
      var self = this;
      var near = area.inside.filter(function (c) { return Math.max(Math.abs(c[0] - self._x), Math.abs(c[1] - self._y)) === 1; });
      var c = near[Math.floor(ROT.RNG.getUniform() * near.length)];
      if (c && this.level.cells[c[0] + "," + c[1]].passable && !Game.beingAt(c[0], c[1], this.level)) { this._moveTo(c[0], c[1]); }
    }
    return;
  }
  // On the way: pick a spot in the area and walk there.
  if (!this.goal || !area.inside.some(function (c) { return c === this.goal; }, this)) {
    var spots = area.inside.filter(function (c) { return this.level.cells[c[0] + "," + c[1]].passable; }, this);
    this.goal = spots[Math.floor(ROT.RNG.getUniform() * spots.length)];
    this.path = null;
  }
  this._step();
};

Villager.prototype._step = function () {
  var level = this.level;
  var self = this;
  var goal = this.goal;
  if (!this.path || !this.path.length) { this.path = this._findPath(goal, false); }
  if (!this.path || !this.path.length) { return; }
  var next = this.path[0];
  if (Game.beingAt(next[0], next[1], level)) {
    // Someone's in the way: find a way around them.
    this.path = this._findPath(goal, true);
    if (!this.path || !this.path.length) { return; }
    next = this.path[0];
    if (Game.beingAt(next[0], next[1], level)) { return; }
  }
  this.path.shift();
  self._moveTo(next[0], next[1]);
};

Villager.prototype._findPath = function (goal, avoidPeople) {
  var level = this.level;
  var self = this;
  var astar = new ROT.Path.AStar(goal[0], goal[1], function (x, y) {
    var cell = level.cells[x + "," + y];
    if (!cell || !cell.passable) { return false; }
    if (avoidPeople && !(x === self._x && y === self._y)) {
      var b = Game.beingAt(x, y, level);
      if (b) { return false; }
    }
    return true;
  }, { topology: 8 });
  var path = [];
  astar.compute(this._x, this._y, function (x, y) { path.push([x, y]); });
  path.shift();
  return path;
};

// Walking into them: shopkeepers trade, everyone else chats.
Villager.prototype.interact = function () {
  if (this.companion) { Dialogue.companion(this); return; }
  if (this.captive) { Dialogue.captive(this); return; }
  if (this.adventurer) { Dialogue.adventurer(this); return; }
  if (this.talk) { this.talk(); return; } // people at fortresses, crypts and monuments (src/game/Sites.js)
  if (Dev.on && !this.opinions) { Dialogue.dev(this); return; } // dev mode: guards and rulers can join you too
  if (this.role === "leader") { UI.show(this._report()); return; }
  if (this.role === "soldier") {
    var f = this.faction;
    UI.show("Guard of the " + f.name + ": \u201c" + (f.unpaid ? "They sent " + f.unpaid + " of the lads home last night. No money for wages." :
      f.soldiers < 10 ? "We're spread thin. " + f.soldiers + " of us to hold the whole castle." : "Move along. " + f.soldiers + " of us keep the peace here.") + "\u201d");
    return;
  }
  // Townsfolk (and shopkeepers): a dialogue where you pick how today's chat goes (src/ui/Dialogue.js).
  if (this.opinions) { Dialogue.villager(this); return; }
  if (this.role === "shopkeeper") { InventoryUI.openShop(this.level.shops[this.shop]); }
};

// Companions: their own fighting turn, their AC from their gear, downed instead of dead.
Villager.prototype.getAC = function () { return this.equipment ? Combat.armorClass(this) : (this.stats && this.stats.ac) || 10; };
Villager.prototype.getColor = function () { return this.companion ? Companion.colorOf(this) : this._color; };
Villager.prototype.die = function (from) { if (this.companion) { Companion.down(this); } else { Crime.npcDied(this, from); } };

Villager.RUDE = ["Can't you see I'm busy?", "What do you want now?", "Hmph.", "Go and bother someone else."];
Villager.KIDS = ["Are you an adventurer? Have you fought an orc?", "Mum says I can't talk to strangers.", "Wanna see my frog?", "I'm going to be a knight when I grow up!"];

// What the ruler says when you walk up to the throne: the state of the realm.
Villager.prototype._report = function () {
  var f = this.faction;
  var towns = f.towns.map(function (t) { return t.name + " (" + Economy.popText(t) + ")"; }).join(", ");
  return this.name + " of the " + f.name + ": \u201cOur treasury holds " + Math.floor(f.treasury) + " gold. " + f.soldiers +
    " soldiers guard this castle" + (f.unpaid ? ", " + f.unpaid + " fewer since we couldn't pay them" : "") + ", and its walls stand at " +
    Math.round(f.castle) + "%. Our towns: " + towns + ".\u201d";
};

// Townsfolk gossip about their town's trade.
Villager.townTalk = function (t) {
  if (t.hungry) { return "There's no grain left in " + t.name + ". People are leaving for the other towns."; }
  if (t.forgeIdle) { return "The forge is cold: not an ingot of metal in the whole town."; }
  var dear = null, cheap = null;
  Economy.GOODS.forEach(function (g) {
    var r = Economy.rawPrice(t, g) / Economy.BASE[g];
    if (!dear || r > dear.r) { dear = { g: g, r: r }; }
    if (!cheap || r < cheap.r) { cheap = { g: g, r: r }; }
  });
  if (dear.r >= 1.5) { return Items.get(dear.g).name + "? We'd pay good money for it here. " + Economy.buyPrice(t, dear.g) + " gold apiece at the store."; }
  if (cheap.r <= 0.6) { return "We've more " + Items.get(cheap.g).name.toLowerCase() + " than we know what to do with. Cheap at the store."; }
  return "We make " + Economy.goodsText(t) + " here. " + Economy.popText(t) + " souls and counting.";
};
