// Travelling adventurers. A few of them wander the world, staying a few days in one town's tavern
// before setting off for another. They carry better gear than the shops (things found in dungeons)
// and sell it, and each one has a map of the dungeon nearest the town they're in: buying it puts
// the first 3 levels of that dungeon on your map. They sell one map per town; a new one is drawn
// when they arrive somewhere new.
//   Adventurers.list holds them all, wherever they are. One in a town you're in stands in the
//   tavern as a Villager (role "adventurer"); on the road they're nowhere you can see.
var Adventurers = {
  COUNT: 4,          // in the whole world
  MAP_PRICE: 40,     // gold
  MAP_LEVELS: 3,     // levels a map shows
  STAY: [2, 5],      // days in a town
  TRAVEL: 10,        // minutes per world-map square on the road
  GEAR: [4, 6],      // things for sale on arrival
  COLOR: "#ffa040",

  NAMES: ["Brisa", "Tomas", "Ilse", "Rodrigo", "Yara", "Mateo", "Odile", "Lucho", "Inés", "Bastian", "Sol", "Kestrel"],
  EPITHETS: ["the Bold", "Quickhand", "the Grey", "Two-Swords", "of the Long Road", "the Lucky", "Ironjaw", "the Wanderer"],
  CLASSES: [
    { cls: "sellsword", equipment: { weapon: "longsword", armor: "chainmail", shield: "iron_shield", cloak: null } },
    { cls: "ranger", equipment: { weapon: "longbow", armor: "studded_leather", shield: null, cloak: null } },
    { cls: "cleric", equipment: { weapon: "mace", armor: "scale_mail", shield: "wooden_shield", cloak: null } },
    { cls: "treasure hunter", equipment: { weapon: "rapier", armor: "leather_armor", shield: null, cloak: null } }
  ],

  list: [],
  _hour: null,

  // A new world: adventurers start in random towns, all with a map to sell.
  reset: function (overworld) {
    this.list = [];
    this._hour = Math.floor(Clock.minutes / 60);
    var names = this.NAMES.slice(), epithets = this.EPITHETS.slice();
    var take = function (a) { return a.splice(Math.floor(ROT.RNG.getUniform() * a.length), 1)[0]; };
    for (var i = 0; i < this.COUNT; i++) {
      var kind = this.CLASSES[i % this.CLASSES.length];
      var adv = {
        id: "adv" + i, name: take(names) + " " + take(epithets), cls: kind.cls,
        equipment: Object.assign({}, kind.equipment), gear: [],
        town: null, dest: null, leaveAt: 0, arriveAt: 0, mapOf: null, mapSold: false, being: null
      };
      this._restock(adv, true);
      // They start (and stay) on your continent.
      var home = overworld.pois[overworld.town.join()], mine = overworld.towns.filter(function (t) { return Overworld.sameLand(t, home); });
      this._arrive(adv, mine[Math.floor(ROT.RNG.getUniform() * mine.length)], true);
      this.list.push(adv);
    }
  },

  // Better-than-the-shops things: weapons, armour, potions and scrolls of uncommon rarity or more.
  _gearPool: function () {
    if (!this._pool) {
      this._pool = {};
      Items.list.forEach(function (it) {
        if (["Weapon", "Armour", "Potion", "Scroll"].indexOf(it.category) >= 0 && it.rarity !== "common") {
          this._pool[it.id] = Items.RARITY[it.rarity].weight;
        }
      }, this);
    }
    return this._pool;
  },

  _restock: function (adv, fresh) {
    var want = fresh ? ROT.RNG.getUniformInt(this.GEAR[0], this.GEAR[1]) : Math.min(this.GEAR[1], adv.gear.length + ROT.RNG.getUniformInt(1, 2));
    var pool = this._gearPool();
    while (adv.gear.length < want) {
      var id = ROT.RNG.getWeightedValue(pool);
      var have = adv.gear.find(function (g) { return g.id === id; });
      if (have && Items.get(id).maxStack > have.qty) { have.qty++; } else if (!have) { adv.gear.push({ id: id, qty: 1 }); }
    }
  },

  // The dungeon closest to a town (as the crow flies).
  nearestDungeon: function (town) {
    var best = null, bd = Infinity;
    var pois = Game.overworld.pois;
    for (var k in pois) {
      var d = pois[k];
      if (d.kind !== "dungeon" || !Overworld.sameLand(d, town)) { continue; }
      var dist = Math.max(Math.abs(d.pos[0] - town.pos[0]), Math.abs(d.pos[1] - town.pos[1]));
      if (dist < bd) { bd = dist; best = d; }
    }
    return best;
  },

  // Which way, and how far, from a town to a place: "12 leagues north-east".
  directions: function (from, to) {
    var dx = to.pos[0] - from.pos[0], dy = to.pos[1] - from.pos[1];
    var ns = dy < -Math.abs(dx) / 2 ? "north" : dy > Math.abs(dx) / 2 ? "south" : "";
    var ew = dx > Math.abs(dy) / 2 ? "east" : dx < -Math.abs(dy) / 2 ? "west" : "";
    var dist = Math.round(Math.max(Math.abs(dx), Math.abs(dy)) / (Overworld.SCALE || 1));
    return dist + " leagues " + (ns && ew ? ns + "-" + ew : ns || ew || "from here");
  },

  // Into a town: a new stay, a fresh map of the nearest dungeon, and a bit more gear.
  _arrive: function (adv, town, quiet) {
    adv.town = town;
    adv.dest = null;
    var days = ROT.RNG.getUniformInt(this.STAY[0], this.STAY[1]);
    adv.leaveAt = (Clock.day() - 1 + days) * 1440 + ROT.RNG.getUniformInt(7, 10) * 60; // a morning, a few days on
    adv.mapOf = this.nearestDungeon(town);
    adv.mapSold = false;
    if (!quiet) { this._restock(adv, false); }
    if (town.level) { this.sync(town.level, !quiet); }
  },

  // Off to another town, one of the four nearest.
  _depart: function (adv) {
    var from = adv.town;
    var others = Game.overworld.towns.filter(function (t) { return t !== from && Overworld.sameLand(t, from); });
    var dist = function (t) { return Math.max(Math.abs(t.pos[0] - from.pos[0]), Math.abs(t.pos[1] - from.pos[1])); };
    others.sort(function (a, b) { return dist(a) - dist(b); });
    var dest = others[Math.floor(ROT.RNG.getUniform() * Math.min(4, others.length))];
    adv.town = null;
    adv.dest = dest;
    adv.arriveAt = Clock.minutes + dist(dest) * this.TRAVEL;
    if (from.level) {
      if (adv.being && Game.level === from.level && Game.running) { UI.log(adv.name + " shoulders a pack and sets off for " + dest.name + "."); }
      this.sync(from.level);
    }
  },

  // Called whenever the clock moves: arrivals and departures, checked every game hour.
  advance: function () {
    var h = Math.floor(Clock.minutes / 60);
    if (this._hour === null) { this._hour = h; }
    if (h === this._hour) { return; }
    this._hour = h;
    this.list.forEach(function (adv) {
      if (adv.town && Clock.minutes >= adv.leaveAt) { this._depart(adv); }
      else if (!adv.town && adv.dest && Clock.minutes >= adv.arriveAt) { this._arrive(adv, adv.dest); }
    }, this);
  },

  here: function (town) {
    return this.list.filter(function (a) { return a.town === town; });
  },

  // Make the town's tavern match: adventurers staying here stand in it, the others are gone.
  sync: function (level, announce) {
    var tavern = level.buildings && level.buildings.find(function (b) { return b.kind === "tavern"; });
    if (!tavern) { return; }
    this.list.forEach(function (adv) {
      var b = adv.being;
      var present = b && b.level === level && level.beings.indexOf(b) >= 0;
      if (adv.town === level.poi && !present) {
        var spots = tavern.inside.filter(function (c) { var cell = level.cells[c[0] + "," + c[1]]; return cell && cell.passable && !Game.beingAt(c[0], c[1], level); });
        if (!spots.length) { return; }
        var c = spots[Math.floor(ROT.RNG.getUniform() * spots.length)];
        b = new Villager(c[0], c[1], { name: adv.name, role: "adventurer", work: tavern, home: tavern, level: level });
        b._color = this.COLOR;
        b.adventurer = adv;
        b.equipment = adv.equipment;
        b.stats = Combat.rollPlayer();
        b.stats.name = adv.name;
        adv.being = b;
        level.beings.push(b);
        if (level.scheduler) { level.scheduler.add(b, true); }
        if (announce && Game.level === level && Game.running) { UI.log(adv.name + ", a travelling " + adv.cls + ", walks into the tavern."); }
      } else if (adv.town !== level.poi && present) {
        level.beings.splice(level.beings.indexOf(b), 1);
        if (level.scheduler) { level.scheduler.remove(b); }
        adv.being = null;
      }
    }, this);
  },

  // Buy the map: the first MAP_LEVELS levels of the dungeon go on your map.
  buyMap: function (adv) {
    var d = adv.mapOf;
    if (!d) { return "I've no maps of anywhere near here."; }
    if (adv.mapSold) { return "I've sold you my last map. I'll draw another when I'm in the next town."; }
    if ((d.mapped || 0) >= this.MAP_LEVELS) { return "You've already got a map of " + d.name + "."; }
    var inv = Game.player.inventory;
    if (inv.count("gold") < this.MAP_PRICE) { return "It's " + this.MAP_PRICE + " gold, friend. You've got " + inv.count("gold") + "."; }
    inv.remove("gold", this.MAP_PRICE);
    adv.mapSold = true;
    Game.revealDungeon(d, this.MAP_LEVELS);
    InventoryUI.refresh();
    UI.show("You buy " + adv.name + "'s map of " + d.name + " for " + this.MAP_PRICE + " gold: its first " + this.MAP_LEVELS + " levels are on your map now.");
    return null;
  },

  // What they're wearing, as words.
  gearText: function (adv) {
    var e = adv.equipment, n = function (id) { return Items.get(id).name.toLowerCase(); };
    var wear = [e.armor, e.shield, e.cloak].filter(Boolean).map(n);
    return (wear.length ? "Wears " + wear.join(" and ") + "; " : "") + (e.weapon ? "carries a " + n(e.weapon) : "unarmed") + ".";
  }
};
