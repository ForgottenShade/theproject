// Relationships, families and ageing for the townsfolk.
//
// Opinion scores
//   Every townsperson has an opinion (-100 to 100) of every other townsperson they've met, and of
//   you. A stranger starts at 0. Interactions move it: each one is positive, neutral or negative.
//   - Proximity: once per game day, two people of the same town who come within 10 squares of
//     each other (while awake, 6:00 to 22:00) have one interaction. Each pair fires at most once a
//     day, and only once per tick (the pair is checked once, not once from each side).
//   - You: chatting with someone (walk into them) is an interaction, once per person per day.
//     Buying or selling at a shop pleases the shopkeeper a little.
//   How likely each outcome is depends on the pair's "chemistry" (from their temperaments), how
//   much they already like each other, and their relationship flairs (below).
//
// Relationship flairs (between two townsfolk; a pair can have several)
//   platonic  friends.   Gained on a positive interaction when both scores are above 20.
//   romantic  a couple.  Gained on a positive interaction when both are above 60. Both adults
//                        (18+), not close kin, at most 12 years apart, both single and attracted.
//   familial  family.    Inherited (parents, children, siblings, grandparents, aunts and uncles,
//                        cousins), or started on a positive interaction by a romantic couple whose
//                        scores are both above 80: a wedding.
//   rivalry   rivals.    Gained on a negative interaction when both scores are below -40.
//   The chance is a 10% base that grows the further past the threshold the scores are (up to 40%).
//   Flairs are lost when a score drops back below the threshold (10 points of slack so they don't
//   flicker). Blood family is never lost; a marriage ends below 30 (divorce) or at a death.
//   Flairs skew interaction outcomes: friends, couples and family get on better; rivals clash.
//   You can become someone's friend or rival too (no romance or family with the player).
//
// Families
//   A new town is filled household by household: married couples with children, some with a
//   widowed grandparent, some single or widowed adults, and brothers and sisters spread across
//   households. Surnames are patrilineal: children take their father's surname; wives keep the
//   surname they were born with. Close kin (anyone sharing a parent or grandparent, or a direct
//   ancestor within three generations) never become a couple, so they never have children.
//
// Ageing
//   Ages count in game years (YEAR_DAYS days). Children (under 16) stay at home; at 16 they take
//   a job; at 65 people retire (shopkeepers keep working). Every day each person has a small chance
//   to die that climbs with age (Gompertz curve). Every day each couple of a man and a woman
//   (she 18-44) has a chance to have a baby: higher for married couples, lower as the town's houses
//   fill up. A dead shopkeeper's shop passes to family or a helper. Newlyweds move into the
//   husband's home (or a free house if it's crowded). See scripts/simulate-social.js for the
//   one-year (and longer) population check used to tune these numbers.
var Social = {
  YEAR_DAYS: 365,
  RADIUS: 10,
  AWAKE: [6, 22],          // hours when proximity interactions happen
  CHILD: 16,               // under this: a child
  ROMANCE_AGE: 18,
  ELDER: 65,               // retire
  MAX_AGE_GAP: 12,
  COURTSHIP: 30,           // days a couple court before they can marry
  BASE_CHANCE: 0.10,       // flair chance at the threshold...
  MAX_CHANCE: 0.40,        // ...rising to this at +/-100
  // gain: threshold to start the flair; lose: drop past this and it's gone.
  FLAIRS: {
    platonic: { gain: 20, lose: 10 },
    romantic: { gain: 60, lose: 50 },
    familial: { gain: 80, lose: 30 },   // a marriage (needs the romantic flair)
    rivalry:  { gain: -40, lose: -30 }
  },
  // Outcome skew per flair: [added to P(positive), added to P(negative)].
  SKEW: {
    platonic: [0.10, -0.05],
    romantic: [0.15, -0.08],
    familial: [0.10, -0.05],
    rivalry:  [-0.12, 0.15]
  },
  BASE_POS: 0.36,
  BASE_NEG: 0.27,
  // Ageing and family tuning (see scripts/simulate-social.js).
  INFANT_Q: 0.02,          // yearly death chance under 1
  CHILD_Q: 0.002,          // yearly death chance 1-15
  GOMPERTZ: [0.0003, 0.085], // yearly death chance from 16: a * e^(b * age)
  BIRTH_MARRIED: 0.40,     // yearly chance of a baby for a married couple...
  BIRTH_COUPLE: 0.10,      // ...and for an unmarried one
  BIRTH_GAP: 1.5,          // years between a mother's babies
  FERTILE: [18, 44],
  PER_HOME: 4,             // people a house is meant for: births slow as the town fills
  SAME_SEX: 0.08,          // share of people attracted to their own sex
  DRIFT: 0.02,             // every day each opinion slips 2% of the way back to 0 (so unused ties fade)
  MIN_SINGLES: 2,          // at least this many single men and single women (18-40) per town...
  SINGLES_PER_HOME: 0.15,  // ...or this many per house, if more
  NEWCOMERS: 0.8,          // yearly newcomers (young single adults from elsewhere) into an empty-ish town
  LEAVERS: 2,              // yearly young singles moving away from a town that's over-full

  MALE: ["Alonso", "Bruno", "Carlos", "Diego", "Emilio", "Felipe", "Gonzalo", "Hugo", "Ignacio", "Jorge", "Julio", "Lorenzo", "Manuel", "Mateo",
    "Nicolas", "Oscar", "Pablo", "Rafael", "Ramon", "Santiago", "Tomas", "Victor", "Andres", "Esteban", "Joaquin", "Luis", "Marco", "Simon"],
  FEMALE: ["Ana", "Beatriz", "Carla", "Dolores", "Elena", "Fernanda", "Gloria", "Ines", "Isabel", "Juana", "Lucia", "Luisa", "Marta", "Nora",
    "Paula", "Rosa", "Sofia", "Teresa", "Valeria", "Ximena", "Alba", "Camila", "Clara", "Daniela", "Irene", "Pilar", "Rocio", "Vera"],
  SURNAMES: ["Alvarez", "Benitez", "Castro", "Dominguez", "Escobar", "Fuentes", "Garcia", "Herrera", "Iglesias", "Jimenez", "Lopez", "Marquez",
    "Navarro", "Ortega", "Paredes", "Quintero", "Ramos", "Salazar", "Torres", "Urrutia", "Vargas", "Zamora", "Bravo", "Cordero", "Delgado",
    "Molina", "Pena", "Rojas", "Serrano", "Vidal"],

  people: {},      // id -> person (living townsfolk are Villagers; the dead and unknown ancestors are plain records)
  pairs: {},       // "a|b" (a < b) -> { flairs: { platonic: true, ... }, kin: "parent" | "sibling" | ... | null, met: day }
  settlements: [], // town levels that have people: level.social = { people, homes, jobs, log }
  _nextId: 1,
  _hour: null,     // the last whole game hour processed

  reset: function () {
    this.people = {};
    this.pairs = {};
    this.settlements = [];
    this._nextId = 1;
    this._hour = Math.floor(Clock.minutes / 60);
  },

  // ---- People ----

  today: function () { return Clock.minutes / 1440; },
  age: function (p) { return (this.today() - p.born) / this.YEAR_DAYS; },
  ageText: function (p) { return Math.floor(this.age(p)); },
  fullName: function (p) { return p.first + " " + p.surname; },
  get: function (id) { return this.people[id]; },
  // The town someone belongs to (a companion travelling with you still belongs to their town).
  home: function (p) { return p.homeLevel || p.level; },
  rand: function () { return ROT.RNG.getUniform(); },
  pick: function (a) { return a[Math.floor(this.rand() * a.length)]; },

  // A record for someone who isn't (or is no longer) walking about: unknown ancestors.
  ghost: function (sex, surname, ageNow) {
    var p = { id: this._nextId++, sex: sex, first: this.pick(sex === "m" ? this.MALE : this.FEMALE), surname: surname,
      born: this.today() - ageNow * this.YEAR_DAYS, father: null, mother: null, alive: false };
    this.people[p.id] = p;
    return p;
  },

  // Give a Villager (or any object) the fields of a person.
  _personify: function (v, sex, first, surname, ageYears, father, mother) {
    v.id = this._nextId++;
    v.sex = sex;
    v.first = first;
    v.surname = surname;
    v.born = this.today() - ageYears * this.YEAR_DAYS;
    v.father = father ? father.id : null;
    v.mother = mother ? mother.id : null;
    v.alive = true;
    v.opinions = {};      // other id (or "player") -> score
    v.temper = this.rand() * 2 - 1; // -1 grumpy .. 1 sunny
    v.likes = this.rand() < this.SAME_SEX ? sex : (sex === "m" ? "f" : "m");
    v.lastBirth = -Infinity;
    v.partnerId = null;
    v.name = first + " " + surname;
    v.stats = { name: v.name };
    this.people[v.id] = v;
    return v;
  },

  _firstName: function (sex, avoid) {
    var list = sex === "m" ? this.MALE : this.FEMALE;
    for (var i = 0; i < 6; i++) {
      var n = this.pick(list);
      if (!avoid || avoid.indexOf(n) < 0) { return n; }
    }
    return this.pick(list);
  },

  // ---- Kinship ----

  // Ancestors of p within `depth` generations: id -> generation (1 = parent).
  ancestors: function (p, depth) {
    var out = {};
    var walk = function (q, g) {
      if (!q || g > depth) { return; }
      [q.father, q.mother].forEach(function (id) {
        if (id === null || id === undefined) { return; }
        if (!(id in out) || out[id] > g) { out[id] = g; }
        walk(Social.people[id], g + 1);
      });
    };
    walk(p, 1);
    return out;
  },

  // Close kin may not marry or have children together.
  closeKin: function (a, b) {
    var A = this.ancestors(a, 3), B = this.ancestors(b, 3);
    if (A[b.id] || B[a.id]) { return true; }
    for (var k in A) { if (B[k] && A[k] <= 2 && B[k] <= 2) { return true; } }
    return false;
  },

  // How b is related to a by blood, from a's side ("father", "sister", "cousin"...), or null.
  kinWord: function (a, b) {
    var m = b.sex === "m";
    if (a.father === b.id || a.mother === b.id) { return m ? "father" : "mother"; }
    if (b.father === a.id || b.mother === a.id) { return m ? "son" : "daughter"; }
    var A = this.ancestors(a, 2), B = this.ancestors(b, 2);
    if (A[b.id] === 2) { return m ? "grandfather" : "grandmother"; }
    if (B[a.id] === 2) { return m ? "grandson" : "granddaughter"; }
    var shareParent = (a.father !== null && a.father === b.father) || (a.mother !== null && a.mother === b.mother);
    if (shareParent) { return m ? "brother" : "sister"; }
    var shared = function (X, gx, Y, gy) { for (var k in X) { if (X[k] === gx && Y[k] === gy) { return true; } } return false; };
    if (shared(A, 2, B, 1)) { return m ? "uncle" : "aunt"; }
    if (shared(A, 1, B, 2)) { return m ? "nephew" : "niece"; }
    if (shared(A, 2, B, 2)) { return "cousin"; }
    return null;
  },

  // ---- Pairs and opinions ----

  key: function (a, b) { return a.id < b.id ? a.id + "|" + b.id : b.id + "|" + a.id; },
  pair: function (a, b) {
    var k = this.key(a, b);
    return this.pairs[k] || (this.pairs[k] = { flairs: {}, kin: null, met: -1 });
  },
  has: function (a, b, flair) { var p = this.pairs[this.key(a, b)]; return !!(p && p.flairs[flair]); },

  // a's opinion of b (b can be the player).
  opinion: function (a, b) {
    var id = b === Game.player || b === "player" ? "player" : b.id;
    return a.opinions[id] || 0;
  },
  // The same, rounded for showing.
  shown: function (a, b) { return Math.round(this.opinion(a, b)); },
  _bump: function (a, b, d) {
    var id = b === Game.player ? "player" : b.id;
    a.opinions[id] = Math.max(-100, Math.min(100, (a.opinions[id] || 0) + d));
  },

  // The person p is courting or married to (kept on both as partnerId).
  partner: function (p) {
    var o = p.partnerId ? this.people[p.partnerId] : null;
    return o && o.alive ? o : null;
  },
  // Every way a romance starts (courting, a founding couple, a wedding) goes through here: never
  // with anyone under ROMANCE_AGE. Returns false if refused.
  _setCouple: function (a, b, on) {
    if (on && (!this.adult(a) || !this.adult(b))) { return false; }
    var fl = this.pair(a, b).flairs;
    if (on) { fl.romantic = true; this.pair(a, b).since = this.today(); a.partnerId = b.id; b.partnerId = a.id; }
    else { delete fl.romantic; if (a.partnerId === b.id) { a.partnerId = null; } if (b.partnerId === a.id) { b.partnerId = null; } }
    return true;
  },
  // Old enough for romance (with townsfolk or with you).
  adult: function (p) { return !!p && (p === Game.player || this.age(p) >= this.ROMANCE_AGE); },
  // Safety net, run daily: no romance, partner or marriage may involve a child (whatever made it).
  _noChildRomance: function (level) {
    var self = this;
    level.social.people.forEach(function (p) {
      if (self.adult(p)) { return; }
      if (p.playerFlairs) { delete p.playerFlairs.romantic; }
      var o = p.partnerId ? self.people[p.partnerId] : null;
      if (o) {
        var pr = self.pairs[self.key(p, o)];
        if (pr) { delete pr.flairs.romantic; delete pr.flairs.familial; if (pr.kin === "spouse") { pr.kin = null; } }
        if (o.partnerId === p.id) { o.partnerId = null; }
      }
      p.partnerId = null;
    });
  },
  spouse: function (p) {
    var o = this.partner(p);
    return o && this.pairs[this.key(p, o)].kin === "spouse" ? o : null;
  },

  // Chemistry: a fixed lean for the pair, from both temperaments and a little luck.
  chemistry: function (a, b) {
    var pr = b === Game.player ? (a._playerChem = a._playerChem === undefined ? (this.rand() - 0.5) * 0.2 : a._playerChem) : null;
    if (pr !== null) { return a.temper * 0.08 + pr; }
    var p = this.pair(a, b);
    if (p.chem === undefined) { p.chem = (a.temper + b.temper) * 0.05 + (this.rand() - 0.5) * 0.24; }
    return p.chem;
  },

  // The chances of [positive, negative] for an interaction between a and b.
  odds: function (a, b) {
    var pos = this.BASE_POS, neg = this.BASE_NEG;
    var c = this.chemistry(a, b);
    pos += c; neg -= c;
    var mood = (this.opinion(a, b) + (b === Game.player ? 0 : this.opinion(b, a))) / (b === Game.player ? 1 : 2);
    pos += mood / 1000; neg -= mood / 1000;
    if (b !== Game.player) {
      var fl = this.pair(a, b).flairs;
      for (var f in fl) { if (fl[f]) { pos += this.SKEW[f][0]; neg += this.SKEW[f][1]; } }
    } else {
      var pfs = a.playerFlairs || {};
      for (var pf in pfs) { if (pfs[pf]) { pos += this.SKEW[pf][0]; neg += this.SKEW[pf][1]; } }
    }
    pos = Math.max(0.03, Math.min(0.92, pos));
    neg = Math.max(0.03, Math.min(0.92 - pos + 0.03, neg));
    return [pos, neg];
  },

  // One interaction between a and b (b may be the player). Returns "positive" | "neutral" | "negative".
  interact: function (a, b, forced) {
    var o = this.odds(a, b);
    var r = this.rand();
    var outcome = forced || (r < o[0] ? "positive" : r < o[0] + o[1] ? "negative" : "neutral");
    var size = function () { return 1 + Math.floor(Social.rand() * 4); }; // 1-4
    if (outcome === "positive") { this._bump(a, b, size()); if (b !== Game.player) { this._bump(b, a, size()); } }
    if (outcome === "negative") { this._bump(a, b, -size()); if (b !== Game.player) { this._bump(b, a, -size()); } }
    if (b === Game.player) { this._playerFlairs(a, outcome, this._flirting); }
    else { this._flairs(a, b, outcome); }
    return outcome;
  },

  // The chance to gain a flair: 10% at the threshold, more the further past it (up to 40%).
  gainChance: function (score, threshold) {
    var past = Math.abs(score - threshold) / (100 - Math.abs(threshold));
    return Math.min(this.MAX_CHANCE, this.BASE_CHANCE + (this.MAX_CHANCE - this.BASE_CHANCE) * past);
  },

  canRomance: function (a, b) {
    if (!a.alive || !b.alive) { return false; }
    if (!this.adult(a) || !this.adult(b)) { return false; }
    if (Math.abs(this.age(a) - this.age(b)) > this.MAX_AGE_GAP) { return false; }
    if (a.likes !== b.sex || b.likes !== a.sex) { return false; }
    if (this.partner(a) || this.partner(b)) { return false; }
    if ((a.playerFlairs && a.playerFlairs.romantic) || (b.playerFlairs && b.playerFlairs.romantic)) { return false; } // they're with you
    return !this.closeKin(a, b);
  },

  _flairs: function (a, b, outcome) {
    var p = this.pair(a, b), fl = p.flairs, F = this.FLAIRS;
    var lo = Math.min(this.opinion(a, b), this.opinion(b, a)), hi = Math.max(this.opinion(a, b), this.opinion(b, a));
    var self = this;
    var gain = function (name, score) { return self.rand() < self.gainChance(score, F[name].gain); };
    this._lose(a, b);
    // Gaining them.
    if (outcome === "positive") {
      if (!fl.platonic && lo > F.platonic.gain && gain("platonic", lo)) { fl.platonic = true; }
      if (!fl.romantic && lo > F.romantic.gain && this.canRomance(a, b) && gain("romantic", lo)) {
        this._setCouple(a, b, true);
        this._log(a, this.fullName(a) + " and " + this.fullName(b) + " are courting.");
      }
      if (fl.romantic && !fl.familial && lo > F.familial.gain && this.today() - p.since >= this.COURTSHIP && gain("familial", lo)) { this.marry(a, b); }
    } else if (outcome === "negative") {
      if (!fl.rivalry && hi < F.rivalry.gain && gain("rivalry", hi)) { fl.rivalry = true; }
    }
  },

  // Flairs fall away once a score drops past their loss threshold (blood family stays).
  _lose: function (a, b) {
    var p = this.pairs[this.key(a, b)];
    if (!p) { return; }
    var fl = p.flairs, F = this.FLAIRS;
    var lo = Math.min(this.opinion(a, b), this.opinion(b, a)), hi = Math.max(this.opinion(a, b), this.opinion(b, a));
    if (fl.platonic && lo < F.platonic.lose) { delete fl.platonic; }
    if (fl.romantic && lo < F.romantic.lose) { this._setCouple(a, b, false); this._log(a, this.fullName(a) + " and " + this.fullName(b) + " split up."); }
    if (fl.familial && p.kin === "spouse" && lo < F.familial.lose) {
      delete fl.familial; p.kin = "divorced"; this._log(a, this.fullName(a) + " and " + this.fullName(b) + " divorced.");
    }
    if (fl.rivalry && hi > F.rivalry.lose) { delete fl.rivalry; }
  },

  // Every day, every opinion slips back toward 0 (DRIFT of the way); ties that aren't kept up fade,
  // and flairs whose scores fall past their thresholds end.
  drift: function (level) {
    var live = level.social.people.filter(function (p) { return p.alive; });
    var k = 1 - this.DRIFT, self = this;
    live.forEach(function (p) {
      for (var id in p.opinions) {
        var v = p.opinions[id] * k;
        if (Math.abs(v) < 0.05) { delete p.opinions[id]; } else { p.opinions[id] = v; }
      }
      if (p.playerFlairs) { self._playerFlairs(p, "neutral"); }
    });
    for (var i = 0; i < live.length; i++) {
      for (var j = i + 1; j < live.length; j++) { this._lose(live[i], live[j]); }
    }
  },

  // You can be a townsperson's friend, partner (flirt with them past 60) or rival. Stored on them
  // as playerFlairs { platonic, romantic, rivalry }; the same thresholds and chances as between townsfolk.
  _playerFlairs: function (a, outcome, flirt) {
    var s = this.opinion(a, "player"), F = this.FLAIRS;
    var pf = a.playerFlairs = a.playerFlairs || {};
    var name = this.fullName(a);
    if (pf.platonic && s < F.platonic.lose) { delete pf.platonic; UI.log(name + " doesn't count you as a friend any more.", "warn"); }
    if (pf.romantic && s < F.romantic.lose) { delete pf.romantic; UI.log(name + " has fallen out of love with you.", "warn"); }
    if (pf.rivalry && s > F.rivalry.lose) { delete pf.rivalry; }
    if (outcome === "positive") {
      if (!pf.platonic && s > F.platonic.gain && this.rand() < this.gainChance(s, F.platonic.gain)) {
        pf.platonic = true; UI.log(name + " counts you as a friend now.", "hit");
      }
      if (flirt && !pf.romantic && s > F.romantic.gain && this.canRomanceYou(a) && this.adult(a) && this.rand() < this.gainChance(s, F.romantic.gain)) {
        pf.romantic = true; UI.log(name + " is smitten with you!", "hit");
      }
    } else if (outcome === "negative") {
      if (!pf.rivalry && s < F.rivalry.gain && this.rand() < this.gainChance(s, F.rivalry.gain)) {
        pf.rivalry = true; delete pf.platonic; UI.log(name + " can't stand you.", "hurt");
      }
    }
  },
  playerHas: function (a, flair) { return !!(a.playerFlairs && a.playerFlairs[flair]); },

  // Can this person fall for you? An adult (18+) with no partner of their own.
  canRomanceYou: function (a) {
    return a.alive && this.adult(a) && !this.partner(a);
  },

  // Merchants give friends (and partners) 10% off.
  DISCOUNT: 0.1,
  discount: function (keeper) {
    return keeper && (this.playerHas(keeper, "platonic") || this.playerHas(keeper, "romantic")) ? this.DISCOUNT : 0;
  },

  // A chat you steer (src/ui/Dialogue.js): you pick how it goes. Once a day per person.
  // choice: "compliment" (positive), "smalltalk" (neutral), "insult" (negative), "flirt" (positive, can start a romance).
  talk: function (p, choice) {
    var day = Clock.day();
    if (p._chatDay === day) { return null; }
    p._chatDay = day;
    if (choice === "flirt" && !this.adult(p)) { choice = "smalltalk"; } // nobody flirts with a child
    var outcome = { compliment: "positive", smalltalk: "neutral", insult: "negative", flirt: "positive" }[choice];
    this._flirting = choice === "flirt";
    this.interact(p, Game.player, outcome);
    this._flirting = false;
    return outcome;
  },

  // ---- Weddings, births, deaths ----

  marry: function (a, b) {
    if (!this.adult(a) || !this.adult(b)) { return; }
    var p = this.pair(a, b);
    p.flairs.familial = true;
    p.kin = "spouse";
    this._log(a, this.fullName(a) + " married " + this.fullName(b) + ".");
    // Newlyweds live in the husband's home (or the older one's); a free house if that's crowded.
    var host = a.sex === "m" && b.sex === "f" ? a : b.sex === "m" && a.sex === "f" ? b : (this.age(a) >= this.age(b) ? a : b);
    var mover = host === a ? b : a;
    var s = this.home(a) && this.home(a).social;
    if (!s) { return; }
    var crowd = s.people.filter(function (q) { return q.alive && q.home === host.home; }).length;
    var free = s.homes.filter(function (h) { return !s.people.some(function (q) { return q.alive && q.home === h; }); });
    if (crowd >= 4 && free.length) { this._moveHome(host, free[0]); this._moveHome(mover, free[0]); }
    else { this._moveHome(mover, host.home); }
  },

  _moveHome: function (p, home) {
    if (p.home === home) { return; }
    if (p.work === p.home) { p.work = home; } // children and the retired spend the day at home
    p.home = home;
    p.goal = null; p.path = null;
  },

  // Yearly death chance at an age (see the tuning numbers at the top).
  deathChance: function (age) {
    if (age < 1) { return this.INFANT_Q; }
    if (age < this.CHILD) { return this.CHILD_Q; }
    return Math.min(1, this.GOMPERTZ[0] * Math.exp(this.GOMPERTZ[1] * age));
  },
  _daily: function (yearly) { return 1 - Math.pow(1 - yearly, 1 / this.YEAR_DAYS); },

  die: function (p, cause) {
    var s = p.level.social;
    p.alive = false;
    p.died = this.today();
    var age = this.ageText(p);
    // Couples are parted; the partner is widowed.
    var o = this.partner(p);
    if (o) { var pr = this.pair(p, o); this._setCouple(p, o, false); if (pr.kin === "spouse") { pr.kin = "late spouse"; } }
    var level = p.level;
    var i = level.beings.indexOf(p);
    if (i >= 0) { level.beings.splice(i, 1); }
    if (level.scheduler) { level.scheduler.remove(p); }
    this._log(p, this.fullName(p) + " died" + (cause ? " " + cause : "") + ", aged " + age + ".");
    if (p.role === "shopkeeper") { this._succeed(p); }
  },

  // A shop whose keeper died passes to their family, a helper there, or anyone working.
  _succeed: function (dead) {
    var level = dead.level, s = level.social, self = this;
    var adults = s.people.filter(function (q) { return q.alive && q.role !== "shopkeeper" && self.age(q) >= self.CHILD && self.age(q) < 70; });
    if (!adults.length) { adults = s.people.filter(function (q) { return q.alive && q.role !== "shopkeeper" && self.age(q) >= self.CHILD; }); }
    if (!adults.length) { return; }
    var score = function (q) {
      var w = self.kinWord(q, dead);
      return (w === "father" || w === "mother" ? 0 : w ? 3 : 0) + (q.work === dead.work ? 2 : 0) + (self.partner(dead) === q ? 4 : 0);
    };
    adults.sort(function (x, y) { return score(y) - score(x); });
    var heir = adults[0];
    heir.role = "shopkeeper";
    heir.shop = dead.shop;
    heir.work = dead.work;
    heir._color = Villager.COLORS.shopkeeper;
    var spot = Town._centerSpot(level, dead.work);
    var taken = Game.beingAt(spot[0], spot[1], level);
    if (!taken) { heir._moveTo(spot[0], spot[1]); }
    else {
      var free = dead.work.inside.filter(function (c) { return level.cells[c[0] + "," + c[1]].passable && !Game.beingAt(c[0], c[1], level); });
      if (free.length) { heir._moveTo(free[0][0], free[0][1]); }
    }
    if (level.shops && level.shops[dead.shop]) { level.shops[dead.shop].keeper = heir; }
    this._log(heir, this.fullName(heir) + " took over the " + (dead.work.name || "shop").toLowerCase() + ".");
  },

  // A baby: the father's surname, living at the mother's home.
  birth: function (mother, father) {
    var level = mother.level, s = level.social;
    var sex = this.rand() < 0.5 ? "m" : "f";
    var siblings = s.people.filter(function (q) { return q.mother === mother.id; }).map(function (q) { return q.first; });
    var home = mother.home;
    var free = home.inside.filter(function (c) { return level.cells[c[0] + "," + c[1]].passable && !Game.beingAt(c[0], c[1], level); });
    var spot = free.length ? this.pick(free) : home.inside[0];
    var baby = new Villager(spot[0], spot[1], { name: "?", role: "child", work: home, home: home, level: level });
    this._personify(baby, sex, this._firstName(sex, siblings), father.surname, 0, father, mother);
    this._adopt(level, baby);
    this._linkKin(baby, s.people);
    mother.lastBirth = this.today();
    if (level.scheduler) { level.scheduler.add(baby, true); }
    this._log(baby, this.fullName(baby) + " was born to " + this.fullName(mother) + " and " + this.fullName(father) + ".");
    return baby;
  },

  _adopt: function (level, v) {
    v.level = level;
    level.social.people.push(v);
    level.beings.push(v);
  },

  // Blood family flairs (inherited) between a newcomer and everyone already in town.
  _linkKin: function (p, people) {
    var self = this;
    people.forEach(function (q) {
      if (q === p || !q.alive) { return; }
      var w = self.kinWord(p, q);
      if (!w) { return; }
      var pr = self.pair(p, q);
      pr.flairs.familial = true;
      pr.kin = w === "cousin" ? "cousin" : /father|mother|son|daughter/.test(w) && !/grand/.test(w) ? "parent" : /brother|sister/.test(w) ? "sibling" : /grand/.test(w) ? "grandparent" : "aunt/uncle";
      // Family history: a starting fondness (strangers start at 0).
      var warm = { parent: 50, sibling: 35, grandparent: 40, "aunt/uncle": 20, cousin: 15 }[pr.kin];
      if (!p.opinions[q.id]) { p.opinions[q.id] = warm; }
      if (!q.opinions[p.id]) { q.opinions[p.id] = warm; }
    });
  },

  // ---- Setting up a town ----

  // Fill a new town's homes with families. jobs: places to work (fields and buildings).
  // Returns the people made (Villagers, already in level.beings).
  populate: function (level, homes, jobs) {
    var self = this;
    var s = level.social = { people: [], homes: homes, jobs: jobs, log: [] };
    this.settlements.push(level);
    var used = {};
    var surname = function () {
      var free = self.SURNAMES.filter(function (n) { return !used[n]; });
      var n = self.pick(free.length ? free : self.SURNAMES);
      used[n] = true;
      return n;
    };
    var range = function (a, b) { return a + self.rand() * (b - a); };
    var founders = []; // adults who head a household, for sibling links
    var make = function (sex, first, sur, age, father, mother, home) {
      var free = home.inside.filter(function (c) { return !Game.beingAt(c[0], c[1], level); });
      var spot = self.pick(free.length ? free : home.inside);
      var v = new Villager(spot[0], spot[1], { name: "?", role: "helper", work: home, home: home, level: level });
      self._personify(v, sex, first, sur, age, father, mother);
      self._adopt(level, v);
      return v;
    };
    // Unknown parents for a founding adult: a ghost father (same surname) and mother.
    var parentsFor = function (sur, age) {
      return [self.ghost("m", sur, age + range(24, 34)), self.ghost("f", surname(), age + range(20, 30))];
    };
    // Maybe make this adult a brother or sister of an earlier founder (same parents, same surname).
    var siblingOf = function (sex, age) {
      var c = founders.filter(function (f) { return Math.abs(self.age(f) - age) < 12 && f.father !== null; });
      return c.length && self.rand() < 0.35 ? self.pick(c) : null;
    };
    var person = function (sex, age, home, sur) {
      var sib = siblingOf(sex, age);
      var par;
      if (sib) { par = [self.people[sib.father], self.people[sib.mother]]; sur = sib.surname; }
      else { sur = sur || surname(); par = parentsFor(sur, age); }
      var v = make(sex, self._firstName(sex, sib ? [sib.first] : null), sur, age, par[0], par[1], home);
      founders.push(v);
      return v;
    };

    homes.forEach(function (home) {
      var r = self.rand();
      if (r < 0.75) {
        // A married couple, maybe with children and a widowed grandparent.
        var ha = range(20, 58);
        var granny = self.rand() < 0.3 && ha + 26 < 84 ? ha + range(24, 30) : 0;
        var husband, gp = null;
        if (granny) {
          var sur = surname();
          var gsex = self.rand() < 0.4 ? "m" : "f";
          var gpar = parentsFor(gsex === "m" ? sur : surname(), granny);
          gp = make(gsex, self._firstName(gsex), gsex === "m" ? sur : gpar[0].surname, granny, gpar[0], gpar[1], home);
          // Her late husband (or his late wife) is a ghost.
          var late = self.ghost(gsex === "m" ? "f" : "m", gsex === "m" ? surname() : sur, granny);
          var gf = gsex === "m" ? gp : late, gm = gsex === "m" ? late : gp;
          husband = make("m", self._firstName("m"), sur, ha, gf, gm, home);
          founders.push(husband);
        } else {
          husband = person("m", ha, home);
        }
        var wa = Math.max(18, Math.min(ha + 4, ha + range(-7, 3)));
        var wife = null;
        for (var t = 0; t < 4 && !wife; t++) {
          var w = person("f", wa, home);
          if (!self.closeKin(w, husband)) { wife = w; }
          else { self._remove(level, w); }
        }
        if (!wife || !self._setCouple(husband, wife, true)) { return; }
        self.pair(husband, wife).chem = 0.04 + self.rand() * 0.1; // they chose each other: good chemistry
        self.pair(husband, wife).flairs.familial = true;
        self.pair(husband, wife).kin = "spouse";
        husband.opinions[wife.id] = 80 + Math.floor(self.rand() * 15);
        wife.opinions[husband.id] = 80 + Math.floor(self.rand() * 15);
        if (husband.likes !== "f") { husband.likes = "f"; }
        if (wife.likes !== "m") { wife.likes = "m"; }
        // Children: the first when she was 19-27, then one every 1.5-4 years until she's 40 (or
        // five of them). Those 25 and over have moved out (somewhere else).
        var nKids = 1 + Math.floor(self.rand() * 5);
        var bornAt = range(19, 27);
        var names = [];
        for (var k = 0; k < nKids && bornAt <= Math.min(40, wa); k++) {
          var kidAge = wa - bornAt;
          var ksex = self.rand() < 0.5 ? "m" : "f";
          if (kidAge < 25) {
            var kid = make(ksex, self._firstName(ksex, names), husband.surname, kidAge, husband, wife, home);
            names.push(kid.first);
            wife.lastBirth = Math.max(wife.lastBirth, kid.born);
          }
          bornAt += range(1.5, 4);
        }
      } else {
        // A single or widowed adult, maybe with children.
        var sex = self.rand() < 0.5 ? "m" : "f";
        var age = range(19, 75);
        var a = person(sex, age, home);
        if (age > 26 && age < 60 && self.rand() < 0.5) {
          var other = self.ghost(sex === "m" ? "f" : "m", surname(), age);
          var dad = sex === "m" ? a : other, mum = sex === "m" ? other : a;
          var ka = Math.min(15, age - range(19, 30));
          if (ka >= 0) { var ks = self.rand() < 0.5 ? "m" : "f"; make(ks, self._firstName(ks), dad.surname, ka, dad, mum, home); }
        }
      }
    });

    // Make sure there are single men and single women of marrying age: young lodgers (some of them
    // brothers or sisters of a founder) in the least crowded houses.
    ["m", "f"].forEach(function (sex) {
      for (var n = self.singles(level, sex).length; n < self.minSingles(level); n++) {
        var live = s.people;
        var count = function (h) { return live.filter(function (p) { return p.home === h; }).length; };
        var home = homes.slice().sort(function (a, b) { return count(a) - count(b); })[0];
        var lodger = person(sex, range(18, 32), home);
        lodger.likes = sex === "m" ? "f" : "m";
      }
    });

    // Inherited family flairs, then jobs for everyone of working age.
    s.people.forEach(function (p) { self._linkKin(p, s.people); });
    s.people.forEach(function (p) { self._setRole(p); });
    return s.people;
  },

  _remove: function (level, v) {
    var s = level.social;
    s.people.splice(s.people.indexOf(v), 1);
    level.beings.splice(level.beings.indexOf(v), 1);
    delete this.people[v.id];
  },

  // Children stay home, adults work (a field or a shop), the elderly retire.
  _setRole: function (p) {
    if (p.companion || p.captive || p.stationed) { return; }
    if (p.role === "shopkeeper" || p.role === "leader" || p.role === "soldier") { return; }
    var a = this.age(p);
    var s = p.level.social;
    if (a < this.CHILD) { p.role = "child"; p.work = p.home; }
    else if (a >= this.ELDER) { p.role = "elder"; p.work = p.home; }
    else if (p.role === "child" || p.role === "elder" || !p.work || p.work === p.home) {
      var w = this.nearJob(p.home, s.jobs);
      p.work = w;
      p.role = w.kind ? "helper" : "farmer";
    }
    p._color = Villager.COLORS[p.role] || Villager.COLORS.helper;
  },

  // A job near home: one of the three nearest workplaces (fields, workshops, shops), nearer more likely.
  // Hamlet and farm folk work their own cluster's fields when it has any.
  nearJob: function (home, jobs) {
    var mid = function (b) { return [(b.left + b.right) / 2, (b.top + b.bottom) / 2]; };
    var h = mid(home);
    var own = home.cluster && home.cluster !== "town" ? jobs.filter(function (j) { return j.cluster === home.cluster; }) : [];
    if (own.length) { jobs = own; }
    var sorted = jobs.slice().sort(function (a, b) {
      var ma = mid(a), mb = mid(b);
      return Math.hypot(ma[0] - h[0], ma[1] - h[1]) - Math.hypot(mb[0] - h[0], mb[1] - h[1]);
    });
    var r = this.rand();
    return sorted[r < 0.6 ? 0 : r < 0.85 ? Math.min(1, sorted.length - 1) : Math.min(2, sorted.length - 1)];
  },

  // Single (unpartnered) adults of 18-40 of one sex.
  singles: function (level, sex) {
    var self = this;
    return level.social.people.filter(function (p) { var a = self.age(p); return p.alive && p.sex === sex && a >= 18 && a < 40 && !self.partner(p); });
  },
  minSingles: function (level) { return Math.max(this.MIN_SINGLES, Math.round(level.social.homes.length * this.SINGLES_PER_HOME)); },

  _log: function (p, text) {
    var s = this.home(p) && this.home(p).social;
    if (!s) { return; }
    s.log.push({ day: Clock.day(), text: text });
    if (s.log.length > 40) { s.log.shift(); }
    if ((Game.level === p.level || p.companion) && Game.running && !Social.quiet) { UI.log(text, "warn"); }
  },

  // ---- Time ----

  // Called whenever the clock moves: proximity every game hour, ageing at midnight.
  advance: function () {
    var h = Math.floor(Clock.minutes / 60);
    if (this._hour === null) { this._hour = h; }
    while (this._hour < h) {
      this._hour++;
      var hour = this._hour % 24;
      for (var i = 0; i < this.settlements.length; i++) {
        var level = this.settlements[i];
        if (hour === 0) { this.dayTick(level); }
        if (hour >= this.AWAKE[0] && hour < this.AWAKE[1]) { this.proximityTick(level, hour); }
      }
    }
  },

  // Where someone is at this hour: their real square in the town you're in; otherwise a fixed
  // spot in their home or workplace (they aren't walking about while you're away).
  where: function (p, hour) {
    // Shopkeepers shut up shop in the evening and see their family at home.
    var evening = p.role === "shopkeeper" && hour >= Villager.WORK_END + 1;
    if (Game.level === p.level && Game.running && !evening) { return [p._x, p._y]; }
    var area = evening ? p.home : p.placeFor(hour) === "work" ? p.work : p.home;
    if (!area.inside || !area.inside.length) { return [p._x, p._y]; }
    p._spots = p._spots || {};
    var key = area.left + "," + area.top + "," + area.inside.length;
    if (!p._spots[key]) { p._spots[key] = this.pick(area.inside); }
    return p._spots[key];
  },

  // Everyone within RADIUS squares of each other who hasn't met today has one interaction.
  // Each unordered pair is looked at once (i < j), and `met` stops a second one the same day.
  proximityTick: function (level, hour) {
    var s = level.social, day = Clock.day();
    var live = s.people.filter(function (p) { return p.alive && !p.companion && !p.captive && !p.stationed; });
    var pos = live.map(function (p) { return Social.where(p, hour); });
    var r2 = this.RADIUS * this.RADIUS, n = 0;
    for (var i = 0; i < live.length; i++) {
      for (var j = i + 1; j < live.length; j++) {
        var dx = pos[i][0] - pos[j][0], dy = pos[i][1] - pos[j][1];
        if (dx * dx + dy * dy > r2) { continue; }
        var pr = this.pair(live[i], live[j]);
        if (pr.met === day) { continue; }
        pr.met = day;
        this.interact(live[i], live[j]);
        n++;
      }
    }
    return n;
  },

  // Midnight: birthdays (children start work, elders retire), deaths, births.
  dayTick: function (level) {
    var s = level.social, self = this;
    this.drift(level);
    this._noChildRomance(level);
    var live = s.people.filter(function (p) { return p.alive; });
    live.forEach(function (p) {
      if (p.role !== "leader" && p.role !== "soldier") { self._setRole(p); }
    });
    live.forEach(function (p) {
      if (p.companion || p.captive || p.stationed) { return; } // on the road with you: their fate is in your hands (src/systems/Companion.js)
      if (self.rand() < self._daily(self.deathChance(self.age(p)))) { self.die(p); }
    });
    // A day on the road together keeps a companion fond of you.
    live.forEach(function (p) { if (p.companion && !p.downed) { self.interact(p, Game.player, "positive"); } });
    live = s.people.filter(function (p) { return p.alive; });
    // Full rate until the houses are ~75% full, then slowing to none at 105%.
    var room = Math.max(0, Math.min(1, (1.05 - live.length / (s.homes.length * this.PER_HOME)) * 3.3));
    live.forEach(function (m) {
      if (m.sex !== "f" || m.companion || m.captive || m.stationed) { return; }
      var age = self.age(m);
      if (age < self.FERTILE[0] || age > self.FERTILE[1]) { return; }
      if (self.today() - m.lastBirth < self.BIRTH_GAP * self.YEAR_DAYS) { return; }
      var f = self.partner(m);
      if (!f || f.sex !== "m" || f.companion || f.captive) { return; }
      var yearly = (self.pair(m, f).kin === "spouse" ? self.BIRTH_MARRIED : self.BIRTH_COUPLE) * room;
      if (self.rand() < self._daily(yearly)) { self.birth(m, f); }
    });
    this._migrate(level);
    // Tidy: forget the dead from the town's list of people (their records stay for family trees).
    s.people = s.people.filter(function (p) { return p.alive; });
  },

  // Small towns can't find enough partners among themselves (cousins, age gaps...), so young
  // singles come and go: newcomers arrive while there's room, and some leave when it's crowded.
  _migrate: function (level) {
    var s = level.social, self = this;
    var live = s.people.filter(function (p) { return p.alive; });
    var cap = s.homes.length * this.PER_HOME;
    var fill = live.length / cap;
    if (fill < 0.85 && this.rand() < this._daily(this.NEWCOMERS * (0.85 - fill) * 4)) { this.newcomer(level); }
    // No single men (or women) left for the other side: someone moves in within a few months.
    var m = this.singles(level, "m").length, f = this.singles(level, "f").length;
    if ((m === 0 && f > 0) || (f === 0 && m > 0)) {
      if (this.rand() < this._daily(4)) { this.newcomer(level, m === 0 ? "m" : "f"); }
    }
    if (fill > 1.05 && this.rand() < this._daily(this.LEAVERS * (fill - 1.05) * 10)) {
      var young = live.filter(function (p) { var a = self.age(p); return a >= 18 && a < 30 && !self.partner(p) && p.role !== "shopkeeper" && !p.companion && !p.captive; });
      if (young.length) {
        var p = this.pick(young);
        p.alive = false; p.left = this.today();
        if (p.partnerId) { this._setCouple(p, this.people[p.partnerId], false); }
        level.beings.splice(level.beings.indexOf(p), 1);
        if (level.scheduler) { level.scheduler.remove(p); }
        this._log(p, this.fullName(p) + " moved away to seek their fortune.");
      }
    }
  },

  // A young single adult moves in from elsewhere: into a free house, or the least crowded one.
  newcomer: function (level, wantSex) {
    var s = level.social, self = this;
    var live = s.people.filter(function (p) { return p.alive; });
    // Someone for a lonely local, if there is one.
    var lonely = live.filter(function (p) { var a = self.age(p); return a >= 18 && a < 40 && !self.partner(p); });
    if (wantSex) { lonely = lonely.filter(function (p) { return p.likes === wantSex; }); }
    var match = lonely.length ? this.pick(lonely) : null;
    var sex = wantSex || (match ? match.likes : (this.rand() < 0.5 ? "m" : "f"));
    var age = match ? Math.max(18, this.age(match) + (this.rand() * 10 - 5)) : 18 + this.rand() * 14;
    var count = function (h) { return live.filter(function (p) { return p.home === h; }).length; };
    var home = s.homes.slice().sort(function (a, b) { return count(a) - count(b); })[0];
    var taken = {};
    live.forEach(function (p) { taken[p.surname] = true; });
    var names = this.SURNAMES.filter(function (n) { return !taken[n]; });
    var sur = this.pick(names.length ? names : this.SURNAMES);
    var free = home.inside.filter(function (c) { return level.cells[c[0] + "," + c[1]].passable && !Game.beingAt(c[0], c[1], level); });
    var spot = free.length ? this.pick(free) : home.inside[0];
    var v = new Villager(spot[0], spot[1], { name: "?", role: "helper", work: home, home: home, level: level });
    this._personify(v, sex, this._firstName(sex), sur, age, this.ghost("m", sur, age + 28), this.ghost("f", this.pick(this.SURNAMES), age + 25));
    if (match && this.rand() < 0.9) { v.likes = match.sex; } else if (wantSex) { v.likes = sex === "m" ? "f" : "m"; }
    this._adopt(level, v);
    this._setRole(v);
    if (level.scheduler) { level.scheduler.add(v, true); }
    this._log(v, this.fullName(v) + " moved to town.");
    return v;
  },

  // ---- What the player sees ----

  // How p thinks of you, in words.
  feeling: function (score) {
    return score >= 60 ? "adores you" : score >= 20 ? "likes you" : score > -20 ? "doesn't know you well" : score > -60 ? "dislikes you" : "hates you";
  },

  // One line about someone's family and friends.
  describe: function (p) {
    var self = this, bits = [];
    var sp = this.spouse(p), pt = this.partner(p);
    if (sp) { bits.push((sp.sex === "m" ? "husband " : "wife ") + this.fullName(sp)); }
    else if (pt) { bits.push("courting " + this.fullName(pt)); }
    var kin = [], friends = [], rivals = [];
    this.home(p).social.people.forEach(function (q) {
      if (q === p || !q.alive) { return; }
      var pr = self.pairs[self.key(p, q)];
      if (!pr) { return; }
      var w = self.kinWord(p, q);
      if (w) { kin.push(w + " " + q.first); }
      if (pr.flairs.platonic) { friends.push(q.first); }
      if (pr.flairs.rivalry) { rivals.push(q.first); }
    });
    if (kin.length) { bits.push(kin.slice(0, 5).join(", ")); }
    if (friends.length) { bits.push("friends: " + friends.slice(0, 4).join(", ")); }
    if (rivals.length) { bits.push("rivals: " + rivals.join(", ")); }
    var you = this.shown(p, "player");
    bits.push(p.first + " " + this.feeling(you) + " (" + (you > 0 ? "+" : "") + you + this.playerFlairText(p) + ")");
    return bits.join(" · ");
  },

  playerFlairText: function (p) {
    var f = p.playerFlairs || {}, out = [];
    if (f.romantic) { out.push("your partner"); }
    if (f.platonic) { out.push("friend"); }
    if (f.rivalry) { out.push("rival"); }
    return out.length ? ", " + out.join(", ") : "";
  },

  // Walking into someone: a chat. It counts as an interaction once per person per day.
  chat: function (p) {
    var day = Clock.day();
    if (p._chatDay === day) { return "neutral"; }
    p._chatDay = day;
    return this.interact(p, Game.player);
  },

  // Buying or selling: the shopkeeper warms to you a little (once per shop visit an hour).
  traded: function (keeper) {
    if (!keeper || !keeper.opinions) { return; }
    var h = Math.floor(Clock.minutes / 60);
    if (keeper._tradeHour === h) { return; }
    keeper._tradeHour = h;
    this.interact(keeper, Game.player, "positive");
  },

  census: function (level) {
    var s = level.social, self = this;
    var live = s.people.filter(function (p) { return p.alive; });
    var count = function (f) { var n = 0; for (var k in self.pairs) { var ids = k.split("|"); var a = self.people[ids[0]], b = self.people[ids[1]];
      if (a && b && a.alive && b.alive && self.home(a) === level && self.pairs[k].flairs[f]) { n++; } } return n; };
    return {
      people: live.length,
      children: live.filter(function (p) { return self.age(p) < self.CHILD; }).length,
      elders: live.filter(function (p) { return self.age(p) >= self.ELDER; }).length,
      couples: count("romantic"), friends: count("platonic"), rivals: count("rivalry"), family: count("familial")
    };
  }
};
