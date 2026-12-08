// The caravan and ship window (V), and the services in town: the stables, the shipyard and the
// hiring board in the tavern (src/systems/Vehicles.js has the rules).
//   - One tab per outfit you own (caravans and ships), wherever they are.
//   - Positions: each role with who's in it, their skill and what it does. Pick anyone from the
//     drop-down: you, your companions (they keep following you when you leave the caravan or the
//     ship; their role only counts while you're with it) or hired hands (they stay with it).
//   - Hired hands: wages, skills, traits; dismiss them.
//   - Animals and carts (each animal's stats, condition, value and job) or the ship's particulars.
//   - Pace, seats, hold, guards and tonight's risk, daily costs, the ledger, and (in a town) the
//     market for the hold's trade goods.
var FleetUI = {
  el: null,
  sel: null, // the outfit shown

  isOpen: function () { return !!this.el && !this.el.hidden; },

  init: function () {
    this.el = document.getElementById("fleet");
    var self = this;
    document.getElementById("fleet-close").addEventListener("click", function () { self.close(); });
  },

  toggle: function () { if (this.isOpen()) { this.close(); } else { this.open(); } },
  open: function (outfit) {
    if (outfit) { this.sel = outfit.id; }
    this.el.hidden = false;
    this.render();
  },
  close: function () {
    if (!this.el) { return; }
    this.el.hidden = true;
    if (Game.running) { Game.render(); }
  },

  town: function () { return Game.level && Game.level.name === "town" ? Game.level.poi : null; },
  _el: function (tag, cls, text) { var e = document.createElement(tag); if (cls) { e.className = cls; } if (text !== undefined) { e.textContent = text; } return e; },
  _btn: function (text, fn, disabled) {
    var b = this._el("button", "fbtn", text);
    b.disabled = !!disabled;
    var self = this;
    b.addEventListener("click", function () { fn(); self.render(); InventoryUI.refresh(); Game.render(); });
    return b;
  },

  where: function (o) {
    var V = Vehicles;
    if (o.state === "with") { return o.kind === "sea" ? "you're aboard" : "with you"; }
    if (o.state === "stabled") { return (typeof Estate !== "undefined" && Estate.ownStables(o.town) ? "in your own stables at " : "in the stables at ") + o.town.name; }
    if (o.state === "trading" && o.trip) { return "trading on its own: " + (o.trip.leg === "out" ? "on the way to " + o.trip.to.name : "on the way back from " + o.trip.to.name + " to " + o.trip.from.name); }
    if (o.state === "berthed") { return "berthed at " + o.town.name; }
    if (o.state === "aboard") { var s = V.outfits.filter(function (x) { return x.id === o.on; })[0]; return "aboard the " + (s ? s.name : "ship"); }
    var c = Game.overworld.cells[o.pos.join(",")];
    var land = Biomes.name(c && (c.bridgeOver || c.type)) || (c && V.isRiver(c) ? "river" : "");
    return (o.state === "anchored" ? "at anchor" : "left " + (c && c.road ? "on the road" : "in the wilds")) + " at " + o.pos.join(", ") + (land ? " (" + land.toLowerCase() + ")" : "");
  },
  label: function (o) {
    if (o.kind === "sea") { return "Δ " + o.name + " (" + Vehicles.SHIPS[o.type].name.toLowerCase() + ")"; }
    var n = o.animals.length, w = o.wagons.length;
    return "π " + o.name + " (" + (w ? w + " " + (w > 1 ? "vehicles" : Vehicles.LAND[o.wagons[0].kind].name.toLowerCase()) + ", " : "") + n + " animal" + (n === 1 ? "" : "s") + ")";
  },

  render: function () {
    if (!this.isOpen()) { return; }
    var V = Vehicles, self = this, body = document.getElementById("fleet-body");
    body.innerHTML = "";
    var tabs = this._el("div", "ftabs");
    V.outfits.forEach(function (o) {
      var b = self._el("button", "ftab" + (o.id === self.sel ? " on" : ""), self.label(o));
      b.title = self.where(o);
      b.addEventListener("click", function () { self.sel = o.id; self.render(); });
      tabs.appendChild(b);
    });
    body.appendChild(tabs);
    var o = V.outfits.filter(function (x) { return x.id === self.sel; })[0] || V.caravan() || V.ship() || V.outfits[0];
    if (o) { this.sel = o.id; tabs.querySelectorAll(".ftab").forEach(function (b, i) { b.classList.toggle("on", V.outfits[i] === o); }); }
    var t = this.town();
    // Services in town.
    var svc = this._el("div", "frow");
    if (t) {
      svc.append(this._btn("Stables", function () { self.close(); self.stables(t); }), this._btn("Hiring board", function () { self.close(); self.board(t); }));
      if (t.port) { svc.append(this._btn("Shipyard", function () { self.close(); self.shipyard(t); })); }
    }
    if (Dev.on) {
      svc.append(this._btn("Dev: wagon and 5 animals", function () { self.sel = V.devCaravan().id; }));
      svc.append(this._btn("Dev: crewed cog in a port", function () { var s = V.devShip("cog"); if (s) { self.sel = s.id; } }));
    }
    if (svc.childNodes.length) { body.appendChild(svc); }
    if (!o) {
      body.appendChild(this._el("p", "fnote", "You have no animals, carts or ships yet. Every town has stables (horses, donkeys, carts, wagons; carriages in the bigger towns). " +
        "Ports (∪ on the world map) have a shipyard. Hire hands on the tavern's hiring board: post a notice, and in the evening the innkeeper has a list of who's interested."));
      return;
    }
    document.getElementById("fleet-title").textContent = o.kind === "sea" ? "Ship and crew" : "Caravan";
    body.appendChild(this._head(o));
    body.appendChild(this._stats(o));
    body.appendChild(this._positions(o));
    body.appendChild(this._hands(o));
    body.appendChild(o.kind === "land" ? this._animals(o) : this._ship(o));
    var m = this._market(o);
    if (m) { body.appendChild(m); }
    body.appendChild(this._ledger(o));
  },

  _head: function (o) {
    var V = Vehicles, self = this, box = this._el("div", "fsec");
    var h = this._el("div", "fhead");
    h.append(this._el("span", "fname", o.name), this._el("span", "fwhere", " · " + this.where(o)));
    box.appendChild(h);
    var row = this._el("div", "frow"), t = this.town(), p = Game.player, ow = Game.overworld;
    var reach = V.holdsHere().indexOf(o) >= 0;
    row.append(this._btn("Open the hold (" + o.hold.slots.filter(Boolean).length + "/" + V.capacity(o) + ")", function () { self.close(); InventoryUI.openChest(o.hold); }, !reach));
    if (o.kind === "land") {
      var hereOw = Game.level === ow && o.pos && o.pos[0] === p.getX() && o.pos[1] === p.getY();
      if (o.state === "with" && Game.level === ow && !V.afloat()) { row.append(this._btn("Leave it here", function () { V.park(o); UI.show("You leave " + o.name.toLowerCase() + " here. Walk back onto it (π) and press E, or use this window, to take it on again."); })); }
      if ((o.state === "parked" && hereOw) || (o.state === "stabled" && (o.town === t || (Game.level === ow && Game.poiAt(p.getX(), p.getY()) === o.town)))) {
        row.append(this._btn("Take it with you" + (o.owed ? " (pay " + Math.ceil(o.owed) + " owed)" : ""), function () { var e = V.rejoin(o); UI.show(e || "You take " + o.name.toLowerCase() + " with you."); }));
      }
      if (o.state === "stabled" || o.state === "with") {
        var keep = this._el("label", "fopt");
        var box2 = this._el("input"); box2.type = "checkbox"; box2.checked = !!o.stay;
        box2.addEventListener("change", function () { o.stay = box2.checked; });
        keep.append(box2, document.createTextNode(" Leave it in the stables when I leave town"));
        row.appendChild(keep);
      }
      row.append(this._btn("Sort out the animals", function () { V.autoJobs(o); }));
      var biz = typeof Estate !== "undefined" && o.town && Estate.businessIn(o.town);
      if (biz && biz.home.addon === "stables" && (o.state === "stabled" || o.state === "trading")) { row.append(this._btn(o.state === "trading" ? "Its trip (business window)" : "Send it out to trade", function () { self.close(); EstateUI.open(biz); })); }
      if (t && (o.state === "with" || o.town === t) && V.repairCost(o) > 0) { row.append(this._btn("Repair the carts (" + V.repairCost(o) + " gold)", function () { var c = V.repairCost(o); if (V.pay(c)) { o.wagons.forEach(function (w) { w.cond = 100; }); } else { UI.show("That costs " + c + " gold."); } })); }
    } else {
      if (o.state !== "with") { row.append(this._btn("Go aboard", function () { var e = V.board(o); if (e) { UI.show(e); } else { self.close(); } })); }
      if (o.state === "with" && Game.level === ow) { row.append(this._btn("Drop anchor and go ashore", function () { var e = V.landing(); if (e) { UI.show(e); } })); }
      if (t && o.town === t && o.cond < 100) { row.append(this._btn("Repair the hull (" + V.repairCost(o) + " gold)", function () { var c = V.repairCost(o); if (V.pay(c)) { o.cond = 100; } else { UI.show("That costs " + c + " gold."); } })); }
    }
    var rn = this._btn("Rename", function () {
      // (Electron has no prompt(): each click picks another name.)
      o.name = o.kind === "sea" ? V.pick(V.SHIP_NAMES) : V.pick(["Your caravan", "The Long Road", "The Dust Train", "The Silk Line", "The Iron Wagons", "The Wanderers"]);
      if (o.kind === "sea") { o.hold.name = "Hold of the " + o.name; }
    });
    rn.title = "Pick another name";
    row.appendChild(rn);
    box.appendChild(row);
    if (o.owed) { box.appendChild(this._el("div", "fwarn", "You owe " + Math.ceil(o.owed) + " gold for " + (o.kind === "land" ? "stabling" : "the berth") + ".")); }
    return box;
  },

  _kv: function (grid, k, v, title) {
    var a = this._el("span", "fk", k), b = this._el("span", "fv", v);
    if (title) { b.title = title; }
    grid.append(a, b);
  },

  _stats: function (o) {
    var V = Vehicles, box = this._el("div", "fsec"), g = this._el("div", "fgrid");
    var cost = V.dailyCost(o);
    if (o.kind === "land") {
      // (as it would go with you along: you and your companions in their places)
      var f = function (gr) { var st = o.state; o.state = "with"; var r = V.landFactor(o, gr); o.state = st; return r; };
      var mins = function (gr, base) { return Math.max(1, Math.round(base * f(gr))) + " min"; };
      var S = Overworld.SCALE || 4, plain = Game.overworld.minutesPerTurn, road = Game.overworld.roadMinutes;
      this._kv(g, "Pace", "road " + mins("road", road) + " · open " + mins("open", plain) + " · rough x" + f("rough").toFixed(2) + " · fording x" + f("ford").toFixed(2) + "  (on foot: road " + road + ", plain " + plain + " min a square)");
      var st0 = o.state; o.state = "with"; var people = V.party(o).length; o.state = st0; var seats = V.seats(o);
      this._kv(g, "Seats", seats + " for " + people + " people" + (people > seats ? " — " + (people - seats) + " on foot, so everyone walks" : ""));
    } else {
      var d = V.SHIPS[o.type];
      var best = Math.min(V.shipMinutes(o, V.wind)), worst = V.shipMinutes(o, (V.wind + 4) % 8);
      this._kv(g, "Ship", d.name + ": " + d.desc);
      this._kv(g, "Draft", { river: "river (rivers, lakes, close inshore)", shallow: "shallow (rivers, lakes, coastal waters)", coastal: "coastal (lakes and coastal waters, not the deep ocean)", deep: "deep (any sea, ocean and trench, not rivers)" }[d.draft]);
      this._kv(g, "Speed", isFinite(best) ? Math.round(best * 10) / 10 + " min a square downwind, " + Math.round(worst * 10) / 10 + " upwind (wind towards the " + V.DIR_NAMES[V.wind] + "; walking the plain is " + Game.overworld.minutesPerTurn + ")" : V.canSail(o));
      this._kv(g, "Crew", V.members(o, "sailor").length + " sailors (needs " + d.crew[0] + ", room for " + d.crew[1] + ")" + (d.rowers[1] ? " · " + V.members(o, "rower").length + " rowers (needs " + d.rowers[0] + ", room for " + d.rowers[1] + ")" : "") + " · combat " + d.combat);
      this._kv(g, "Hull", Math.round(o.cond) + "%" + (o.cond < 30 ? " — leaking: slower" : "") + " · carries " + d.carries + " cart" + (d.carries === 1 ? "" : "s") + " or wagons (4 animals each)");
    }
    this._kv(g, "Hold", o.hold.slots.filter(Boolean).length + " of " + V.capacity(o) + " slots used");
    var gp = V.guardPower(o), need = V.GUARD_NEED[o.kind];
    this._kv(g, o.kind === "land" ? "Guards" : "Marines", gp + " of " + need + " needed to be safe when left" + " · risk tonight " + Math.round(V.risk(o) * 100) + "%" + (V.placeRisk(o) ? " (unguarded " + Math.round(V.placeRisk(o) * 100) + "%)" : ""));
    this._kv(g, "Daily cost", Math.ceil(cost.total) + " gold" + (cost.stable ? " · stabling " + Math.ceil(cost.stable) : "") + (cost.berth ? " · berth " + Math.ceil(cost.berth) : "") +
      (cost.upkeep ? " · upkeep " + Math.ceil(cost.upkeep) : "") + (cost.wages ? " · wages " + Math.ceil(cost.wages) : "") + (cost.fodder ? " · " + cost.fodder + " bales of fodder (or grazing)" : "") +
      (V.costMult(o) < 1 ? " · scribe saves " + Math.round((1 - V.costMult(o)) * 100) + "%" : ""));
    box.append(this._el("div", "fsub", "Overview"), g);
    return box;
  },

  // Everyone who could take a role: you, your companions, this outfit's hands.
  candidates: function (o) {
    var out = ["you"];
    Companion.list.forEach(function (c) { out.push(Vehicles.key(c)); });
    o.crew.forEach(function (k) { out.push(k); });
    return out;
  },

  _positions: function (o) {
    var V = Vehicles, self = this, box = this._el("div", "fsec");
    box.appendChild(this._el("div", "fsub", o.kind === "land" ? "Positions in the caravan" : "Crew positions"));
    var table = this._el("div", "froles");
    (o.kind === "land" ? V.LAND_ROLES : V.SEA_ROLES).forEach(function (r) {
      var R = V.ROLES[r], max = V.maxIn(o, r);
      if (!max) { return; }
      var row = self._el("div", "frole");
      var name = self._el("div", "frname", R.name + " (" + o.roles[r].length + "/" + max + ")");
      name.title = R.does;
      var does = self._el("div", "frdoes", R.does);
      var who = self._el("div", "frwho");
      o.roles[r].forEach(function (k) {
        var here = V.present(o, k);
        var chip = self._el("span", "fchip" + (here ? "" : " away") + (k.charAt(0) === "c" ? " comp" : k === "you" ? " you" : ""),
          V.name(k) + " " + V.skill(k, r) + (here ? "" : k === "you" ? " (not here)" : " (with you, not here)"));
        chip.title = "Skill " + V.skill(k, r) + "/10" + (V.hands[k] ? " · " + V.hands[k].wage + " gold a day" : "");
        var x = self._el("button", "fx", "×");
        x.title = "Take them out of this role";
        x.addEventListener("click", function () { V.assign(o, k, null); self.render(); });
        chip.appendChild(x);
        who.appendChild(chip);
      });
      if (o.roles[r].length < max) {
        var s = self._el("select", "fsel");
        var first = self._el("option", "", "+ assign…"); first.value = "";
        s.appendChild(first);
        self.candidates(o).forEach(function (k) {
          if (o.roles[r].indexOf(k) >= 0) { return; }
          var cur = V.roleOf(o, k);
          var opt = self._el("option", "", V.name(k) + " — " + r + " skill " + V.skill(k, r) + (V.hands[k] ? " (a " + V.ROLES[V.hands[k].role].name.toLowerCase().replace(/s( \/.*)?$/, "") + ")" : k === "you" ? "" : " (companion)") + (cur ? ", now " + cur : ""));
          opt.value = k;
          s.appendChild(opt);
        });
        s.addEventListener("change", function () { if (s.value) { var e = V.assign(o, s.value, r); if (e) { UI.show(e); } self.render(); } });
        who.appendChild(s);
      }
      row.append(name, who, does);
      table.appendChild(row);
    });
    box.appendChild(table);
    return box;
  },

  _hands: function (o) {
    var V = Vehicles, self = this, box = this._el("div", "fsec");
    box.appendChild(this._el("div", "fsub", "Hired hands (" + o.crew.length + ")" + (o.crew.length ? "" : " — hire them on a tavern's hiring board")));
    o.crew.forEach(function (k) {
      var h = V.hands[k];
      if (!h) { return; }
      var row = self._el("div", "fline");
      row.append(self._el("span", "", h.name + ", " + h.age + " · " + V.ROLES[h.role].name.toLowerCase() + " " + V.stars(Math.ceil(h.skill / 2)) + " (" + h.skill + ") · " + h.wage + " gold a day · " + h.trait +
        (V.roleOf(o, k) && V.roleOf(o, k) !== h.role ? " · working as " + V.roleOf(o, k) : !V.roleOf(o, k) ? " · no position" : "")));
      row.appendChild(self._btn("Dismiss", function () { V.dismiss(o, k); }));
      box.appendChild(row);
    });
    return box;
  },

  _animals: function (o) {
    var V = Vehicles, self = this, box = this._el("div", "fsec"), t = this.town();
    box.appendChild(this._el("div", "fsub", "Carts and wagons (" + o.wagons.length + ")"));
    o.wagons.forEach(function (w, i) {
      var d = V.LAND[w.kind], team = V.teamOf(o, w);
      box.appendChild(self._el("div", "fline", d.name + " " + (i + 1) + ": team " + team.length + " (needs " + d.team[0] + "-" + d.team[1] + ", pull " + team.reduce(function (n, a) { return n + a.str; }, 0) + "/" + d.pull + ") · seats " + d.seats +
        " · hold " + d.cargo + " · condition " + Math.round(w.cond) + "%" + (i >= V.members(o, "driver").length ? " · no driver!" : "")));
    });
    box.appendChild(this._el("div", "fsub", "Animals (" + o.animals.length + ")"));
    o.animals.forEach(function (a) {
      var row = self._el("div", "fline" + (V.noble(a) ? " noble" : ""));
      row.appendChild(self._el("span", "", V.animalText(a) + " · condition " + Math.round(a.cond) + "% · worth " + V.value(a) + "g" + (a.foalDue ? " · in foal (due day " + a.foalDue + ")" : "") + (a.dam ? " · by " + a.sire + " out of " + a.dam : "")));
      if (V.grown(a)) {
        var s = self._el("select", "fsel");
        var opts = [["ride", "ridden"], ["pack", "carrying packs"], ["rest", "resting"]].concat(o.wagons.map(function (w, i) { return ["team:" + w.id, "pulling the " + V.LAND[w.kind].name.toLowerCase() + " " + (i + 1)]; }));
        opts.forEach(function (op) { var e = self._el("option", "", op[1]); e.value = op[0]; if (a.job === op[0]) { e.selected = true; } s.appendChild(e); });
        s.addEventListener("change", function () { a.job = s.value; V.resizeHold(o); self.render(); });
        row.appendChild(s);
      }
      if (t && (o.state === "with" || o.town === t)) { row.appendChild(self._btn("Sell (" + Math.floor(V.value(a) * 0.6) + "g)", function () { V.sellAnimal(o, a); })); }
      box.appendChild(row);
    });
    return box;
  },

  _ship: function (o) {
    var V = Vehicles, d = V.SHIPS[o.type], box = this._el("div", "fsec");
    box.appendChild(this._el("div", "fsub", "The ship"));
    box.appendChild(this._el("div", "fline", d.name + " · " + (d.sail && d.oars ? "sail and oars" : d.sail ? "sail" + (d.battened ? " (battened)" : "") : "oars") + " · hold " + d.cargo + " slots · combat " + d.combat +
      " · berth size " + d.berth + " (" + 2 * d.berth + " gold a day in port) · upkeep " + d.upkeep + " gold a day · worth " + d.price + " gold"));
    var c = V.carried(o);
    if (c) { box.appendChild(this._el("div", "fline", "Aboard: " + this.label(c))); }
    return box;
  },

  // In a town (or by a caravan you can trade with): trade goods straight into and out of the hold.
  _market: function (o) {
    var V = Vehicles, self = this, t = this.town();
    if (!t || !t.stock || V.holdsHere().indexOf(o) < 0) { return null; }
    var m = Economy.townMarket(t), box = this._el("div", "fsec");
    box.appendChild(this._el("div", "fsub", "Market at " + t.name + " (into and out of the hold)" + (V.tradeEdge() ? " — your merchant gets " + Math.round(V.tradeEdge() * 100) + "% better prices" : "")));
    Economy.GOODS.forEach(function (g) {
      var row = self._el("div", "fline");
      row.appendChild(self._el("span", "", Items.get(g).name + ": buy " + Economy.marketBuyPrice(m, g) + "g, sell " + Economy.marketSellPrice(m, g) + "g · town has " + Math.floor(t.stock[g]) + " · in the hold " + o.hold.count(g)));
      row.appendChild(self._btn("Buy 10", function () { var n = V.holdBuy(o, m, g, 10); UI.show(n ? "You buy " + n + " into the hold." : "Can't buy any (gold, the town's stock, or room in the hold)."); }));
      row.appendChild(self._btn("Sell all", function () { var n = V.holdSell(o, m, g); UI.show(n ? "You sell " + n + " from the hold." : "Nothing to sell."); }, !o.hold.count(g)));
      box.appendChild(row);
    });
    return box;
  },

  _ledger: function (o) {
    var box = this._el("div", "fsec");
    box.appendChild(this._el("div", "fsub", "Ledger" + (Vehicles.best(o, "scribe") ? " (kept by your scribe)" : "")));
    var lines = Vehicles.ledger.slice(-8).reverse();
    if (!lines.length) { box.appendChild(this._el("div", "fline dim", "Nothing yet.")); }
    lines.forEach(function (l) { box.appendChild(FleetUI._el("div", "fline dim", "Day " + l.day + ": " + l.text)); });
    return box;
  },

  // ---- Services (dialogues) ----

  // Walked into a desk or the board in town (Tiles[...].use).
  use: function (kind) {
    var t = this.town();
    if (!t) { return; }
    if (kind === "stables") { this.stables(t); } else if (kind === "shipyard") { this.shipyard(t); } else if (kind === "notices") { this.board(t); }
    else if (typeof Estate !== "undefined") { Estate.useTile(kind); } // the steward's desk, your office desk
  },

  stables: function (t, said) {
    var V = Vehicles, self = this, m = V.market(t), c = V.outfits.filter(function (o) { return o.kind === "land" && (o.state === "with" || (o.town === t && o.state === "stabled")); })[0];
    var choices = [
      { label: "Buy an animal", note: m.animals.length + " for sale", act: function () { self._buyAnimal(t); } },
      { label: "Buy a cart, wagon or carriage", act: function () { self._buyVehicle(t); } },
      { label: "Buy fodder", note: "10 bales for 3 gold, into your caravan's hold or your bag", act: function () {
        if (!V.pay(3)) { return self.stables(t, "“Three gold for ten bales.”"); }
        var left = c ? c.hold.add("fodder", 10) : 10;
        if (left) { left = Game.player.inventory.add("fodder", left); }
        InventoryUI.refresh();
        self.stables(t, "“There you go.”" + (left ? " (" + left + " didn't fit anywhere.)" : ""));
      } },
      { label: "Breed one of your mares", disabled: !c || !c.animals.some(function (a) { return a.sex === "mare" && V.grown(a) && !a.foalDue; }), act: function () { self._breed(t, c); } },
      { label: "Your caravan", disabled: !c, act: function () { self.close(); Dialogue.close(); self.open(c); } },
      { label: "Leave", act: function () { Dialogue.close(); } }
    ];
    Dialogue.who = null;
    Dialogue.show("Stables of " + t.name, said || "“Horses, donkeys, carts. Stabling's " + V.STABLE_FEE.horse + " gold a day a horse, " + V.STABLE_FEE.donkey + " a donkey, feed and grooming included. My stud's " + m.stud.name + ".”",
      "Your gold: " + V.gold() + (c ? " · your caravan here: " + c.animals.length + " animals, " + c.wagons.length + " vehicles" : ""), choices);
  },
  _buyAnimal: function (t) {
    var V = Vehicles, self = this, m = V.market(t);
    var choices = m.animals.map(function (a, i) {
      return { label: V.animalText(a), note: V.value(a) + " gold" + (V.noble(a) ? ", noble" : ""), act: function () { var e = V.buyAnimal(t, i); self._buyAnimal(t); if (e) { UI.show(e); } } };
    });
    choices.push({ label: "Back", act: function () { self.stables(t); } });
    Dialogue.show("Stables of " + t.name + ": for sale", "SPD is pace, STR pulling and carrying, END stamina in rough country. Stars grade the three together.", "Your gold: " + V.gold(), choices);
  },
  _buyVehicle: function (t) {
    var V = Vehicles, self = this, m = V.market(t);
    var choices = m.vehicles.map(function (k) {
      var d = V.LAND[k];
      return { label: d.name, note: d.price + " gold · " + d.team[0] + (d.team[1] > d.team[0] ? "-" + d.team[1] : "") + " animals · " + d.seats + " seats · hold " + d.cargo + " · upkeep " + d.upkeep + "/day",
        act: function () { var e = V.buyVehicle(t, k); self._buyVehicle(t); UI.show(e || "Bought: it's in the stables yard with your animals."); } };
    });
    choices.push({ label: "Back", act: function () { self.stables(t); } });
    Dialogue.show("Wainwright at " + t.name, "Wheels are quick on roads and slow off them. Each needs a driver and a team.", "Your gold: " + V.gold(), choices);
  },
  _breed: function (t, c, mare) {
    var V = Vehicles, self = this, m = V.market(t);
    if (!mare) {
      var choices = c.animals.filter(function (a) { return a.sex === "mare" && V.grown(a) && !a.foalDue; }).map(function (a) {
        return { label: V.animalText(a), act: function () { self._breed(t, c, a); } };
      });
      choices.push({ label: "Back", act: function () { self.stables(t); } });
      return Dialogue.show("Breeding at " + t.name, "Which mare?", "A foal comes in " + V.GESTATION + " days and can work after " + V.GROWN + ". It takes after both parents; two 4-star parents start a line that makes noble horses.", choices);
    }
    var sires = c.animals.filter(function (a) { return a.sex === "stallion" && V.grown(a) && a.species === mare.species; });
    var ch = sires.map(function (s) { return { label: "Your " + V.animalText(s), note: V.BREED_FEE + " gold", act: function () { var e = V.breed(c, mare, s, V.BREED_FEE); self.stables(t, e || "“She's in foal. Due day " + mare.foalDue + ".”"); } }; });
    if (m.stud.species === mare.species) {
      ch.push({ label: "The stable's stud: " + V.animalText(m.stud), note: V.studFee(m.stud) + " gold", act: function () { var e = V.breed(c, mare, m.stud, V.studFee(m.stud)); self.stables(t, e || "“She's in foal. Due day " + mare.foalDue + ".”"); } });
    }
    ch.push({ label: "Back", act: function () { self._breed(t, c); } });
    Dialogue.show("Breeding " + mare.name, "Which stallion?", "Foal stats: the parents' average, give or take a little (a little better in a stable).", ch);
  },

  shipyard: function (t, said) {
    var V = Vehicles, self = this, m = V.market(t);
    var mine = V.outfits.filter(function (o) { return o.kind === "sea" && o.town === t && o.state === "berthed"; });
    var choices = m.ships.map(function (k) {
      var d = V.SHIPS[k];
      return { label: "Buy a " + d.name.toLowerCase(), note: d.price + " gold · " + d.draft + " draft · hold " + d.cargo + " · crew " + d.crew[0] + "-" + d.crew[1] + (d.rowers[0] ? " + " + d.rowers[0] + " rowers" : "") + " · combat " + d.combat,
        act: function () { var e = V.buyShip(t, k); self.shipyard(t, e ? "“" + e + "”" : "“She's yours: at the berth now. You'll want a crew: the tavern's hiring board.”"); } };
    });
    mine.forEach(function (s) {
      if (s.cond < 100) { choices.push({ label: "Repair the " + s.name, note: V.repairCost(s) + " gold", act: function () { var c = V.repairCost(s); if (V.pay(c)) { s.cond = 100; } self.shipyard(t); } }); }
      choices.push({ label: "Sell the " + s.name, note: Math.floor(V.SHIPS[s.type].price * 0.6 * s.cond / 100) + " gold", act: function () {
        Game.player.inventory.add("gold", Math.floor(V.SHIPS[s.type].price * 0.6 * s.cond / 100));
        s.crew.slice().forEach(function (k) { V.dismiss(s, k); });
        V.outfits.splice(V.outfits.indexOf(s), 1);
        self.shipyard(t, "“A fair price for her.”");
      } });
    });
    choices.push({ label: "Leave", act: function () { Dialogue.close(); } });
    Dialogue.who = null;
    Dialogue.show("Shipyard of " + t.name, said || "“" + (t.port.kind === "river" ? "River craft only, mind." : t.port.kind === "lake" ? "Boats for the lake." : "What'll it be?") + " Berths are 2 gold a day per size.”", "Your gold: " + V.gold(), choices);
  },

  // The hiring board in the tavern: post notices in the day, see who's interested in the evening.
  board: function (t, said) {
    var V = Vehicles, self = this;
    var mine = (V.notices[t.name] || []).filter(function (n) { return n.day === Clock.day(); });
    var apps = V.eveningNow() ? V.applicants(t) : [];
    var choices = [];
    if (apps.length) { choices.push({ label: "See who's interested", note: apps.length + " applicants", act: function () { self.applicants(t); } }); }
    choices.push({ label: "Post a notice for land hands", note: "leader, merchant, drivers, guides, guards, scribe, porters", act: function () { self._post(t, V.LAND_ROLES); } });
    if (typeof Estate !== "undefined" && Estate.businesses.length) {
      choices.push({ label: "Post a notice for business staff", note: "manager, clerk, stablehands, smiths, crafters, shop hands", act: function () { self._post(t, Estate.BIZ_ROLES); } });
    }
    choices.push({ label: "Post a notice for a ship's crew", note: "captain, navigator, bosun, cook, sailors, rowers, marines" + (t.port ? "" : " (few sailors this far from the sea)"), act: function () { self._post(t, V.SEA_ROLES); } });
    choices.push({ label: "Leave", act: function () { Dialogue.close(); } });
    Dialogue.who = null;
    Dialogue.show("Hiring board at the " + t.name + " tavern", said || (mine.length ? "Your notices today: " + mine.map(function (n) { return V.ROLES[n.role].name.toLowerCase() + " (" + V.WAGE_LEVELS[n.level].name.toLowerCase() + " pay)"; }).join(", ") + "." +
      (V.eveningNow() ? "" : " The innkeeper will have a list of who's interested this evening (after 18:00), before you turn in.") : "Pin up a notice (1 gold). Whoever's interested asks the innkeeper during the day; in the evening you get the list."), "It's " + Clock.text() + ".", choices);
  },
  _post: function (t, roles) {
    var V = Vehicles, self = this;
    var choices = roles.map(function (r) {
      return { label: V.ROLES[r].name, note: "about " + V.wage(r, 5) + " gold a day for an average hand", act: function () {
        Dialogue.show("Notice: " + V.ROLES[r].name, "What pay do you offer? Better pay brings better people, and they'll ask more.", null, V.WAGE_LEVELS.map(function (lv, i) {
          return { label: lv.name + " pay", act: function () { var e = V.postNotice(t, r, i); self.board(t, e || "You pin up the notice."); } };
        }).concat([{ label: "Back", act: function () { self._post(t, roles); } }]));
      } };
    });
    choices.push({ label: "Back", act: function () { self.board(t); } });
    Dialogue.show("Post a notice", "Who are you looking for?", null, choices);
  },
  // The evening's list. then: what to do after (going to bed).
  applicants: function (t, then) {
    var V = Vehicles, self = this, apps = V.applicants(t);
    var hire = function (h) {
      if (V.ROLES[h.role].biz) {
        var b = Estate.businessFor(t);
        if (!b) { return "They'd want to know which business. Form one with a city's steward first."; }
        if (!V.pay(h.wage)) { return h.name + " wants the first day's pay up front (" + h.wage + " gold)."; }
        Estate.hire(b, h);
        return null;
      }
      var o = V.outfitFor(h.role, t);
      if (!o) { return "They'd want to know which ship. Buy or bring one here first."; }
      if (!V.pay(h.wage)) { return h.name + " wants the first day's pay up front (" + h.wage + " gold)."; }
      V.hire(o, h);
      return null;
    };
    var choices = apps.slice(0, 24).map(function (h) {
      return { label: h.name + " (" + h.age + "), " + V.ROLES[h.role].name.toLowerCase().replace(/ \/.*$/, ""), note: "skill " + h.skill + " " + V.stars(Math.ceil(h.skill / 2)) + ", " + h.wage + " gold a day, " + h.trait,
        act: function () { var e = hire(h); self.applicants(t, then); if (e) { UI.show(e); } else { UI.show("You hire " + h.name + "."); } } };
    });
    if (apps.length > 1) { choices.push({ label: "Hire them all", note: apps.reduce(function (n, h) { return n + h.wage; }, 0) + " gold a day", act: function () { var e = null; apps.forEach(function (h) { e = e || hire(h); }); self.applicants(t, then); if (e) { UI.show(e); } } }); }
    choices.push(then ? { label: "Go to bed", act: function () { Dialogue.close(); then(); } } : { label: "Done", act: function () { Dialogue.close(); } });
    Dialogue.who = null;
    Dialogue.show("Applicants at the " + t.name + " tavern", apps.length ? "The innkeeper hands you the list: who came asking about your notices today, what they can do, and what they want." : "Nobody else came asking.",
      "The first day's pay is up front; after that wages come out of your purse at midnight. Better people ask more, and do a little more.", choices);
  }
};
