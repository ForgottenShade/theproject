// Crime and the law.
//   - Anyone can be killed. Townsfolk and passers-by are 5e commoners; guards are level 3, sergeants and
//     captains level 5 (two attacks), the ruler on the throne level 10 (Crime.STATS). The dead leave a
//     body to loot: some coins, the key to their house, a guard's kit. Their things are stolen goods.
//   - Bounty is kept per kingdom (Crime.bounty[faction]): fiefs share their crown's, a kingdom that
//     broke away keeps its own. It's added for each crime someone saw (observed) or that the watch
//     works out was you (intuited: caught near the scene soon after).
//   - Seeing a crime: anyone who can see you (in your line of sight, 10 squares by day, 5 out in the
//     dark) when you do it. A guard who sees it comes for you at once. Anyone else runs (two squares a
//     turn) to a guard they can see, or else to the central guard post, and tells them; until they get
//     there, the watch doesn't know. Kill them first and nobody will.
//   - Noise: fighting is loud (12 squares), except the first blow against someone who hadn't noticed you
//     (an assassination: with advantage, and silent). Searching furniture makes some noise (6), a
//     snapped lockpick a little. Each person who hears it may go and fetch the watch (they walk to the
//     central post, unless a guard is in sight), or go and look (not into houses, unless a door is open).
//     Guards who hear it go to see what it was. Through a wall it carries half as far.
//   - Kill someone in front of their family and the grown-ups among them attack you.
//   - Guards who know your face (in the town where you were seen, or who recognise you elsewhere in the
//     kingdom) come for you and make you an offer you can't walk away from (Crime.confront): go quietly,
//     pay (if allowed), or resist (and they swing first). Over the murder line (KILL_LINE) it's a fight
//     on sight, and an arrest ends at the gallows at dawn.
//   - If a guard would kill you, you're beaten down instead and wake in a cell (src/game/Jail.js): your
//     gear goes into the evidence chest, stolen goods are taken for good. The sentence is an hour per
//     5 gold of bounty (at least 12 hours). Sleep on the bunk to serve it, or pick the cell door (if you
//     can find a lockpick) and get out: then your bounty grows. Serve it and you get your things back.
//   - With a bounty in a kingdom, its gates are shut to you (Crime.refuse in Game.enterTown).
// Game state: Crime.bounty, Crime.prison (in Save.STATE); per town, level.crime (who knows you, crimes
// nobody saw yet).
var Crime = {
  KILL_LINE: 1000,       // murder: over this, guards kill on sight and an arrest means hanging
  PAY: "below",          // paying the bounty off: "below" the murder line, "never", or "any"
  BOUNTY: { trespass: 5, lockpick: 10, theft: 5, assault: 40, guard: 80, murder: 1000, escape: 100, resist: 50 },
  NAMES: { trespass: "trespassing", lockpick: "breaking in", theft: "theft", assault: "assault", guard: "attacking the watch",
    murder: "murder", escape: "escaping jail", resist: "resisting arrest" },
  SIGHT: 10, SIGHT_NIGHT: 5,
  ALERT: 0.35,           // chance someone who hears a noise goes to fetch the watch
  LOOK: 0.3,             // ...or goes to look
  RECOGNISE: 0.25,       // a guard elsewhere in the kingdom knows your face (rises with the bounty)
  LOUD: 12, SCREAM: 10,
  HOURS_PER: 5,          // gold of bounty per hour in jail
  MIN_HOURS: 12,

  bounty: {},
  prison: null,
  _id: 1,

  reset: function () { this.bounty = {}; this.prison = null; this._id = 1; },

  // ---- Stat blocks ----
  STATS: {
    commoner: { cls: "Commoner, CR 0", maxHp: 4, ac: 10, abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
      attack: { name: "club", bonus: 2, dice: "1d4", type: "bludgeoning" } },
    child:    { cls: "Child", maxHp: 2, ac: 10, abilities: { str: 6, dex: 10, con: 8, int: 8, wis: 8, cha: 10 },
      attack: { name: "fists", bonus: 0, dice: "1d1", type: "bludgeoning" } },
    guard:    { cls: "Guard, level 3", level: 3, maxHp: 28, ac: 16, prof: 2, abilities: { str: 16, dex: 12, con: 14, int: 10, wis: 12, cha: 10 },
      attack: { name: "spear", bonus: 5, dice: "1d8+3", type: "piercing" } },
    sergeant: { cls: "Sergeant, level 5", level: 5, maxHp: 44, ac: 17, prof: 3, attacks: 2, abilities: { str: 16, dex: 12, con: 14, int: 10, wis: 12, cha: 12 },
      attack: { name: "longsword", bonus: 6, dice: "1d8+3", type: "slashing" } },
    ruler:    { cls: "Ruler, level 10", level: 10, maxHp: 84, ac: 18, prof: 4, attacks: 2, abilities: { str: 18, dex: 12, con: 14, int: 12, wis: 14, cha: 16 },
      attack: { name: "longsword", bonus: 8, dice: "1d8+4", type: "slashing" } }
  },
  rankOf: function (v) {
    if (v.role === "leader") { return "ruler"; }
    if (v.rank === "sergeant" || v.rank === "captain") { return "sergeant"; }
    if (v.watchman || v.role === "soldier") { return "guard"; }
    if (v.role === "child" || (v.born !== undefined && Social.age(v) < Social.CHILD)) { return "child"; }
    return "commoner";
  },
  // A fighting stat block for an NPC, made the first time it matters.
  arm: function (v) {
    if (v.companion) { return; }
    if (v.stats && v.stats.maxHp && v.stats.attack) { return; }
    var s = JSON.parse(JSON.stringify(this.STATS[this.rankOf(v)]));
    s.name = v.name || "Someone";
    s.hp = s.maxHp; s.prof = s.prof || 2;
    v.stats = s;
  },

  // ---- Who, where ----
  factionOf: function (level) {
    if (!level) { return null; }
    if (level.jailOf) { level = level.jailOf; }
    return level.poi && level.poi.faction !== undefined ? level.poi.faction : null;
  },
  owed: function (f) { return f === null || f === undefined ? 0 : this.bounty[f] || 0; },
  realm: function (f) { var fac = Economy.faction(f); return fac ? fac.name : "the realm"; },
  add: function (f, n, why) {
    if (f === null || f === undefined || !n) { return; }
    this.bounty[f] = (this.bounty[f] || 0) + n;
    UI.log("Bounty in the " + this.realm(f) + ": +" + n + " for " + why + " (now " + this.bounty[f] + ").", "warn");
  },
  // People who notice things: townsfolk, passers-by, guards (not your companions, captives or the dead).
  npc: function (b) { return b instanceof Villager && !b.dead && !b.hidden && !b.companion && !b.captive && b.isAlive(); },
  night: function () { var h = Clock.hour(); return h >= 21 || h < 6; },

  // What you can be seen from this turn: your line of sight (walls and shut doors block it, windows don't).
  view: function (level) {
    var p = Game.player, self = this;
    var sig = level === Game.level ? p.getX() + "," + p.getY() + "|" + Clock.minutes + "|" + Object.keys(level.doorsOpen || {}).length + "|" + (this._turn || 0) : "away";
    if (this._view && this._view.level === level && this._view.sig === sig) { return this._view.set; }
    var set = {};
    if (level === Game.level) {
      var roofs = Roofs.applies(level), px = p.getX(), py = p.getY();
      var fov = new ROT.FOV.PreciseShadowcasting(function (x, y) {
        if (x === px && y === py) { return true; }
        var k = x + "," + y, c = level.cells[k];
        if (!c) { return false; }
        var t = Tiles[c.type];
        if (!c.passable && !(t && t.see)) { return false; }
        if (roofs && Roofs.DOORS[c.type] && !Roofs.isOpen(level, k)) { return false; }
        return true;
      });
      fov.compute(px, py, this.SIGHT, function (x, y) { set[x + "," + y] = true; });
    }
    this._view = { level: level, sig: sig, set: set };
    return set;
  },
  // Can b see you right now?
  sees: function (b, view) {
    if (b.level !== Game.level || b.hidden || b.dead) { return false; }
    view = view || this.view(b.level);
    var p = Game.player, d = Math.max(Math.abs(b._x - p.getX()), Math.abs(b._y - p.getY()));
    var cell = b.level.cells[p.getX() + "," + p.getY()];
    var r = this.night() && !(cell && cell.indoor) && b.level.outdoor ? this.SIGHT_NIGHT : this.SIGHT;
    return d <= r && !!view[b._x + "," + b._y];
  },
  dist: function (a, x, y) { return Math.max(Math.abs(a._x - x), Math.abs(a._y - y)); },

  // ---- Crimes ----
  // You did something against the law at (x, y). Who saw it decides what happens next.
  commit: function (type, o) {
    o = o || {};
    var level = o.level || Game.level, f = this.factionOf(level), p = Game.player, self = this;
    if (f === null || !level.crime) { return 0; }
    var rec = { id: this._id++, type: type, bounty: type === "theft" ? Math.max(this.BOUNTY.theft, Math.round(o.value || 0)) : this.BOUNTY[type],
      x: o.x !== undefined ? o.x : p.getX(), y: o.y !== undefined ? o.y : p.getY(), t: Clock.minutes, f: f, observed: true };
    var view = this.view(level), seen = [];
    level.beings.forEach(function (b) { if (b !== o.victim && self.npc(b) && self.sees(b, view)) { seen.push(b); } });
    if (seen.length && p.task) { p.stopTask("You've been seen!"); }
    var guards = seen.filter(function (b) { return Watch.isGuard(b); });
    if (guards.length) {
      this.solve(level, rec);
      guards.forEach(function (g) { if (!g.cs || g.cs.m !== "fight") { self.pursue(g); } });
    }
    seen.forEach(function (w) {
      if (Watch.isGuard(w) || (w.cs && w.cs.m === "fight")) { return; }
      if (o.victim && (type === "murder" || type === "assault") && (o.kin ? o.kin.indexOf(w) >= 0 : self.avenger(w, o.victim))) {
        UI.log(w.name + " screams and goes for you!", "warn");
        self.fight(w);
        return;
      }
      if (!guards.length) { self.report(w, rec, true); }
    });
    // Nobody who'll tell (no one saw, or only family out for blood): the watch may still work it out.
    if (!guards.length && !seen.some(function (w) { return w.cs && w.cs.m === "report" && w.cs.rec === rec; })) { level.crime.unsolved.push(rec); }
    return seen.length;
  },
  // A crime the watch now knows was you.
  solve: function (level, rec) {
    var cr = level.crime;
    if (!cr || cr.reported[rec.id]) { return; }
    cr.reported[rec.id] = true;
    var i = cr.unsolved.indexOf(rec);
    if (i >= 0) { cr.unsolved.splice(i, 1); }
    this.add(rec.f, rec.bounty, this.NAMES[rec.type] || rec.type);
    cr.known = true;
  },
  // Grown-up family of the victim fight back.
  avenger: function (w, victim) {
    if (!w.opinions || !victim.opinions || w.role === "child") { return false; }
    var a = Social.age(w);
    if (a < Social.CHILD || a >= Social.ELDER) { return false; }
    return !!Social.kinWord(w, victim) || Social.partner(w) === victim;
  },

  // Something loud at (x, y).
  noise: function (level, x, y, r, what) {
    if (!level || !level.crime) { return; }
    var self = this, rec = { id: this._id++, type: "noise", what: what, x: x, y: y, t: Clock.minutes, f: this.factionOf(level), observed: false };
    var c0 = level.cells[x + "," + y], told = null;
    level.beings.forEach(function (b) {
      if (!self.npc(b) || b.cs || b.hostile) { return; }
      var d = self.dist(b, x, y);
      if (d > r) { return; }
      var c1 = level.cells[b._x + "," + b._y];
      if (c0 && c1 && !!c0.indoor !== !!c1.indoor && d > r / 2) { return; } // through a wall
      if (Watch.isGuard(b)) { self.investigate(b, x, y); return; }
      if (b.role === "shopkeeper" || b.role === "leader") { return; } // they mind the counter
      var roll = ROT.RNG.getUniform();
      if (roll < self.ALERT) { self.report(b, rec, false); if (!told && self.sees(b)) { told = b; } }
      else if (roll < self.ALERT + self.LOOK) { self.investigate(b, x, y); }
    });
    if (told) { UI.log(told.name + " heard that, and hurries off to fetch the watch.", "warn"); }
  },

  // ---- What people do about it (b.cs: their crime state) ----
  report: function (w, rec, fast) {
    var level = w.level, near = null, nd = Infinity;
    // A guard they can see; otherwise the guard post.
    var seen = Sight.compute(level, w._x, w._y, 12);
    (level.watch ? level.watch.guards : []).concat(level.beings.filter(function (b) { return b.role === "soldier"; })).forEach(function (g) {
      if (g.dead || !seen[g._x + "," + g._y]) { return; }
      var d = Crime.dist(w, g._x, g._y);
      if (d < nd) { nd = d; near = g; }
    });
    w.cs = { m: "report", rec: rec, fast: !!fast, g: near, to: level.watch ? level.watch.post : null, path: null };
  },
  investigate: function (b, x, y) {
    b.cs = { m: "investigate", x: x, y: y, until: Clock.minutes + (Watch.isGuard(b) ? 40 : 25), look: 0, path: null };
  },
  pursue: function (g) {
    this.arm(g);
    g.cs = { m: "pursue", lost: 0, seen: [Game.player.getX(), Game.player.getY()], path: null };
  },
  fight: function (v) {
    this.arm(v);
    v.cs = { m: "fight", lost: 0, seen: [Game.player.getX(), Game.player.getY()], path: null };
    v.hostile = true;
  },
  calm: function (v) { v.cs = null; v.hostile = false; v.path = null; v.goal = null; },

  // An NPC's turn while they have something to do about you. False: carry on as usual.
  act: function (v) {
    var cs = v.cs, level = v.level, p = Game.player;
    if (!cs) { return false; }
    if (level !== Game.level) { return true; }
    if (cs.m === "report") {
      var tx, ty;
      if (cs.g && !cs.g.dead) { tx = cs.g._x; ty = cs.g._y; } else if (cs.to) { tx = cs.to[0]; ty = cs.to[1]; } else { this.calm(v); return true; }
      // Close enough to shout to them (guards crowd round their post, so the very square is often taken).
      if (this.dist(v, tx, ty) <= 2) { this.delivered(v); return true; }
      this.stepTo(v, tx, ty, cs.fast ? 2 : 1);
      if (this.dist(v, tx, ty) <= 2) { this.delivered(v); }
      return true;
    }
    if (cs.m === "investigate") {
      if (Watch.isGuard(v) && this.spot(v)) { return true; }
      if (!Watch.isGuard(v) && this.notice(v)) { return true; }
      if (Clock.minutes > cs.until) { this.calm(v); return true; }
      if (this.dist(v, cs.x, cs.y) > 2) {
        if (!this.stepTo(v, cs.x, cs.y, 1, !Watch.isGuard(v))) { cs.look++; if (cs.look > 4) { this.calm(v); } }
      } else {
        cs.look++;
        if (cs.look > 8) { this.calm(v); } else if (ROT.RNG.getUniform() < 0.5) { Watch.sidestep(v); }
      }
      return true;
    }
    if (cs.m === "pursue" || cs.m === "fight") {
      var sees = this.sees(v);
      if (sees) { cs.seen = [p.getX(), p.getY()]; cs.lost = 0; } else { cs.lost++; }
      if (cs.lost > (cs.m === "fight" ? 25 : 20)) {
        if (Watch.isGuard(v)) { this.investigate(v, cs.seen[0], cs.seen[1]); v.hostile = false; } else { this.calm(v); }
        return true;
      }
      var d = this.dist(v, p.getX(), p.getY());
      if (d <= 1 && sees) {
        if (cs.m === "fight") { this.npcAttack(v); return true; }
        // Over the line, or after you resisted: no more talking.
        if (this.owed(this.factionOf(level)) >= this.KILL_LINE || (level.crime && level.crime.resisted)) { this.fight(v); this.npcAttack(v); return true; }
        this.confront(v);
        return true;
      }
      this.stepTo(v, cs.seen[0], cs.seen[1], 1);
      return true;
    }
    return false;
  },

  // A witness reaches the watch.
  delivered: function (w) {
    var rec = w.cs.rec, level = w.level, self = this;
    var g = w.cs.g && !w.cs.g.dead ? w.cs.g : null;
    if (Game.canPlayerSee(w) && this.dist(w, Game.player.getX(), Game.player.getY()) <= 14) {
      UI.log(w.name + " " + (rec.observed ? "points you out to the watch!" : "tells the watch about a noise."), "warn");
    }
    if (rec.observed) { this.solve(level, rec); }
    // The guards nearby go to the scene (one for a noise, two or three for a crime).
    var n = rec.observed ? 3 : 1;
    var guards = (level.watch ? level.watch.guards : []).filter(function (q) { return !q.dead && (!q.cs || q.cs.m === "investigate"); });
    guards.sort(function (a, b) { return self.dist(a, w._x, w._y) - self.dist(b, w._x, w._y); });
    if (g && guards.indexOf(g) > 0) { guards.splice(guards.indexOf(g), 1); guards.unshift(g); }
    guards.slice(0, n).forEach(function (q) { self.investigate(q, rec.x, rec.y); q.cs.until += rec.observed ? 40 : 0; });
    this.calm(w);
  },

  // A guard on their round: do they see a face they know, or a crime scene with you at it?
  spot: function (g) {
    var level = g.level;
    if (level !== Game.level || !level.crime) { return false; }
    if (Game.level.ground) { return false; } // you're upstairs: out of sight
    var f = this.factionOf(level), owed = this.owed(f), cr = level.crime;
    var jail = level.jailOf ? this.prison : null;
    var escaping = jail && jail.jail === level && !this.inCell(level);
    if (!owed && !cr.unsolved.length && !escaping) { return false; }
    if (!this.sees(g)) { return false; }
    var p = Game.player;
    if (escaping) { this.pursue(g); return true; }
    if (owed > 0 && (cr.known || this.recognise(g, owed))) {
      if (owed >= this.KILL_LINE) { if (!g.cs || g.cs.m !== "fight") { UI.log(g.name + " recognises you and draws steel!", "warn"); } this.fight(g); } else { this.pursue(g); }
      return true;
    }
    // Caught near a fresh crime nobody saw: the watch puts two and two together.
    var near = cr.unsolved.filter(function (r) { return Clock.minutes - r.t < 90 && Math.max(Math.abs(r.x - p.getX()), Math.abs(r.y - p.getY())) <= 8; });
    if (near.length && g.cs && g.cs.m === "investigate") {
      var self = this;
      near.forEach(function (r) { self.solve(level, r); });
      UI.log(g.name + " takes one look at you and the scene, and comes for you.", "warn");
      this.pursue(g);
      return true;
    }
    return false;
  },
  recognise: function (g, owed) {
    var day = Clock.day();
    if (g._recDay !== day) { g._recDay = day; g._rec = ROT.RNG.getUniform() < this.RECOGNISE + Math.min(0.5, owed / 2000); }
    return g._rec;
  },
  // Someone who came to look: do they find you somewhere you shouldn't be?
  notice: function (v) {
    if (!this.sees(v)) { return false; }
    var level = v.level, p = Game.player, cr = level.crime;
    var hi = level.homeAt ? level.homeAt[p.getX() + "," + p.getY()] : undefined;
    var near = cr ? cr.unsolved.filter(function (r) { return Clock.minutes - r.t < 60 && Math.max(Math.abs(r.x - p.getX()), Math.abs(r.y - p.getY())) <= 6; }) : [];
    if (near.length) {
      var self = this;
      UI.log(v.name + " sees you there and runs for the watch!", "warn");
      near.forEach(function (r) { r.observed = true; });
      this.report(v, near[0], true);
      near.slice(1).forEach(function (r) { cr.unsolved.splice(cr.unsolved.indexOf(r), 1); near[0].bounty += r.bounty; });
      var i0 = cr.unsolved.indexOf(near[0]);
      if (i0 >= 0) { cr.unsolved.splice(i0, 1); }
      return true;
    }
    if (hi !== undefined && v.home !== level.buildings[hi]) { this.commit("trespass"); return true; }
    return false;
  },

  // ---- Every turn of yours (Player._endTurn) ----
  afterPlayer: function () {
    this._turn = (this._turn || 0) + 1;
    var level = Game.level, p = Game.player;
    if (!level || !level.crime || !level.homeAt) { return; }
    var k = p.getX() + "," + p.getY(), hi = level.homeAt[k], cr = level.crime;
    if (hi === undefined) { cr.inHouse = null; cr.houseTurns = 0; return; }
    var b = level.buildings[hi];
    if (cr.inHouse !== hi) { cr.inHouse = hi; cr.houseTurns = 0; cr.houseFlag = false; }
    if (cr.houseFlag) { return; }
    var night = this.night(), self = this, view = this.view(level);
    // Locked up, or at night: anyone who sees you in there knows something's wrong. By day, an open
    // house: only the family minds, if you hang about.
    var eyes = level.beings.filter(function (q) { return self.npc(q) && !Watch.isGuard(q) && self.sees(q, view) && (b.locked || night || q.home === b); });
    if (!eyes.length) { cr.houseTurns = 0; return; }
    if (!(b.locked || night)) {
      cr.houseTurns++;
      if (cr.houseTurns === 1) { UI.log(eyes[0].name + ": “Can I help you? This is our home.”", "warn"); return; }
      if (cr.houseTurns < 6) { return; }
    }
    cr.houseFlag = true;
    this.commit("trespass");
  },

  // ---- You attack someone (Player.attackTarget) ----
  // The first blow against someone who hasn't noticed you: advantage, and nobody hears it.
  beforeAttack: function (target, opts) {
    this._silent = false;
    if (!(target instanceof Villager) || target.companion) { return; }
    this.arm(target);
    if (!target.cs && !target.hostile && !target._struck) { opts.advantage = true; this._silent = true; UI.log("You strike before " + target.name + " knows you're there.", "hit"); }
  },
  afterAttack: function (target) {
    if (!(target instanceof Villager) || target.companion) { return; }
    var level = target.level, x = target._x, y = target._y, first = !target._struck;
    target._struck = true;
    if (!level || !level.crime) { if (target.isAlive() && !target.hostile) { this.fight(target); } return; }
    if (!this._silent) { this.noise(level, x, y, this.LOUD, "fighting"); }
    if (!target.isAlive()) { return; } // the murder is dealt with in npcDied
    var guard = Watch.isGuard(target) || target.role === "leader";
    if (first) {
      var rec = { id: this._id++, type: guard ? "guard" : "assault", bounty: this.BOUNTY[guard ? "guard" : "assault"], x: x, y: y, t: Clock.minutes, f: this.factionOf(level), observed: true };
      this.commit(guard ? "guard" : "assault", { victim: target, x: x, y: y });
      if (this._silent) { this.noise(level, x, y, this.SCREAM, "a scream"); }
      if (guard) { this.solve(level, rec); level.crime.resisted = true; this.fight(target); return; }
      var a = target.born !== undefined ? Social.age(target) : 30;
      // The victim: a grown man or woman sometimes fights back; most run for the watch.
      if (a >= Social.CHILD && a < Social.ELDER && ROT.RNG.getUniform() < 0.3) { UI.log(target.name + " fights back!", "warn"); this.fight(target); }
      else { UI.log(target.name + " runs for the watch!", "warn"); this.report(target, rec, true); }
    }
  },

  npcAttack: function (v) {
    var p = Game.player;
    this.arm(v);
    var n = v.stats.attacks || 1;
    for (var i = 0; i < n && p.isAlive() && Game.running && !this._captured; i++) {
      Combat.attack(v, p, v.stats.attack, { disadvantage: !!p.dodging });
    }
    this._captured = false;
  },

  // ---- Death ----
  npcDied: function (v, from) {
    if (v.dead) { return; }
    v.dead = true; v.hidden = false; v.hostile = false; v.cs = null;
    var level = v.level, x = v._x, y = v._y, byYou = from === Game.player || (from && from.companion);
    UI.log(v.name + " dies.", "hit");
    // The body, with what they carried.
    var body = this.lootOf(v);
    var key = x + "," + y, pile = level.chests[key];
    if (pile && pile.glyph === "%") { body.slots.forEach(function (s) { if (s) { pile.add(s.id, s.qty, s); } }); }
    else if (!pile) { level.chests[key] = body; }
    // Family who'd fight for them (worked out before Social.die rewrites who's whose partner).
    var kin = level.social ? level.social.people.filter(function (q) { return q !== v && q.alive !== false && Crime.avenger(q, v); }) : [];
    // Off the map.
    if (v.opinions && level.social) { Social.die(v, byYou ? "at the hands of a stranger" : "in a fight"); }
    else {
      var i = level.beings.indexOf(v);
      if (i >= 0) { level.beings.splice(i, 1); }
      if (level.scheduler) { level.scheduler.remove(v); }
    }
    if (level.crowd) { var ci = level.crowd.indexOf(v); if (ci >= 0) { level.crowd.splice(ci, 1); } }
    if (level.watch) { var gi = level.watch.guards.indexOf(v); if (gi >= 0) { level.watch.guards.splice(gi, 1); } }
    if (level.castle) {
      if (level.castle.leader === v) { level.castle.leader = null; var fac = Economy.faction(level.poi.faction); if (fac) { fac.leaderSlain = Clock.day(); } }
      var si = (level.castle.guards || []).indexOf(v);
      if (si >= 0) { level.castle.guards.splice(si, 1); }
    }
    if (byYou && level.crime) { this.commit("murder", { victim: v, x: x, y: y, kin: kin }); }
  },
  lootOf: function (v) {
    var c = new Container("Body of " + v.name, 4, 2);
    c.glyph = "%"; c.owner = "body";
    var rank = this.rankOf(v), R = function (d) { return Dice.roll(d).total; };
    var gold = { child: 0, commoner: R("1d8"), guard: R("2d8"), sergeant: R("4d10"), ruler: R("10d20") }[rank] || 0;
    if (v.role === "shopkeeper") { gold += R("3d10"); }
    if (gold) { c.add("gold", gold); }
    if (rank === "guard" || rank === "sergeant") {
      c.add(rank === "sergeant" ? "longsword" : "spear", 1);
      if (ROT.RNG.getUniform() < 0.3) { c.add("chain_shirt", 1); }
      if (ROT.RNG.getUniform() < 0.2) { c.add("iron_shield", 1); }
    }
    if (rank === "ruler") { c.add("longsword", 1); if (Items.get("amulet")) { c.add("amulet", 1); } }
    if (ROT.RNG.getUniform() < 0.25) { c.add("bread", 1); }
    if (ROT.RNG.getUniform() < 0.04) { c.add("lockpick", 1); }
    // Keys: to their house, or (the jailer) to the cells.
    var level = v.level, home = v.home;
    if (rank !== "child" && home && home.hid) { c.add("house_key", 1, Homes.keyStack(home.hid, Homes.keyLabel(level, home))); }
    else if (v.key) { c.add("house_key", 1, Homes.keyStack(v.key, "Key to a house in " + (level.townName || "town"))); }
    if (v.rank === "jailer" && level.jailKey) { c.add("house_key", 1, Homes.keyStack(level.jailKey, "The jailer's keys")); }
    return c;
  },

  // ---- You go down ----
  // Player.die: beaten by the watch, you wake up in a cell instead. True if that's what happened.
  downed: function (from) {
    if (!from || !(from instanceof Villager) || !(Watch.isGuard(from) || from.role === "leader")) { return false; }
    var level = from.level;
    if (!level || !level.crime) { return false; }
    var p = Game.player;
    p.stats.hp = 1;
    this._captured = true;
    UI.log("The " + (from.stats && from.stats.attack ? from.stats.attack.name + " " : "") + "blow knocks you senseless. Everything goes dark.", "hurt");
    this.jail(level, { downed: true });
    return true;
  },

  // ---- Arrest ----
  confront: function (g) {
    if (Dialogue.isOpen() || UI.isBlocking() || this.prison) { return; }
    var level = g.level, f = this.factionOf(level), owed = this.owed(f), p = Game.player, self = this;
    p.stopTravel(); if (p.task) { p.stopTask(); }
    var canPay = this.PAY === "any" || (this.PAY === "below" && owed < this.KILL_LINE);
    var hours = this.sentence(owed);
    var inJail = !!level.jailOf;
    var text = inJail ? "“And where do you think you're going? Back in your cell.”" :
      "“In the name of the " + this.realm(f) + ", stop. You're wanted for crimes against the crown: " + owed + " gold of bounty. Come quietly, or " + (canPay ? "pay it here and now." : "you'll be carried.") + "”";
    var choices = [
      { label: inJail ? "Go back to the cell" : "Go quietly", note: owed >= this.KILL_LINE ? "the gallows at dawn" : "about " + hours + " hours in jail",
        act: function () { Dialogue.forced = false; Dialogue.close(); self.jail(level, {}); } },
      { label: "Pay the bounty (" + owed + " gold)", disabled: !canPay || inJail || p.inventory.count("gold") < owed,
        note: !canPay ? "they won't take money for this" : p.inventory.count("gold") < owed ? "you have " + p.inventory.count("gold") : "",
        act: function () { Dialogue.forced = false; Dialogue.close(); self.pay(level); } },
      { label: "Resist", note: g.name.split(" ")[0] + " strikes first",
        act: function () { Dialogue.forced = false; Dialogue.close(); self.resist(level, g); } }
    ];
    Dialogue.forced = true;
    Dialogue.who = g;
    Dialogue.show(g.name + " · " + (inJail ? "the jail" : "the watch of " + (level.townName || "town")), text, "Bounty in the " + this.realm(f) + ": " + owed + " gold.", choices);
  },
  sentence: function (owed) { return Math.max(this.MIN_HOURS, Math.ceil(owed / this.HOURS_PER)); },
  pay: function (level) {
    var f = this.factionOf(level), owed = this.owed(f);
    Game.player.inventory.remove("gold", owed);
    this.clear(f);
    UI.show("You pay " + owed + " gold. The watch lets you go, with a long look.");
    InventoryUI.refresh();
  },
  // A kingdom forgets you: its bounty gone, its guards stand down.
  clear: function (f) {
    var self = this;
    delete this.bounty[f];
    (Economy.towns || []).forEach(function (t) {
      if (t.faction !== f || !t.level || !t.level.crime) { return; }
      t.level.crime.known = false; t.level.crime.resisted = false; t.level.crime.unsolved = [];
      t.level.beings.forEach(function (b) { if (b instanceof Villager && b.cs && (b.cs.m === "pursue" || (b.cs.m === "fight" && Watch.isGuard(b)))) { self.calm(b); } });
    });
  },
  resist: function (level, g) {
    level.crime.resisted = true;
    this.add(this.factionOf(level), this.BOUNTY.resist, this.NAMES.resist);
    UI.log("You resist. " + g.name + " swings first!", "warn");
    var self = this;
    level.beings.forEach(function (b) { if (Watch.isGuard(b) && !b.dead && self.sees(b)) { self.fight(b); } });
    this.fight(g);
    this.npcAttack(g);
    Game.render();
  },
  talkToGuard: function (g) {
    var f = this.factionOf(g.level), owed = this.owed(f);
    if (owed > 0 && (g.level.crime.known || this.recognise(g, owed))) { this.confront(g); return; }
    var w = g.level.watch, lines = ["Move along.", "Keep your nose clean and we'll get on fine.", "Quiet day. Let's keep it that way.",
      "Report anything odd to the " + (w && w.postName ? w.postName.toLowerCase() : "guard post") + ".", "Eyes open, citizen."];
    if (g.rank === "jailer") { lines = ["Visiting hours are whenever I say they are.", "Nobody's got out of my cells. Nobody."]; }
    UI.show(g.name + ": “" + ROT.RNG.getItem(lines) + "”");
  },

  // ---- Jail ----
  // Into a cell: in this town's jail, under the castle, or (from a hamlet) the nearest town's.
  jail: function (level, o) {
    o = o || {};
    var p = Game.player, self = this, town = level.jailOf || level;
    if (!town.watch || !town.watch.jail) { town = this.jailTown(town) || town; }
    var J = Jail.get(town);
    if (!J) { UI.show("There's no jail here. The guard gives you a talking-to and lets you go."); this.clear(this.factionOf(level)); return; }
    var f = this.factionOf(town), owed = this.owed(f), hang = owed >= this.KILL_LINE;
    var again = this.prison && this.prison.jail === J;
    var hours = hang ? this.hoursToDawn() : this.sentence(owed);
    if (!again) {
      // Everything you have goes into the evidence chest; stolen goods are taken away for good.
      var ev = J.chests[J.evidenceAt], kept = 0, lost = 0, equip = {};
      ev.slots = new Array(ev.cols * ev.rows).fill(null);
      p.inventory.slots.forEach(function (s, i) {
        if (!s) { return; }
        if (s.stolen) { lost++; } else if (ev.add(s.id, s.qty, s) === 0) { kept++; }
        p.inventory.slots[i] = null;
      });
      Combat.SLOTS.forEach(function (sl) {
        var id = p.equipment[sl];
        if (!id) { return; }
        if (p.stolenGear && p.stolenGear[sl]) { lost++; } else { ev.add(id, 1); equip[sl] = id; kept++; }
        p.equipment[sl] = null;
      });
      p.stolenGear = {};
      var party = Companion.list.slice();
      party.forEach(function (c) { Companion._remove(c); });
      Companion.list = [];
      this.prison = { jail: J, town: town, f: f, until: Clock.minutes + hours * 60, hang: hang, party: party, equip: equip, lost: lost };
    } else {
      this.prison.until = Math.max(this.prison.until, Clock.minutes) + (hang ? 0 : 12 * 60);
      this.prison.hang = hang;
      if (hang) { this.prison.until = Clock.minutes + this.hoursToDawn() * 60; }
    }
    // The watch stands down: they've got you.
    [level, town].forEach(function (L) {
      if (!L.crime) { return; }
      L.crime.resisted = false;
      L.beings.forEach(function (b) { if (b instanceof Villager && b.cs) { self.calm(b); } });
    });
    J.beings.forEach(function (b) { if (b instanceof Villager && b.cs) { self.calm(b); } });
    // Lock the cell door behind you.
    Jail.lockUp(J);
    p.stopListening(); if (p.task) { p.stopTask(); }
    if (o.downed) { Game.passTime(60); }
    Game._switchTo(J, J.cell);
    UI.show((o.downed ? "You come to on the stone floor of a cell. " : "The guards march you down to the cells. ") +
      (hang ? "Over the murder line: they'll hang you at dawn, in " + this.hoursToDawn() + " hours. Unless you get out first." :
        "Your sentence: " + hours + " hours. Lie on the bunk (E) to sleep it off.") +
      (again ? "" : " Your things are in the evidence chest in the warden's room" + (this.prison.lost ? "; the stolen goods are gone for good" : "") + "."));
    InventoryUI.refresh();
  },
  hoursToDawn: function () { var h = Clock.hour(); return Math.max(4, Math.ceil(h < 6 ? 6 - h : 30 - h)); },
  // The nearest town of the same kingdom with a jail (a hamlet's guard takes you there).
  jailTown: function (level) {
    var f = this.factionOf(level), at = level.worldPos || (level.poi && level.poi.pos);
    var towns = (Economy.towns || []).filter(function (t) { return t.faction === f && !t.small; });
    if (!towns.length || !at) { return null; }
    towns.sort(function (a, b) { return Math.hypot(a.pos[0] - at[0], a.pos[1] - at[1]) - Math.hypot(b.pos[0] - at[0], b.pos[1] - at[1]); });
    return Game.townLevel(towns[0].pos);
  },
  inCell: function (J) { var p = Game.player; return !!J.cellRect && p.getX() >= J.cellRect[0] && p.getX() <= J.cellRect[2] && p.getY() >= J.cellRect[1] && p.getY() <= J.cellRect[3]; },

  // Your turn starts (Player.act): time served? True if that took you somewhere.
  onPlayerTurn: function () {
    var pr = this.prison;
    if (!pr || Game.level !== pr.jail || Clock.minutes < pr.until) { return false; }
    if (!this.inCell(pr.jail)) { return false; } // out of the cell: they'll come for you instead
    if (pr.hang) {
      this.prison = null;
      Game.gameOver("At dawn they lead you up to the gallows in " + (pr.town.townName || "town") + ".", "Hanged", "The " + this.realm(pr.f) + " doesn't forgive murder.");
      return true;
    }
    this.release();
    return true;
  },
  // Sentence served: your things back, your record clean in that kingdom, out into the street.
  release: function () {
    var pr = this.prison, p = Game.player, J = pr.jail, ev = J.chests[J.evidenceAt];
    this.prison = null;
    var back = 0;
    Combat.SLOTS.forEach(function (sl) {
      var id = pr.equip[sl];
      if (id && !p.equipment[sl] && ev.count(id) > 0) { ev.remove(id, 1); p.equipment[sl] = id; back++; }
    });
    ev.slots.forEach(function (s, i) { if (s && p.inventory.add(s.id, s.qty, s) === 0) { ev.slots[i] = null; back++; } });
    this.clear(pr.f);
    Companion.list = pr.party || [];
    p.stopListening();
    var town = pr.town, at = town.watch && town.watch.jail ? (Companion._spotNear(town, town.watch.jail) || town.watch.jail) : town.start;
    Watch.sync(town);
    Game._switchTo(town, at);
    UI.show("Your time is served. The jailer hands back your things" + (back ? "" : " (what's left of them)") + " and shows you up the stairs. Your record in the " + this.realm(pr.f) + " is clean.");
    InventoryUI.refresh();
  },
  // Leaving the jail by its stairs while you're still a prisoner: you've escaped.
  escaped: function () {
    var pr = this.prison;
    if (!pr) { return; }
    this.prison = null;
    Companion.list = pr.party || [];
    this.add(pr.f, this.BOUNTY.escape, this.NAMES.escape);
    if (pr.town.crime) { pr.town.crime.known = true; }
    UI.log("You're out! The watch will be looking for you" + (pr.hang ? ", and the hangman too." : "."), "warn");
  },
  // The bunk in your cell (E).
  bunk: function () {
    var pr = this.prison, p = Game.player, self = this;
    if (!pr || Game.level !== pr.jail) { UI.show("A hard prison bunk."); return; }
    var left = Math.max(0, Math.ceil((pr.until - Clock.minutes) / 60));
    var straw = !pr.searched;
    Dialogue.show("Your cell", pr.hang ? "The gallows are being built for you at dawn, " + left + " hours from now." : left + " hours of your sentence left.", null, [
      { label: pr.hang ? "Wait for dawn" : "Sleep until you're let out", note: left + " hours",
        act: function () { Dialogue.close(); self.serve(); } },
      { label: "Sleep 8 hours", disabled: left <= 0, act: function () { Dialogue.close(); p.sleep("cell"); } },
      { label: "Search the straw", disabled: !straw, note: straw ? "" : "nothing more in it",
        act: function () {
          pr.searched = true;
          var found = ROT.RNG.getUniform() < 0.25;
          if (found) { p.inventory.add("lockpick", 1); }
          Dialogue.close();
          UI.show(found ? "Under the straw, someone left a bent lockpick. It might just do." : "Straw, and things that live in straw.");
          InventoryUI.refresh();
        } },
      { label: "Never mind", act: function () { Dialogue.close(); } }
    ]);
  },
  serve: function () {
    var pr = this.prison, p = Game.player;
    if (!pr) { return; }
    p.stopTravel();
    while (this.prison && Clock.minutes < pr.until) { Game.passTime(Math.min(60, pr.until - Clock.minutes), true); if (!Game.running) { return; } }
    p.fatigue = 0; p.stats.hp = p.stats.maxHp;
    if (this.onPlayerTurn()) { return; }
    Game.render();
  },

  // ---- At the gate ----
  // You come to a town of a kingdom where you're wanted. True: you don't get in (a choice is shown).
  refuse: function (pos, byShip, where) {
    var poi = Game.poiAt(pos[0], pos[1]);
    if (!poi || poi.faction === undefined || byShip) { return false; }
    var f = poi.faction, owed = this.owed(f), self = this;
    if (!owed || this.prison) { return false; }
    var canPay = this.PAY === "any" || (this.PAY === "below" && owed < this.KILL_LINE);
    var gold = Game.player.inventory.count("gold");
    Dialogue.show("The " + (poi.capital ? "gate" : "watch") + " of " + poi.name, owed >= this.KILL_LINE ?
      "“That's the one! Murderer!” The guards draw their weapons and bar the way." :
      "“Hold it. We know your face: " + owed + " gold of bounty in the " + this.realm(f) + ". You're not coming in.”",
      "Bounty in the " + this.realm(f) + ": " + owed + " gold. Every town of the kingdom is closed to you.", [
        { label: "Give yourself up", note: owed >= this.KILL_LINE ? "the gallows at dawn" : "about " + this.sentence(owed) + " hours in jail",
          act: function () { Dialogue.close(); var L = Game.townLevel(pos); Game.player.stopListening(); self.jail(L, {}); } },
        { label: "Pay the bounty (" + owed + " gold)", disabled: !canPay || gold < owed, note: !canPay ? "they won't take money for this" : gold < owed ? "you have " + gold : "",
          act: function () { Dialogue.close(); Game.player.inventory.remove("gold", owed); self.clear(f); InventoryUI.refresh(); Game.player.stopListening(); Game.enterTown(pos, byShip, where); } },
        { label: "Turn back", act: function () { Dialogue.close(); self._resume(); } }
      ]);
    this._resume();
    return true;
  },
  // Give the turn back to the player (after something stopped them listening).
  _resume: function () {
    var p = Game.player;
    if (!p._myTurn) { p._myTurn = true; window.addEventListener("keydown", p); }
    Game.render();
  },

  // ---- Stolen goods (Container hooks) ----
  // A stack moved out of someone's container into your bag: it's stolen, and taking it is theft.
  took: function (src, stack) {
    if (!src.owner || !stack || stack.id === "ananas") { return; }
    stack.stolen = true;
    var level = Game.level;
    if (!level || !level.crime) { return; }
    var value = Math.ceil(Items.price(stack.id) * stack.qty);
    if (src.owner === "body") { value = Math.max(1, Math.ceil(value / 2)); }
    this.commit("theft", { value: value });
  },

  // ---- Status ----
  hudText: function () {
    var f = this.factionOf(Game.level);
    if (f === null && Game.level === Game.overworld && Game.overworld.owner) { f = Game.overworld.owner[Game.player.getX() + "," + Game.player.getY()]; }
    var owed = this.owed(f);
    return owed ? "Bounty " + owed + (owed >= this.KILL_LINE ? " (wanted dead)" : "") : null;
  },

  // ---- Moving NPCs about (bounded A*, so a target they can't reach doesn't search the whole map) ----
  stepTo: function (v, tx, ty, steps, keepOut) {
    var level = v.level, moved = false;
    for (var s = 0; s < steps; s++) {
      if (v._x === tx && v._y === ty) { break; }
      var cs = v.cs || v, path = cs.path;
      if (!path || !path.length || cs.pathTo !== tx + "," + ty || (path.length > 1 && !this._ok(level, path[0], v, keepOut))) {
        path = cs.path = this.path(level, v._x, v._y, tx, ty, v, keepOut);
        cs.pathTo = tx + "," + ty;
      }
      if (!path || !path.length) { return moved; }
      var n = path[0];
      if ((n[0] === tx && n[1] === ty && (Game.beingAt(tx, ty, level) || (Game.player.getX() === tx && Game.player.getY() === ty && Game.level === level)))) { return moved; }
      if (Game.beingAt(n[0], n[1], level) || (Game.player.getX() === n[0] && Game.player.getY() === n[1] && Game.level === level)) { cs.path = null; return moved; }
      path.shift();
      v._moveTo(n[0], n[1]);
      moved = true;
    }
    return moved;
  },
  _ok: function (level, c, v, keepOut) {
    var k = c[0] + "," + c[1], cell = level.cells[k];
    if (!cell || !cell.passable) { return false; }
    if (keepOut && Roofs.DOORS[cell.type] && !Roofs.isOpen(level, k) && !(v.home && v.home.doors && v.home.doors.some(function (d) { return d[0] === c[0] && d[1] === c[1]; }))) { return false; }
    return true;
  },
  path: function (level, sx, sy, tx, ty, v, keepOut) {
    var self = this, W = level.width, LIMIT = 6000;
    var open = [[Math.max(Math.abs(tx - sx), Math.abs(ty - sy)), 0, sx, sy]], from = {}, g = {};
    var sk = sx + "," + sy; g[sk] = 0; from[sk] = null;
    var push = function (n) { open.push(n); var i = open.length - 1; while (i > 0) { var pI = (i - 1) >> 1; if (open[pI][0] <= open[i][0]) { break; } var t = open[pI]; open[pI] = open[i]; open[i] = t; i = pI; } };
    var pop = function () { var top = open[0], last = open.pop(); if (open.length) { open[0] = last; var i = 0; for (;;) { var l = 2 * i + 1, r = l + 1, m = i; if (l < open.length && open[l][0] < open[m][0]) { m = l; } if (r < open.length && open[r][0] < open[m][0]) { m = r; } if (m === i) { break; } var t = open[m]; open[m] = open[i]; open[i] = t; i = m; } } return top; };
    var n = 0, best = null, bh = Infinity;
    while (open.length && n++ < LIMIT) {
      var cur = pop(), x = cur[2], y = cur[3], k = x + "," + y;
      var h = Math.max(Math.abs(tx - x), Math.abs(ty - y));
      if (h < bh) { bh = h; best = k; }
      if (h === 0) { break; }
      for (var d = 0; d < 8; d++) {
        var nx = x + ROT.DIRS[8][d][0], ny = y + ROT.DIRS[8][d][1], nk = nx + "," + ny;
        if (g[nk] !== undefined) { continue; }
        if (!(nx === tx && ny === ty) && !self._ok(level, [nx, ny], v, keepOut)) { continue; }
        g[nk] = g[k] + 1; from[nk] = k;
        push([g[nk] + Math.max(Math.abs(tx - nx), Math.abs(ty - ny)), g[nk], nx, ny]);
      }
    }
    if (!best || best === sk) { return null; }
    var out = [], c = best;
    while (c && c !== sk) { var q = c.split(","); out.unshift([+q[0], +q[1]]); c = from[c]; }
    return out;
  }
};

// Taking from someone else's container into your bag (src/game/Inventory.js).
Container.onTake = function (src, dst, stack) {
  if (Game.player && dst === Game.player.inventory) { Crime.took(src, stack); }
};
