// Homes and businesses in the capitals.
//   - Every capital has a steward (in the Steward's Office by the square) who handles property in the
//     city and trade: talk to them to trade goods at the city's market price, to see the market report,
//     and to buy a home.
//   - Homes stand on walled plots in the residential streets (src/game/City.js reserves them): a house
//     in the middle (a bed to sleep in for free, a chest to keep things in) and an empty lot on each
//     side. Buying one takes HOME_PRICE gold and character references: at least REFERENCES friends
//     (or partners) anywhere in the world.
//   - On the lots you can have the steward's builders put up a trade office, and one of: stables, a
//     small armory (a smithy) or a craft shop.
//   - With a trade office you can petition the steward to form a business (a charter, CHARTER gold).
//     A business has positions like a caravan's (src/systems/Vehicles.js ROLES, the ones marked biz):
//     fill them with hands hired on any tavern's hiring board, or with your companions (they stay
//     and work there instead of following you; take them back whenever you like).
//   - Stables: your caravans stabled there cost nothing to keep; send one off with its crew (it needs a
//     leader or a merchant among its hands) to trade with another town on its own. It buys the good
//     that's cheapest here compared with there, sells it there by supply and demand, brings back a
//     load the other way, and pays the takings into the business. Thieves on the road if it's
//     unguarded, fodder and wages as usual.
//   - Armory: smiths make gear in house (not real items yet: passive income, they use metal from the
//     city's market); shop hands sell the gear you put in the sale chest in the smithy.
//   - Craft shop: the same for consumables (crafters use grain), with its own sale chest.
//   - Income goes into the business's coffers; wages and materials come out of them (and out of your
//     purse when they run dry). Take money out at the office desk, or from the business window (H).
// Tracking markers for your homes on the city map and the world map: src/ui/MapUI.js.
var Estate = {
  PLOTS: 3,          // plots for sale in every capital
  HOME_PRICE: 500,
  REFERENCES: 2,     // friends you need to buy a home
  CHARTER: 100,      // forming a business
  BUILD: {
    office:  { name: "Trade office", price: 250, does: "the business's books and coffers: lets you form a business" },
    stables: { name: "Stables",      price: 350, does: "keeps your caravans for nothing, and sends merchant caravans out to trade" },
    armory:  { name: "Armory",       price: 400, does: "a smithy: smiths make gear for sale, and shop hands sell the gear you leave in its chest" },
    craft:   { name: "Craft shop",   price: 300, does: "crafters make consumables for sale, and shop hands sell the ones you leave in its chest" }
  },
  ADDONS: ["stables", "armory", "craft"],
  SELLS: {
    armory: { Weapon: true, Armour: true, Ammo: true },
    craft:  { Potion: true, Scroll: true, Food: true, Drink: true, Supply: true, Ammo: true }
  },
  // Positions in a business (added to Vehicles.ROLES so the hiring board and skills work the same).
  ROLES: {
    manager:    { name: "Manager",     biz: true, max: 1, ability: "cha", wage: 4, needs: "office",  does: "runs it: a strong manager (7+) makes every worker a little better, and sells dearer (1% per skill)" },
    clerk:      { name: "Clerk",       biz: true, max: 1, ability: "int", wage: 2, needs: "office",  does: "keeps the books: trims wages and materials (1.5% per skill)" },
    stablehand: { name: "Stablehands", biz: true, max: 2, ability: "wis", wage: 1, needs: "stables", does: "look after the caravans at home: animals rested, carts mended overnight" },
    smith:      { name: "Smiths",      biz: true, max: 3, ability: "str", wage: 3, needs: "armory",  does: "make gear in house: about 8 + 2 per skill gold a day each, using a quarter ingot of metal" },
    crafter:    { name: "Crafters",    biz: true, max: 3, ability: "int", wage: 2, needs: "craft",   does: "make consumables in house: about 6 + 1.6 per skill gold a day each, using half a sack of grain" },
    shophand:   { name: "Shop hands",  biz: true, max: 2, ability: "cha", wage: 2, needs: "shop",    does: "sell what's in the sale chest: more sales a day, and better prices (3% per skill)" }
  },
  BIZ_ROLES: ["manager", "clerk", "stablehand", "smith", "crafter", "shophand"],
  TILES: {
    pfence:      { ch: "\u2591", fg: "#c89a60", bg: "#3a2c1a", passable: false, vary: 8 },
    pgate:       { ch: "'", fg: "#ffd080", bg: "#4a3418", passable: true, vary: 0 },
    lot:         { ch: "∷", fg: "#8a7454", bg: "#3e3222", passable: true, vary: 8, alt: "." },
    lotstake:    { ch: "¦", fg: "#d8b878", bg: "#3e3222", passable: false, vary: 0 },
    hbed:        { ch: "Θ", fg: "#ffe8a0", bg: "#3a3060", passable: true, vary: 0, indoor: true },
    stewarddesk: { ch: "=", fg: "#ffe080", bg: "#4a2c5a", passable: false, vary: 0, indoor: true, use: "steward" },
    ledgerdesk:  { ch: "=", fg: "#a0e8a0", bg: "#2a4a2a", passable: false, vary: 0, indoor: true, use: "office" },
    workbench:   { ch: "π", fg: "#e0c080", bg: "#3b2a18", passable: false, vary: 0, indoor: true }
  },
  register: function () {
    for (var k in this.TILES) { Tiles[k] = Object.assign(Tiles[k] || {}, this.TILES[k]); }
    for (var r in this.ROLES) { Vehicles.ROLES[r] = this.ROLES[r]; }
  },

  homes: [],      // { id, town, plot, chest, office, addon, bought }
  businesses: [], // { id, name, home, roles, crew, purse, log, made }
  staff: {},      // companions working at a business, by key
  _nextId: 1,
  _hour: null,

  reset: function () {
    this.homes = [];
    this.businesses = [];
    this.staff = {};
    this._nextId = 1;
    this._hour = Math.floor(Clock.minutes / 60);
  },

  gold: function () { return Vehicles.gold(); },
  pay: function (n) { return Vehicles.pay(n); },

  // ---- Homes ----

  // Your friends (and partners) anywhere: your character references.
  references: function () {
    var out = [];
    for (var id in Social.people) {
      var p = Social.people[id];
      if (p.alive && (Social.playerHas(p, "platonic") || Social.playerHas(p, "romantic"))) { out.push(p); }
    }
    return out;
  },
  ownStables: function (t) { var h = t && this.homeIn(t); return !!(h && h.addon === "stables"); },
  homeIn: function (t) { return this.homes.filter(function (h) { return h.town === t; })[0] || null; },
  homeOf: function (plot) { return this.homes.filter(function (h) { return h.plot === plot; })[0] || null; },
  freePlots: function (level) { var self = this; return (level.plots || []).filter(function (p) { return !self.homeOf(p); }); },
  levelOf: function (h) { return h.town.level; },

  // Why you can't buy (or null).
  canBuy: function (t) {
    if (!t || !t.capital) { return "Homes are only sold in the capitals."; }
    if (this.homeIn(t)) { return "You already have a home in " + t.name + "."; }
    var refs = this.references().length;
    if (refs < this.REFERENCES) { return "You need character references: at least " + this.REFERENCES + " friends who'll vouch for you (you have " + refs + ")."; }
    if (!this.freePlots(t.level).length) { return "There are no plots left for sale."; }
    if (this.gold() < this.HOME_PRICE) { return "A home costs " + this.HOME_PRICE + " gold (you have " + this.gold() + ")."; }
    return null;
  },
  buy: function (t, plot) {
    var err = this.canBuy(t);
    if (err) { return err; }
    plot = plot || this.freePlots(t.level)[0];
    if (this.homeOf(plot)) { return "That plot is taken."; }
    this.pay(this.HOME_PRICE);
    var L = t.level;
    var h = { id: "e" + this._nextId++, town: t, plot: plot, chest: new Container("Your chest", 8, 4), office: false, addon: null, bought: Clock.day(), business: null };
    L.chests[plot.chestAt.join(",")] = h.chest;
    h.chest.glyph = "■";
    plot.house.name = "Your house";
    plot.house.kind = "estate";
    this.homes.push(h);
    return null;
  },

  // ---- Building on the lots ----

  canBuild: function (h, kind) {
    if (!h) { return "You don't own a home here."; }
    if (kind === "office" && h.office) { return "You already have a trade office."; }
    if (kind !== "office" && !h.office) { return "The trade office goes up first."; }
    if (kind !== "office" && h.addon) { return "There's only room for one more building: you have the " + this.BUILD[h.addon].name.toLowerCase() + "."; }
    if (this.gold() < this.BUILD[kind].price) { return "The builders want " + this.BUILD[kind].price + " gold."; }
    return null;
  },
  build: function (h, kind) {
    var err = this.canBuild(h, kind);
    if (err) { return err; }
    this.pay(this.BUILD[kind].price);
    this.raise(h, kind);
    if (kind === "office") { h.office = true; } else { h.addon = kind; }
    return null;
  },
  // Put the building up on its lot (City.plotXY: u along the street, v back from it).
  raise: function (h, kind) {
    var p = h.plot, L = this.levelOf(h), cells = L.cells;
    var put = function (x, y, type) { cells[x + "," + y] = Tiles.make(type, x, y); };
    if (typeof Roofs !== "undefined") { Roofs.reset(L); Terrain.reset(L); }
    var s = p.slots[kind === "office" ? "office" : "addon"];
    var r = City.plotRect(p, s[0], s[1], s[2], s[3]);
    var b = City._building(cells, r[0], r[1], r[2], r[3], kind, kind === "office" ? "Trade office" : this.BUILD[kind].name, put);
    var mu = Math.floor((s[0] + s[2]) / 2), door = City.plotXY(p, mu, s[1]);
    b.doors = [door];
    put(door[0], door[1], "bdoor");
    b.district = "estate"; b.estate = h;
    var at = function (du, dv) { return City.plotXY(p, du, dv); }; // dv counted from the front wall
    var back = s[3] - 1, front = s[1] + 1, left = s[0] + 1, right = s[2] - 1;
    var furnish = function (q, type) { if (q[0] !== door[0] || Math.abs(q[1] - door[1]) > 1 || type === "floor") { put(q[0], q[1], type); } };
    if (kind === "office") {
      b.desk = at(mu, back - 1);
      furnish(b.desk, "ledgerdesk");
      furnish(at(left, back), "shelf"); furnish(at(right, back), "shelf");
    } else if (kind === "stables") {
      for (var u = left; u <= right; u += 2) { furnish(at(u, back), "stall"); }
      furnish(at(right, front + 1), "hay");
    } else if (kind === "armory") {
      furnish(at(left, back), "anvil"); furnish(at(left + 1, back), "furnace"); furnish(at(right - 1, back), "rack");
      b.chestAt = at(right, back);
    } else {
      furnish(at(left, back), "workbench"); furnish(at(left + 1, back), "workbench"); furnish(at(right - 1, back), "shelf");
      b.chestAt = at(right, back);
    }
    if (b.chestAt) {
      h.saleChest = new Container(kind === "armory" ? "Smithy sale chest" : "Craft shop sale chest", 8, 3);
      h.saleChest.glyph = "■";
      L.chests[b.chestAt.join(",")] = h.saleChest;
    }
    p.buildings[kind === "office" ? "office" : "addon"] = b;
    L.buildings.push(b);
    L.freeCellsAll = Object.keys(cells).filter(function (k) { return cells[k].passable; });
    return b;
  },

  // ---- Businesses ----

  canForm: function (h) {
    if (!h) { return "You don't own property here."; }
    if (!h.office) { return "A business needs a trade office on your plot first."; }
    if (h.business) { return "You already run " + h.business.name + "."; }
    if (this.gold() < this.CHARTER) { return "The charter costs " + this.CHARTER + " gold."; }
    return null;
  },
  form: function (h) {
    var err = this.canForm(h);
    if (err) { return err; }
    this.pay(this.CHARTER);
    var b = { id: "b" + this._nextId++, name: h.town.name + " Trading House", home: h, roles: {}, crew: [], purse: 0, log: [], made: { gear: 0, craft: 0, sales: 0, trade: 0 } };
    this.BIZ_ROLES.forEach(function (r) { b.roles[r] = []; });
    h.business = b;
    this.businesses.push(b);
    this.note(b, "The steward grants the charter: " + b.name + " is open for business.");
    return null;
  },
  note: function (b, text) {
    b.log.push({ day: Clock.day(), text: text });
    if (b.log.length > 40) { b.log.shift(); }
  },
  // Does the business have what a role needs?
  hasFor: function (b, role) {
    var h = b.home, need = this.ROLES[role].needs;
    if (need === "office") { return h.office; }
    if (need === "shop") { return h.addon === "armory" || h.addon === "craft"; }
    return h.addon === need;
  },
  roles: function (b) { var self = this; return this.BIZ_ROLES.filter(function (r) { return self.hasFor(b, r); }); },
  businessIn: function (t) { var h = this.homeIn(t); return h && h.business; },

  // People: hired hands (Vehicles.hands) and companions working here (this.staff).
  person: function (k) { return Vehicles.hands[k] || this.staff[k] || null; },
  name: function (k) { var p = this.person(k); return p ? p.name : "?"; },
  roleOf: function (b, k) { for (var r in b.roles) { if (b.roles[r].indexOf(k) >= 0) { return r; } } return null; },
  members: function (b, role) { var self = this; return (b.roles[role] || []).filter(function (k) { return !!self.person(k) && self.hasFor(b, role); }); },
  skill: function (k, role) {
    var p = this.person(k);
    if (!p) { return 0; }
    if (p.hand) { return p.role === role ? p.skill : Math.max(1, Math.round(p.skill / 3)); }
    var ab = p.stats && p.stats.abilities ? p.stats.abilities[this.ROLES[role].ability] : 10;
    return Vehicles.clamp(Math.round((ab - 4) / 1.4), 1, 10);
  },
  leadBonus: function (b) { var m = this.members(b, "manager")[0]; return m && this.skill(m, "manager") >= 7 ? 1 : 0; },
  eff: function (b, k, role) { return Math.min(10, this.skill(k, role) + (role === "manager" ? 0 : this.leadBonus(b))); },
  best: function (b, role) { var self = this; return this.members(b, role).reduce(function (n, k) { return Math.max(n, self.eff(b, k, role)); }, 0); },
  power: function (b, role) { var self = this; return this.members(b, role).reduce(function (n, k) { return n + self.eff(b, k, role); }, 0); },

  // Put k in a role (or out of every role with role = null). Companions who aren't yet working here
  // stay behind to work (you must be in the city).
  assign: function (b, k, role) {
    var self = this;
    if (role) {
      if (!this.hasFor(b, role)) { return "The business has no " + this.ROLES[role].needs + " for that."; }
      if (b.roles[role].indexOf(k) < 0 && b.roles[role].length >= this.ROLES[role].max) { return "No room for another " + this.ROLES[role].name.toLowerCase().replace(/s$/, "") + "."; }
      if (!this.person(k)) {
        var c = Companion.list.filter(function (x) { return Vehicles.key(x) === k; })[0];
        if (!c) { return "They're not here."; }
        var e = this.station(c, b);
        if (e) { return e; }
      }
    }
    for (var r in b.roles) { var i = b.roles[r].indexOf(k); if (i >= 0) { b.roles[r].splice(i, 1); } }
    if (role) { b.roles[role].push(k); }
    var p = this.staff[k];
    if (p) { this._placeAtWork(p, b); }
    return null;
  },
  // A companion stays to work for the business.
  station: function (c, b) {
    var t = b.home.town;
    if (!Game.level || Game.level.poi !== t) { return c.first + " would have to be in " + t.name + " with you to start work there."; }
    var k = Vehicles.key(c);
    // Out of any caravan or ship position (those count only while they travel with you).
    Vehicles.outfits.forEach(function (o) { for (var r in o.roles) { var i = o.roles[r].indexOf(k); if (i >= 0) { o.roles[r].splice(i, 1); } } });
    Companion.list.splice(Companion.list.indexOf(c), 1);
    if (InventoryUI.companion === c) { InventoryUI.companion = null; }
    c.companion = false;
    c.downed = false;
    c.stats.hp = Math.max(1, c.stats.hp);
    c.stationed = b.id;
    c._was = { home: c.home, work: c.work, role: c.role };
    c.home = b.home.plot.house;
    c.role = "helper";
    c._color = Villager.COLORS.helper;
    this.staff[k] = c;
    if (Game.level.beings.indexOf(c) < 0) { Game.level.beings.push(c); if (Game.level.scheduler) { Game.level.scheduler.add(c, true); } }
    c.level = Game.level;
    this.note(b, c.name + " stays on to work for " + b.name + ".");
    return null;
  },
  // Where a worker works: the building their role belongs to.
  _placeAtWork: function (p, b) {
    var r = this.roleOf(b, Vehicles.key(p)), h = b.home, B = h.plot.buildings;
    var need = r ? this.ROLES[r].needs : null;
    p.work = need === "office" ? B.office : need ? B.addon : h.plot.house;
    if (!p.work) { p.work = h.plot.house; }
    p.goal = null; p.path = null;
  },
  // A companion stops working here: they come with you (with = true) or go back to their own home.
  release: function (p, with_) {
    var k = Vehicles.key(p), b = this.businesses.filter(function (x) { return x.id === p.stationed; })[0];
    if (b) { this.assign(b, k, null); this.note(b, p.name + " leaves " + b.name + "."); }
    delete this.staff[k];
    p.stationed = null;
    if (p._was) { p.home = p._was.home; p.work = p._was.work; p.role = p._was.role; p._was = null; }
    p._color = Villager.COLORS[p.role] || Villager.COLORS.helper;
    if (!with_) {
      // Back to their own town.
      var L = p.level, i = L ? L.beings.indexOf(p) : -1;
      if (i >= 0) { L.beings.splice(i, 1); if (L.scheduler) { L.scheduler.remove(p); } }
      var town = p.homeLevel || L;
      p.level = town;
      var spot = p.home.inside[0];
      p._moveTo(spot[0], spot[1]);
      if (town.beings.indexOf(p) < 0) { town.beings.push(p); if (town.scheduler) { town.scheduler.add(p, true); } }
    }
  },

  // Hired hands for a business (from the hiring board).
  hire: function (b, h) {
    h.outfit = b.id;
    h.hired = Clock.day();
    Vehicles.hands[h.key] = h;
    b.crew.push(h.key);
    if (this.hasFor(b, h.role)) { this.assign(b, h.key, h.role); }
    this.note(b, "Hired " + h.name + " (" + this.ROLES[h.role].name.toLowerCase() + ", skill " + h.skill + ") for " + h.wage + " gold a day.");
  },
  dismiss: function (b, k) {
    this.assign(b, k, null);
    var i = b.crew.indexOf(k);
    if (i >= 0) { b.crew.splice(i, 1); }
    var h = Vehicles.hands[k];
    if (h) { h.outfit = null; delete Vehicles.hands[k]; this.note(b, h.name + " leaves your service."); }
    if (this.staff[k]) { this.release(this.staff[k], false); }
  },
  // Which business a new hand joins: the one in this city, or your first.
  businessFor: function (t) { return this.businessIn(t) || this.businesses[0] || null; },

  // ---- Money ----

  // Take n from the coffers, then from your purse. False if neither can.
  spend: function (b, n) {
    n = Math.ceil(n);
    if (n <= 0) { return true; }
    if (b.purse >= n) { b.purse -= n; return true; }
    var rest = n - Math.floor(b.purse);
    if (this.gold() < rest) { return false; }
    b.purse -= n - rest;
    this.pay(rest);
    return true;
  },
  withdraw: function (b, n) {
    n = Math.min(Math.floor(b.purse), n);
    if (n <= 0) { return 0; }
    var left = Game.player.inventory.add("gold", n);
    b.purse -= n - left;
    if (typeof InventoryUI !== "undefined") { InventoryUI.refresh(); }
    return n - left;
  },
  deposit: function (b, n) {
    n = Math.min(n, this.gold());
    if (n <= 0) { return 0; }
    this.pay(n);
    b.purse += n;
    return n;
  },
  costMult: function (b) { return 1 - Math.min(0.15, this.best(b, "clerk") * 0.015); },
  wages: function (b) {
    var self = this;
    return b.crew.reduce(function (n, k) { var h = Vehicles.hands[k]; return n + (h ? h.wage : 0); }, 0) * this.costMult(b);
  },

  // What the workshop makes in a day: { gross, use (good), qty, cost }.
  output: function (b) {
    var h = b.home, t = h.town, self = this, out = { gross: 0, good: null, qty: 0, cost: 0 };
    if (h.addon === "armory") {
      this.members(b, "smith").forEach(function (k) { out.gross += 8 + 2 * self.eff(b, k, "smith"); out.qty += 0.25; });
      out.good = "metal";
    } else if (h.addon === "craft") {
      this.members(b, "crafter").forEach(function (k) { out.gross += 6 + 1.6 * self.eff(b, k, "crafter"); out.qty += 0.5; });
      out.good = "grain";
    }
    if (out.good && t.stock) { out.cost = out.qty * Economy.rawPrice(t, out.good) * this.costMult(b); }
    out.gross *= 1 + this.best(b, "manager") * 0.01;
    return out;
  },
  // How many sales a day the shop hands manage, and the share of the price they get.
  salesPerDay: function (b) {
    var hands = this.members(b, "shophand").length + (this.members(b, "manager").length ? 1 : 0);
    if (!hands) { return 0; }
    return 1 + Math.floor(this.power(b, "shophand") / 4);
  },
  saleShare: function (b) { return Math.min(0.95, 0.55 + 0.03 * this.best(b, "shophand") + 0.01 * this.best(b, "manager")); },
  saleValue: function (b, stack) { return Math.max(1, Math.floor(Items.price(stack.id) * stack.qty * this.saleShare(b))); },
  sellable: function (h, id) { var S = this.SELLS[h.addon]; return !!(S && S[Items.get(id).category]); },

  // ---- Time ----

  advance: function () {
    if (!Game.overworld) { return; }
    var hour = Math.floor(Clock.minutes / 60);
    if (this._hour === null) { this._hour = hour; }
    while (this._hour < hour) {
      this._hour++;
      this._hourly();
      if (this._hour % 24 === 0) { this.midnight(); }
    }
  },
  _hourly: function () {
    var self = this;
    Vehicles.outfits.forEach(function (o) { if (o.state === "trading") { self._travel(o, 60); } });
  },

  // Every midnight, for each business: the workshop's day, the shop's sales, wages.
  midnight: function () {
    var self = this;
    this.businesses.forEach(function (b) {
      var h = b.home, t = h.town, lines = [];
      // The workshop: buys its metal or grain from the city's market, makes things worth `gross`.
      var o = self.output(b);
      if (o.gross > 0) {
        var have = t.stock ? t.stock[o.good] : 0, share = o.qty > 0 ? Math.min(1, have / o.qty) : 1;
        if (share < 1) { lines.push("Not enough " + Economy.GOOD_NAMES[o.good] + " in the market: the workshop did " + Math.round(share * 100) + "% of a day's work."); }
        var cost = o.cost * share, gross = o.gross * share;
        if (t.stock) { t.stock[o.good] -= o.qty * share; t.income += cost * 0.1; }
        b.purse += gross - cost;
        b.made[h.addon === "armory" ? "gear" : "craft"] += gross - cost;
        if (gross > 0) { lines.push((h.addon === "armory" ? "The smithy" : "The craft shop") + " made " + Math.round(gross) + " gold of goods (materials " + Math.round(cost) + ")."); }
      }
      // The shop: sells stacks from the sale chest.
      var n = h.saleChest ? self.salesPerDay(b) : 0, sold = [], took = 0;
      for (var i = 0; h.saleChest && i < h.saleChest.slots.length && n > 0; i++) {
        var s = h.saleChest.slots[i];
        if (!s || !self.sellable(h, s.id)) { continue; }
        if (ROT.RNG.getUniform() > 0.75 + 0.02 * self.best(b, "shophand")) { n--; continue; } // no buyer for it today
        var v = self.saleValue(b, s);
        took += v; sold.push((s.qty > 1 ? s.qty + " " : "") + Items.get(s.id).name.toLowerCase());
        h.saleChest.slots[i] = null;
        n--;
      }
      if (sold.length) { b.purse += took; b.made.sales += took; lines.push("Sold " + sold.join(", ") + " for " + took + " gold."); }
      // Stablehands: the caravans at home rest and get mended.
      var care = self.power(b, "stablehand");
      if (care) {
        Vehicles.outfits.forEach(function (c) {
          if (c.kind !== "land" || c.state !== "stabled" || c.town !== t) { return; }
          c.animals.forEach(function (a) { a.cond = 100; });
          c.wagons.forEach(function (w) { w.cond = Math.min(100, w.cond + 2 * care); });
        });
      }
      // Wages: out of the coffers (then your purse). Unpaid hands may quit.
      var due = Math.ceil(self.wages(b));
      if (due) {
        if (self.spend(b, due)) { lines.push("Paid " + due + " gold in wages."); b.crew.forEach(function (k) { if (Vehicles.hands[k]) { Vehicles.hands[k].unpaid = 0; } }); }
        else {
          lines.push("Couldn't pay the wages.");
          b.crew.slice().forEach(function (k) {
            var hd = Vehicles.hands[k];
            if (!hd) { return; }
            hd.unpaid = (hd.unpaid || 0) + 1;
            if (ROT.RNG.getUniform() < 0.5) { self.dismiss(b, k); lines.push(hd.name + " quits, unpaid."); }
          });
        }
      }
      if (lines.length) { self.note(b, "Day " + (Clock.day() - 1) + ": " + lines.join(" ")); }
    });
  },

  // ---- Merchant caravans (from your stables) ----

  // Your caravans at home in this business's stables.
  caravansAt: function (b) {
    var t = b.home.town;
    return Vehicles.outfits.filter(function (o) { return o.kind === "land" && (o.town === t && (o.state === "stabled" || o.state === "trading")); });
  },
  // Can caravan o be sent off on its own?
  canSend: function (b, o) {
    if (b.home.addon !== "stables") { return "You need stables on your plot to send out caravans."; }
    if (o.kind !== "land" || o.state !== "stabled" || o.town !== b.home.town) { return "It has to be in your stables in " + b.home.town.name + "."; }
    if (!Vehicles.members(o, "leader").concat(Vehicles.members(o, "merchant")).some(function (k) { return !!Vehicles.hands[k]; })) {
      return "It needs a hired leader or merchant to run it without you (hire one on the hiring board).";
    }
    if (!o.animals.some(function (a) { return Vehicles.grown(a); })) { return "It has no animals to carry anything."; }
    if (Vehicles.capacity(o) < 1) { return "It can't carry anything: give its animals packs or a cart."; }
    return null;
  },
  // Trading edge of a caravan's own merchant (hands only: you aren't there).
  edge: function (o) { return Math.min(0.1, Vehicles.best(o, "merchant") * 0.01); },
  // The best good to carry from town a to town b: { good, ratio } (or null when nothing pays).
  bestGood: function (a, b) {
    var best = null;
    Economy.GOODS.forEach(function (g) {
      if (a.stock[g] < 3) { return; }
      var ratio = Economy.sellPrice(b, g) / Economy.buyPrice(a, g);
      if (!best || ratio > best.ratio) { best = { good: g, ratio: ratio }; }
    });
    return best && best.ratio > 1.05 ? best : null;
  },
  // Days for the round trip (about), from the pace on the road.
  tripDays: function (o, from, to) {
    var r = Economy.route(from, to);
    if (!r) { return Infinity; }
    var st = o.state; o.state = "trading";
    var f = Vehicles.landFactor(o, "road");
    o.state = st;
    return 2 * r.length * Game.overworld.roadMinutes * f / (60 * 24);
  },
  // Send caravan o to town `to`: it buys a load here (with the business's money), and goes.
  send: function (b, o, to) {
    var err = this.canSend(b, o);
    if (err) { return err; }
    var from = b.home.town;
    if (to === from) { return "It's already here."; }
    var r = Economy.route(from, to);
    if (!r || r.length < 2) { return "There's no way there by land."; }
    o.trip = { from: from, to: to, path: r, i: 0, leg: "out", spent: 0, earned: 0, budget: 0, sold: [], bought: [], left: Clock.day() };
    var bought = this._buyLoad(b, o, from, to);
    o.trip.bought.push(bought);
    o.state = "trading";
    o._stayWas = o.stay; o.stay = true; o._auto = false;
    o.pos = from.pos.slice();
    this.note(b, o.name + " sets out for " + to.name + (bought ? " with " + bought : " empty") + ".");
    return null;
  },
  // Buy as much of the best good for `to` as the hold, the market and the coffers allow.
  _buyLoad: function (b, o, at, to) {
    var best = this.bestGood(at, to);
    if (!best) { return ""; }
    var g = best.good, n = 0, paid = 0, e = this.edge(o);
    // What one more unit would fetch there, once the units already bought have been sold there
    // (prices fall as the stores fill up: Economy.rawPrice).
    var there = function (k) { return Economy.BASE[g] * Math.max(0.25, Math.min(4, Economy.target(to, g) / Math.max(0.5, to.stock[g] + k))) * 0.8 * (1 + e); };
    for (var i = 0; i < 400; i++) {
      var price = Math.max(1, Math.round(Economy.buyPrice(at, g) * (1 - e)));
      if (at.stock[g] < 1 || there(n) < price * 1.1) { break; }
      if (b.purse < price) { break; }
      if (o.hold.add(g, 1) > 0) { break; }
      if (Vehicles.holdOver(o)) { o.hold.remove(g, 1); break; }
      b.purse -= price; at.stock[g] -= 1; at.income += price * 0.1;
      n++; paid += price;
    }
    if (o.trip) { o.trip.spent += paid; }
    return n ? n + " " + Economy.GOOD_NAMES[g] + " (" + paid + " gold)" : "";
  },
  // Sell every trade good in the hold at town t. Returns the gold.
  _sellLoad: function (b, o, t) {
    var e = this.edge(o), took = 0, self = this, what = [];
    Economy.GOODS.forEach(function (g) {
      var n = o.hold.count(g), got = 0;
      for (var i = 0; i < n; i++) {
        var price = Math.max(1, Math.floor(Economy.sellPrice(t, g) * (1 + e)));
        got += price; t.stock[g] = Math.min(Economy.MAX_STOCK + 100, t.stock[g] + 1); t.income += price * 0.1;
      }
      if (n) { o.hold.remove(g, n); what.push(n + " " + Economy.GOOD_NAMES[g]); }
      took += got;
    });
    b.purse += took;
    b.made.trade += took;
    if (o.trip) { o.trip.earned += took; }
    return what.length ? what.join(", ") + " for " + took + " gold" : "";
  },
  // An hour on the road: step along the path at the caravan's pace.
  _travel: function (o, minutes) {
    var T = o.trip, ow = Game.overworld;
    if (!T) { o.state = "stabled"; return; }
    var b = this.businesses.filter(function (x) { return x.home.town === T.from; })[0];
    T.budget = (T.budget || 0) + minutes;
    while (T.i < T.path.length - 1) {
      var next = T.path[T.i + 1], c = ow.cells[next.join(",")];
      var base = c && c.road ? ow.roadMinutes : (c && (c.minutes || (Tiles[c.type] && Tiles[c.type].minutes))) || ow.minutesPerTurn;
      var cost = base * Vehicles.landFactor(o, Vehicles.groundOf(c));
      if (T.budget < cost) { break; }
      T.budget -= cost;
      T.i++;
      o.pos = next.slice();
      o.wagons.forEach(function (w) { w.cond = Math.max(0, w.cond - 0.03); });
    }
    if (T.i < T.path.length - 1) { return; }
    // Arrived.
    T.budget = 0;
    if (T.leg === "out") {
      var sold = b ? this._sellLoad(b, o, T.to) : "";
      var back = b ? this._buyLoad(b, o, T.to, T.from) : "";
      T.sold.push(sold); T.bought.push(back);
      if (b) { this.note(b, o.name + " reached " + T.to.name + (sold ? " and sold " + sold : "") + (back ? "; bought " + back + " for home" : "") + "."); }
      T.leg = "back"; T.i = 0; T.path = Economy.route(T.to, T.from) || T.path.slice().reverse();
    } else {
      var sold2 = b ? this._sellLoad(b, o, T.from) : "";
      var profit = T.earned - T.spent;
      if (b) { this.note(b, o.name + " is back from " + T.to.name + (sold2 ? ", sold " + sold2 : "") + ". The trip made " + (profit >= 0 ? "a profit of " + Math.round(profit) : "a loss of " + Math.round(-profit)) + " gold (before wages and feed)."); }
      o.lastTrip = { to: T.to.name, profit: profit, day: Clock.day() };
      o.trip = null;
      o.state = "stabled"; o.town = T.from; o.pos = T.from.pos.slice();
      o.stay = !!o._stayWas;
      if (T.auto) { this.send(b, o, T.to); if (o.trip) { o.trip.auto = true; } }
    }
  },

  // ---- Tiles you walk into, the bed ----

  useTile: function (kind) {
    var t = Game.level && Game.level.poi;
    if (kind === "steward") {
      var st = Game.level.shops && Game.level.shops.steward;
      if (st && st.keeper) { Dialogue.villager(st.keeper); }
      return;
    }
    if (kind === "office") {
      var b = this.businessIn(t), h = this.homeIn(t);
      if (b) { EstateUI.open(b); }
      else if (h) { UI.show("Your trade office. The steward will grant you a charter to form a business (" + this.CHARTER + " gold)."); }
    }
  },
  // Your bed at home (pressing E on it): sleep for nothing.
  bedHere: function (x, y) {
    var L = Game.level;
    if (!L || !L.plots) { return null; }
    var p = L.plots.filter(function (q) { return q.bed[0] === x && q.bed[1] === y; })[0];
    return p ? { plot: p, home: this.homeOf(p) } : null;
  },

  // ---- On the world map: merchant caravans on the road ----
  draw: function (level, draw) {
    if (level !== Game.overworld) { return; }
    Vehicles.outfits.forEach(function (o) {
      if (o.state !== "trading" || !o.pos) { return; }
      if (level.fog && !level.memory[o.pos.join(",")]) { return; }
      var c = level.cells[o.pos.join(",")];
      draw(o.pos[0], o.pos[1], "π", "#80ff90", c ? c.bg : null, false);
    });
  },

  // Dev mode: a home with an office and stables in the capital you're in (or the first), a business,
  // and gold in its coffers.
  devHome: function (addon) {
    var t = Game.level && Game.level.poi && Game.level.poi.capital ? Game.level.poi : Economy.factions[0].capital;
    if (!t.level) { return "Go into a capital first."; }
    var h = this.homeIn(t);
    if (!h) {
      var plot = this.freePlots(t.level)[0];
      if (!plot) { return "No plots left."; }
      h = { id: "e" + this._nextId++, town: t, plot: plot, chest: new Container("Your chest", 8, 4), office: false, addon: null, bought: Clock.day(), business: null };
      t.level.chests[plot.chestAt.join(",")] = h.chest; h.chest.glyph = "■";
      plot.house.name = "Your house";
      this.homes.push(h);
    }
    if (!h.office) { this.raise(h, "office"); h.office = true; }
    if (!h.addon) { this.raise(h, addon || "stables"); h.addon = addon || "stables"; }
    if (!h.business) { Game.player.inventory.add("gold", this.CHARTER); this.form(h); }
    h.business.purse += 1000;
    return null;
  }
};

Estate.register();
