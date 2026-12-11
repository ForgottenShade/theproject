// Quests. Every shopkeeper, and one in five other grown-ups (16+), has a job for you now and then.
// Ask them ("Any work for me?") and accept or turn it down. J shows your quest journal.
//   fetch    pick up 1-3 things lying about their town (a lost ring, bundles of herbs...)
//   dungeon  find something lost in a nearby dungeon: it's in a pack on one of its levels (any of 1-5)
//   loot     a monster in a nearby dungeon stole something: it's in that monster's loot (it shows in
//            magenta); kill it and take it from the remains
//   rescue   a friend of theirs is held captive in a dungeon. The captive doesn't fight (and the
//            monsters leave them be) until you talk to them: they join you as a companion, for free.
//            Bring them back to whoever asked.
//   deliver  take a letter or a parcel to the keeper of the general store in another town; they pay.
// Things in dungeons are put there when you accept, or when the level is first made (Quests.pending).
// Done: hand it over for the gold, and the giver likes you more (+20). A new job comes 2 days later.
var Quests = {
  GIVER_CHANCE: 0.2,
  COOLDOWN: 2,        // days between jobs from the same person
  LIKE: 20,           // opinion gained when you finish one
  TYPES: { fetch: 3, dungeon: 2, loot: 2, rescue: 1, deliver: 2 },
  FETCH: [
    { id: "q_ring", count: 1, text: "I've lost my ring somewhere around town. Could you look for it?" },
    { id: "q_herbs", count: 3, text: "I need herbs for a poultice. There are three bundles drying round the town that I never fetched." },
    { id: "q_tools", count: 1, text: "Somebody walked off with my toolbox and left it lying about town, I'm sure of it." },
    { id: "q_doll", count: 1, text: "My little one dropped her doll somewhere in town and won't stop crying." }
  ],
  LOST: [
    { id: "q_heirloom", text: "My family's heirloom was lost in %D. It's on level %L, in an old pack." },
    { id: "q_relic", text: "Our shrine's relic was carried off into %D. Level %L, they say." },
    { id: "q_journal", text: "My brother's journal is somewhere on level %L of %D. He never came back for it." }
  ],
  STOLEN: [
    { id: "q_idol", text: "A %M stole our golden idol and went back to %D, level %L. Get it back from the brute." },
    { id: "q_purse", text: "A %M snatched my purse on the road. It lairs on level %L of %D." },
    { id: "q_amulet", text: "My amulet! A %M tore it off my neck. It's down on level %L of %D." }
  ],

  active: [],   // quests you've accepted (and not handed in)
  done: 0,
  _id: 0,

  reset: function () { this.active = []; this.done = 0; this._id = 0; },

  // Does p hand out jobs? Shopkeepers always; one in five other grown-ups (decided the first time you ask).
  isGiver: function (p) {
    if (!p.opinions || p.companion || p.captive || !p.alive) { return false; }
    if (p.role === "shopkeeper") { return true; }
    if (Social.age(p) < 16) { return false; }
    if (p._giver === undefined) { p._giver = ROT.RNG.getUniform() < this.GIVER_CHANCE; }
    return p._giver;
  },

  townOf: function (p) { var L = Social.home(p); return L && L.poi; },

  // The job p has for you right now: their current one, or a new offer (null if none today).
  // (`type` forces the kind of job: the selftest uses it.)
  offer: function (p, type) {
    if (!this.isGiver(p)) { return null; }
    if (p.quest && p.quest.state !== "done" && !(type && p.quest.state === "offered")) { return p.quest; }
    if (p.questAgain && Clock.day() < p.questAgain) { return null; }
    p.quest = this._make(p, type);
    return p.quest;
  },

  _make: function (p, force) {
    var town = this.townOf(p);
    var types = Object.assign({}, this.TYPES);
    var dungeons = this._dungeonsNear(town);
    if (!dungeons.length) { delete types.dungeon; delete types.loot; delete types.rescue; }
    var type = force || ROT.RNG.getWeightedValue(types);
    var q = { id: ++this._id, type: type, giver: p, town: town, state: "offered", count: 1 };
    var pick = function (a) { return a[Math.floor(ROT.RNG.getUniform() * a.length)]; };
    if (type === "fetch") {
      var f = pick(this.FETCH);
      q.item = f.id; q.count = f.count; q.text = f.text;
      q.reward = 10 + 8 * f.count;
    } else if (type === "dungeon" || type === "loot" || type === "rescue") {
      q.dungeon = pick(dungeons);
      q.depth = ROT.RNG.getUniformInt(1, GameMap.DEPTH);
      var where = function (t) { return t.replace("%D", q.dungeon.name).replace("%L", q.depth).replace("%M", q.monster || "monster"); };
      if (type === "dungeon") { var l = pick(this.LOST); q.item = l.id; q.text = where(l.text); q.reward = 20 + 10 * q.depth; }
      if (type === "loot") {
        q.monster = ROT.RNG.getWeightedValue(GameMap.MONSTER_WEIGHTS[q.depth - 1]);
        q.monsterName = Combat.MONSTERS[q.monster].name.toLowerCase();
        var s = pick(this.STOLEN); q.item = s.id; q.text = where(s.text).replace(q.monster, q.monsterName); q.reward = 25 + 10 * q.depth;
      }
      if (type === "rescue") {
        q.reward = 30 + 10 * q.depth;
        q.text = "My friend went down into " + q.dungeon.name + " and never came back. Level " + q.depth + ", I'd guess. Please, bring them home.";
      }
    } else {
      var towns = Game.overworld.towns.filter(function (t) { return t !== town && t.store !== false && Overworld.sameLand(t, town); }); // (somewhere with a store)
      var d = function (t) { return Math.max(Math.abs(t.pos[0] - town.pos[0]), Math.abs(t.pos[1] - town.pos[1])); };
      towns.sort(function (a, b) { return d(a) - d(b); });
      q.dest = pick(towns.slice(0, 4));
      q.item = ROT.RNG.getUniform() < 0.5 ? "q_letter" : "q_parcel";
      q.reward = 10 + Math.round(2 * d(q.dest) / (Overworld.SCALE || 1));
      q.text = "Could you take this " + Items.get(q.item).name.toLowerCase() + " to the general store in " + q.dest.name + "? They'll pay you when it arrives.";
    }
    return q;
  },

  // The two dungeons closest to a town.
  _dungeonsNear: function (town) {
    if (!town || !Game.overworld) { return []; }
    var all = Object.keys(Game.overworld.pois).map(function (k) { return Game.overworld.pois[k]; }).filter(function (d) { return d.kind === "dungeon" && Overworld.sameLand(d, town); });
    var d = function (t) { return Math.max(Math.abs(t.pos[0] - town.pos[0]), Math.abs(t.pos[1] - town.pos[1])); };
    return all.sort(function (a, b) { return d(a) - d(b); }).slice(0, 2);
  },

  // ---- Accepting ----

  accept: function (q) {
    var inv = Game.player.inventory;
    if (q.type === "deliver") {
      if (inv.add(q.item, 1) > 0) { UI.show("Your bag is full: make room for the " + Items.get(q.item).name.toLowerCase() + "."); return false; }
    }
    if (q.type === "fetch") { this._scatter(q); }
    if (q.type === "rescue") { q.captive = this._captive(q); }
    if (q.dungeon) { this.place(q.dungeon, q.depth, q); }
    q.state = "active";
    this.active.push(q);
    UI.show("Quest accepted: " + this.title(q) + ". Press J for your quest journal.");
    InventoryUI.refresh();
    return true;
  },

  // Fetch: the things lie in piles on open ground around the giver's town.
  _scatter: function (q) {
    var level = Social.home(q.giver);
    var spots = level.freeCellsAll.filter(function (k) { var c = level.cells[k]; return !c.indoor && !level.chests[k]; });
    for (var i = 0; i < q.count; i++) {
      var k = spots.splice(Math.floor(ROT.RNG.getUniform() * spots.length), 1)[0];
      var pile = new Container(Items.get(q.item).name, 4, 2);
      pile.glyph = Items.get(q.item).glyph;
      pile.questPile = true;
      pile.add(q.item, 1);
      level.chests[k] = pile;
      q.spots = (q.spots || []).concat([k]);
    }
  },

  // Rescue: someone from the giver's town, gone missing (a newcomer the town never saw arrive).
  _captive: function (q) {
    var level = Social.home(q.giver);
    var quiet = Social.quiet; Social.quiet = true;
    var v = Social.newcomer(level);
    Social.quiet = quiet;
    var i = level.beings.indexOf(v);
    if (i >= 0) { level.beings.splice(i, 1); }
    if (level.scheduler) { level.scheduler.remove(v); }
    v.captive = true;
    v.homeLevel = level;
    v.level = null;
    v._color = "#e8e8e8";
    v.opinions[q.giver.id] = 70; q.giver.opinions[v.id] = 70;
    q.text = q.text.replace("My friend", "My friend " + Social.fullName(v));
    return v;
  },

  // Put a quest's thing (or captive) on dungeon level `depth`; if that level isn't made yet, it waits
  // in poi.pending until it is (Game._dungeonLevel calls Quests.onLevel).
  place: function (poi, depth, q) {
    var level = poi.levels && poi.levels[depth - 1];
    if (!level) { poi.pending = (poi.pending || []).concat([q]); return; }
    this._put(level, q);
  },

  onLevel: function (poi, level) {
    var self = this;
    (poi.pending || []).filter(function (q) { return q.depth === level.depth; }).forEach(function (q) { self._put(level, q); });
    poi.pending = (poi.pending || []).filter(function (q) { return q.depth !== level.depth; });
  },

  _put: function (level, q) {
    if (q.state === "done") { return; }
    var free = level.freeCells.length ? level.freeCells : level.freeCellsAll.slice();
    if (q.type === "dungeon") {
      var k = GameMap._hiddenCell(level, free).join(",");
      var pack = new Container("Forgotten pack", 4, 2);
      pack.add(q.item, 1);
      if (ROT.RNG.getUniform() < 0.5) { Items.fillChest(pack, 1); }
      level.chests[k] = pack;
      q.where = k;
    } else if (q.type === "loot") {
      var m = level.beings.find(function (b) { return b.hostile && b.isAlive() && b.kind === q.monster && !b.carrying && !b.stats.boss; });
      if (!m) {
        var c = GameMap._hiddenCell(level, free);
        m = new Monster(c[0], c[1], q.monster, level);
        level.beings.push(m);
        if (level.scheduler) { level.scheduler.add(m, true); }
      }
      m.carrying = q.item;
      m.loot.add(q.item, 1);
      q.carrier = m;
    } else if (q.type === "rescue") {
      var v = q.captive, cc = GameMap._hiddenCell(level, free);
      v.level = level;
      v._moveTo(cc[0], cc[1]);
      v.goal = null; v.path = null;
      level.beings.push(v);
      if (level.scheduler) { level.scheduler.add(v, true); }
    }
  },

  // ---- Handing in ----

  ready: function (q) {
    if (q.state !== "active") { return false; }
    if (q.type === "rescue") { return !!(q.captive.companion && q.captive.alive !== false); }
    if (q.type === "deliver") { return false; } // handed in at the other end
    return Game.player.inventory.count(q.item) >= q.count;
  },

  // Hand it over to the giver.
  complete: function (q) {
    if (!this.ready(q)) { return false; }
    if (q.item && q.type !== "rescue") { Game.player.inventory.remove(q.item, q.count); }
    this._finish(q, q.giver);
    if (q.type === "rescue") { UI.log(q.captive.name + " is home, and stays with you if you like (T to talk to them).", "hit"); }
    return true;
  },

  // Deliveries: the general store's keeper in the right town takes it.
  deliveryFor: function (p) {
    if (p.role !== "shopkeeper" || p.shop !== "general") { return null; }
    var town = p.level && p.level.poi;
    return this.active.find(function (q) { return q.type === "deliver" && q.dest === town && Game.player.inventory.count(q.item) > 0; }) || null;
  },

  deliver: function (q, p) {
    Game.player.inventory.remove(q.item, 1);
    this._finish(q, p);
  },

  _finish: function (q, payer) {
    q.state = "done";
    this.active.splice(this.active.indexOf(q), 1);
    this.done++;
    Game.player.inventory.add("gold", q.reward);
    if (q.giver.opinions) { Social._bump(q.giver, Game.player, this.LIKE); Social._playerFlairs(q.giver, "positive"); }
    q.giver.questAgain = Clock.day() + this.COOLDOWN;
    UI.show("Quest done: " + this.title(q) + ". " + (payer === q.giver ? q.giver.first : payer.first) + " pays you " + q.reward + " gold.");
    InventoryUI.refresh();
  },

  // ---- Words ----

  title: function (q) {
    var it = q.item ? Items.get(q.item).name.toLowerCase() : "";
    return {
      fetch: "find " + (q.count > 1 ? q.count + " x " + it : "the " + it) + " around " + q.town.name,
      dungeon: "recover the " + it + " from " + (q.dungeon && q.dungeon.name) + ", level " + q.depth,
      loot: "take the " + it + " back from a " + q.monsterName + " in " + (q.dungeon && q.dungeon.name) + ", level " + q.depth,
      rescue: "rescue " + (q.captive ? q.captive.name : "their friend") + " from " + (q.dungeon && q.dungeon.name) + ", level " + q.depth,
      deliver: "deliver a " + it + " to the general store in " + (q.dest && q.dest.name)
    }[q.type];
  },

  status: function (q) {
    if (q.type === "deliver") { return "take it to " + q.dest.name; }
    if (q.type === "rescue") { return q.captive.companion ? "bring them back to " + q.giver.first + " in " + q.town.name : "still a captive"; }
    var have = Game.player.inventory.count(q.item);
    return have >= q.count ? "back to " + q.giver.first + " in " + q.town.name : "found " + have + " of " + q.count;
  }
};
