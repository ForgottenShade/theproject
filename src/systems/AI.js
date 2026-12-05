// Part 3, reworked: the dungeon's monsters. Pedro, the angry owner of the ananas, is a named orc
// who waits on the deepest level of his cellar. Every monster has a 5e stat block (src/systems/Combat.js)
// and only hunts you once it has actually seen you.
//   - Not seen you yet: it wanders between random spots on its level.
//   - Sees you (within 8 cells, line of sight blocked by walls): it chases you with A*, diagonals allowed.
//   - Loses sight of you: it goes to where it last saw you, then goes back to wandering.
//   - Who it goes for (you or one of your companions) is decided by threat (Threat below): how much
//     damage each of you has done to it, plus how dangerous your gear looks, minus how far away you are.
//   - It carries loot (`loot`, a bag): what's in it drops where it dies. Some carry quest items.
//   - Next to you: a normal attack. Monsters with a heavy attack (orcs, Pedro) sometimes wind up
//     for a turn first (30%). The wind-up is telegraphed: a message, an orange glyph, and the target
//     cell turns red. Step off that cell or press Q to dodge. If the heavy swing misses, the monster
//     is off balance, and your next attack against it has advantage.
// Monsters stay on their own dungeon level.
var Monster = function (x, y, kind, level) {
  this.stats = kind === "pedro" ? Combat.orc() : Combat.monster(kind);
  Entity.call(this, x, y, this.stats.ch, this.stats.color);
  this.kind = kind;
  this.level = level;
  this.hostile = true;
  this.alerted = false;   // has it ever seen you?
  this.lastSeen = null;   // [x, y] where it last saw you
  this.windup = null;     // { x, y }: where its heavy attack will land next turn
  this.offBalance = false;
  this.wanderGoal = null;
  this.threat = new Map(); // being -> threat (see Threat)
  this.target = null;
  this.loot = Monster.rollLoot(this.stats, (level && level.depth) || 1);
};
Monster.prototype = Object.create(Entity.prototype);
Monster.prototype.constructor = Monster;

Monster.SIGHT = 8;
Monster.HEAVY_CHANCE = 0.3;
Monster.CARRIER_COLOR = "#ff60ff"; // carrying something a quest asks for

// What a monster carries: maybe one of its usual drops, maybe something it found, maybe some gold.
Monster.rollLoot = function (stats, depth) {
  var bag = new Container("loot", 4, 2);
  var drops = stats.drops || [];
  if (stats.boss) { drops.forEach(function (id) { bag.add(id, 1); }); }
  else if (drops.length && ROT.RNG.getUniform() < 0.35) { bag.add(drops[Math.floor(ROT.RNG.getUniform() * drops.length)], 1); }
  if (!stats.boss && ROT.RNG.getUniform() < 0.2) { var it = Items.randomItem(depth); bag.add(it.id, Items.randomQty(it)); }
  if (ROT.RNG.getUniform() < 0.6 || stats.boss) { bag.add("gold", Dice.roll("2d6").total * depth); }
  return bag;
};

Monster.prototype.getColor = function () {
  return this.windup ? "#ffa020" : this.carrying ? Monster.CARRIER_COLOR : this._color;
};

// ---- Threat ----
// A monster's threat for each foe = damage that foe has done to it (fading 3% a turn)
//   + what their gear looks like: armour above AC 10 counts 1.5 a point, plus their weapon's average damage.
// It attacks the foe it can see with the most threat, less 3 per square of distance.
// Companions use the same numbers the other way round to pick which monster to fight (Companion._targets).
var Threat = {
  DECAY: 0.97,
  PER_SQUARE: 3,

  add: function (monster, from, amount) { monster.threat.set(from, (monster.threat.get(from) || 0) + amount); },
  of: function (monster, foe) { return monster.threat ? monster.threat.get(foe) || 0 : 0; },

  avg: function (dice) {
    var m = /(\d+)d(\d+)\s*([+-]\s*\d+)?/.exec(String(dice || ""));
    if (!m) { return 0; }
    return Number(m[1]) * (Number(m[2]) + 1) / 2 + (m[3] ? Number(m[3].replace(/\s/g, "")) : 0);
  },

  // How threatening someone's gear makes them look.
  gear: function (b) {
    var ac = b.getAC ? b.getAC() : 10;
    var atk = b === Game.player || b.equipment ? Combat.playerAttack(b) : b.stats && b.stats.attack;
    return Math.max(0, ac - 10) * 1.5 + (atk ? this.avg(atk.dice) : 0);
  },

  score: function (monster, foe) {
    return this.of(monster, foe) + this.gear(foe) - this.PER_SQUARE * monster.distanceTo(foe);
  },

  decay: function (monster) {
    monster.threat.forEach(function (v, k, map) { if (v * Threat.DECAY < 0.5) { map.delete(k); } else { map.set(k, v * Threat.DECAY); } });
  }
};

Monster.prototype.canSee = function (being) {
  if (Game.level !== this.level) { return false; }
  return Sight.canSee(this.level, this._x, this._y, being.getX(), being.getY(), Monster.SIGHT);
};

Monster.prototype.act = function () {
  if (!this.isAlive() || !Game.running || Game.level !== this.level) { return; }
  this.offBalance = false;
  var p = Game.player;
  var name = this.stats.name;

  if (this.windup) { this._heavySwing(); return; }

  // Its target: whoever of you and your companions (not downed ones) it can see has the most threat.
  var self = this;
  Threat.decay(this);
  var foes = [p].concat(Companion.list.filter(function (c) { return c.level === self.level && !c.downed; }))
    .filter(function (f) { return self.canSee(f); })
    .map(function (f) { return { f: f, s: Threat.score(self, f) }; })
    .sort(function (a, b) { return b.s - a.s; });
  if (foes.length) {
    p = foes[0].f;
    if (this.target && this.target !== p && this.alerted && Game.canPlayerSee(this)) {
      UI.log(name + " turns on " + (p === Game.player ? "you" : p.first) + "!", "warn");
    }
    this.target = p;
  }

  if (this.canSee(p)) {
    if (!this.alerted) {
      this.alerted = true;
      UI.log(Game.canPlayerSee(this) ? name + " spots " + (p === Game.player ? "you" : p.first) + "!" : "You hear something stir nearby.", "warn");
    }
    this.lastSeen = [p.getX(), p.getY()];
    if (this.distanceTo(p) <= 1) {
      if (this.stats.heavy && ROT.RNG.getUniform() < Monster.HEAVY_CHANCE) { this._startWindup(p); }
      else { Combat.attack(this, p, this.stats.attack, { disadvantage: !!p.dodging }); }
      return;
    }
    this._stepToward(p.getX(), p.getY());
    return;
  }

  // Can't see you: check where you were last seen, then give up.
  if (this.lastSeen) {
    if ((this._x === this.lastSeen[0] && this._y === this.lastSeen[1]) || !this._stepToward(this.lastSeen[0], this.lastSeen[1])) {
      this.lastSeen = null;
    }
    return;
  }
  this._wander();
};

// One step along the shortest path to (tx, ty), diagonals allowed, around other monsters.
// Returns false if there's no way.
Monster.prototype._stepToward = function (tx, ty) {
  var self = this;
  var level = this.level;
  var passable = function (x, y) {
    var cell = level.cells[x + "," + y];
    if (!cell || !cell.passable) { return false; }
    if (x === tx && y === ty) { return true; }
    var b = Game.beingAt(x, y, level);
    return !b || b === self;
  };
  var astar = new ROT.Path.AStar(tx, ty, passable, { topology: 8 });
  var path = [];
  astar.compute(this._x, this._y, function (x, y) { path.push([x, y]); });
  path.shift(); // where it stands
  if (!path.length) { return false; }
  var next = path[0];
  if (next[0] === tx && next[1] === ty) { return true; } // already next to its target
  if (Game.beingAt(next[0], next[1], level)) { return true; } // someone in the way: wait
  this._moveTo(next[0], next[1]);
  return true;
};

// Amble towards a random spot on the level, about every other turn.
Monster.prototype._wander = function () {
  if (ROT.RNG.getUniform() < 0.5) { return; }
  if (!this.wanderGoal || (this._x === this.wanderGoal[0] && this._y === this.wanderGoal[1])) {
    var cells = this.level.freeCellsAll;
    this.wanderGoal = cells[Math.floor(ROT.RNG.getUniform() * cells.length)].split(",").map(Number);
  }
  if (!this._stepToward(this.wanderGoal[0], this.wanderGoal[1])) { this.wanderGoal = null; }
};

// The tell: it lifts its weapon and picks the cell you're standing on.
Monster.prototype._startWindup = function (p) {
  this.windup = { x: p.getX(), y: p.getY() };
  UI.log(this.stats.name + " heaves the " + this.stats.attack.name + " high overhead" + (p === Game.player ? "! Step off the red square or press Q to dodge." : " at " + p.first + "!"), "warn");
};

// The heavy attack lands on the cell it picked last turn.
Monster.prototype._heavySwing = function () {
  var w = this.windup;
  this.windup = null;
  var hit = false;
  // Whoever stands on the red square takes it: you, or a companion.
  var p = Game.player.getX() === w.x && Game.player.getY() === w.y ? Game.player : Game.beingAt(w.x, w.y, this.level);
  if (p && (p === Game.player || p.companion) && !p.downed && this.distanceTo(p) <= 1) {
    hit = Combat.attack(this, p, this.stats.heavy, { disadvantage: !!p.dodging }).hit;
  } else {
    UI.log(this.stats.name + "'s " + this.stats.attack.name + " smashes into the empty floor!", "hit");
  }
  if (!hit && this.isAlive()) {
    this.offBalance = true;
    if (Game.canPlayerSee(this)) { UI.log(this.stats.name + " is off balance: your next attack has advantage.", "hit"); }
  }
};

// Being attacked tells it where you are, even if it couldn't see you.
Monster.prototype.noticeAttack = function (attacker) {
  this.alerted = true;
  this.lastSeen = [attacker.getX(), attacker.getY()];
};

Monster.prototype.die = function () {
  this.windup = null;
  UI.log(this.stats.boss ? "Pedro collapses with a last furious grunt. He drops his greataxe." : "The " + this.stats.name.toLowerCase() + " dies.", "hit");
  Game.monsterDied(this);
};

// Pedro is a monster like the others, with his own stat block (Combat.orc).
var Pedro = function (x, y, level) {
  return new Monster(x, y, "pedro", level);
};
Pedro.SIGHT = Monster.SIGHT;
