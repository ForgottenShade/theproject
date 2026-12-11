// Dialogue window: who you're talking to, what they say, and numbered choices (click, or press 1-9;
// Esc leaves). Used for townsfolk (a daily chat where you pick how it goes, trading, recruiting) and
// for your companions (gear, behaviour, healing, sending them home).
var Dialogue = {
  el: null,
  who: null,

  isOpen: function () { return !!this.el && !this.el.hidden; },

  init: function () {
    this.el = document.getElementById("dialogue");
    var self = this;
    window.addEventListener("keydown", function (e) {
      if (!self.isOpen()) { return; }
      var n = parseInt(e.key, 10);
      if (n >= 1 && n <= 9) {
        var b = self.el.querySelectorAll("button.choice")[n - 1];
        if (b && !b.disabled) { e.preventDefault(); e.stopImmediatePropagation(); b.click(); }
      } else if (e.key === "Escape") {
        e.preventDefault(); e.stopImmediatePropagation();
        if (!self.forced) { self.close(); } // (an arrest: you have to answer)
      }
    }, true);
  },

  // title: name line, text: what they say, info: a line about them, choices: [{ label, act, disabled, note }]
  show: function (title, text, info, choices) {
    var el = this.el;
    el.innerHTML = "";
    var h = document.createElement("div"); h.className = "dlg-title"; h.textContent = title;
    var t = document.createElement("div"); t.className = "dlg-text"; t.textContent = text;
    el.append(h, t);
    if (info) { var i = document.createElement("div"); i.className = "dlg-info"; i.textContent = info; el.appendChild(i); }
    var self = this;
    choices.forEach(function (c, k) {
      var b = document.createElement("button");
      b.className = "choice";
      b.textContent = (k + 1) + ". " + c.label + (c.note ? "  (" + c.note + ")" : "");
      b.disabled = !!c.disabled;
      if (c.dev) { b.classList.add("dev"); }
      if (c.quest) { b.classList.add("dlg-quest"); }
      b.addEventListener("click", function () { c.act(); });
      el.appendChild(b);
    });
    el.hidden = false;
  },

  close: function () {
    if (!this.el) { return; }
    this.el.hidden = true;
    this.who = null;
    this.forced = false;
    if (Game.running) { Game.render(); }
  },

  // ---- Travelling adventurers (src/systems/Adventurer.js) ----

  adventurer: function (b, said) {
    this.who = b;
    var self = this, adv = b.adventurer, A = Adventurers, d = adv.mapOf;
    var town = b.level.poi;
    var title = adv.name + " · travelling " + adv.cls;
    var text = said || (d ? "“Looking for work? There's a dungeon, " + d.name + ", " + A.directions(town, d) +
      ". I've a map of it if you've the coin.”" : "“Just passing through.”");
    var mapNote = !d ? "none to sell" : adv.mapSold ? "sold; new map in the next town" :
      (d.mapped || 0) >= A.MAP_LEVELS ? "you already have it" : "first " + A.MAP_LEVELS + " levels";
    var choices = [
      { label: d ? "Buy the map of " + d.name + " (" + A.MAP_PRICE + " gold)" : "Buy a map", note: mapNote,
        disabled: !d || adv.mapSold || (d.mapped || 0) >= A.MAP_LEVELS,
        act: function () { var err = A.buyMap(adv); self.adventurer(b, err ? "“" + err + "”" : "“Here. Mind the third level: that's where my map gives out.”"); } },
      { label: "Show me your gear", note: adv.gear.length + " things for sale",
        act: function () { self.close(); InventoryUI.openShop(Shops.adventurer(adv)); } },
      { label: "How long are you staying?",
        act: function () {
          var day = Math.floor(adv.leaveAt / 1440) + 1;
          self.adventurer(b, "“" + (day <= Clock.day() ? "I'm off this morning." : day === Clock.day() + 1 ? "Till tomorrow morning." : "Till the morning of day " + day + ".") +
            " Then on to the next town with a tavern.”");
        } },
      { label: "Goodbye", act: function () { self.close(); } }
    ];
    if (Dev.on) { choices.splice(3, 0, { label: "Come with me", dev: true, note: "dev mode", act: function () { if (Companion.recruit(b)) { self.close(); } } }); }
    this.show(title, text, A.gearText(adv), choices);
  },


  // ---- Quests (src/systems/Quests.js) ----

  // The lines a quest giver (or a delivery's recipient) adds to their dialogue.
  _questChoices: function (p, choices) {
    var self = this, Q = Quests;
    var drop = Q.deliveryFor(p);
    if (drop) {
      choices.push({ label: "I've a " + Items.get(drop.item).name.toLowerCase() + " for you from " + drop.town.name, quest: true, note: drop.reward + " gold",
        act: function () { Q.deliver(drop, p); self.villager(p, "“At last! Here's for your trouble.”"); } });
    }
    if (!Q.isGiver(p)) { return; }
    var q = p.quest && p.quest.state === "active" ? p.quest : null;
    if (q && Q.ready(q)) {
      choices.push({ label: q.type === "rescue" ? "I found " + q.captive.first + "!" : "Here's what you asked for", quest: true, note: q.reward + " gold",
        act: function () { Q.complete(q); self.villager(p, q.type === "rescue" ? "“You brought them back! I can't thank you enough.”" : "“That's it! Thank you, truly.”"); } });
    } else if (q) {
      choices.push({ label: "About that job...", quest: true, note: Q.status(q), act: function () { self.villager(p, "“" + q.text + "”"); } });
    } else if (Q.offer(p)) {
      choices.push({ label: "Any work for me?", quest: true, act: function () { self.quest(p); } });
    } else {
      choices.push({ label: "Any work for me?", disabled: true, note: "not today", act: function () {} });
    }
  },

  quest: function (p) {
    var self = this, q = Quests.offer(p);
    this.who = p;
    this.show(p.name + " · a job", "“" + q.text + "”", "Reward: " + q.reward + " gold, and they'll think better of you.", [
      { label: "I'll do it", quest: true, act: function () { if (Quests.accept(q)) { self.villager(p, "“Thank you! Come back when it's done.”"); } } },
      { label: "Not now", act: function () { self.villager(p); } }
    ]);
  },

  // A captive in a dungeon: they won't fight (and monsters leave them be) until you free them.
  captive: function (p) {
    var self = this;
    this.who = p;
    var q = Quests.active.find(function (x) { return x.captive === p; });
    this.show(p.name + " · captive", "“You came! Untie me, please. " + (q ? q.giver.first + " sent you? Bless them." : "Get me out of here.") + "”", null, [
      { label: "Come with me", quest: true, note: "free; they join you", act: function () { if (Companion.recruit(p)) { self.close(); } } },
      { label: "Not yet", act: function () { self.close(); } }
    ]);
  },

  // Your quests (J).
  journal: function () {
    var self = this;
    this.who = null;
    var lines = Quests.active.map(function (q, i) {
      return (i + 1) + ". " + Quests.title(q).replace(/^./, function (c) { return c.toUpperCase(); }) + " (for " + q.giver.name + ", " + q.reward + " gold): " + Quests.status(q) + ".";
    });
    this.show("Quest journal", lines.length ? lines.join("\n") : "No quests yet. Shopkeepers, and some other townsfolk, have jobs for you: ask them “Any work for me?”",
      Quests.done ? Quests.done + " done so far." : null, [{ label: "Close", act: function () { self.close(); } }]);
  },

  // ---- Dev mode ----

  devOpinion: function (p) {
    var self = this;
    var set = function (v) { return function () { Dev.setOpinion(p, v); self.villager(p, "(Dev) " + p.first + "'s opinion of you is now " + v + ".", true); }; };
    this.show(p.name + " · dev", "Set " + p.first + "'s opinion of you (and the friend or rival flair that goes with it).", "Now " + Social.shown(p, "player"), [
      { label: "-100 (rival)", dev: true, act: set(-100) },
      { label: "0 (stranger)", dev: true, act: set(0) },
      { label: "100 (friend)", dev: true, act: set(100) },
      { label: "Back", act: function () { self.villager(p); } }
    ]);
  },

  // Dev mode: anyone without a townsfolk dialogue (a guard, a ruler) can join you.
  dev: function (p) {
    var self = this;
    this.who = p;
    this.show(p.name + " · " + p.role, "“Yes?”", null, [
      { label: "Come with me", dev: true, note: "dev mode", act: function () { if (Companion.recruit(p)) { self.close(); } } },
      { label: "Goodbye", act: function () { self.close(); } }
    ]);
  },

  // ---- Townsfolk ----

  villager: function (p, said) {
    this.who = p;
    var self = this;
    var job = Villager.JOBS[p.role] || (p.role === "shopkeeper" && p.shop === "steward" ? "steward of the city" : p.role === "shopkeeper" ? "keeps the " + p.work.name : p.role === "farmer" ? "a farmer" : "works at the " + (p.work.name || "shops").toLowerCase());
    var title = p.name + " · " + Social.ageText(p) + " · " + job;
    var talked = p._chatDay === Clock.day();
    var you = Social.shown(p, "player");
    var choices = [];
    if (p.role === "shopkeeper") {
      var d = Social.discount(p);
      choices.push({ label: "Let's trade", note: d ? "friend's discount: " + Math.round(d * 100) + "% off" : null,
        act: function () { self.close(); InventoryUI.openShop(p.level.shops[p.shop]); } });
    }
    if (p.role === "shopkeeper" && p.shop === "steward") {
      // The city's steward: property and businesses, and the market report (src/ui/EstateUI.js).
      choices.push({ label: "Property in the city", note: "homes, building, business charters", act: function () { EstateUI.steward(p); } });
      choices.push({ label: "How are the markets?", note: "prices of the trade goods in every town", act: function () { EstateUI.report(p); } });
    }
    this._questChoices(p, choices);
    var chat = function (choice) {
      return function () {
        var out = Social.talk(p, choice);
        var reply = Dialogue.reply(p, choice, out);
        self.villager(p, reply);
      };
    };
    var why = talked ? "you've talked today" : null;
    choices.push({ label: "Pay them a compliment", act: chat("compliment"), disabled: talked, note: why || "they'll like you more" });
    choices.push({ label: "Make small talk", act: chat("smalltalk"), disabled: talked, note: why || "nothing changes" });
    choices.push({ label: "Insult them", act: chat("insult"), disabled: talked, note: why || "they'll like you less" });
    if (Social.adult(p) && (Social.canRomanceYou(p) || Social.playerHas(p, "romantic"))) {
      choices.push({ label: "Flirt", act: chat("flirt"), disabled: talked, note: why || (you > Social.FLAIRS.romantic.gain ? "they might fall for you" : "like a compliment; they need to like you past " + Social.FLAIRS.romantic.gain + " to fall for you") });
    }
    choices.push({ label: "Ask about...", note: "the town, their family, friends, enemies", act: function () { self.ask(p); } });
    var t = Companion.terms(p);
    if (t.ok) {
      choices.push({ label: t.cost ? "Come with me (" + t.cost + " gold)" : "Come with me", dev: t.dev, note: t.dev ? "dev mode" : null, act: function () { if (Companion.recruit(p)) { self.close(); } else { self.villager(p, UI.lines.length ? UI.lines[0].text : ""); } } });
    } else if (p.role !== "shopkeeper" && t.why !== "already with you") {
      choices.push({ label: "Come with me", disabled: true, note: t.why, act: function () {} });
    }
    if (Dev.on) {
      choices.push({ label: "Dev: set their opinion of you...", dev: true, note: "now " + you, act: function () { self.devOpinion(p); } });
    }
    choices.push({ label: "Goodbye", act: function () { self.close(); } });
    var info = Social.describe(p);
    this.show(title, said || ("“" + Dialogue.greeting(p) + "”"), info, choices);
  },

  // Questions: what's in town, who's in their family, who their friends and enemies are.
  ask: function (p, said) {
    var self = this;
    var back = function (text) { return function () { self.ask(p, text); }; };
    this.show(p.name, said || "\u201cWhat do you want to know?\u201d", null, [
      { label: "Tell me about this town", act: back(Dialogue.aboutTown(p)) },
      { label: "Who's in your family?", act: back(Dialogue.aboutFamily(p)) },
      { label: "Who are your friends?", act: back(Dialogue.aboutFriends(p)) },
      { label: "Who don't you get on with?", act: back(Dialogue.aboutEnemies(p)) },
      { label: "Back", act: function () { if (p.companion) { self.companion(p); } else { self.villager(p); } } }
    ]);
  },

  _people: function (p) { return Social.home(p).social.people.filter(function (q) { return q.alive && q !== p; }); },
  _list: function (a) { return a.length <= 1 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]; },

  aboutTown: function (p) {
    var L = Social.home(p), s = L.social, poi = L.poi || {};
    var shops = (L.buildings || []).filter(function (b) { return b.keeper; }).map(function (b) { return "the " + b.name + " (" + b.keeper.first + ")"; });
    var biz = (L.businesses || []).map(function (b) { return "a " + b.name.toLowerCase(); });
    var hamlets = (L.clusters || []).filter(function (c) { return c.name !== "town"; }).map(function (c) { return c.name.indexOf("farm") === 0 ? null : c.name; }).filter(Boolean);
    var farms = (L.clusters || []).filter(function (c) { return c.name.indexOf("farm") === 0; }).length;
    var n = s.people.filter(function (q) { return q.alive; }).length;
    var fac = poi.faction !== undefined && typeof Economy !== "undefined" && Economy.factions.length ? Economy.faction(poi.faction) : null;
    var text = L.townName + (poi.capital ? " is the capital" + (fac ? " of the " + fac.name + ". " + fac.leader + " holds court in the castle" : "") : fac ? " is a town of the " + fac.name : "") + ". " +
      "In town there's " + this._list(shops.concat(biz)) + ". " +
      (hamlets.length ? "Out past the fields are " + this._list(hamlets) + (farms ? ", and " + farms + " lone farm" + (farms > 1 ? "s" : "") : "") + ". " : "") +
      "About " + n + " of us live round here" + (poi.stock ? ", and we make " + Economy.goodsText(poi) + " for the market" : "") + ".";
    var news = s.log.slice(-2).map(function (l) { return l.text; });
    if (news.length) { text += " Have you heard? " + news.join(" "); }
    return "\u201c" + text + "\u201d";
  },

  aboutFamily: function (p) {
    var kin = [];
    var sp = Social.spouse(p), pt = Social.partner(p);
    if (sp) { kin.push("my " + (sp.sex === "m" ? "husband" : "wife") + " " + sp.first); }
    else if (pt) { kin.push(pt.first + ", who I'm courting"); }
    this._people(p).forEach(function (q) { var w = Social.kinWord(p, q); if (w) { kin.push("my " + w + " " + q.first + " (" + Social.ageText(q) + ")"); } });
    var dead = [];
    [p.father, p.mother].forEach(function (id) { var q = id && Social.people[id]; if (q && !q.alive && !q.left) { dead.push((q.sex === "m" ? "my father " : "my mother ") + q.first); } });
    var you = Social.playerHas(p, "romantic") ? " And you, of course." : "";
    if (!kin.length) { return "\u201cIt's just me. The " + p.surname + "s aren't from round here." + (dead.length ? " " + this._list(dead) + " passed on long ago." : "") + you + "\u201d"; }
    return "\u201cThe " + p.surname + "s? There's " + this._list(kin) + "." + (dead.length ? " " + this._list(dead) + ", rest " + (dead.length > 1 ? "them" : p.father && dead[0].indexOf("father") >= 0 ? "him" : "her") + ", passed on." : "") + you + "\u201d";
  },

  aboutFriends: function (p) {
    var f = this._people(p).filter(function (q) { return Social.has(p, q, "platonic"); })
      .sort(function (a, b) { return Social.opinion(p, b) - Social.opinion(p, a); }).map(function (q) { return q.first + " " + q.surname; });
    var you = Social.playerHas(p, "platonic") ? " And you, I'd like to think." : "";
    if (!f.length) { return "\u201cFriends? I keep myself to myself, mostly." + you + "\u201d"; }
    return "\u201cI get on best with " + this._list(f.slice(0, 6)) + (f.length > 6 ? ", and plenty of others" : "") + "." + you + "\u201d";
  },

  aboutEnemies: function (p) {
    var r = this._people(p).filter(function (q) { return Social.has(p, q, "rivalry"); }).map(function (q) { return q.first + " " + q.surname; });
    var cold = this._people(p).filter(function (q) { return !Social.has(p, q, "rivalry") && Social.opinion(p, q) <= -20; }).map(function (q) { return q.first; });
    var you = Social.playerHas(p, "rivalry") ? " Present company included." : "";
    if (!r.length && !cold.length) { return "\u201cEnemies? No, I get along with everyone, more or less." + you + "\u201d"; }
    return "\u201c" + (r.length ? "Don't get me started on " + this._list(r) + "." : "") + (cold.length ? " I'm not fond of " + this._list(cold.slice(0, 4)) + " either." : "") + you + "\u201d";
  },

  greeting: function (p) {
    var s = Social.opinion(p, "player");
    if (Social.playerHas(p, "romantic")) { return "There you are! I was hoping you'd come by."; }
    if (Social.playerHas(p, "rivalry")) { return "You again. What do you want?"; }
    if (p.role === "child") { return Villager.KIDS[Math.floor(ROT.RNG.getUniform() * Villager.KIDS.length)]; }
    if (s >= 20) { return "Good to see you, friend."; }
    if (s <= -20) { return "Oh. It's you."; }
    var town = p.level.poi;
    if (town && town.stock && ROT.RNG.getUniform() < 0.5) { return Villager.townTalk(town); }
    return Villager.LINES[Math.floor(ROT.RNG.getUniform() * Villager.LINES.length)];
  },

  reply: function (p, choice, outcome) {
    var lines = {
      compliment: ["Oh, stop it. But thank you!", "That's kind of you to say.", "Well! You've made my day."],
      smalltalk: ["Mm. Could rain later.", "Busy week. Same as ever.", "Have you tried the stew at the tavern?"],
      insult: ["How dare you!", "I'll remember that.", "Get out of my sight."],
      flirt: Social.playerHas(p, "romantic") ? ["Come here, you.", "I missed you too."] : ["Oh! I... well, that's forward of you.", "You're sweet. Keep talking."]
    }[choice];
    var line = lines[Math.floor(ROT.RNG.getUniform() * lines.length)];
    var s = Social.shown(p, "player");
    return "“" + line + "” (" + p.first + " " + Social.feeling(s) + ": " + (s > 0 ? "+" : "") + s + ")";
  },

  // ---- Companions ----

  companion: function (p, said) {
    this.who = p;
    var self = this;
    var st = p.stats;
    var title = p.name + " · companion · HP " + st.hp + "/" + st.maxHp + (p.downed ? " · DOWNED" : "");
    var b = Companion.BEHAVIOURS[p.behaviour];
    var choices = [];
    var potions = Game.player.inventory.count("potion_heal");
    if (p.downed) {
      choices.push({ label: "Give them a healing potion", note: potions + " in your bag", disabled: !potions, act: function () { Companion.givePotion(p); self.companion(p); } });
      choices.push({ label: "Bandage their wounds", note: "10 minutes, 1d4 HP", act: function () { Companion.bandage(p); self.companion(p); } });
    } else {
      choices.push({ label: "Let me see your gear", act: function () { self.close(); InventoryUI.openCompanion(p); } });
      Object.keys(Companion.BEHAVIOURS).forEach(function (k) {
        var bb = Companion.BEHAVIOURS[k];
        choices.push({ label: bb.name, disabled: p.behaviour === k, note: p.behaviour === k ? "doing this now" : null,
          act: function () { p.behaviour = k; self.companion(p, "“" + { close: "I'll stick by you.", roam: "I'll keep an eye out nearby.", clear: "Leave it to me. I'll clear them all out.", behind: "Right behind you. I'll keep out of their reach." }[k] + "”"); } });
      });
      if (st.hp < st.maxHp) {
        choices.push({ label: "Have one of my healing potions", note: potions + " in your bag", disabled: !potions, act: function () { Companion.givePotion(p); self.companion(p); } });
      }
      if (p.opinions) { choices.push({ label: "Ask about...", note: "their town, family, friends, enemies", act: function () { self.ask(p); } }); }
      choices.push({ label: "Go home", note: "back to " + p.homeLevel.townName, act: function () { self.close(); Companion.dismiss(p); } });
    }
    choices.push({ label: "Carry on", act: function () { self.close(); } });
    var info = "Now: " + b.name.toLowerCase() + " · AC " + p.getAC() + " · " + Companion.attackOf(p).name + " · potions in their bag: " + p.inventory.count("potion_heal") +
      (p.opinions ? " · " + Social.describe(p) : "");
    this.show(title, said || (p.downed ? "“Ugh... help me up...”" : "“What's the plan?”"), info, choices);
  }
};
