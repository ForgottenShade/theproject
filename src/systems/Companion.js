// Companions: townsfolk who travel with you.
//   - Recruit a friend for gold (HIRE_COST), or your partner for nothing (talk to them: src/ui/Dialogue.js).
//     Up to MAX companions. Shopkeepers, children and the retired stay at home.
//   - They follow you into towns and dungeons. They don't show on the world map (they travel with you).
//   - Each has a 5e stat block like yours (4d6 drop lowest, fighter 1), four equipment slots and a 4x2 bag.
//     Talk to them (T, or click them) and pick "Your gear" to open their window next to your bag.
//   - Behaviours (pick one when you talk to them):
//       close  stay within 2 squares of you; fight enemies near you (within 3 squares)
//       roam   wander up to 8 squares off to fight anything they can see near you
//       clear  hunt down every monster on this level, then come back and stay close
//       behind keep within 2 squares of you, on the side away from the enemy and out of their reach;
//              they only fight back when cornered (or shoot, with a bow and arrows)
//   - Which enemy they go for uses the monsters' threat numbers (src/systems/AI.js, Threat): first the
//     ones after you (most threat on you), then the ones after the companions, then the nearest.
//   - At 30% HP or less they drink a healing potion from their bag (if they have one).
//   - At 0 HP they're downed, not dead: they flash red and do nothing until you heal them.
//     Talk to them: give them a healing potion from your bag, or bandage them (10 minutes, 1d4 HP).
//     Downed companions come along when you change level (you carry them).
//   - Walking into a companion swaps places with them.
//   - "Go home" sends them back to their house in their town.
var Companion = {
  MAX: 3,
  HIRE_COST: 50,
  HEAL_AT: 0.3,
  SIGHT: 8,
  BEHAVIOURS: {
    close: { name: "Stay close", follow: 2, engage: 3 },
    roam:  { name: "Roam nearby", follow: 4, engage: 8 },
    clear: { name: "Clear this level", follow: 2, engage: Infinity },
    behind: { name: "Stay behind me", follow: 2, engage: 1 }
  },
  list: [],     // companions with you now

  reset: function () { this.list = []; },

  // Can p join you, and on what terms? Returns { ok, cost, why }.
  terms: function (p) {
    if (p.companion) { return { ok: false, why: "already with you" }; }
    if (p.stationed) { return this.list.length >= this.MAX ? { ok: false, why: "you already have " + this.MAX + " companions" } : { ok: true, cost: 0 }; } // working for your business
    if (p.captive) { return { ok: true, cost: 0 }; }                       // rescued from a dungeon (src/systems/Quests.js)
    if (typeof Dev !== "undefined" && Dev.on) { return { ok: true, cost: 0, dev: true }; } // dev mode: anyone, free
    if (p.role === "shopkeeper" || p.role === "leader" || p.role === "soldier") { return { ok: false, why: "they can't leave their post" }; }
    var age = Social.age(p);
    if (age < Social.CHILD) { return { ok: false, why: "too young" }; }
    if (age >= Social.ELDER) { return { ok: false, why: "too old for the road" }; }
    if (this.list.length >= this.MAX) { return { ok: false, why: "you already have " + this.MAX + " companions" }; }
    if (Social.playerHas(p, "romantic")) { return { ok: true, cost: 0 }; }
    if (Social.playerHas(p, "platonic")) { return { ok: true, cost: this.HIRE_COST }; }
    return { ok: false, why: "they'd need to be your friend first" };
  },

  recruit: function (p) {
    var t = this.terms(p);
    if (!t.ok) { UI.show(p.name + " won't come: " + t.why + "."); return false; }
    var inv = Game.player.inventory;
    if (t.cost) {
      if (inv.count("gold") < t.cost) { UI.show(p.name + " wants " + t.cost + " gold to come along. You have " + inv.count("gold") + "."); return false; }
      inv.remove("gold", t.cost);
    }
    if (p.stationed && typeof Estate !== "undefined") { Estate.release(p, true); } // leaves your business to come along
    p.companion = true;
    p.first = p.first || p.name.split(" ")[0];
    p.homeLevel = p.homeLevel || p.level;
    if (p.adventurer) { Adventurers.list.splice(Adventurers.list.indexOf(p.adventurer), 1); p.adventurer.being = null; p.adventurer = null; }
    if (p.captive) { p.captive = false; p.rescued = true; }
    p.behaviour = "close";
    p.downed = false;
    if (!p.equipment || !p.inventory) {
      // A fighting stat block of their own, and something to fight with.
      var st = p.stats && p.stats.abilities ? p.stats : Combat.rollPlayer();
      st.name = p.first;
      st.cls = "Companion (fighter 1)";
      p.stats = st;
      p.equipment = p.equipment || { weapon: p.role === "farmer" ? "spear" : "club", armor: null, shield: null, cloak: null };
      p.inventory = new Container(p.first + "'s bag", 4, 2);
      p.inventory.add("potion_heal", 1);
    }
    p.goal = null; p.path = null;
    this.list.push(p);
    UI.show(p.name + (t.cost ? " takes your " + t.cost + " gold and" : "") + " joins you. Talk to them (T) to see their gear or change how they fight.");
    InventoryUI.refresh();
    Game.render();
    return true;
  },

  // Back to their house in their own town.
  dismiss: function (p) {
    var i = this.list.indexOf(p);
    if (i < 0) { return; }
    this.list.splice(i, 1);
    var town = p.homeLevel;
    this._remove(p);
    p.companion = false;
    p.downed = false;
    p.stats.hp = Math.max(1, p.stats.hp);
    p.level = town;
    var free = p.home.inside.filter(function (c) { return town.cells[c[0] + "," + c[1]].passable && !Game.beingAt(c[0], c[1], town); });
    var spot = free.length ? free[0] : p.home.inside[0];
    p._moveTo(spot[0], spot[1]);
    town.beings.push(p);
    if (town.scheduler) { town.scheduler.add(p, true); }
    if (InventoryUI.companion === p) { InventoryUI.companion = null; }
    UI.show(p.name + " heads home to " + town.townName + ".");
    InventoryUI.refresh();
    Game.render();
  },

  // ---- Changing level ----

  _remove: function (p) {
    var L = p.level;
    if (!L || !L.beings) { return; }
    var i = L.beings.indexOf(p);
    if (i >= 0) { L.beings.splice(i, 1); }
    if (L.scheduler) { L.scheduler.remove(p); }
  },

  // Called by Game._switchTo: take everyone off the old level and put them round you on the new
  // one (not on the world map: there they travel with you, unseen).
  follow: function (level, pos) {
    var self = this;
    this.list.forEach(function (p) {
      self._remove(p);
      p.level = level;
      p.path = null; p.goal = null;
      if (level === Game.overworld) { return; }
      var spot = self._spotNear(level, pos);
      if (!spot) { return; }
      p._moveTo(spot[0], spot[1]);
      level.beings.push(p);
      if (level.scheduler) { level.scheduler.add(p, true); }
    });
  },

  // The nearest free floor cell to pos (not pos itself).
  _spotNear: function (level, pos) {
    for (var r = 1; r < 6; r++) {
      for (var dx = -r; dx <= r; dx++) {
        for (var dy = -r; dy <= r; dy++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) { continue; }
          var x = pos[0] + dx, y = pos[1] + dy;
          var c = level.cells[x + "," + y];
          if (c && c.passable && !Game.beingAt(x, y, level) && !(x === pos[0] && y === pos[1])) { return [x, y]; }
        }
      }
    }
    return null;
  },

  // ---- Fighting ----

  attackOf: function (p) { return Combat.playerAttack(p); },

  // Hostiles this companion goes after, given their behaviour: nearest first.
  _targets: function (p) {
    var level = p.level, me = Game.player, b = this.BEHAVIOURS[p.behaviour] || this.BEHAVIOURS.close;
    return (level.beings || []).filter(function (m) {
      if (!m.hostile || !m.isAlive()) { return false; }
      if (p.behaviour === "clear") { return true; } // they know the level: they hunt everything
      if (p.distanceTo(m) <= 1) { return true; }    // anything at their throat, they fight
      var near = Math.max(Math.abs(m.getX() - me.getX()), Math.abs(m.getY() - me.getY())) <= b.engage;
      return near && Sight.canSee(level, p._x, p._y, m.getX(), m.getY(), Companion.SIGHT);
    }).sort(function (a, c) { return Companion.priority(p, c) - Companion.priority(p, a); });
  },

  // Which monster to fight first: the ones after you, then the ones after your companions, then the nearest.
  priority: function (p, m) {
    var onYou = Threat.of(m, Game.player) + (m.target === Game.player ? 10 : 0);
    var onUs = 0;
    this.list.forEach(function (c) { onUs += Threat.of(m, c) + (m.target === c ? 10 : 0); });
    return onYou * 1.0 + onUs * 0.5 + Threat.avg(m.stats.attack && m.stats.attack.dice) - 2 * p.distanceTo(m);
  },

  // "Stay behind me": the free square within 2 of you (or where they stand) furthest from the enemy's reach.
  _behind: function (p, foes) {
    var me = Game.player, level = p.level, best = null, bs = -Infinity;
    var reach = function (x, y) { return Math.min.apply(null, foes.map(function (m) { return Math.max(Math.abs(m.getX() - x), Math.abs(m.getY() - y)); })); };
    var red = function (x, y) { return foes.some(function (m) { return m.windup && m.windup.x === x && m.windup.y === y; }); };
    for (var dx = -1; dx <= 1; dx++) {
      for (var dy = -1; dy <= 1; dy++) {
        var x = p._x + dx, y = p._y + dy;
        var c = level.cells[x + "," + y];
        if (!c || !c.passable) { continue; }
        if ((dx || dy) && (Game.beingAt(x, y, level) || (x === me.getX() && y === me.getY()))) { continue; }
        var nearYou = Math.max(Math.abs(x - me.getX()), Math.abs(y - me.getY()));
        var score = Math.min(reach(x, y), 4) * 10 - Math.max(0, nearYou - 2) * 15 - nearYou - (red(x, y) ? 100 : 0) - (dx || dy ? 0.5 : 0);
        if (score > bs) { bs = score; best = [x, y]; }
      }
    }
    return best;
  },

  // One turn of a companion (Villager.act hands over to this).
  act: function (p) {
    if (!Game.running || p.level !== Game.level || p.downed) { return; }
    var st = p.stats;
    // Heal at 30%.
    if (st.hp <= Math.floor(st.maxHp * this.HEAL_AT)) {
      if (p.inventory.count("potion_heal") > 0) { this.drink(p); return; }
      if (!p._askedForPotion) { p._askedForPotion = true; UI.log(p.name + ": “I'm hurt and out of potions!”", "warn"); }
    } else { p._askedForPotion = false; }

    var targets = this._targets(p);
    var t = targets[0];
    if (p.behaviour === "behind") {
      var foes = (p.level.beings || []).filter(function (m) { return m.hostile && m.isAlive() && Sight.canSee(p.level, p._x, p._y, m.getX(), m.getY(), Companion.SIGHT); });
      if (foes.length) {
        var shot = this.attackOf(p);
        var aim = foes.slice().sort(function (a, c) { return Companion.priority(p, c) - Companion.priority(p, a); })[0];
        if (shot.ranged && p.inventory.count(shot.ammo) > 0 && p.distanceTo(aim) > 1 && p.distanceTo(aim) <= shot.range) {
          p.inventory.remove(shot.ammo, 1); this._strike(p, aim, shot); return;
        }
        var spot = this._behind(p, foes);
        if (spot && (spot[0] !== p._x || spot[1] !== p._y)) { p._moveTo(spot[0], spot[1]); return; }
        // Nowhere safer to go: fight back if cornered.
        if (t && p.distanceTo(t) <= 1 && !shot.ranged) { this._strike(p, t, shot); }
        return;
      }
      t = null;
    }
    if (t) {
      var atk = this.attackOf(p);
      var dist = p.distanceTo(t);
      if (dist <= 1 && !atk.ranged) { this._strike(p, t, atk); return; }
      if (atk.ranged && dist <= atk.range && p.inventory.count(atk.ammo) > 0 && Sight.canSee(p.level, p._x, p._y, t.getX(), t.getY(), atk.range)) {
        p.inventory.remove(atk.ammo, 1);
        this._strike(p, t, atk, dist <= 1);
        return;
      }
      if (this.step(p, t.getX(), t.getY())) { return; }
    } else if (p.behaviour === "clear" && !(p.level.beings || []).some(function (m) { return m.hostile && m.isAlive(); })) {
      UI.log(p.name + ": “That's the last of them. I'll stay close.”", "hit");
      p.behaviour = "close";
    }
    // Keep up with you.
    var b = this.BEHAVIOURS[p.behaviour] || this.BEHAVIOURS.close;
    if (p.distanceTo(Game.player) > b.follow) { this.step(p, Game.player.getX(), Game.player.getY()); }
  },

  _strike: function (p, t, atk, pointBlank) {
    Combat.attack(p, t, atk, { advantage: !!t.offBalance, disadvantage: !!pointBlank });
    if (t.isAlive() && t.noticeAttack) { t.noticeAttack(p); }
  },

  // One step towards (tx, ty) around everyone else. False if there's no way.
  // If everyone else blocks every way (someone in a corridor), it heads along the way they block and waits.
  step: function (p, tx, ty) {
    var level = p.level;
    var route = function (aroundPeople) {
      var astar = new ROT.Path.AStar(tx, ty, function (x, y) {
        var c = level.cells[x + "," + y];
        if (!c || !c.passable) { return false; }
        if ((x === tx && y === ty) || (x === p._x && y === p._y)) { return true; }
        if (!aroundPeople) { return true; }
        if (x === Game.player.getX() && y === Game.player.getY()) { return false; }
        return !Game.beingAt(x, y, level);
      }, { topology: 8 });
      var path = [];
      astar.compute(p._x, p._y, function (x, y) { path.push([x, y]); });
      path.shift();
      return path;
    };
    var path = route(true);
    if (!path.length) { path = route(false); }
    if (!path.length) { return false; }
    var n = path[0];
    if ((n[0] === tx && n[1] === ty) || Game.beingAt(n[0], n[1], level) || (n[0] === Game.player.getX() && n[1] === Game.player.getY())) { return true; }
    p._moveTo(n[0], n[1]);
    return true;
  },

  // ---- Health ----

  drink: function (p) {
    var heal = Dice.roll("2d4+2").total;
    p.inventory.remove("potion_heal", 1);
    var before = p.stats.hp;
    p.stats.hp = Math.min(p.stats.maxHp, p.stats.hp + heal);
    UI.log(p.name + " drinks a healing potion: HP " + before + " -> " + p.stats.hp + ".", "hit");
    InventoryUI.refresh();
  },

  // At 0 HP (Villager.die hands over to this): down, not dead.
  down: function (p) {
    p.downed = true;
    p.stats.hp = 0;
    p.path = null;
    UI.log(p.name + " is down! Talk to them (T) to heal them before it's too late.", "hurt");
    this._flash();
  },

  // Give p one of your healing potions (2d4+2). Gets a downed companion back up.
  givePotion: function (p) {
    var inv = Game.player.inventory;
    if (inv.count("potion_heal") < 1) { UI.show("You have no healing potions."); return false; }
    inv.remove("potion_heal", 1);
    var heal = Dice.roll("2d4+2").total;
    var before = p.stats.hp;
    p.stats.hp = Math.min(p.stats.maxHp, p.stats.hp + heal);
    var was = p.downed;
    p.downed = false;
    UI.show("You give " + p.name + " a healing potion: HP " + before + " -> " + p.stats.hp + "." + (was ? " " + p.name + " gets back up." : ""));
    this._afterHeal();
    return true;
  },

  // Bandage a downed companion: 10 minutes, 1d4 HP. Not with an enemy in sight.
  bandage: function (p) {
    if (!p.downed) { UI.show(p.name + " doesn't need bandaging."); return false; }
    var enemy = Game.enemyInSight();
    if (enemy) { UI.show("Not with " + enemy.stats.name + " so close!"); return false; }
    Game.passTime(10);
    p.stats.hp = Math.min(p.stats.maxHp, Dice.roll("1d4").total);
    p.downed = false;
    UI.show("You bind " + p.name + "'s wounds (10 minutes). HP " + p.stats.hp + "/" + p.stats.maxHp + ".");
    this._afterHeal();
    return true;
  },

  _afterHeal: function () {
    InventoryUI.refresh();
    if (Game.running) { Game.render(); }
  },

  // Downed companions flash: redraw a couple of times a second while any is down where you are.
  _timer: null,
  _flash: function () {
    if (this._timer) { return; }
    var self = this;
    this._timer = setInterval(function () {
      var any = self.list.some(function (p) { return p.downed && p.level === Game.level; });
      if (!any) { clearInterval(self._timer); self._timer = null; }
      if (Game.running && !UI.isBlocking()) { Game.render(); }
    }, 400);
  },
  colorOf: function (p) {
    if (!p.downed) { return "#ffe070"; }
    return Math.floor(Date.now() / 400) % 2 ? "#ff3030" : "#5a1010";
  },

  // The companion nearest to you on this level (for the T key).
  nearest: function () {
    var me = Game.player, best = null;
    this.list.forEach(function (p) {
      if (p.level !== Game.level || Game.level === Game.overworld) { return; }
      if (!best || me.distanceTo(p) < me.distanceTo(best)) { best = p; }
    });
    return best;
  }
};

// ---- Gear (the companion window, src/ui/InventoryUI.js) ----

// Put the item in `container` slot `index` (your bag or theirs) on companion p. What was in that
// equipment slot goes back where the new item came from.
Companion.equip = function (p, container, index, slot) {
  var stack = container.slots[index];
  if (!stack) { return false; }
  var item = Items.get(stack.id);
  var s = Combat.slotFor(stack.id);
  if (!s) { UI.show(item.name + " can't be equipped."); return false; }
  if (slot && slot !== s) { UI.show(item.name + " goes in the " + Combat.SLOT_NAMES[s].toLowerCase() + " slot."); return false; }
  var two = function (id) { var w = id && Combat.WEAPONS[id]; return !!(w && w.props.indexOf("two-handed") >= 0); };
  var conflict = (s === "weapon" && two(stack.id) && p.equipment.shield) ? "shield" : (s === "shield" && two(p.equipment.weapon)) ? "weapon" : null;
  if (conflict && container.slots.filter(function (x) { return !x; }).length < 1 && !(stack.qty === 1)) { UI.show("No room to swap that."); return false; }
  var old = p.equipment[s];
  if (stack.qty > 1) {
    if (old && container.add(old, 1) > 0) { UI.show("No room to swap that."); return false; }
    stack.qty -= 1;
  } else {
    container.slots[index] = old ? { id: old, qty: 1 } : null;
  }
  p.equipment[s] = stack.id;
  var text = p.first + " equips the " + item.name + ".";
  if (conflict) {
    var off = p.equipment[conflict];
    p.equipment[conflict] = null;
    if (container.add(off, 1) > 0) { p.inventory.add(off, 1); }
    text += " The " + Items.get(off).name + " comes off.";
  }
  UI.show(text);
  return true;
};

// Take off what p wears in `slot`, into `container` (at `index` if that's free).
Companion.unequip = function (p, slot, container, index) {
  var id = p.equipment[slot];
  if (!id) { return false; }
  if (index !== undefined && index !== null && !container.slots[index]) { container.slots[index] = { id: id, qty: 1 }; }
  else if (container.add(id, 1) > 0) { UI.show("No room for it."); return false; }
  p.equipment[slot] = null;
  UI.show(p.first + " takes off the " + Items.get(id).name + ".");
  return true;
};
