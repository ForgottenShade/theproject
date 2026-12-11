// Part 2: the player, who waits for a key (or a mouse click) each turn.
// Part 3 (reworked): chests are opened with the interact key and looted through the chest window.
// The dungeon entrance (>) and the stairs (<) also need the interact key.
// Combat (5e-style, see src/systems/Combat.js): F attacks, Q dodges, walking into an enemy attacks it.
// Clicking a cell walks there along the shortest known path, and stops if an enemy comes into view.
var Player = function (x, y) {
  Entity.call(this, x, y, "@", "#ff0");
  this.stats = Combat.rollPlayer();
  this.equipment = { weapon: "dagger", armor: "leather_armor", shield: null, cloak: null };
  this.dodging = false;    // the Dodge action: lasts until the start of your next turn
  this.path = null;        // click-to-move: the cells still to walk, as [x, y]
  this._myTurn = false;    // true while the game is waiting for us
  this._travelTimer = null;
  this.satiation = 100;    // 0-100: food and drink (see src/systems/Clock.js)
  this.fatigue = 0;        // 0-100: tiredness; sleep resets it

  this.inventory = new Container("Inventory", 4, 4);
  // Something to start with.
  this.inventory.add("potion_heal", 2);
  this.inventory.add("bread", 3);
  this.inventory.add("rations", 2);
  this.inventory.add("waterskin", 1);
  this.inventory.add("camp_kit", 1);
  this.inventory.add("torch", 2);
  this.inventory.add("gold", 15);
};
Player.prototype = Object.create(Entity.prototype);
Player.prototype.constructor = Player;

Player.prototype.getAC = function () { return Combat.armorClass(this); };
// Aboard a ship on the world map you're drawn as the ship (src/systems/Vehicles.js).
Player.prototype.getChar = function () { return Vehicles.afloat() ? "\u0394" : this._ch; };

// Called by the engine when it's our turn: stop the engine and wait for a key.
Player.prototype.act = function () {
  Game.engine.lock();
  this.dodging = false;
  this._myTurn = true;
  if (Crime.onPlayerTurn()) { return; } // your time in jail is up (src/systems/Crime.js)
  Game.render();
  window.addEventListener("keydown", this);
  if (this.task) { this._continueTask(); } // picking a lock, searching (src/ui/Interact.js)
  else if (this.path) { this._continueTravel(); }
};

// Our action is done: time passes (the land's minutes on the world map, 1 minute elsewhere), then
// everyone else moves.
Player.prototype._endTurn = function () {
  this._myTurn = false;
  window.removeEventListener("keydown", this);
  var cell = Game.cellAt(this._x, this._y);
  // Roads are quicker; wading a river or a stream on the world map is slower (cell.minutes).
  var outdoors = Game.level === Game.overworld;
  var minutes = cell && cell.road && Game.level.roadMinutes ? Game.level.roadMinutes : outdoors && cell && cell.minutes ? cell.minutes : (Game.level.minutesPerTurn || 1);
  // On the world map your horses, carts or ship set the pace (src/systems/Vehicles.js).
  if (outdoors && this._stepped) {
    minutes = Vehicles.stepMinutes(minutes, cell, this._stepDir); Vehicles.moved();
    // Rain, snow, storms and dust slow you down (src/game/Weather.js); at sea the wind already counted.
    if (isFinite(minutes)) { minutes = Math.max(1, Math.round(minutes * Weather.travelFactor(this._x, this._y, !!Vehicles.ship()))); }
  }
  this._stepped = false;
  // At ground level a step takes the world map's time for this square, spread over the map's width (or
  // height, going north or south), so crossing a square takes as long as one step on the world map.
  // The clock only moves in whole minutes: the rest is carried over to the next turn.
  if (Game.level.wilds) {
    this._wildCarry = (this._wildCarry || 0) + Wilds.stepMinutes(cell, this._lastDir);
    minutes = Math.floor(this._wildCarry);
    this._wildCarry -= minutes;
  }
  this._lastDir = null;
  Crime.afterPlayer(); // anyone see you where you shouldn't be? (src/systems/Crime.js)
  // Dev mode's fixed time per turn (Esc > Options) wins over all of the above.
  if (typeof Dev !== "undefined" && Dev.on && Dev.step > 0 && isFinite(minutes)) { minutes = Dev.turnMinutes(minutes); this._wildCarry = 0; }
  Game.passTime(minutes);
  if (!Game.running) { return; } // starved
  Game.engine.unlock();
};

Player.prototype.isExhausted = function () { return this.fatigue >= 100; };

// Stop waiting for input without taking a turn (changing level, game over).
Player.prototype.stopListening = function () {
  this._myTurn = false;
  this.stopTravel();
  window.removeEventListener("keydown", this);
};

Player.prototype.isMyTurn = function () { return this._myTurn; };

// Keys -> index into ROT.DIRS[8] (0 = up, then clockwise).
Player.KEY_MAP = {
  ArrowUp: 0, PageUp: 1, ArrowRight: 2, PageDown: 3,
  ArrowDown: 4, End: 5, ArrowLeft: 6, Home: 7,
  "8": 0, "9": 1, "6": 2, "3": 3, "2": 4, "1": 5, "4": 6, "7": 7,
  w: 0, d: 2, s: 4, a: 6
};
Player.INTERACT_KEYS = { e: true, E: true, Enter: true, " ": true };
Player.ATTACK_KEYS = { f: true, F: true };
Player.DODGE_KEYS = { q: true, Q: true };
Player.WAIT_KEYS = { ".": true, "5": true, Clear: true };
Player.EXIT_KEYS = { x: true, X: true };
Player.TALK_KEYS = { t: true, T: true };
Player.DOOR_KEYS = { c: true, C: true };

// The player object is its own keydown listener (see addEventListener above).
Player.prototype.handleEvent = function (e) {
  if (UI.isBlocking() || !this._myTurn) { return; } // a menu or window is open: keys belong to it

  // Any key stops a lock being picked or a search.
  if (this.task) {
    e.preventDefault();
    this.stopTask();
    UI.show("You stop.");
    return;
  }
  // Any key stops a click-to-move walk.
  if (this.path) {
    e.preventDefault();
    this.stopTravel();
    UI.show("You stop.");
    return;
  }

  if (Player.INTERACT_KEYS[e.key]) {
    e.preventDefault();
    this._interact();
  } else if (Player.ATTACK_KEYS[e.key]) {
    e.preventDefault();
    this.attackCommand();
  } else if (Player.DODGE_KEYS[e.key]) {
    e.preventDefault();
    this.dodge();
  } else if (Player.EXIT_KEYS[e.key]) {
    e.preventDefault();
    if (Game.level.devRoom) { this.stopListening(); DevRoom.leave(); } // back from the dev test room (src/game/DevRoom.js)
    else if (Game.level.exitOnEdge) { this.stopListening(); Game.leaveTown(); }
    else if (Game.level.ground) { UI.show("You're upstairs: take the stairs down (>) first."); }
    else { UI.show("X leaves a town. In a dungeon or a cave, take the stairs up (<)."); }
  } else if (Player.TALK_KEYS[e.key]) {
    e.preventDefault();
    var c = Companion.nearest() || (Game.level === Game.overworld ? Companion.list[0] : null);
    if (c) { Dialogue.companion(c); } else { UI.show("T talks to a companion. Make a friend in town and ask them to come along."); }
  } else if (Player.DOOR_KEYS[e.key]) {
    e.preventDefault();
    var dm = Roofs.toggleNear(Game.level, this._x, this._y);
    UI.show(dm || "There's no door next to you (C shuts or opens one).");
    if (dm && dm.indexOf("Step") !== 0) { this._endTurn(); } else { Game.render(); }
  } else if (Player.WAIT_KEYS[e.key]) {
    e.preventDefault();
    UI.show("You wait.");
    this._endTurn();
  } else if (e.key in Player.KEY_MAP) {
    e.preventDefault();
    var diff = ROT.DIRS[8][Player.KEY_MAP[e.key]];
    this.tryStep(diff[0], diff[1]);
  }
};

// Step one cell (diagonals allowed). Walking into an enemy attacks it.
// Returns true if that used up the turn.
Player.prototype.tryStep = function (dx, dy) {
  Game.pan = null; // any move brings the camera back to you
  var newX = this._x + dx;
  var newY = this._y + dy;
  var cell = Game.cellAt(newX, newY);
  if (!cell) {
    // Walking off the edge of a town, a site or a wild square at ground level takes you on to the
    // next square, at ground level (src/game/Wilds.js).
    if (Game.level.exitOnEdge) { return Wilds.cross(newX, newY); }
    return false;
  }
  // Your ship at anchor: walk into it to go aboard.
  if (Game.level === Game.overworld && !Vehicles.ship()) {
    var moored = Vehicles.at(newX, newY).filter(function (o) { return o.kind === "sea"; })[0];
    if (moored) { var berr = Vehicles.board(moored); if (berr) { UI.show(berr); } return !berr; }
  }
  // The dev test room's summoning stone (src/game/DevRoom.js).
  if (!cell.passable && Game.level.devRoom && DevRoom.use(cell)) { return false; }
  // Walking into a plaque or a shrine at a monument reads it or prays (src/game/Sites.js).
  if (!cell.passable && Game.level.site && (cell.type === "plaque" || cell.type === "shrine")) { Sites.use(cell, this); return false; }
  // Walking into a stables desk, a shipyard desk or the hiring board opens it.
  if (!cell.passable && Tiles[cell.type] && Tiles[cell.type].use && Game.level.name === "town") { FleetUI.use(Tiles[cell.type].use); return false; }
  if (!Vehicles.passable(cell, newX, newY)) {
    if (Vehicles.afloat()) {
      UI.show(cell.passable ? "Land. Press E to drop anchor and go ashore in the boat (at a harbour, \u222a, E docks)." : Vehicles.isWater(cell) || Vehicles.isRiver(cell) ? "The " + Vehicles.SHIPS[Vehicles.ship().type].name.toLowerCase() + " can't go there (" + Vehicles.SHIPS[Vehicles.ship().type].draft + " draft" + (Vehicles.isDeep(cell) ? ": that's deep ocean, it keeps to the coastal waters" : "") + ")." : "Rocks.");
    } else if (Tiles[cell.type] && Tiles[cell.type].peak) { UI.show("The mountains are too steep to climb."); }
    return false;
  }
  // A ship without enough sailors (or rowers) can't move: say why instead of taking the step.
  if (Vehicles.afloat()) {
    var serr = Vehicles.canSail(Vehicles.ship());
    if (serr) { this.stopTravel(); UI.show(serr + " Hire hands at a tavern's board (V: ship and crew), or press E by the shore to go ashore."); return false; }
  }
  // A locked door (src/game/Homes.js): your key opens it; otherwise pick it (right-click).
  var lock = Homes.lockAt(Game.level, newX + "," + newY);
  if (lock) {
    if (Homes.hasKey(this.inventory, lock)) { Homes.unlock(lock); UI.show("You unlock the door with your key."); }
    else {
      var picks = this.inventory.count("lockpick");
      UI.show("Locked." + (picks ? " Right-click the door to pick the lock (DC " + lock.dc + ")." : " You'd need the key, or a lockpick."));
      this.stopTravel();
      return false;
    }
  }
  var being = Game.beingAt(newX, newY);
  if (being && being.companion && !being.downed) {
    being._moveTo(this._x, this._y); // swap places with your companion
    being = null;
  }
  if (being) {
    if (being.hostile) { return this.attackTarget(being); }
    being.interact(this); // talk, or trade with a shopkeeper
    return false;
  }

  UI.clear();
  this._moveTo(newX, newY);
  // Walking through a door opens it; it stays open until you shut it (C). (src/game/Roofs.js)
  if (Roofs.applies(Game.level) && Roofs.isDoor(Game.level, newX + "," + newY)) { Roofs.setDoor(Game.level, newX + "," + newY, true); }
  this._stepped = true;
  this._lastDir = [dx, dy];
  this._stepDir = ROT.DIRS[8].findIndex(function (d) { return d[0] === dx && d[1] === dy; });
  this._describeHere();
  this._endTurn();
  return true;
};

// ---- Combat ----

// F: attack an enemy next to you, or (with a bow) the nearest one you can see.
Player.prototype.attackCommand = function () {
  var self = this;
  var adjacent = (Game.level.beings || []).filter(function (b) { return b.hostile && b.isAlive() && !b.hidden && self.distanceTo(b) <= 1; });
  var enemy = adjacent[0] || Game.enemyInSight();
  if (!enemy) {
    // Nobody hostile: F twice on someone next to you attacks them (a crime, in town).
    var folk = (Game.level.beings || []).filter(function (b) { return b instanceof Villager && !b.companion && !b.hidden && b.isAlive() && self.distanceTo(b) <= 1; });
    if (folk.length) {
      var t = folk.indexOf(this._confirm) >= 0 ? this._confirm : null;
      if (t) { this._confirm = null; return this.attackTarget(t); }
      this._confirm = folk[0];
      UI.show("Attack " + (folk[0].name || "them") + "? Press F again to attack.");
      return false;
    }
    UI.show("There's nothing to attack."); return false;
  }
  return this.attackTarget(enemy);
};

Player.prototype.attackTarget = function (target) {
  var atk = Combat.playerAttack(this);
  var dist = this.distanceTo(target);
  var opts = { advantage: !!target.offBalance };
  if (atk.ranged) {
    var ammo = Items.get(atk.ammo);
    if (this.inventory.count(atk.ammo) === 0) { UI.show("You have no " + ammo.name.toLowerCase() + " for your " + atk.name.toLowerCase() + "."); return false; }
    if (dist > atk.range) { UI.show(target.stats.name + " is out of range."); return false; }
    this.inventory.remove(atk.ammo, 1);
    InventoryUI.refresh();
    // 5e: a ranged attack with an enemy right next to you has disadvantage.
    if (dist <= 1) { opts.disadvantage = true; }
  } else if (dist > 1) {
    UI.show(target.stats.name + " is out of reach. Get next to it first.");
    return false;
  }
  UI.clear();
  Crime.beforeAttack(target, opts); // the first blow on someone who hasn't seen you coming: advantage, and silent
  if (opts.advantage && target.offBalance) { UI.log(target.stats.name + " is off balance: you attack with advantage.", "hit"); }
  if (opts.disadvantage) { UI.log("Shooting point-blank: disadvantage.", "miss"); }
  Combat.attack(this, target, atk, opts);
  if (target.isAlive() && target.noticeAttack) { target.noticeAttack(this); }
  Crime.afterAttack(target); // noise, witnesses, the victim runs or fights
  this._endTurn();
  return true;
};

// Q: the 5e Dodge action.
Player.prototype.dodge = function () {
  UI.show("You dodge: until your next turn, attacks against you have disadvantage.");
  this.dodging = true;
  this._endTurn();
  return true;
};

Player.prototype.die = function (from) {
  if (Crime.downed(from)) { return; } // beaten by the watch: you wake up in a cell
  if (from && from.stats) {
    var name = from.stats.name;
    Game.gameOver(name === "Pedro" ? "Pedro's greataxe cuts you down." : "The " + name.toLowerCase() + " kills you.", "You died", "Pedro keeps his ananas.");
  } else {
    Game.gameOver("You starve to death.", "You died", "Should have packed more bread.");
  }
};

// ---- Food, drink and sleep ----

// Eat or drink the item in bag slot `index`. Uses your turn.
Player.prototype.eat = function (index) {
  var stack = this.inventory.slots[index];
  if (!stack || !Items.FOOD[stack.id] || !Game.running) { return false; }
  var item = Items.get(stack.id);
  var before = Math.round(this.satiation);
  this.satiation = Math.min(100, this.satiation + Items.FOOD[stack.id]);
  stack.qty -= 1;
  if (stack.qty <= 0) { this.inventory.slots[index] = null; }
  UI.show("You " + (item.category === "Drink" ? "drink" : "eat") + " the " + item.name.toLowerCase() + ". Satiation " + before + " -> " + Math.round(this.satiation) + ".");
  InventoryUI.refresh();
  if (this._myTurn) { this._endTurn(); } else { Game.render(); }
  return true;
};

// Sleep 8 hours: fatigue back to 0 and all HP back (a 5e long rest). Hunger still grows.
// Not with an enemy in sight. `where` is "inn" or "camp".
Player.prototype.sleep = function (where) {
  if (!Game.running) { return false; }
  var enemy = Game.enemyInSight();
  if (enemy) { UI.show("You can't sleep with " + (enemy.stats.boss ? "Pedro" : "a " + enemy.stats.name.toLowerCase()) + " watching you!"); return false; }
  this.stopTravel();
  Game.passTime(480, true);
  if (!Game.running) { return true; }
  this.fatigue = 0;
  this.stats.hp = this.stats.maxHp;
  UI.log((where === "inn" ? "You sleep soundly in a tavern bed." : where === "home" ? "You sleep in your own bed at home." : where === "cell" ? "You sleep badly on the prison bunk." : "You pitch your tent and sleep.") +
    " 8 hours pass. It's now " + Clock.text() + ". You feel rested (HP " + this.stats.hp + ").", "hit");
  // Townsfolk have moved on while you slept.
  if (Game.level.name === "town") { Game.level.beings.forEach(function (b) { b.placeForTime(); }); }
  InventoryUI.refresh();
  if (this._myTurn) {
    this._myTurn = false;
    window.removeEventListener("keydown", this);
    Game.engine.unlock();
  } else {
    Game.render();
  }
  return true;
};

// ---- Items: potions and equipment ----

// Drink a healing potion from bag slot `index` (2d4+2, like the 5e Potion of Healing).
// Uses your turn when it's your turn.
Player.prototype.drinkPotion = function (index) {
  var stack = this.inventory.slots[index];
  if (!stack || stack.id !== "potion_heal" || !Game.running) { return false; }
  var heal = Dice.roll("2d4+2").total;
  var before = this.stats.hp;
  this.stats.hp = Math.min(this.stats.maxHp, this.stats.hp + heal);
  stack.qty -= 1;
  if (stack.qty <= 0) { this.inventory.slots[index] = null; }
  UI.show("You drink a healing potion: 2d4+2 = " + heal + ". HP " + before + " -> " + this.stats.hp + ".");
  InventoryUI.refresh();
  if (this._myTurn) { this._endTurn(); } else { Game.render(); }
  return true;
};

Player.prototype._isTwoHanded = function (id) {
  var w = id && Combat.WEAPONS[id];
  return !!(w && w.props.indexOf("two-handed") >= 0);
};

Player.prototype._freeSlots = function () {
  return this.inventory.slots.filter(function (s) { return !s; }).length;
};

// Equip the item in bag slot `index`. Whatever was in that equipment slot goes back to the bag.
// `slot` (optional) is where it was dropped; it must match the item.
Player.prototype.equipFromBag = function (index, slot) {
  var stack = this.inventory.slots[index];
  if (!stack) { return false; }
  var item = Items.get(stack.id);
  var s = Combat.slotFor(stack.id);
  if (!s) { UI.show(item.name + " can't be equipped."); return false; }
  if (slot && slot !== s) { UI.show(item.name + " goes in the " + Combat.SLOT_NAMES[s].toLowerCase() + " slot."); return false; }

  // A two-handed weapon and a shield don't go together: the other one comes off.
  var conflict = null;
  if (s === "weapon" && this._isTwoHanded(stack.id) && this.equipment.shield) { conflict = "shield"; }
  if (s === "shield" && this._isTwoHanded(this.equipment.weapon)) { conflict = "weapon"; }
  var old = this.equipment[s];
  var needed = (old ? 1 : 0) + (conflict ? 1 : 0);
  if (needed > this._freeSlots() + 1) { UI.show("Your bag is too full to swap that."); return false; }

  this.inventory.slots[index] = null;
  this.equipment[s] = stack.id;
  // Stolen gear stays stolen when you wear it (src/systems/Crime.js).
  this.stolenGear = this.stolenGear || {};
  var wasStolen = !!this.stolenGear[s];
  this.stolenGear[s] = !!stack.stolen;
  if (old) { this.inventory.slots[index] = wasStolen ? { id: old, qty: 1, stolen: true } : { id: old, qty: 1 }; }
  var text = "You equip the " + item.name + ".";
  if (conflict) {
    var off = this.equipment[conflict];
    this.equipment[conflict] = null;
    this.inventory.add(off, 1);
    text += " You put away the " + Items.get(off).name + " (" + (conflict === "shield" ? "you need both hands" : "it needs both hands") + ").";
  }
  var a = Combat.ARMOR[stack.id];
  if (a && a.str && this.stats.abilities.str < a.str) {
    text += " It's heavy for you (Str " + a.str + " recommended).";
  }
  UI.show(text);
  InventoryUI.refresh();
  Game.render();
  return true;
};

// Take off what's in an equipment slot and put it in the bag (at `index` if that slot is free).
Player.prototype.unequip = function (slot, index) {
  var id = this.equipment[slot];
  if (!id) { return false; }
  var hot = !!(this.stolenGear && this.stolenGear[slot]);
  if (index !== undefined && index !== null && !this.inventory.slots[index]) {
    this.inventory.slots[index] = hot ? { id: id, qty: 1, stolen: true } : { id: id, qty: 1 };
  } else if (this.inventory.add(id, 1, hot ? { stolen: true } : null) > 0) {
    UI.show("Your bag is full.");
    return false;
  }
  this.equipment[slot] = null;
  if (this.stolenGear) { this.stolenGear[slot] = false; }
  UI.show("You take off the " + Items.get(id).name + ".");
  InventoryUI.refresh();
  Game.render();
  return true;
};

// ---- Click-to-move ----

// Walk to (x, y) along the shortest path through cells you know about (8 directions).
// Clicking yourself uses what's here; clicking a visible enemy attacks it if you can.
Player.prototype.travelTo = function (x, y) {
  if (!this._myTurn) { return false; }
  this.stopTravel();
  if (x === this._x && y === this._y) { this._interact(); return true; }

  var enemy = Game.beingAt(x, y);
  if (enemy && !enemy.hostile && this.distanceTo(enemy) <= 1) { enemy.interact(this); return true; }
  if (enemy && enemy.hostile && Game.canPlayerSee(enemy)) {
    var atk = Combat.playerAttack(this);
    if (this.distanceTo(enemy) <= 1 || (atk.ranged && this.inventory.count(atk.ammo) > 0)) {
      return this.attackTarget(enemy);
    }
  }

  var level = Game.level;
  var self = this;
  var known = function (cx, cy) {
    var key = cx + "," + cy;
    var cell = level.cells[key];
    if (!cell || !Vehicles.passable(cell, cx, cy)) { return false; }
    if (level.fog && !level.memory[key]) { return false; } // can't plan through unexplored places
    return true;
  };
  if (!known(x, y)) { UI.show(level.fog && !level.memory[x + "," + y] ? "You don't know what's there." : "You can't go there."); return false; }

  var path = [];
  var astar = new ROT.Path.AStar(x, y, function (cx, cy) {
    return (cx === self._x && cy === self._y) || known(cx, cy);
  }, { topology: 8 });
  astar.compute(this._x, this._y, function (cx, cy) { path.push([cx, cy]); });
  path.shift(); // where we stand
  if (!path.length) { UI.show("You can't find a way there."); return false; }

  // With an enemy already in view, a click only takes one step: no long walks under its nose.
  if (Game.enemyInSight()) { path = path.slice(0, 1); }
  this.path = path;
  this._travelStep();
  return true;
};

// At the start of each turn while walking: stop if an enemy is in view, otherwise take the next step.
Player.prototype._continueTravel = function () {
  var enemy = Game.enemyInSight();
  if (enemy) {
    this.stopTravel();
    UI.log("You see " + enemy.stats.name + " and stop.", "warn");
    return;
  }
  var self = this;
  this._travelTimer = setTimeout(function () {
    self._travelTimer = null;
    self._travelStep();
  }, 60);
};

Player.prototype._travelStep = function () {
  if (!this._myTurn || !this.path || !Game.running || UI.isBlocking()) { this.stopTravel(); return; }
  var next = this.path.shift();
  if (!this.path.length) { this.path = null; }
  var dx = next[0] - this._x, dy = next[1] - this._y;
  if (Math.max(Math.abs(dx), Math.abs(dy)) !== 1) { this.stopTravel(); return; }
  var blocker = Game.beingAt(next[0], next[1]);
  if (blocker) {
    var dest = this.path ? this.path[this.path.length - 1] : next;
    if (!this.path && !blocker.hostile) { this.stopTravel(); blocker.interact(this); return; } // walked up to them
    // Someone's in the way: walk around them.
    var around = this._pathAround(dest);
    if (!around) { this.stopTravel(); UI.show("Someone is in the way."); return; }
    this.path = around.length > 1 ? around.slice(1) : null;
    next = around[0];
    dx = next[0] - this._x; dy = next[1] - this._y;
  }
  if (!this.tryStep(dx, dy)) { this.stopTravel(); }
};

// A path to `dest` that steps around everyone standing in the way (or null).
Player.prototype._pathAround = function (dest) {
  var level = Game.level;
  var self = this;
  var path = [];
  var astar = new ROT.Path.AStar(dest[0], dest[1], function (cx, cy) {
    if (cx === self._x && cy === self._y) { return true; }
    var key = cx + "," + cy;
    var cell = level.cells[key];
    if (!cell || !Vehicles.passable(cell, cx, cy) || (level.fog && !level.memory[key])) { return false; }
    return !Game.beingAt(cx, cy) || (cx === dest[0] && cy === dest[1]);
  }, { topology: 8 });
  astar.compute(this._x, this._y, function (cx, cy) { path.push([cx, cy]); });
  path.shift();
  if (!path.length || Game.beingAt(path[0][0], path[0][1])) { return null; }
  return path;
};

Player.prototype.stopTravel = function () {
  if (this._travelTimer) { clearTimeout(this._travelTimer); }
  this._travelTimer = null;
  this.path = null;
};

// ---- Using things ----

// Say what's under the player's feet, and how to use it.
Player.prototype._describeHere = function () {
  var key = this._x + "," + this._y;
  var cell = Game.cellAt(this._x, this._y);
  var chest = Game.level.chests[key];
  var poi = Game.level === Game.overworld && Game.poiAt(this._x, this._y);
  var traveller = Game.level === Game.overworld && Game.beingAt(this._x, this._y);
  var parked = Game.level === Game.overworld && Vehicles.at(this._x, this._y).filter(function (o) { return o.kind === "land"; })[0];
  var harbour = Game.level === Game.overworld && Vehicles.afloat() && Vehicles.harbourAt(this._x, this._y);
  if (harbour) {
    UI.show("The harbour of " + harbour.name + ". Press E to dock.");
  } else if (parked) {
    UI.show(parked.name + " is waiting here. Press E to take it with you.");
  } else if (poi) {
    UI.show(poi.kind === "town" ? (poi.capital ? "The capital, " : "The " + Economy.placeWord(poi) + " of ") + poi.name + " (" + Economy.faction(poi.faction).name + ", pop. " + Economy.popText(poi) +
      (poi.goods && poi.goods.length ? ", makes " + Economy.goodsText(poi) : "") + "). Press E to go in." : poi.kind === "landmark" ? poi.name + " (" + Landmarks.TYPES[poi.type].name.toLowerCase() + "). Press E to explore it." :
      poi.kind === "site" ? poi.name + " (" + Sites.TYPES[poi.type].name.toLowerCase() + "). Press E to go in." : poi.name + ", a dungeon. Press E to go down.");
  } else if (traveller) {
    UI.show("The " + traveller.name + " is here. Press E to " + (traveller instanceof Caravan ? "trade." : "talk."));
  } else if (cell.type === "bed") {
    UI.show("A tavern bed. Press E to rent it for the night (1 gold) and sleep 8 hours.");
  } else if (cell.type === "hbed") {
    var hb = Estate.bedHere(this._x, this._y);
    UI.show(hb && hb.home ? "Your own bed. Press E to sleep 8 hours (free)." : "A bed in an empty house. The house is for sale: ask the city's steward.");
  } else if (cell.type === "stairsDown") {
    UI.show("Stairs lead further down. Press E to descend.");
  } else if (cell.type === "ustairs") {
    UI.show(Game.level.ground ? "Stairs lead up to the next floor. Press E to climb." : "Stairs lead upstairs. Press E to climb.");
  } else if (cell.type === "dstairs") {
    UI.show("Stairs lead down. Press E to go down.");
  } else if (cell.type === "ubed") {
    UI.show("Someone's bed. Best not.");
  } else if (cell.type === "jailstairs") {
    UI.show("Stairs down to the cells. Press E to go down.");
  } else if (cell.type === "jailup") {
    UI.show("Stairs up, out of here. Press E to climb.");
  } else if (cell.type === "trapdoor") {
    UI.show("A trapdoor in the floor, with a ladder going down. Press E to climb down.");
  } else if (cell.type === "pbunk") {
    UI.show(Crime.prison && Crime.prison.jail === Game.level ? "Your bunk. Press E to sleep or serve your time." : "A prison bunk.");
  } else if (Sites.describe(cell)) {
    UI.show(Sites.describe(cell));
  } else if (chest) {
    var what = chest.name === "Chest" ? "A chest" : chest.name;
    UI.show(chest.isEmpty() ? what + ", empty." : what + ". Press E to open it.");
  } else if (Game.level.portal && Game.level.portal.pos[0] === this._x && Game.level.portal.pos[1] === this._y) {
    UI.show("The way into " + Game.level.portal.poi.name + ". Press E to go in.");
  } else if (cell.type === "entrance") {
    UI.show("A dark stairway leads down into a dungeon. Press E to enter.");
  } else if (cell.type === "stairsUp") {
    UI.show(Game.level.depth > 1 ? "Stairs lead up. Press E to climb." : "Stairs lead back up to the surface. Press E to climb out.");
  } else if (cell.type === "door") {
    UI.show("You pass through a door.");
  }
};

// The interact key: open a chest, go down the entrance, or climb the stairs.
Player.prototype._interact = function () {
  var key = this._x + "," + this._y;
  var cell = Game.cellAt(this._x, this._y);
  var chest = Game.level.chests[key];
  var poi = Game.level === Game.overworld && Game.poiAt(this._x, this._y);
  var traveller = Game.level === Game.overworld && !poi && Game.beingAt(this._x, this._y);
  // Aboard a ship: dock at a harbour, or drop anchor and go ashore (src/systems/Vehicles.js).
  if (Vehicles.afloat()) {
    var lerr = Vehicles.landing();
    if (lerr) { UI.show(lerr); }
    return;
  }
  var parked = Game.level === Game.overworld && Vehicles.at(this._x, this._y).filter(function (o) { return o.kind === "land"; })[0];
  if (parked) {
    var rerr = Vehicles.rejoin(parked);
    UI.show(rerr || "You take " + parked.name.toLowerCase() + " with you again.");
    Game.render();
    return;
  }
  if (chest) {
    if (chest.lock && !chest.lock.open) {
      if (Homes.hasKey(this.inventory, chest.lock)) { Homes.unlock(chest.lock); UI.show("You unlock it with your key."); InventoryUI.openChest(chest); }
      else { UI.show("It's locked. Right-click it to pick the lock" + (this.inventory.count("lockpick") ? "" : " (you'd need a lockpick)") + "."); }
      return;
    }
    InventoryUI.openChest(chest);
  } else if (cell.type === "jailstairs") {
    Jail.go(Game.level); // down to the cells (src/game/Jail.js)
  } else if (cell.type === "jailup") {
    Jail.up(Game.level);
  } else if (cell.type === "trapdoor" && Game.level.den) {
    Jail.goDen(Game.level);
  } else if (cell.type === "pbunk") {
    Crime.bunk();
  } else if (traveller) {
    traveller.interact(this);
  } else if (poi) {
    this.stopListening();
    if (poi.kind === "town") { Game.enterTown([this._x, this._y]); } else if (poi.kind === "landmark") { Game.enterLandmark([this._x, this._y]); }
    else if (poi.kind === "site") { Game.enterSite([this._x, this._y]); } else { Game.enterDungeon([this._x, this._y]); }
  } else if (Game.level.portal && Game.level.portal.pos[0] === this._x && Game.level.portal.pos[1] === this._y) {
    // A dungeon or a cave in this wild square (src/game/Wilds.js).
    var wp = Game.level.portal.poi, wq = Game.level.worldPos;
    this.stopListening();
    if (wp.kind === "landmark") { Game.enterLandmark(wq); } else { Game.enterDungeon(wq); }
  } else if (cell.type === "ustairs" || cell.type === "dstairs") {
    this.stopListening();
    Game.climb(cell.type === "ustairs" ? 1 : -1);
  } else if (Sites.use(cell, this)) {
    // (read an inscription, pray at a shrine: src/game/Sites.js)
  } else if (cell.type === "stairsUp" || cell.type === "stairsDown") {
    this.stopListening();
    Game.takeStairs(cell.type === "stairsDown" ? 1 : -1);
  } else if (cell.type === "hbed") {
    var mine = Estate.bedHere(this._x, this._y);
    if (!mine || !mine.home) { UI.show("This house isn't yours. The city's steward sells it."); return; }
    var me = this, t2 = Game.level.poi;
    var sleepHome = function () { UI.show("You turn in at home."); me.sleep("home"); };
    if (t2 && Vehicles.eveningNow() && Vehicles.applicants(t2).length) { FleetUI.applicants(t2, sleepHome); return; }
    sleepHome();
  } else if (cell.type === "bed") {
    if (this.inventory.count("gold") < 1) { UI.show("The innkeeper wants 1 gold for the bed, and you're broke."); return; }
    var self = this, town = Game.level.poi;
    var toBed = function () {
      if (self.inventory.count("gold") < 1) { UI.show("The innkeeper wants 1 gold for the bed, and you're broke."); return; }
      self.inventory.remove("gold", 1);
      UI.show("You pay 1 gold for the bed.");
      self.sleep("inn");
    };
    // Before you turn in, the innkeeper gives you the list of who answered your hiring notices today.
    if (town && Vehicles.eveningNow() && Vehicles.applicants(town).length) { FleetUI.applicants(town, toBed); return; }
    toBed();
  } else if (Game.level === Game.overworld && Wilds.walkable(this._x, this._y)) {
    // Anywhere else on the world map: down to the ground on this square (src/game/Wilds.js).
    Wilds.enter(this._x, this._y);
  } else {
    UI.show("There's nothing here to use.");
  }
};
