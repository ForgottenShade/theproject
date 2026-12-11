// Vehicles: pack animals, horses, carts, wagons and carriages on land; boats and ships at sea.
// Everything you own that moves you or your goods is an "outfit":
//   - a land outfit, the caravan: animals (each one an individual with its own stats), the carts,
//     wagons and carriages they pull, a hold for cargo, and the hired hands who work it;
//   - a sea outfit: one ship (or boat) with its hold and its crew.
// You can own several of each. One caravan and one ship can be "with you" at a time: you travel with
// the caravan on land and aboard the ship at sea (a big enough ship carries the caravan too).
//
// Speed on the world map. Each step takes the land's minutes (plain 8, road 4...) times a factor:
//   on foot 1. Riding a horse about 0.5 (faster horses less). Carts, wagons and carriages are quick on
//   roads, slower off them, slow in rough land (hills, forest, swamp, snow), slowest fording a river,
//   and slower with a weak or slow team. The slowest member of the party sets the pace: anyone
//   without a seat or a horse walks, and so does everyone else. Guides find better paths off the road.
//   At sea a ship has its own minutes per square, changed by the wind (sailing ships; oars don't care),
//   by how well crewed it is, by its navigator, and by the state of its hull.
//
// Where ships go (their draft):
//   river    keelboats: rivers, lakes, and coastal waters within 2 squares of the shore (hugging the coast)
//   shallow  longships: rivers, lakes and coastal waters (not the deep ocean or trenches)
//   coastal  galleys and the corbita: lakes and coastal waters (no ocean crossings)
//   deep     sloops, cogs, junks, carracks, frigates: any sea or lake, but not up rivers
// Coastal waters, deep ocean and trenches: cell.sea (Overworld._seas).
//
// Costs, paid every midnight from your gold: feed (fodder from the hold, or grazing on grassland),
// stabling in a town (feed and care included: animals recover), upkeep of carts and ships, berths in a
// port, and wages for hired hands. A scribe trims all of it; a bosun trims ship upkeep; a cook trims crew
// wages. Unpaid hands may walk off; unpaid stables and yards hold your things until you pay.
//
// Parking: leave an outfit anywhere (V, or by going into a dungeon or a landmark: the caravan waits at
// the entrance; in a town it goes to the stables). Ships anchor off any coast (a small boat takes you
// ashore) or berth in a port. Each night an outfit left outside a town may be robbed: more likely on a
// road or by a dungeon, less in the wilds; guards (and marines) staying with it cut the risk to nothing.
// At sea, pirates sometimes attack ships far from land: a strong ship and marines drive them off.
var Vehicles = {
  // ---- Animals ----
  // Stats 1-20 like a 5e ability: spd (pace), str (pulling, carrying), end (endurance: rough land,
  // long days). Ranges by breed; foals take after their parents.
  BREEDS: {
    donkey:   { species: "donkey", name: "Donkey",        spd: [4, 7],   str: [8, 12],  end: [12, 17], where: "any" },
    cob:      { species: "horse",  name: "Cob",           spd: [7, 11],  str: [10, 14], end: [10, 14], where: "any" },
    draught:  { species: "horse",  name: "Draught horse", spd: [5, 9],   str: [14, 18], end: [12, 16], where: "any" },
    palfrey:  { species: "horse",  name: "Palfrey",       spd: [10, 14], str: [7, 11],  end: [11, 15], where: "town" },
    courser:  { species: "horse",  name: "Courser",       spd: [13, 17], str: [8, 12],  end: [9, 13],  where: "rich" },
    destrier: { species: "horse",  name: "Destrier",      spd: [10, 14], str: [14, 18], end: [12, 16], where: "capital" }
  },
  FEED: { horse: 1, donkey: 0.5 },    // bales of fodder a day
  STABLE_FEE: { horse: 2, donkey: 1 }, // gold a day in a town's stables, feed and care included
  GROWN: 20,                          // days old before a foal can work
  GESTATION: 11,                      // days from covering to foal
  BREED_FEE: 10,                      // the stable's fee for covering your mare with your own stallion
  HORSE_NAMES: ["Ash", "Bayard", "Biscuit", "Brisa", "Canela", "Cometa", "Dusty", "Ember", "Estrella", "Falcon", "Fig", "Gale",
    "Hazel", "Indigo", "Jasper", "Luna", "Maple", "Moro", "Nube", "Oats", "Paloma", "Pepper", "Quill", "Rayo", "Rocinante", "Rusty",
    "Sable", "Sombra", "Thistle", "Trueno", "Valiente", "Willow", "Zafiro", "Tormenta", "Pimienta", "Clover", "Marengo", "Sultan"],

  // ---- Land vehicles ----
  // team: animals to pull it [needed, most]; pull: strength needed for a good pace; cargo: hold slots;
  // seats: people it carries (the driver among them); road / open / rough: pace factor on that ground.
  LAND: {
    cart:     { name: "Cart",     team: [1, 1], pull: 10, cargo: 12, seats: 2, road: 0.75, open: 1.1, rough: 1.9, price: 40,  upkeep: 0.3 },
    wagon:    { name: "Wagon",    team: [2, 4], pull: 24, cargo: 32, seats: 4, road: 0.85, open: 1.25, rough: 2.3, price: 120, upkeep: 0.6 },
    carriage: { name: "Carriage", team: [2, 4], pull: 20, cargo: 6,  seats: 6, road: 0.55, open: 1.15, rough: 2.6, price: 350, upkeep: 1.5 }
  },
  SADDLEBAGS: 2,                 // hold slots a ridden horse adds
  PACK: { horse: 8, donkey: 6 }, // hold slots a pack animal adds (more for strong ones)
  ROUGH: { hill: 1, jhill: 1, shill: 1, fhill: 1, thill: 1, uhill: 1, dhill: 1, jungle: 1, swamp: 1, wetland: 1, taiga: 1,
    tundra: 1, glacier: 1, erg: 1, pass: 1, terraced: 1 },
  GRAZE: { plain: 1, farmland: 1, steppe: 1, savannah: 1, floodplain: 1, wetland: 1, hill: 1, fhill: 1, shill: 1, terraced: 1 },

  // ---- Ships ----
  // draft: where it can go (above). min: minutes per world-map square in fair conditions (walking
  // the plain is 8). sail / oars: how it moves (a longship has both). crew: sailors [needed, most];
  // rowers: [needed, most]; marines: most. cargo: hold slots. combat: fighting strength.
  // carries: how many carts / wagons / carriages (or 4 animals each) it can take aboard. berth: size
  // (a port charges 2 gold a day per size). upkeep: gold a day.
  SHIPS: {
    keelboat: { name: "Keelboat",      draft: "river",   min: 5,   sail: false, oars: true,  crew: [2, 4],   rowers: [0, 6],   marines: 2,  cargo: 16,  combat: 1,  carries: 1, berth: 1, price: 150,  upkeep: 1,
      desc: "A flat-bottomed river boat, poled and rowed. Goes up rivers and hugs the coast." },
    longship: { name: "Longship",      draft: "shallow", min: 3.2, sail: true,  oars: true,  crew: [4, 8],   rowers: [16, 32], marines: 10, cargo: 20,  combat: 6,  carries: 1, berth: 2, price: 600,  upkeep: 3,
      desc: "Sail and oars, shallow enough for rivers; keeps to coastal waters." },
    galley:   { name: "Galley",        draft: "coastal", min: 2.6, sail: false, oars: true,  crew: [6, 10],  rowers: [40, 60], marines: 20, cargo: 12,  combat: 9,  carries: 0, berth: 3, price: 1400, upkeep: 8,
      desc: "Fast under oars whatever the wind, and built to fight. Stays near the coast." },
    corbita:  { name: "Corbita",       draft: "coastal", min: 4.4, sail: true,  oars: false, crew: [6, 12],  rowers: [0, 0],   marines: 4,  cargo: 60,  combat: 2,  carries: 3, berth: 3, price: 900,  upkeep: 4,
      desc: "A broad, slow merchantman for coastal trade." },
    cog:      { name: "Cog",           draft: "deep",    min: 4.8, sail: true,  oars: false, crew: [8, 16],  rowers: [0, 0],   marines: 8,  cargo: 90,  combat: 4,  carries: 4, berth: 3, price: 1300, upkeep: 5,
      desc: "A deep, high-sided trader with a big hold. Crosses the ocean." },
    junk:     { name: "Junk",          draft: "deep",    min: 4.0, sail: true,  oars: false, crew: [10, 18], rowers: [0, 0],   marines: 8,  cargo: 100, combat: 4,  carries: 4, berth: 4, price: 1600, upkeep: 6, battened: true,
      desc: "Battened sails that point well into the wind, and a vast hold." },
    sloop:    { name: "Sloop",         draft: "deep",    min: 3.2, sail: true,  oars: false, crew: [4, 8],   rowers: [0, 0],   marines: 6,  cargo: 24,  combat: 4,  carries: 1, berth: 2, price: 900,  upkeep: 3,
      desc: "Small, quick and handy. Light cargo." },
    carrack:  { name: "Small carrack", draft: "deep",    min: 4.2, sail: true,  oars: false, crew: [14, 24], rowers: [0, 0],   marines: 16, cargo: 120, combat: 8,  carries: 6, berth: 4, price: 2600, upkeep: 9,
      desc: "An ocean-going carrier: big hold, high castles fore and aft." },
    frigate:  { name: "Small frigate", draft: "deep",    min: 3.0, sail: true,  oars: false, crew: [20, 30], rowers: [0, 0],   marines: 24, cargo: 50,  combat: 12, carries: 2, berth: 4, price: 3600, upkeep: 12,
      desc: "Fast and well armed: a warship." }
  },
  SHIP_NAMES: ["Gull", "Swift", "Marlin", "Dorada", "Esperanza", "Sea Wolf", "Albatross", "Tern", "Golden Hind", "Santa Lucia", "Brisa",
    "Corsair", "Petrel", "Manta", "Serpent", "Pelican", "Morning Star", "Raven", "Osprey", "Pinta", "Magdalena", "Heron", "Barracuda"],
  WIND: { tail: 0.8, quarter: 0.9, beam: 1, close: 1.25, head: 1.6 }, // a sailing ship's minutes, by the angle to the wind
  BATTENED_HEAD: 1.3, // a junk into the wind
  SEA_SIGHT: 6,       // extra squares you see from the masthead

  // ---- Positions ----
  // Who does what. max: how many (numbers: fixed; strings: from the outfit). ability: what a companion
  // (or you) is good at it with. wage: gold a day for a hand of average skill.
  ROLES: {
    leader:    { name: "Leader",          land: true, max: 1,         ability: "cha", wage: 3, does: "leads: a strong leader (7+) makes every hand a little better" },
    merchant:  { name: "Merchant",        land: true, max: 1,         ability: "cha", wage: 3, does: "haggles: buys trade goods cheaper and sells them dearer (1% per skill)" },
    driver:    { name: "Drivers",         land: true, max: "wheeled", ability: "dex", wage: 1, does: "drive the carts and wagons: each needs one, or its team is led on foot" },
    guide:     { name: "Guides / scouts", land: true, max: 2,         ability: "wis", wage: 2, does: "find the good paths off the road (faster) and see further" },
    guard:     { name: "Guards",          land: true, max: 8,         ability: "str", wage: 2, does: "keep thieves off the caravan, above all when it's left somewhere" },
    scribe:    { name: "Scribe",          land: true, max: 1,         ability: "int", wage: 2, does: "keeps the accounts: trims every daily cost (1.5% per skill)" },
    porter:    { name: "Porters / labourers", land: true, max: 8,     ability: "str", wage: 1, does: "carry: each adds 2-4 slots to the hold (strong ones more)" },
    captain:   { name: "Captain",         sea: true,  max: 1,         ability: "cha", wage: 5, does: "commands: a strong captain (7+) makes every hand a little better" },
    navigator: { name: "Navigator",       sea: true,  max: 1,         ability: "int", wage: 4, does: "plots the course: a little faster (1.2% per skill) and fewer pirates" },
    bosun:     { name: "Bosun",           sea: true,  max: 1,         ability: "con", wage: 3, does: "keeps the ship up: less wear, lower upkeep (2% per skill)" },
    cook:      { name: "Cook",            sea: true,  max: 1,         ability: "wis", wage: 2, does: "feeds the crew: without one a crew of 8+ wants 10% more pay" },
    sailor:    { name: "Sailors",         sea: true,  max: "crew",    ability: "dex", wage: 1, does: "work the ship: too few and it's slow, under half and it can't sail" },
    rower:     { name: "Rowers",          sea: true,  max: "rowers",  ability: "str", wage: 1, does: "row: oared ships need them (a galley can't move without)" },
    marine:    { name: "Marines",         sea: true,  max: "marines", ability: "str", wage: 2, does: "fight pirates and guard the ship at anchor" }
  },
  LAND_ROLES: ["leader", "merchant", "driver", "guide", "guard", "scribe", "porter"],
  SEA_ROLES: ["captain", "navigator", "bosun", "cook", "sailor", "rower", "marine"],
  TRAITS: ["steady", "keen-eyed", "cheerful", "taciturn", "hard-working", "careful", "a bit lazy", "quick to learn", "seasoned", "loud",
    "strong as an ox", "honest", "superstitious", "good with animals", "ex-soldier", "well travelled"],
  WAGE_LEVELS: [{ name: "Modest", mult: 0.8, mean: 3.5 }, { name: "Fair", mult: 1.2, mean: 5 }, { name: "Generous", mult: 1.8, mean: 6.8 }],
  RISK: { road: 0.1, lair: 0.15, wild: 0.05, sea: 0.06, river: 0.05 }, // chance a night of being robbed, unguarded
  GUARD_NEED: { land: 10, sea: 14 }, // guard skill (summed) that makes it safe
  PIRATES: 0.004, // chance an hour at sea far from land

  outfits: [],
  hands: {},     // hired hands by key (they belong to an outfit)
  notices: {},   // town name -> [{ role, level, day, applicants }]
  markets: {},   // town name -> { day, animals, vehicles, ships }
  wind: 0,       // the direction the wind blows towards (index into ROT.DIRS[8]): the wind where you are (Weather.syncWind)
  windKnots: 12, // and how hard it blows
  ledger: [],    // { day, text } the last few days' costs and events
  _nextId: 1,
  _hour: null,

  reset: function () {
    this.outfits = [];
    this.hands = {};
    this.notices = {};
    this.markets = {};
    this.ledger = [];
    this.wind = Math.floor(ROT.RNG.getUniform() * 8);
    this.windKnots = 12;
    this._nextId = 1;
    this._hour = Math.floor(Clock.minutes / 60);
  },

  rand: function (a, b) { return ROT.RNG.getUniformInt(a, b); },
  pick: function (a) { return a[Math.floor(ROT.RNG.getUniform() * a.length)]; },
  clamp: function (v, a, b) { return Math.max(a, Math.min(b, v)); },
  gold: function () { return Game.player ? Game.player.inventory.count("gold") : 0; },
  pay: function (n) {
    n = Math.ceil(n);
    if (n <= 0) { return true; }
    if (this.gold() < n) { return false; }
    Game.player.inventory.remove("gold", n);
    if (typeof InventoryUI !== "undefined") { InventoryUI.refresh(); }
    return true;
  },
  note: function (text) {
    this.ledger.push({ day: Clock.day(), text: text });
    if (this.ledger.length > 40) { this.ledger.shift(); }
  },

  // ---- Animals ----

  newAnimal: function (breed, opts) {
    opts = opts || {};
    var b = this.BREEDS[breed], self = this;
    var a = {
      id: "a" + this._nextId++, breed: breed, species: b.species,
      name: opts.name || this.pick(this.HORSE_NAMES),
      sex: opts.sex || (ROT.RNG.getUniform() < 0.5 ? "mare" : (b.species === "donkey" || ROT.RNG.getUniform() < 0.5 ? "stallion" : "gelding")),
      born: opts.born !== undefined ? opts.born : Clock.day() - this.rand(this.GROWN + 30, 400),
      cond: 100, pedigree: opts.pedigree || 0, job: "rest"
    };
    ["spd", "str", "end"].forEach(function (s) { a[s] = opts[s] !== undefined ? opts[s] : self.rand(b[s][0], b[s][1]); });
    return a;
  },
  ageDays: function (a) { return Clock.day() - a.born; },
  grown: function (a) { return this.ageDays(a) >= this.GROWN; },
  score: function (a) { return a.spd + a.str + a.end; },
  // 1-5 stars by stats.
  grade: function (a) { var s = this.score(a); return s < 33 ? 1 : s < 39 ? 2 : s < 45 ? 3 : s < 51 ? 4 : 5; },
  noble: function (a) { return a.species === "horse" && (this.grade(a) >= 5 || (a.pedigree >= 3 && this.grade(a) >= 4)); },
  value: function (a) {
    var v = 20 * Math.pow(1.13, this.score(a) - 30) * (1 + 0.15 * a.pedigree) * (a.species === "donkey" ? 0.45 : 1);
    if (!this.grown(a)) { v *= 0.5; }
    return Math.max(5, Math.round(v));
  },
  animalText: function (a) {
    var b = this.BREEDS[a.breed];
    var age = this.ageDays(a);
    return a.name + " (" + (this.noble(a) ? "noble " : "") + b.name.toLowerCase() + ", " + a.sex + ", " + (age < this.GROWN ? "foal, " + age + " days" : Math.floor(age / 30) + " months") +
      ") SPD " + a.spd + " STR " + a.str + " END " + a.end + " " + this.stars(this.grade(a));
  },
  stars: function (n) { return "★★★★★".slice(0, n) + "☆☆☆☆☆".slice(0, 5 - n); },

  // A foal from a mare and a stallion: each stat the parents' average, give or take (care in a stable
  // helps a little). Two parents of 4 stars or more pass on a line of breeding (pedigree) that adds to
  // the price; a long line makes a noble horse.
  foal: function (dam, sire, stabled) {
    var self = this, o = { born: Clock.day(), pedigree: this.grade(dam) >= 4 && this.grade(sire) >= 4 ? Math.max(dam.pedigree, sire.pedigree) + 1 : 0 };
    ["spd", "str", "end"].forEach(function (s) { o[s] = self.clamp(Math.round((dam[s] + sire[s]) / 2 + self.rand(-2, 3) + (stabled ? 0.5 : 0)), 3, 20); });
    o.name = this.pick(this.HORSE_NAMES);
    var f = this.newAnimal(dam.breed === sire.breed ? dam.breed : (this.score(dam) >= this.score(sire) ? dam.breed : sire.breed), o);
    f.dam = dam.name; f.sire = sire.name;
    return f;
  },

  // Cover a mare. sire: one of your stallions, or the stable's stud { stud: true, ... }.
  breed: function (outfit, mare, sire, fee) {
    if (mare.sex !== "mare" || !this.grown(mare)) { return "Only a grown mare can be bred."; }
    if (mare.foalDue) { return mare.name + " is already in foal."; }
    if (!sire || sire.sex !== "stallion" || !this.grown(sire) || sire.species !== mare.species) { return "That needs a grown stallion of her kind."; }
    if (!this.pay(fee)) { return "That costs " + fee + " gold."; }
    mare.foalDue = Clock.day() + this.GESTATION;
    mare.sireOf = { name: sire.name, spd: sire.spd, str: sire.str, end: sire.end, pedigree: sire.pedigree, breed: sire.breed, sex: "stallion", species: sire.species };
    this.note(mare.name + " covered by " + sire.name + " (" + fee + " gold). Foal due day " + mare.foalDue + ".");
    return null;
  },

  // ---- Outfits ----

  newCaravan: function (name) {
    var o = { id: "o" + this._nextId++, kind: "land", name: name || "Your caravan", animals: [], wagons: [], crew: [],
      roles: {}, hold: new Container("Caravan hold", 8, 1), state: "with", pos: null, town: null, owed: 0, log: [], stay: false };
    this.LAND_ROLES.forEach(function (r) { o.roles[r] = []; });
    o.roles.leader = ["you"];
    this.outfits.push(o);
    this.resizeHold(o);
    return o;
  },

  newShip: function (type, name) {
    var d = this.SHIPS[type];
    var o = { id: "o" + this._nextId++, kind: "sea", type: type, name: name || this.pick(this.SHIP_NAMES), cond: 100, crew: [], roles: {},
      hold: new Container(d.name + " hold", 10, Math.ceil(d.cargo / 10)), state: "berthed", pos: null, town: null, owed: 0, log: [], carrying: null };
    this.SEA_ROLES.forEach(function (r) { o.roles[r] = []; });
    o.roles.captain = ["you"];
    o.hold.name = "Hold of the " + o.name;
    this.outfits.push(o);
    this.resizeHold(o);
    return o;
  },

  newWagon: function (kind) { return { id: "w" + this._nextId++, kind: kind, cond: 100 }; },

  caravan: function () { return this.outfits.filter(function (o) { return o.kind === "land" && o.state === "with"; })[0] || null; },
  ship: function () { return this.outfits.filter(function (o) { return o.kind === "sea" && o.state === "with"; })[0] || null; },
  afloat: function () { return !!this.ship() && Game.level === Game.overworld; },
  // The outfit whose hold you can reach right now (with you, or in the town you're in).
  holdsHere: function () {
    var town = Game.level && Game.level.name === "town" ? Game.level.poi : null;
    return this.outfits.filter(function (o) { return o.state === "with" || o.state === "aboard" || (town && o.town === town && (o.state === "stabled" || o.state === "berthed")); });
  },

  // Hold slots: carts, wagons, pack animals, saddlebags, porters; ships: the ship's hold.
  capacity: function (o) {
    if (o.kind === "sea") { return this.SHIPS[o.type].cargo; }
    var self = this, n = 0;
    o.wagons.forEach(function (w) { n += self.LAND[w.kind].cargo; });
    o.animals.forEach(function (a) {
      if (!self.grown(a)) { return; }
      if (a.job === "pack") { n += self.PACK[a.species] + (a.str >= 15 ? 2 : a.str >= 12 ? 1 : 0); }
      if (a.job === "ride") { n += self.SADDLEBAGS; }
    });
    var lead = this.leaderBonus(o);
    this.members(o, "porter").forEach(function (m) { var s = self.skill(m, "porter") + lead; n += 2 + (s >= 8 ? 2 : s >= 4 ? 1 : 0); });
    return n;
  },

  // Keep the hold the right size. Things that no longer fit stay in the slots past the end until
  // there's room (the hold shows them; you can't put more in).
  resizeHold: function (o) {
    var cap = Math.max(1, this.capacity(o));
    var h = o.hold, used = h.slots.filter(Boolean);
    var cols = o.kind === "sea" ? 10 : 8;
    var size = Math.max(cap, used.length);
    var rows = Math.max(1, Math.ceil(size / cols));
    if (h.slots.length === rows * cols && h.cap === cap) { return; }
    var slots = new Array(rows * cols).fill(null);
    used.forEach(function (s, i) { slots[i] = s; });
    h.slots = slots; h.cols = cols; h.rows = rows; h.cap = cap;
  },

  // ---- People in the outfit ----
  // Members are "you", companions (by key) and hired hands (by key). Companions and you only count
  // while you're with the outfit.

  key: function (p) {
    if (p === "you" || p === Game.player) { return "you"; }
    if (p.hand) { return p.key; }
    if (!p._vkey) { p._vkey = "c" + (p.id || this._nextId++); }
    return p._vkey;
  },
  person: function (k) {
    if (k === "you") { return Game.player; }
    if (this.hands[k]) { return this.hands[k]; }
    return Companion.list.filter(function (c) { return Vehicles.key(c) === k; })[0] || null;
  },
  name: function (k) { var p = this.person(k); return k === "you" ? "You" : p ? (p.hand ? p.name : p.name) : "?"; },
  present: function (o, k) {
    if (k === "you" || k.charAt(0) === "c") { return o.state === "with" || (o.state === "aboard" && this.ship()) ? !!this.person(k) : false; }
    var h = this.hands[k];
    return !!h && h.outfit === o.id;
  },
  members: function (o, role) {
    var self = this;
    return (o.roles[role] || []).filter(function (k) { return self.present(o, k); });
  },
  // Everyone travelling in this outfit (for seats): you and your companions when it's with you, and its hands.
  party: function (o) {
    var out = [];
    if (o.state === "with") { out.push("you"); Companion.list.forEach(function (c) { out.push(Vehicles.key(c)); }); }
    o.crew.forEach(function (k) { out.push(k); });
    return out;
  },
  roleOf: function (o, k) {
    for (var r in o.roles) { if (o.roles[r].indexOf(k) >= 0) { return r; } }
    return null;
  },
  maxIn: function (o, role) {
    var m = this.ROLES[role].max;
    if (typeof m === "number") { return m; }
    if (m === "wheeled") { return o.wagons.length; }
    var d = this.SHIPS[o.type];
    return m === "crew" ? d.crew[1] : m === "rowers" ? d.rowers[1] : d.marines;
  },
  // Put member k in a role (out of any other role first). Returns an error or null.
  assign: function (o, k, role) {
    var self = this;
    for (var r in o.roles) { var i = o.roles[r].indexOf(k); if (i >= 0) { o.roles[r].splice(i, 1); } }
    if (!role) { this.resizeHold(o); return null; }
    if (!o.roles[role]) { return "There's no " + role + " here."; }
    if (o.roles[role].length >= this.maxIn(o, role)) { return "No room for another " + this.ROLES[role].name.toLowerCase().replace(/s$/, "") + "."; }
    o.roles[role].push(k);
    this.resizeHold(o);
    return null;
  },

  // Skill 1-10 at a role: a hand at their own trade has their skill, at another a third of it.
  // You and your companions: from the ability the role needs (10 -> 4, 14 -> 7, 18 -> 10).
  skill: function (k, role) {
    var p = this.person(k);
    if (!p) { return 0; }
    if (p.hand) { return p.role === role ? p.skill : Math.max(1, Math.round(p.skill / 3)); }
    var ab = p.stats && p.stats.abilities ? p.stats.abilities[this.ROLES[role].ability] : 10;
    return this.clamp(Math.round((ab - 4) / 1.4), 1, 10);
  },
  leaderBonus: function (o) {
    var lead = this.members(o, o.kind === "land" ? "leader" : "captain")[0];
    return lead && this.skill(lead, o.kind === "land" ? "leader" : "captain") >= 7 ? 1 : 0;
  },
  // Total skill of everyone in a role (with the leader's bonus).
  power: function (o, role) {
    var self = this, lead = this.leaderBonus(o);
    return this.members(o, role).reduce(function (n, k) { return n + Math.min(10, self.skill(k, role) + lead); }, 0);
  },
  best: function (o, role) {
    var self = this, lead = this.leaderBonus(o);
    return this.members(o, role).reduce(function (n, k) { return Math.max(n, Math.min(10, self.skill(k, role) + lead)); }, 0);
  },

  // ---- Hired hands ----

  wage: function (role, skill) { return Math.max(1, Math.round(this.ROLES[role].wage * (0.5 + 0.15 * skill))); },
  newHand: function (role, skill, town) {
    var sex = ROT.RNG.getUniform() < (role === "rower" || role === "marine" || role === "guard" ? 0.8 : 0.6) ? "m" : "f";
    var h = { hand: true, key: "h" + this._nextId++, role: role, skill: skill, sex: sex,
      name: this.pick(sex === "m" ? Social.MALE : Social.FEMALE) + " " + this.pick(Social.SURNAMES),
      age: this.rand(17, 52), trait: this.pick(this.TRAITS), wage: this.wage(role, skill), from: town || "", outfit: null, hired: null, unpaid: 0 };
    return h;
  },
  hire: function (o, h) {
    h.outfit = o.id;
    h.hired = Clock.day();
    this.hands[h.key] = h;
    o.crew.push(h.key);
    if (this.assign(o, h.key, h.role)) { /* no room in that role: they wait for one */ }
    this.resizeHold(o);
    this.note("Hired " + h.name + " (" + this.ROLES[h.role].name.toLowerCase() + ", skill " + h.skill + ") for " + h.wage + " gold a day.");
  },
  dismiss: function (o, k) {
    this.assign(o, k, null);
    var i = o.crew.indexOf(k);
    if (i >= 0) { o.crew.splice(i, 1); }
    var h = this.hands[k];
    if (h) { h.outfit = null; delete this.hands[k]; this.note(h.name + " leaves your service."); }
    this.resizeHold(o);
  },

  // A notice on the tavern board: the evening's applicants come from it.
  postNotice: function (town, role, level) {
    var list = this.notices[town.name] = (this.notices[town.name] || []).filter(function (n) { return n.day === Clock.day(); });
    if (list.some(function (n) { return n.role === role; })) { return "There's already a notice up for " + this.ROLES[role].name.toLowerCase() + " today."; }
    if (!this.pay(1)) { return "Posting a notice costs 1 gold."; }
    list.push({ role: role, level: level, day: Clock.day(), applicants: null });
    return null;
  },
  eveningNow: function () { return Clock.hour() >= 18 || Clock.hour() < 5; },
  // Today's applicants for a town's notices (made the first time you ask after 18:00).
  applicants: function (town) {
    var self = this, out = [];
    (this.notices[town.name] || []).forEach(function (n) {
      if (n.day !== Clock.day() && !(Clock.hour() < 5 && n.day === Clock.day() - 1)) { return; }
      if (!n.applicants) {
        var lv = self.WAGE_LEVELS[n.level], bulk = { guard: 1, porter: 1, sailor: 1, rower: 1, marine: 1 }[n.role];
        var count = bulk ? self.rand(3, 7) + (town.capital ? 3 : 0) : self.rand(2, 4);
        if ((self.ROLES[n.role].sea) && !town.port) { count = Math.max(1, Math.floor(count / 3)); } // few sailors inland
        n.applicants = [];
        for (var i = 0; i < count; i++) {
          var s = self.clamp(Math.round(lv.mean + (ROT.RNG.getNormal ? ROT.RNG.getNormal(0, 1.6) : (ROT.RNG.getUniform() - 0.5) * 4) + (town.capital ? 0.5 : 0)), 1, 10);
          var h = self.newHand(n.role, s, town.name);
          h.wage = Math.max(1, Math.round(self.wage(n.role, s) * lv.mult / 1.2));
          n.applicants.push(h);
        }
        n.applicants.sort(function (a, b) { return b.skill - a.skill; });
      }
      n.applicants.forEach(function (h) { if (!h.outfit) { out.push(h); } });
    });
    return out;
  },
  // Who the hand would join: your caravan / ship with you or in this town (land roles make a caravan
  // on foot if you have none).
  outfitFor: function (role, town) {
    if (this.ROLES[role].biz) { return typeof Estate !== "undefined" ? Estate.businessFor(town) : null; }
    var sea = this.ROLES[role].sea;
    var here = this.outfits.filter(function (o) { return (o.kind === "sea") === !!sea && (o.state === "with" || o.state === "aboard" || (town && o.town === town)); });
    if (here.length) { return here[0]; }
    if (!sea) { return this.newCaravan(); }
    return null;
  },

  // ---- Effects ----

  wheeled: function (o) { return o.kind === "land" ? o.wagons.length : 0; },
  seats: function (o) {
    var self = this, n = 0;
    o.wagons.forEach(function (w) { if (self.teamOf(o, w).length >= self.LAND[w.kind].team[0]) { n += self.LAND[w.kind].seats; } });
    o.animals.forEach(function (a) { if (a.job === "ride" && self.grown(a)) { n++; } });
    return n;
  },
  teamOf: function (o, w) { return o.animals.filter(function (a) { return a.job === "team:" + w.id; }); },
  tradeEdge: function () {
    var c = this.caravan() || this.holdsHere().filter(function (o) { return o.kind === "land"; })[0];
    if (!c) { return 0; }
    return Math.min(0.1, this.best(c, "merchant") * 0.01);
  },
  sightBonus: function () {
    if (this.afloat()) { return this.SEA_SIGHT; }
    var c = this.caravan();
    if (!c) { return 0; }
    var g = this.best(c, "guide");
    return g >= 8 ? 4 : g >= 5 ? 2 : 0;
  },
  costMult: function (o) { return 1 - Math.min(0.15, this.best(o, o.kind === "land" ? "scribe" : "scribe") * 0.015); },

  // A caravan's pace factor on a given ground ("road", "open", "rough", "ford"); 1 = walking.
  // The slowest member sets the pace.
  landFactor: function (o, ground) {
    var self = this, slow = 0, people = this.party(o).length, seats = this.seats(o);
    var drivers = this.members(o, "driver").length;
    var driverSkill = drivers ? this.power(o, "driver") / drivers : 5;
    // Anyone on foot: walking pace.
    if (people > seats) { slow = 1; }
    o.wagons.forEach(function (w, i) {
      var d = self.LAND[w.kind], team = self.teamOf(o, w);
      if (team.length < d.team[0] || i >= drivers) { slow = Math.max(slow, 1.5); return; } // not enough animals / no driver: led on foot
      var spd = team.reduce(function (n, a) { return n + self.effSpd(a); }, 0) / team.length;
      var pull = team.reduce(function (n, a) { return n + a.str * (a.cond < 40 ? 0.7 : 1); }, 0);
      var f = d[ground === "ford" ? "rough" : ground] * (ground === "ford" ? 1.4 : 1) * Math.sqrt(10 / spd) * Math.pow(Math.max(1, d.pull / pull), 0.7);
      f *= 1 - (driverSkill - 5) * 0.01;
      if (w.cond < 50) { f *= w.cond < 20 ? 1.5 : 1.15; }
      slow = Math.max(slow, f);
    });
    o.animals.forEach(function (a) {
      if (!self.grown(a)) { slow = Math.max(slow, 1); return; } // a foal trots along at a walk
      var ride = 8 / (self.effSpd(a) + 6) * (ground === "road" ? 1 : ground === "open" ? 1.1 : 1.25 - (a.end - 10) * 0.01) * (ground === "ford" ? 1.3 : 1);
      if (a.job === "ride") { slow = Math.max(slow, ride); }
      else if (a.job === "pack" || a.job === "rest") { slow = Math.max(slow, a.species === "donkey" ? 0.95 * (ground === "road" ? 1 : 1.05) : ride * 1.1); }
    });
    if (!slow) { slow = 1; }
    // Guides: up to 12% quicker off the road, half that on it.
    var g = Math.min(0.12, this.power(o, "guide") * 0.012);
    return slow * (1 - (ground === "road" ? g / 2 : g));
  },
  effSpd: function (a) { return a.spd * (a.cond < 40 ? 0.7 : 1); },
  groundOf: function (cell) {
    if (!cell) { return "open"; }
    if (cell.road) { return "road"; }
    if (cell.type === "wriver" || cell.type === "wstream") { return "ford"; }
    return this.ROUGH[cell.type] ? "rough" : "open";
  },

  // A ship's minutes per square, moving in direction dir (index into ROT.DIRS[8]).
  shipMinutes: function (o, dir) {
    var d = this.SHIPS[o.type], self = this;
    var crew = this.members(o, "sailor").length, rowers = this.members(o, "rower").length;
    var sailF = Infinity, oarF = Infinity;
    if (d.sail) {
      var diff = dir === undefined ? 2 : Math.min(Math.abs(dir - this.wind), 8 - Math.abs(dir - this.wind));
      sailF = [this.WIND.tail, this.WIND.quarter, this.WIND.beam, this.WIND.close, d.battened ? this.BATTENED_HEAD : this.WIND.head][diff];
      sailF = this.windEffect(sailF, this.windKnots);
    }
    if (d.oars) {
      var need = Math.max(1, d.rowers[0]);
      if (d.rowers[0] === 0) { oarF = 1.1; } // a keelboat: poled
      else if (rowers >= need / 2) { oarF = need / Math.max(rowers, 1) > 1 ? need / rowers : 1 - Math.min(0.1, (rowers - need) / need * 0.1); }
    }
    var f = Math.min(sailF, oarF);
    if (!isFinite(f)) { return Infinity; } // no wind in the sails of a galley without rowers
    // Crew: under strength is slower, under half can't sail at all. Skill helps a little.
    if (crew < Math.ceil(d.crew[0] / 2)) { return Infinity; }
    if (crew < d.crew[0]) { f *= d.crew[0] / crew; }
    var avg = crew ? this.power(o, "sailor") / crew : 5;
    f *= 1 - (avg - 5) * 0.01;
    f *= 1 - Math.min(0.12, this.best(o, "navigator") * 0.012);
    if (o.cond < 30) { f *= 1.3; }
    return Math.max(1, d.min * f);
  },
  // A strong wind makes the angle matter more (faster running before it, slower beating into it); a light
  // one less, and slower all round; in a flat calm sails barely move; in a gale they're reefed.
  windEffect: function (f, kn) {
    kn = kn === undefined ? 12 : kn;
    var e = Math.max(0.5, Math.min(1.5, kn / 14));
    f = Math.pow(f, e);
    if (kn < 6) { f *= 1 + (6 - kn) / 6 * 0.8; }
    if (kn > 34) { f *= 1 + Math.min(0.4, (kn - 34) / 40); }
    return f;
  },
  canSail: function (o) {
    var m = this.shipMinutes(o, (this.wind + 2) % 8);
    var mBest = Math.min(m, this.shipMinutes(o, this.wind));
    if (!isFinite(mBest)) {
      var d = this.SHIPS[o.type];
      if (this.members(o, "sailor").length < Math.ceil(d.crew[0] / 2)) { return "The " + d.name.toLowerCase() + " needs at least " + Math.ceil(d.crew[0] / 2) + " sailors to sail (" + d.crew[0] + " for full speed)."; }
      return "The " + d.name.toLowerCase() + " can't move without at least " + Math.ceil(d.rowers[0] / 2) + " rowers.";
    }
    return null;
  },

  // Minutes for one step on the world map: the land's (walking) minutes times the party's factor.
  stepMinutes: function (base, cell, dir) {
    var s = this.ship();
    if (s && typeof Weather !== "undefined") { Weather.syncWind(); }
    if (s) { return Math.max(1, Math.round(this.shipMinutes(s, dir))); }
    var c = this.caravan();
    if (!c) { return base; }
    return Math.max(1, Math.round(base * this.landFactor(c, this.groundOf(cell))));
  },

  // ---- Where ships can go ----

  // Squares from the nearest land, for every water square of the world map (made once).
  landDist: function (level) {
    if (level._landDist) { return level._landDist; }
    var W = level.width, H = level.height, N = W * H, KEYS = Overworld.keys(W, H), d = new Uint8Array(N).fill(255), q = new Int32Array(N), qt = 0;
    for (var i = 0; i < N; i++) {
      var c = level.cells[KEYS[i]];
      if (c && !this.isWater(c)) { d[i] = 0; q[qt++] = i; }
    }
    for (var qh = 0; qh < qt; qh++) {
      var j = q[qh], x = j % W, y = (j - x) / W;
      for (var k = 0; k < 8; k++) {
        var nx = x + ROT.DIRS[8][k][0], ny = y + ROT.DIRS[8][k][1];
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) { continue; }
        var n = ny * W + nx;
        if (d[n] === 255 && d[j] < 254) { d[n] = d[j] + 1; q[qt++] = n; }
      }
    }
    level._landDist = d;
    return d;
  },
  isWater: function (c) { return c.type === "water" || c.type === "lake"; },
  isDeep: function (c) { return c.type === "water" && (c.sea ? c.sea !== "coast" : false); },
  isRiver: function (c) { return c.type === "wriver" || (c.type === "wbridge" && c.bridgeOver === "wriver"); },
  // Can ship type `type` be at world cell (x, y)?
  navigable: function (type, x, y, level) {
    level = level || Game.overworld;
    var c = level.cells[x + "," + y];
    if (!c) { return false; }
    var draft = this.SHIPS[type].draft;
    if (this.isRiver(c)) { return draft === "river" || draft === "shallow"; }
    if (!this.isWater(c)) { return false; }
    if (draft === "deep" || c.type === "lake") { return true; }
    if (this.isDeep(c)) { return false; } // shallow drafts stay out of the deep ocean
    if (draft === "river") { return this.landDist(level)[y * level.width + x] <= 2; }
    return true;
  },
  // Can the player go into (x, y) right now (aboard a ship: water; otherwise the usual rule)?
  passable: function (cell, x, y) {
    if (!cell) { return false; }
    var s = Game.level === Game.overworld ? this.ship() : null;
    if (s) { return this.navigable(s.type, x, y); }
    return cell.passable;
  },

  // ---- Ports ----

  // Mark a port on the world map for every town on the sea, a lake or a river: poi.port =
  // { kind, harbour: [x, y] }, the water square ships put in at (marked on the map).
  markPorts: function (level) {
    var self = this;
    level.towns.forEach(function (t) {
      if (t.small) { t.port = null; return; } // (hamlets and crossroads inns have no harbour)
      var best = null, bd = Infinity, kind = null;
      var R = 3 * (Overworld.SCALE || 4);
      for (var dx = -R; dx <= R; dx++) {
        for (var dy = -R; dy <= R; dy++) {
          var x = t.pos[0] + dx, y = t.pos[1] + dy, c = level.cells[x + "," + y];
          if (!c) { continue; }
          var d = Math.max(Math.abs(dx), Math.abs(dy));
          var k = self.isWater(c) ? (c.type === "lake" ? "lake" : "sea") : (self.isRiver(c) && d <= 1 ? "river" : null);
          if (!k) { continue; }
          // The sea first (if the town has a shore), then a river right by the town.
          var score = d + (k === "river" ? 0.5 : 0) + (t.shore && k === "river" ? 100 : 0);
          if (score < bd) { bd = score; best = [x, y]; kind = k; }
        }
      }
      if (!best) { t.port = null; return; }
      if (kind !== "river" && !t.shore) { t.port = null; return; } // water nearby but the town isn't on its shore
      t.port = { kind: kind, harbour: best };
      var c = level.cells[best.join(",")];
      c.harbour = t;
      c.ch = "∪"; c.fg = "#ffd24a";
      if (level.memory) { level.memory[best.join(",")] = { ch: c.ch, fg: c.fg, bg: c.bg }; }
    });
    level._landDist = null;
  },
  ports: function () { return Game.overworld ? Game.overworld.towns.filter(function (t) { return t.port; }) : []; },
  harbourAt: function (x, y) { var c = Game.overworld && Game.overworld.cells[x + "," + y]; return c && c.harbour ? c.harbour : null; },

  // What a shipyard builds: by the water it's on, and the land round it (junks in hot lands, longships
  // in the cold north and south, cogs in between; galleys and the corbita on warm seas; carracks and
  // frigates where the money is).
  yardTypes: function (t) {
    if (!t.port) { return []; }
    if (t.port.kind === "river") { return ["keelboat", "longship"]; }
    if (t.port.kind === "lake") { return ["keelboat", "longship", "sloop"]; }
    var hot = { desert: 1, dhill: 1, savannah: 1, jungle: 1, jhill: 1, floodplain: 1, swamp: 1, island: 1, terraced: 1, shill: 1 };
    var cold = { taiga: 1, tundra: 1, thill: 1, uhill: 1, glacier: 1 };
    var out = ["keelboat", "sloop"];
    if (hot[t.biome]) { out.push("junk", "galley", "corbita"); }
    else if (cold[t.biome]) { out.push("longship", "cog"); }
    else { out.push("cog", "corbita", "galley", "longship"); }
    if (t.capital || t.pop > 900) { out.push("carrack", "frigate"); }
    return out;
  },

  // A town's stables and shipyard stock (refreshed every 7 days).
  market: function (t) {
    var m = this.markets[t.name];
    if (m && Clock.day() - m.day < 7) { return m; }
    var self = this, animals = [];
    var breeds = Object.keys(this.BREEDS).filter(function (b) {
      var w = self.BREEDS[b].where;
      return w === "any" || (w === "town" && t.pop > 500) || (w === "rich" && (t.pop > 800 || t.capital)) || (w === "capital" && t.capital);
    });
    var n = this.rand(4, 6) + (t.capital ? 2 : 0);
    for (var i = 0; i < n; i++) { animals.push(this.newAnimal(i < 2 ? (i ? "cob" : "donkey") : this.pick(breeds))); }
    var stud = this.newAnimal(t.capital ? this.pick(["courser", "destrier"]) : this.pick(["cob", "palfrey", "draught"]), { sex: "stallion" });
    if (t.capital) { ["spd", "str", "end"].forEach(function (s) { stud[s] = Math.min(20, stud[s] + 2); }); stud.pedigree = 2; }
    stud.stud = true;
    var vehicles = ["cart", "wagon"].concat(t.capital || t.pop > 800 ? ["carriage"] : []);
    m = this.markets[t.name] = { day: Clock.day(), animals: animals, vehicles: vehicles, stud: stud, ships: this.yardTypes(t) };
    return m;
  },
  studFee: function (stud) { return 10 + Math.round(this.value(stud) / 4); },
  shipPrice: function (type) { return this.SHIPS[type].price; },
  repairCost: function (o) {
    if (o.kind === "sea") { return Math.ceil((100 - o.cond) / 100 * this.SHIPS[o.type].price * 0.15); }
    var self = this;
    return o.wagons.reduce(function (n, w) { return n + Math.ceil((100 - w.cond) / 100 * self.LAND[w.kind].price * 0.3); }, 0);
  },

  // Buying: an animal or a vehicle joins the caravan you have here (or a new one, in this town).
  townCaravan: function (t) {
    var c = this.outfits.filter(function (o) { return o.kind === "land" && (o.state === "with" || (o.town === t && o.state === "stabled")); })[0];
    if (!c) { c = this.newCaravan(); c.state = "stabled"; c.town = t; c.pos = t.pos.slice(); c._auto = true; }
    return c;
  },
  buyAnimal: function (t, idx) {
    var m = this.market(t), a = m.animals[idx];
    if (!a) { return "That one's gone."; }
    var price = this.value(a);
    if (!this.pay(price)) { return a.name + " costs " + price + " gold."; }
    m.animals.splice(idx, 1);
    var c = this.townCaravan(t);
    c.animals.push(a);
    this.autoJobs(c);
    this.note("Bought " + a.name + " (" + this.BREEDS[a.breed].name.toLowerCase() + ") for " + price + " gold.");
    return null;
  },
  sellAnimal: function (o, a) {
    var price = Math.floor(this.value(a) * 0.6);
    o.animals.splice(o.animals.indexOf(a), 1);
    Game.player.inventory.add("gold", price);
    this.autoJobs(o);
    this.note("Sold " + a.name + " for " + price + " gold.");
    return price;
  },
  buyVehicle: function (t, kind) {
    var price = this.LAND[kind].price;
    if (!this.pay(price)) { return "A " + this.LAND[kind].name.toLowerCase() + " costs " + price + " gold."; }
    var c = this.townCaravan(t);
    c.wagons.push(this.newWagon(kind));
    this.autoJobs(c);
    this.note("Bought a " + this.LAND[kind].name.toLowerCase() + " for " + price + " gold.");
    return null;
  },
  buyShip: function (t, type) {
    var price = this.SHIPS[type].price;
    if (!this.pay(price)) { return "A " + this.SHIPS[type].name.toLowerCase() + " costs " + price + " gold."; }
    var s = this.newShip(type);
    s.state = "berthed"; s.town = t; s.pos = t.port.harbour.slice();
    this.note("Bought the " + s.name + ", a " + this.SHIPS[type].name.toLowerCase() + ", for " + price + " gold. She's berthed at " + t.name + ".");
    return null;
  },

  // Give every animal a sensible job: teams for the wagons (strongest first), a horse for each
  // person without a seat (fastest first), the rest carry packs. Foals rest.
  autoJobs: function (o) {
    var self = this;
    o.animals.forEach(function (a) { a.job = self.grown(a) ? "pack" : "rest"; });
    var free = function () { return o.animals.filter(function (a) { return a.job === "pack"; }); };
    o.wagons.forEach(function (w) {
      var d = self.LAND[w.kind];
      var pool = free().sort(function (a, b) { return b.str - a.str; });
      var want = Math.min(d.team[1], Math.max(d.team[0], Math.ceil(d.pull / 12)));
      pool.slice(0, want).forEach(function (a) { a.job = "team:" + w.id; });
    });
    var horses = free().filter(function (a) { return a.species === "horse"; }).sort(function (a, b) { return b.spd - a.spd; });
    var need = Math.max(0, this.party(o).length - this.seats(o));
    horses.slice(0, need).forEach(function (a) { a.job = "ride"; });
    this.resizeHold(o);
  },
  jobText: function (o, a) {
    if (a.job === "ride") { return "ridden"; }
    if (a.job === "pack") { return "carrying packs"; }
    if (a.job && a.job.indexOf("team:") === 0) {
      var w = o.wagons.filter(function (x) { return "team:" + x.id === a.job; })[0];
      return w ? "pulling the " + this.LAND[w.kind].name.toLowerCase() + " " + (o.wagons.indexOf(w) + 1) : "resting";
    }
    return "resting";
  },

  // ---- Leaving, rejoining, boarding ----

  // Leave the caravan (or anchor the ship) where you stand on the world map. In a town it goes to the stables.
  park: function (o) {
    if (o.state !== "with") { return; }
    var t = Game.level && Game.level.name === "town" ? Game.level.poi : null;
    if (o.kind === "land") {
      if (t) { o.state = "stabled"; o.town = t; o.pos = t.pos.slice(); }
      else { o.state = "parked"; o.town = null; o.pos = [Game.player.getX(), Game.player.getY()]; }
    }
    this.resizeHold(o);
  },
  // Rejoin an outfit (you must be where it is).
  rejoin: function (o) {
    var c = this.caravan();
    if (o.kind === "land" && c && c !== o) { this.park(c); }
    if (o.owed > 0) {
      if (!this.pay(o.owed)) { return "The stables want the " + Math.ceil(o.owed) + " gold you owe before they let your animals go."; }
      this.note("Paid " + Math.ceil(o.owed) + " gold owed for " + o.name + ".");
      o.owed = 0;
    }
    o.state = "with"; o.town = null; o.pos = null;
    this.autoJobs(o);
    var told = o.log.splice(0);
    if (told.length) { UI.log("While you were away from " + o.name.toLowerCase() + ": " + told.join(" "), "warn"); }
    return null;
  },
  at: function (x, y) {
    return this.outfits.filter(function (o) { return o.pos && o.pos[0] === x && o.pos[1] === y && (o.state === "parked" || o.state === "anchored"); });
  },
  // Called by Game._switchTo: going in somewhere from the world map leaves the caravan at the door
  // (a town's stables); coming back out to the same place picks it up.
  onSwitch: function (from, to, pos) {
    var ow = Game.overworld;
    if (!ow) { return; }
    var c = this.caravan();
    if (from === ow && to !== ow && c) {
      if (to.name === "town" && to.poi) { c.state = "stabled"; c.town = to.poi; c.pos = to.poi.pos.slice(); }
      else { c.state = "parked"; c.town = null; c.pos = [Game.player.getX(), Game.player.getY()]; }
      c._auto = true;
    }
    if (to === ow && from !== ow) {
      var self = this;
      this.outfits.forEach(function (o) {
        if (o.kind !== "land" || !o._auto || o.stay || !o.pos || o.pos[0] !== pos[0] || o.pos[1] !== pos[1]) { return; }
        if (o.state !== "parked" && o.state !== "stabled") { return; }
        o._auto = false;
        var err = self.rejoin(o);
        if (err) { UI.log(err, "warn"); o._auto = true; }
      });
    }
  },

  // Board a ship you're next to (anchored), or that's berthed in the town you're in / at. Takes the
  // caravan aboard if it's with you in a port and the ship has room for it.
  board: function (s) {
    var p = Game.player, ow = Game.overworld;
    var err = this.canSail(s);
    if (s.state === "anchored") {
      if (Game.level !== ow || Math.max(Math.abs(p.getX() - s.pos[0]), Math.abs(p.getY() - s.pos[1])) > 1) { return "Get to the shore next to the " + s.name + " first."; }
    } else if (s.state === "berthed") {
      var here = Game.level.name === "town" ? Game.level.poi : Game.level === ow ? Game.poiAt(p.getX(), p.getY()) : null;
      if (here !== s.town) { return "The " + s.name + " is berthed at " + s.town.name + "."; }
    } else { return "You're already aboard."; }
    if (s.owed > 0) {
      if (!this.pay(s.owed)) { return "The harbour master wants the " + Math.ceil(s.owed) + " gold you owe for the berth."; }
      s.owed = 0;
    }
    var other = this.ship();
    if (other && other !== s) { this.anchor(other); }
    // The caravan comes aboard in a port if it fits; on an open shore it's left on the beach.
    var c = this.caravan() || (s.state === "berthed" ? this.outfits.filter(function (o) { return o.kind === "land" && o.state === "stabled" && o.town === s.town && !o.stay; })[0] : null);
    var msg = "";
    if (c) {
      if (s.state === "berthed" && this.fits(s, c)) {
        if (c.owed > 0 && !this.pay(c.owed)) { msg = " Your caravan stays at the stables until you pay what you owe there."; }
        else { c.owed = 0; c.state = "aboard"; c.on = s.id; c.town = null; c.pos = null; s.carrying = c.id; msg = " Your caravan comes aboard."; }
      } else if (c.state === "with") {
        this.park(c);
        if (s.state === "berthed") { c.state = "stabled"; c.town = s.town; c.pos = s.town.pos.slice(); }
        msg = " The " + this.SHIPS[s.type].name.toLowerCase() + " has no room for your caravan: it stays " + (c.state === "stabled" ? "at the stables" : "on the shore") + ".";
      }
    }
    var at = s.state === "berthed" ? s.town.port.harbour : s.pos;
    s.state = "with"; s.town = null; s.pos = at.slice();
    var leaving = Game.level !== ow;
    if (leaving) { Game.player.stopListening(); }
    Game._switchTo(ow, at);
    UI.show("You go aboard the " + s.name + "." + msg + (err ? " " + err : " The wind blows towards the " + this.DIR_NAMES[this.wind] + ".") + " Sail along the water; E at a harbour (∪) docks, E by the shore drops anchor and takes you ashore in the boat. V: ship and crew.");
    return null;
  },
  DIR_NAMES: ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"],
  // Big ships take carts and wagons (and up to 4 animals each).
  fits: function (s, c) {
    var room = this.SHIPS[s.type].carries;
    return c.wagons.length + Math.ceil(c.animals.length / 4) <= room;
  },
  anchor: function (s) {
    if (s.state !== "with") { return; }
    s.state = "anchored"; s.pos = [Game.player.getX(), Game.player.getY()]; s.town = null;
  },
  // E while aboard: dock at a harbour, or anchor and row ashore to land next to you.
  landing: function () {
    var s = this.ship(), p = Game.player, x = p.getX(), y = p.getY(), ow = Game.overworld;
    var t = this.harbourAt(x, y);
    if (t) { return this.dock(s, t); }
    var spots = [];
    for (var i = 0; i < 8; i++) {
      var nx = x + ROT.DIRS[8][i][0], ny = y + ROT.DIRS[8][i][1], c = ow.cells[nx + "," + ny];
      if (c && c.passable && !this.isRiver(c) && !Game.beingAt(nx, ny)) { spots.push([nx, ny]); }
    }
    if (!spots.length) { return "There's no shore to land on here. Sail next to the land (or to a harbour, ∪)."; }
    this.anchor(s);
    var c = this.carried(s);
    var spot = spots[0];
    p.stopTravel();
    p._moveTo(spot[0], spot[1]);
    UI.show("You drop anchor and the boat takes you ashore. The " + s.name + " waits here" + (this.guardPower(s) >= this.GUARD_NEED.sea ? ", well guarded." : (this.guardPower(s) ? ", with a few hands on watch." : ", with nobody on watch.")) +
      (c ? " Your caravan stays aboard (it can only be landed in a port)." : "") + " Walk back next to her and press E (or V) to go aboard.");
    return null;
  },
  carried: function (s) { var id = s.carrying; return id ? this.outfits.filter(function (o) { return o.id === id && o.state === "aboard"; })[0] || null : null; },
  dock: function (s, t) {
    s.state = "berthed"; s.town = t; s.pos = t.port.harbour.slice();
    var c = this.carried(s);
    if (c) { c.state = "stabled"; c.town = t; c.pos = t.pos.slice(); c.on = null; c._auto = true; s.carrying = null; }
    Game.player.stopListening();
    Game.enterTown(t.pos, true);
    UI.log("You dock the " + s.name + " at " + t.name + " (berth " + (2 * this.SHIPS[s.type].berth) + " gold a day)." + (c ? " Your caravan is led off to the stables." : ""), "hit");
    return null;
  },
  // After a step at sea: keep the ship's position.
  moved: function () {
    var s = this.ship(), c = this.caravan(), p = Game.player;
    if (s && Game.level === Game.overworld) {
      s.pos = [p.getX(), p.getY()];
      s.cond = Math.max(0, s.cond - 0.02 * (1 - Math.min(0.5, this.best(s, "bosun") * 0.05)));
    } else if (c && Game.level === Game.overworld) {
      var cell = Game.cellAt(p.getX(), p.getY()), g = this.groundOf(cell), self = this;
      var wear = { road: 0.03, open: 0.1, rough: 0.25, ford: 0.4 }[g] * (1 - Math.max(0, this.power(c, "driver") / Math.max(1, c.wagons.length) - 5) * 0.05);
      c.wagons.forEach(function (w) { w.cond = Math.max(0, w.cond - wear); });
    }
  },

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
    if (typeof Weather !== "undefined") { Weather.syncWind(); } // the wind where you are (src/game/Weather.js)
    var s = this.ship();
    if (s && Game.level === Game.overworld) {
      var p = Game.player, d = this.landDist(Game.overworld)[p.getY() * Game.overworld.width + p.getX()];
      if (d > 3 && ROT.RNG.getUniform() < this.PIRATES * (1 - Math.min(0.5, this.best(s, "navigator") * 0.05))) { this.pirates(s); }
    }
    // Foals are born.
    var self = this;
    this.outfits.forEach(function (o) {
      if (o.kind !== "land") { return; }
      o.animals.slice().forEach(function (a) {
        if (a.foalDue && Clock.day() >= a.foalDue) {
          var f = self.foal(a, a.sireOf, o.state === "stabled");
          a.foalDue = null; a.sireOf = null;
          o.animals.push(f);
          var text = a.name + " has foaled: " + self.animalText(f) + (self.noble(f) ? " A noble horse!" : "");
          self.note(text);
          if (o.state === "with") { UI.log(text, "hit"); } else { o.log.push(text); }
        }
      });
    });
  },

  // What an outfit costs a day, as { feed, stable, upkeep, berth, wages, total, fodder (bales) }.
  dailyCost: function (o) {
    var self = this, c = { stable: 0, upkeep: 0, berth: 0, wages: 0, fodder: 0 };
    if (o.kind === "land") {
      o.animals.forEach(function (a) {
        if (o.state === "stabled") { if (!(typeof Estate !== "undefined" && Estate.ownStables(o.town))) { c.stable += self.STABLE_FEE[a.species]; } } else { c.fodder += self.FEED[a.species]; }
      });
      o.wagons.forEach(function (w) { c.upkeep += self.LAND[w.kind].upkeep; });
    } else {
      var d = this.SHIPS[o.type];
      c.upkeep = d.upkeep * (1 - Math.min(0.2, this.best(o, "bosun") * 0.02));
      if (o.state === "berthed") { c.berth = 2 * d.berth; }
    }
    var cookless = o.kind === "sea" && o.crew.length >= 8 && !this.members(o, "cook").length;
    var cookCut = 1 - Math.min(0.1, this.best(o, "cook") * 0.01);
    o.crew.forEach(function (k) { var h = self.hands[k]; if (h) { c.wages += h.wage * (cookless ? 1.1 : cookCut); } });
    var m = this.costMult(o);
    ["stable", "upkeep", "berth", "wages"].forEach(function (k) { c[k] *= m; });
    c.total = c.stable + c.upkeep + c.berth + c.wages;
    return c;
  },

  // Every midnight: feed, pay, recover, and see who got robbed.
  midnight: function () {
    var self = this, spent = 0, lines = [];
    this.outfits.slice().forEach(function (o) {
      var c = self.dailyCost(o);
      // Feed: fodder from the hold, or grazing where the grass is good. Hungry animals weaken.
      if (o.kind === "land") {
        var where = o.state === "with" ? (Game.level === Game.overworld ? Game.cellAt(Game.player.getX(), Game.player.getY()) : null) : o.state === "parked" || o.state === "trading" ? Game.overworld.cells[o.pos.join(",")] : null;
        var grazing = !!(where && self.GRAZE[where.type]);
        var need = Math.ceil(c.fodder), fed = true;
        if (o.state !== "stabled" && need && !grazing) {
          var got = o.hold.remove("fodder", need);
          if (got < need && o.state === "with") { got += Game.player.inventory.remove("fodder", need - got); }
          fed = got >= need;
          if (!fed) { lines.push(o.name + ": not enough fodder (" + got + " of " + need + " bales): the animals go hungry."); }
        }
        o.animals.forEach(function (a) {
          if (o.state === "stabled") { a.cond = Math.min(100, a.cond + 25); }
          else if (!fed) { a.cond = Math.max(0, a.cond - 20); }
          else { a.cond = self.clamp(a.cond + (o.state === "with" ? -3 + Math.floor((a.end - 10) / 3) : 8), 0, 100); }
        });
        o.animals.slice().forEach(function (a) {
          if (a.cond <= 0) { o.animals.splice(o.animals.indexOf(a), 1); lines.push(a.name + " died of neglect."); }
        });
      }
      // Pay what's due. Wages first; then the stable or berth (owed if you can't); then upkeep.
      var wagesDue = Math.ceil(c.wages), rest = Math.ceil(c.stable + c.berth), upkeep = Math.ceil(c.upkeep);
      if (wagesDue) {
        if (self.pay(wagesDue)) { spent += wagesDue; o.crew.forEach(function (k) { if (self.hands[k]) { self.hands[k].unpaid = 0; } }); }
        else {
          lines.push("You couldn't pay the hands of " + o.name + ".");
          o.crew.slice().forEach(function (k) {
            var h = self.hands[k];
            if (!h) { return; }
            h.unpaid++;
            if (ROT.RNG.getUniform() < 0.5) { self.dismiss(o, k); lines.push(h.name + " quits, unpaid."); }
          });
        }
      }
      if (rest) { if (self.pay(rest)) { spent += rest; } else { o.owed += rest; lines.push(o.name + ": you owe " + Math.ceil(o.owed) + " gold for " + (o.kind === "land" ? "stabling" : "the berth") + "."); } }
      if (upkeep) {
        if (self.pay(upkeep)) { spent += upkeep; }
        else if (o.kind === "sea") { o.cond = Math.max(0, o.cond - 5); }
        else { o.wagons.forEach(function (w) { w.cond = Math.max(0, w.cond - 5); }); }
      }
      self.robbery(o);
      self.resizeHold(o);
    });
    if (spent || lines.length) {
      var text = "Day " + (Clock.day() - 1) + " accounts: " + spent + " gold for feed, stabling, upkeep and wages." + (lines.length ? " " + lines.join(" ") : "");
      this.note(text);
      if (spent || lines.length) { UI.log(text, lines.length ? "warn" : ""); }
    }
  },

  // ---- Risk ----

  guardPower: function (o) { return this.power(o, o.kind === "land" ? "guard" : "marine") + (o.kind === "sea" ? Math.floor(this.power(o, "sailor") / 5) : 0); },
  placeRisk: function (o) {
    if (o.state === "with" || o.state === "stabled" || o.state === "berthed" || o.state === "aboard" || !o.pos) { return 0; }
    var ow = Game.overworld, c = ow.cells[o.pos.join(",")];
    if (o.kind === "sea") { return c && this.isRiver(c) ? this.RISK.river : this.RISK.sea; }
    for (var dx = -3; dx <= 3; dx++) {
      for (var dy = -3; dy <= 3; dy++) {
        var poi = Game.poiAt(o.pos[0] + dx, o.pos[1] + dy);
        if (poi && (poi.kind === "dungeon" || poi.kind === "landmark")) { return this.RISK.lair; }
      }
    }
    return c && c.road ? this.RISK.road : this.RISK.wild;
  },
  risk: function (o) {
    return this.placeRisk(o) * Math.max(0, 1 - this.guardPower(o) / this.GUARD_NEED[o.kind]);
  },
  // A night's chance of thieves. They take part of the cargo, maybe an animal; an unwatched ship
  // may be stolen outright.
  robbery: function (o, force) {
    var r = this.risk(o);
    if (!force && !(ROT.RNG.getUniform() < r)) { return false; }
    var self = this, took = [];
    o.hold.slots.forEach(function (s, i) {
      if (!s || ROT.RNG.getUniform() < 0.5) { return; }
      var n = Math.max(1, Math.round(s.qty * (0.3 + ROT.RNG.getUniform() * 0.4)));
      s.qty -= n;
      took.push(n + " " + Items.get(s.id).name.toLowerCase());
      if (s.qty <= 0) { o.hold.slots[i] = null; }
    });
    var unguarded = this.guardPower(o) === 0;
    var text;
    if (o.kind === "sea" && unguarded && ROT.RNG.getUniform() < 0.25) {
      this.outfits.splice(this.outfits.indexOf(o), 1);
      o.crew.slice().forEach(function (k) { self.dismiss(o, k); });
      var c = this.carried(o);
      if (c) { this.outfits.splice(this.outfits.indexOf(c), 1); }
      text = "Thieves cut the " + o.name + " loose in the night and sailed her away" + (c ? ", with your caravan aboard" : "") + ". She's gone.";
      this.note(text);
      UI.log(text, "hurt");
      return true;
    }
    if (o.kind === "land" && o.animals.length && ROT.RNG.getUniform() < (unguarded ? 0.4 : 0.15)) {
      var a = this.pick(o.animals);
      o.animals.splice(o.animals.indexOf(a), 1);
      took.push(a.name + " the " + this.BREEDS[a.breed].name.toLowerCase());
      this.autoJobs(o);
    }
    text = "Thieves got at " + o.name.toLowerCase() + " in the night" + (took.length ? " and took " + took.join(", ") + "." : ", but found nothing worth taking.");
    o.log.push(text);
    this.note(text);
    return true;
  },
  // Pirates: your ship's strength (the ship, marines, a share of the sailors, your companions) against theirs.
  pirates: function (s) {
    var d = this.SHIPS[s.type];
    var mine = d.combat + this.power(s, "marine") / 2 + this.members(s, "sailor").length / 10 + Companion.list.length;
    var theirs = this.rand(4, 14);
    var text;
    if (mine >= theirs) {
      var prize = this.rand(5, 40);
      Game.player.inventory.add("gold", prize);
      text = "Pirates! A " + (theirs > 10 ? "big " : "") + "raider closes in, but the " + s.name + " drives them off. You take " + prize + " gold from their boat.";
      UI.log(text, "hit");
    } else {
      var lost = [];
      s.hold.slots.forEach(function (st, i) {
        if (!st || ROT.RNG.getUniform() < 0.4) { return; }
        var n = Math.max(1, Math.round(st.qty * 0.5));
        st.qty -= n; lost.push(n + " " + Items.get(st.id).name.toLowerCase());
        if (st.qty <= 0) { s.hold.slots[i] = null; }
      });
      s.cond = Math.max(0, s.cond - 15);
      text = "Pirates board the " + s.name + "! They're too many: they take " + (lost.length ? lost.join(", ") : "nothing much") + " and leave her damaged.";
      UI.log(text, "hurt");
    }
    this.note(text);
  },

  // ---- Trading with the hold ----

  // Buy up to n of good g at a market into the hold of outfit o; sell all of g from the hold.
  holdBuy: function (o, m, g, n) {
    var bought = 0;
    for (var i = 0; i < n; i++) {
      var price = Economy.marketBuyPrice(m, g);
      if (m.stock[g] < 1 || this.gold() < price) { break; }
      if (o.hold.add(g, 1) > 0) { break; }
      if (this.holdOver(o)) { o.hold.remove(g, 1); break; }
      this.pay(price);
      m.stock[g] -= 1;
      if (m.caravan) { m.caravan.purse += price; } else if (m.town) { m.town.income += price * 0.1; }
      bought++;
    }
    return bought;
  },
  holdSell: function (o, m, g) {
    var have = o.hold.count(g);
    if (!have) { return 0; }
    var r = Economy.playerSell(m, g, have);
    if (r.error) { return 0; }
    o.hold.remove(g, r.qty);
    Game.player.inventory.add("gold", r.gold);
    return r.qty;
  },
  // More stacks than the hold has room for?
  holdOver: function (o) { return o.hold.slots.filter(Boolean).length > this.capacity(o); },

  // ---- Drawing parked outfits ----

  // On the world map: parked caravans (π) and anchored ships (Δ). In a town: your ships at the
  // berths and your caravan outside the stables.
  draw: function (level, draw) {
    var self = this;
    if (level === Game.overworld) {
      this.outfits.forEach(function (o) {
        if (!o.pos || (o.state !== "parked" && o.state !== "anchored")) { return; }
        if (level.fog && !level.memory[o.pos.join(",")]) { return; }
        var c = level.cells[o.pos.join(",")];
        draw(o.pos[0], o.pos[1], o.kind === "land" ? "π" : "Δ", o.kind === "land" ? "#ffb060" : "#ffffff", c ? c.bg : null, false);
      });
      return;
    }
    if (level.name !== "town" || !level.poi) { return; }
    var berths = level.harbour ? level.harbour.berths.slice() : [];
    this.outfits.forEach(function (o) {
      if (o.town !== level.poi) { return; }
      var spot = o.kind === "sea" ? berths.shift() : level.stables && level.stables.yard;
      if (!spot) { return; }
      var c = level.cells[spot.join(",")];
      draw(spot[0], spot[1], o.kind === "land" ? "π" : "Δ", o.kind === "land" ? "#ffb060" : "#ffffff", c ? c.bg : null, false);
    });
  },

  // ---- Dev mode helpers ----
  devCaravan: function () {
    var c = this.caravan() || this.newCaravan();
    if (c.state !== "with") { c.state = "with"; c.pos = null; c.town = null; }
    c.wagons.push(this.newWagon("wagon"));
    c.animals.push(this.newAnimal("draught", { sex: "mare" }), this.newAnimal("draught", { sex: "gelding" }),
      this.newAnimal("courser", { sex: "stallion" }), this.newAnimal("palfrey", { sex: "mare" }), this.newAnimal("donkey"));
    this.autoJobs(c);
    c.hold.add("fodder", 20);
    return c;
  },
  devShip: function (type) {
    var t = this.ports().filter(function (p) { return p.port.kind === "sea"; })[0] || this.ports()[0];
    if (!t) { return null; }
    var s = this.newShip(type || "cog");
    s.state = "berthed"; s.town = t; s.pos = t.port.harbour.slice();
    var d = this.SHIPS[s.type];
    for (var i = 0; i < d.crew[0]; i++) { this.hire(s, this.newHand("sailor", this.rand(3, 7), t.name)); }
    for (var j = 0; j < d.rowers[0]; j++) { this.hire(s, this.newHand("rower", this.rand(3, 7), t.name)); }
    return s;
  }
};
