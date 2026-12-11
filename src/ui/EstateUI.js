// Your homes and businesses window (H), the steward's dialogues, and the market report
// (src/systems/Estate.js has the rules). Laid out like the caravan window (src/ui/FleetUI.js):
//   - A tab for each home you own (and its business), and a Markets tab.
//   - The business: its coffers, what it makes a day, positions (pick hired hands or your
//     companions from the drop-down; companions stay and work there), staff, merchant caravans
//     in your stables (send one off to a town to trade on its own), and the ledger.
var EstateUI = {
  el: null,
  sel: null, // home id, or "market"

  isOpen: function () { return !!this.el && !this.el.hidden; },
  init: function () {
    this.el = document.getElementById("estate");
    var self = this;
    document.getElementById("estate-close").addEventListener("click", function () { self.close(); });
  },
  toggle: function () { if (this.isOpen()) { this.close(); } else { this.open(); } },
  open: function (what) {
    if (what === "market") { this.sel = "market"; }
    else if (what && what.home) { this.sel = what.home.id; }
    else if (what && what.plot) { this.sel = what.id; }
    Dialogue.close();
    this.el.hidden = false;
    this.render();
  },
  close: function () {
    if (!this.el) { return; }
    this.el.hidden = true;
    if (Game.running) { Game.render(); }
  },
  town: function () { return Game.level && Game.level.name === "town" ? Game.level.poi : null; },
  _el: function (t, c, x) { return FleetUI._el(t, c, x); },
  _btn: function (text, fn, disabled) {
    var b = this._el("button", "fbtn", text), self = this;
    b.disabled = !!disabled;
    b.addEventListener("click", function () { fn(); self.render(); InventoryUI.refresh(); Game.render(); });
    return b;
  },
  _kv: function (g, k, v) { FleetUI._kv(g, k, v); },

  render: function () {
    if (!this.isOpen()) { return; }
    var E = Estate, self = this, body = document.getElementById("estate-body");
    body.innerHTML = "";
    var tabs = this._el("div", "ftabs");
    E.homes.forEach(function (h) {
      var b = self._el("button", "ftab" + (h.id === self.sel ? " on" : ""), "⌂ " + h.town.name + (h.business ? " · " + h.business.name : ""));
      b.addEventListener("click", function () { self.sel = h.id; self.render(); });
      tabs.appendChild(b);
    });
    var mk = this._el("button", "ftab" + (this.sel === "market" ? " on" : ""), "Markets");
    mk.addEventListener("click", function () { self.sel = "market"; self.render(); });
    tabs.appendChild(mk);
    body.appendChild(tabs);
    if (Dev.on) {
      var dv = this._el("div", "frow");
      ["stables", "armory", "craft"].forEach(function (k) {
        dv.appendChild(self._btn("Dev: home + office + " + k + " + business", function () { var e = E.devHome(k); if (e) { UI.show(e); } else { var t = Game.level.poi && Game.level.poi.capital ? Game.level.poi : Economy.factions[0].capital; self.sel = E.homeIn(t).id; } }));
      });
      body.appendChild(dv);
    }
    var h = E.homes.filter(function (x) { return x.id === self.sel; })[0];
    if (this.sel !== "market" && !h) { h = E.homes[0]; if (h) { this.sel = h.id; } else { this.sel = "market"; } }
    document.getElementById("estate-title").textContent = this.sel === "market" ? "Markets" : "Home and business";
    if (this.sel === "market") {
      if (!E.homes.length) { body.appendChild(this._el("p", "fnote", "You don't own a home yet. Every capital has a steward (in the Steward's Office by the square) who sells homes to people of good character: you'll need " + E.REFERENCES + " friends to vouch for you, and " + E.HOME_PRICE + " gold.")); }
      body.appendChild(this._markets());
      return;
    }
    body.appendChild(this._home(h));
    if (h.business) {
      var b = h.business;
      body.appendChild(this._overview(b));
      body.appendChild(this._positions(b));
      body.appendChild(this._staff(b));
      if (h.addon === "stables") { body.appendChild(this._caravans(b)); }
      body.appendChild(this._ledger(b));
    }
  },

  _home: function (h) {
    var E = Estate, self = this, box = this._el("div", "fsec"), b = h.business, here = this.town() === h.town;
    var hd = this._el("div", "fhead");
    hd.append(this._el("span", "fname", b ? b.name : "Your house in " + h.town.name), this._el("span", "fwhere", " · " + h.town.name + ", " + EstateUI.plotWhere(h.plot) + (here ? " (you're in the city)" : "")));
    box.appendChild(hd);
    var g = this._el("div", "fgrid");
    this._kv(g, "House", "a bed (sleep for nothing) and a chest");
    this._kv(g, "Office", h.office ? "built: " + E.BUILD.office.does : "an empty lot — the steward's builders put one up for " + E.BUILD.office.price + " gold");
    this._kv(g, "Add-on", h.addon ? E.BUILD[h.addon].name + ": " + E.BUILD[h.addon].does : "an empty lot — stables, an armory or a craft shop (ask the steward)");
    if (b) { this._kv(g, "Coffers", Math.floor(b.purse) + " gold"); }
    else if (h.office) { this._kv(g, "Business", "none yet: petition the steward for a charter (" + E.CHARTER + " gold)"); }
    box.appendChild(g);
    if (b) {
      var row = this._el("div", "frow");
      row.append(this._btn("Take 100 gold out", function () { E.withdraw(b, 100); }, !here || b.purse < 1),
        this._btn("Take it all", function () { E.withdraw(b, Math.floor(b.purse)); }, !here || b.purse < 1),
        this._btn("Put 100 gold in", function () { E.deposit(b, 100); }, !here || E.gold() < 1));
      if (h.saleChest) { row.append(this._btn("Open the sale chest", function () { self.close(); InventoryUI.openChest(h.saleChest); }, !here)); }
      if (!here) { row.append(this._el("span", "fopt", "(money and chests only in " + h.town.name + ")")); }
      box.appendChild(row);
    }
    return box;
  },

  _overview: function (b) {
    var E = Estate, h = b.home, box = this._el("div", "fsec"), g = this._el("div", "fgrid");
    var o = E.output(b), sales = h.saleChest ? E.salesPerDay(b) : 0, wages = E.wages(b);
    if (h.addon === "armory" || h.addon === "craft") {
      this._kv(g, "Workshop", o.gross ? "about " + Math.round(o.gross) + " gold of " + (h.addon === "armory" ? "gear" : "goods") + " a day, using " + o.qty.toFixed(2) + " " + Economy.GOOD_NAMES[o.good] + " (" + Math.round(o.cost) + " gold at today's price)" : "idle: nobody in the " + (h.addon === "armory" ? "smiths'" : "crafters'") + " positions");
      var stock = h.saleChest ? h.saleChest.slots.filter(function (s) { return s && E.sellable(h, s.id); }) : [];
      var worth = stock.reduce(function (n, s) { return n + E.saleValue(b, s); }, 0);
      this._kv(g, "Shop", sales ? "up to " + sales + " sale" + (sales > 1 ? "s" : "") + " a day at " + Math.round(E.saleShare(b) * 100) + "% of the price · in the sale chest: " + stock.length + " lots worth about " + worth + " gold" : "nobody to sell: put a shop hand (or a manager) in");
    }
    if (h.addon === "stables") { this._kv(g, "Stables", "your caravans stay here for nothing" + (E.power(b, "stablehand") ? "; stablehands rest the animals and mend the carts" : "")); }
    this._kv(g, "Wages", Math.ceil(wages) + " gold a day" + (E.costMult(b) < 1 ? " (clerk saves " + Math.round((1 - E.costMult(b)) * 100) + "%)" : ""));
    var net = o.gross - o.cost - wages;
    this._kv(g, "A day, about", (net >= 0 ? "+" : "") + Math.round(net) + " gold (workshop less wages; sales and trade on top)");
    this._kv(g, "Earned so far", Math.round(b.made.gear + b.made.craft) + " made in house · " + b.made.sales + " from sales · " + Math.round(b.made.trade) + " taken in by caravans");
    box.append(this._el("div", "fsub", "Overview"), g);
    return box;
  },

  // Everyone who could take a position: companions with you, the business's hands, companions working there.
  candidates: function (b) {
    var out = [];
    Companion.list.forEach(function (c) { out.push(Vehicles.key(c)); });
    b.crew.forEach(function (k) { out.push(k); });
    for (var k in Estate.staff) { if (Estate.staff[k].stationed === b.id && out.indexOf(k) < 0) { out.push(k); } }
    return out;
  },
  candName: function (k) {
    var p = Estate.person(k) || Companion.list.filter(function (c) { return Vehicles.key(c) === k; })[0];
    return p ? p.name : "?";
  },
  candSkill: function (k, role) {
    if (Estate.person(k)) { return Estate.skill(k, role); }
    var c = Companion.list.filter(function (x) { return Vehicles.key(x) === k; })[0];
    if (!c) { return 0; }
    var ab = c.stats && c.stats.abilities ? c.stats.abilities[Estate.ROLES[role].ability] : 10;
    return Vehicles.clamp(Math.round((ab - 4) / 1.4), 1, 10);
  },

  _positions: function (b) {
    var E = Estate, self = this, box = this._el("div", "fsec");
    box.appendChild(this._el("div", "fsub", "Positions in the business"));
    var table = this._el("div", "froles");
    E.roles(b).forEach(function (r) {
      var R = E.ROLES[r], row = self._el("div", "frole");
      var name = self._el("div", "frname", R.name + " (" + b.roles[r].length + "/" + R.max + ")");
      name.title = R.does;
      var who = self._el("div", "frwho");
      b.roles[r].forEach(function (k) {
        var comp = !!E.staff[k];
        var chip = self._el("span", "fchip" + (comp ? " comp" : ""), E.name(k) + " " + E.skill(k, r));
        chip.title = "Skill " + E.skill(k, r) + "/10" + (Vehicles.hands[k] ? " · " + Vehicles.hands[k].wage + " gold a day" : " · your companion, working here");
        var x = self._el("button", "fx", "×");
        x.title = "Take them out of this position";
        x.addEventListener("click", function () { E.assign(b, k, null); self.render(); });
        chip.appendChild(x);
        who.appendChild(chip);
      });
      if (b.roles[r].length < R.max) {
        var s = self._el("select", "fsel");
        var first = self._el("option", "", "+ assign…"); first.value = "";
        s.appendChild(first);
        self.candidates(b).forEach(function (k) {
          if (b.roles[r].indexOf(k) >= 0) { return; }
          var cur = E.roleOf(b, k), h = Vehicles.hands[k];
          var opt = self._el("option", "", self.candName(k) + " — " + r + " skill " + self.candSkill(k, r) + (h ? " (a " + Vehicles.ROLES[h.role].name.toLowerCase().replace(/s$/, "") + ")" : E.staff[k] ? " (companion, working here)" : " (companion: stays here to work)") + (cur ? ", now " + cur : ""));
          opt.value = k;
          s.appendChild(opt);
        });
        s.addEventListener("change", function () { if (s.value) { var e = E.assign(b, s.value, r); if (e) { UI.show(e); } self.render(); InventoryUI.refresh(); Game.render(); } });
        who.appendChild(s);
      }
      row.append(name, who, self._el("div", "frdoes", R.does));
      table.appendChild(row);
    });
    box.appendChild(table);
    box.appendChild(this._el("div", "fline dim", "Hire staff on any tavern's hiring board (\"Post a notice for business staff\"). Companions you put in a position stay here and work, instead of following you."));
    return box;
  },

  _staff: function (b) {
    var E = Estate, self = this, box = this._el("div", "fsec"), here = this.town() === b.home.town;
    var comps = Object.keys(E.staff).filter(function (k) { return E.staff[k].stationed === b.id; });
    box.appendChild(this._el("div", "fsub", "Staff (" + (b.crew.length + comps.length) + ")"));
    b.crew.forEach(function (k) {
      var h = Vehicles.hands[k];
      if (!h) { return; }
      var row = self._el("div", "fline");
      row.append(self._el("span", "", h.name + ", " + h.age + " · " + E.ROLES[h.role].name.toLowerCase() + " " + Vehicles.stars(Math.ceil(h.skill / 2)) + " (" + h.skill + ") · " + h.wage + " gold a day · " + h.trait +
        (E.roleOf(b, k) && E.roleOf(b, k) !== h.role ? " · working as " + E.roleOf(b, k) : !E.roleOf(b, k) ? " · no position" : "")));
      row.appendChild(self._btn("Dismiss", function () { E.dismiss(b, k); }));
      box.appendChild(row);
    });
    comps.forEach(function (k) {
      var p = E.staff[k], row = self._el("div", "fline");
      row.append(self._el("span", "", p.name + " · your companion · " + (E.roleOf(b, k) ? E.ROLES[E.roleOf(b, k)].name.toLowerCase() : "no position") + " · no wage"));
      row.appendChild(self._btn("Take them with you", function () { if (!Companion.recruit(p)) { UI.show(UI.lines.length ? UI.lines[0].text : "They can't come."); } }, !here || Companion.list.length >= Companion.MAX));
      row.appendChild(self._btn("Send them home", function () { E.release(p, false); UI.show(p.name + " goes home to " + (p.homeLevel ? p.homeLevel.townName : "their town") + "."); }));
      box.appendChild(row);
    });
    if (!b.crew.length && !comps.length) { box.appendChild(this._el("div", "fline dim", "Nobody yet.")); }
    return box;
  },

  _caravans: function (b) {
    var E = Estate, self = this, box = this._el("div", "fsec"), t = b.home.town;
    box.appendChild(this._el("div", "fsub", "Merchant caravans"));
    var list = E.caravansAt(b);
    if (!list.length) {
      box.appendChild(this._el("div", "fline dim", "No caravans in your stables. Bring one into " + t.name + " and leave it in the stables (V: \"Leave it in the stables when I leave town\"). It needs animals, and a hired leader or merchant to run it."));
      return box;
    }
    list.forEach(function (o) {
      var row = self._el("div", "fline");
      row.append(self._el("span", "fname", "π " + o.name), self._el("span", "", " · " + FleetUI.where(o) + " · hold " + Vehicles.capacity(o) + " · guards " + Vehicles.guardPower(o) + "/" + Vehicles.GUARD_NEED.land +
        (o.lastTrip ? " · last trip to " + o.lastTrip.to + ": " + (o.lastTrip.profit >= 0 ? "+" : "") + Math.round(o.lastTrip.profit) + " gold" : "")));
      if (o.state === "trading" && o.trip) {
        var keep = self._el("label", "fopt"), cb = self._el("input"); cb.type = "checkbox"; cb.checked = !!o.trip.auto;
        cb.addEventListener("change", function () { o.trip.auto = cb.checked; });
        keep.append(cb, document.createTextNode(" Keep making this trip"));
        row.appendChild(keep);
        box.appendChild(row);
        return;
      }
      box.appendChild(row);
      var err = E.canSend(b, o);
      if (err) { box.appendChild(self._el("div", "fline fwarn", err)); return; }
      var sel = self._el("select", "fsel"), first = self._el("option", "", "Send it to trade with…"); first.value = "";
      sel.appendChild(first);
      var towns = Economy.towns.filter(function (x) { return x !== t && x.store !== false && Economy.route(t, x); });
      towns.sort(function (x, y) { return Economy.routeLength(t, x) - Economy.routeLength(t, y); });
      towns.forEach(function (x, i) {
        var bg = E.bestGood(t, x), days = E.tripDays(o, t, x);
        var op = self._el("option", "", x.name + (x.capital ? " (capital)" : "") + " — " + (bg ? Economy.GOOD_NAMES[bg.good] + " sells " + Math.round((bg.ratio - 1) * 100) + "% dearer there" : "nothing pays on the way out") + ", about " + (isFinite(days) ? days.toFixed(1) : "?") + " days there and back");
        op.value = i;
        sel.appendChild(op);
      });
      sel.addEventListener("change", function () {
        if (sel.value === "") { return; }
        var e = E.send(b, o, towns[Number(sel.value)]);
        UI.show(e || o.name + " sets out for " + towns[Number(sel.value)].name + ".");
        self.render(); Game.render();
      });
      box.appendChild(sel);
      box.appendChild(self._el("div", "fline dim", "It buys a load with the business's coffers (" + Math.floor(b.purse) + " gold), sells it there, and brings back whatever pays best at home. Wages and fodder as usual; thieves on the road if it's short of guards."));
    });
    return box;
  },

  _ledger: function (b) {
    var box = this._el("div", "fsec"), self = this;
    box.appendChild(this._el("div", "fsub", "Ledger"));
    var lines = b.log.slice(-10).reverse();
    if (!lines.length) { box.appendChild(this._el("div", "fline dim", "Nothing yet.")); }
    lines.forEach(function (l) { box.appendChild(self._el("div", "fline dim", "Day " + l.day + ": " + l.text)); });
    return box;
  },

  // Prices of the trade goods in every town: buy / sell, with the dearest and cheapest marked.
  _markets: function () {
    var box = this._el("div", "fsec"), self = this, t = this.town();
    box.appendChild(this._el("div", "fsub", "Trade goods: what you'd pay / get, today"));
    var grid = this._el("div", "fmarket");
    grid.appendChild(this._el("span", "fk", "Town"));
    Economy.GOODS.forEach(function (g) { grid.appendChild(self._el("span", "fk", Items.get(g).name)); });
    var lo = {}, hi = {};
    Economy.GOODS.forEach(function (g) {
      Economy.towns.forEach(function (x) { if (x.store === false) { return; } var p = Economy.buyPrice(x, g); if (lo[g] === undefined || p < lo[g]) { lo[g] = p; } if (hi[g] === undefined || p > hi[g]) { hi[g] = p; } });
    });
    Economy.towns.forEach(function (x) {
      if (x.store === false) { return; } // (hamlets with only an inn have no market)
      grid.appendChild(self._el("span", "fv" + (x === t ? " here" : ""), (x.capital ? "Ω " : x.small ? (x.small === "crossroads" ? "╬ " : "∩ ") : "⌂ ") + x.name + (Estate.homeIn(x) ? " (home)" : "")));
      Economy.GOODS.forEach(function (g) {
        var p = Economy.buyPrice(x, g), s = Economy.sellPrice(x, g);
        grid.appendChild(self._el("span", "fv" + (p === lo[g] ? " cheap" : p === hi[g] ? " dear" : ""), p + " / " + s + " · " + Math.floor(x.stock[g])));
      });
    });
    box.appendChild(grid);
    box.appendChild(this._el("div", "fline dim", "Green: cheapest place to buy; orange: dearest. The last number is how much the town has in store."));
    return box;
  },

  // ---- The steward ----

  plotWhere: function (p) {
    var L = p.town && p.town.level, sq = L && L.city && L.city.square;
    if (!sq) { return "a plot in the city"; }
    var cx = (sq.left + sq.right) / 2, cy = (sq.top + sq.bottom) / 2, mx = (p.rect[0] + p.rect[2]) / 2, my = (p.rect[1] + p.rect[3]) / 2;
    var dir = Sites.direction({ pos: [cx, cy] }, { pos: [mx, my] });
    return "a plot " + Math.round(Math.hypot(mx - cx, (my - cy) * 2) / 10) * 10 + " paces " + dir + " of the square";
  },

  steward: function (p, said) {
    var E = Estate, self = this, t = p.level.poi, h = E.homeIn(t), refs = E.references();
    var choices = [];
    if (!h) {
      var why = E.canBuy(t);
      choices.push({ label: "Buy a home", note: why ? why : E.HOME_PRICE + " gold", act: function () {
        if (why) { return self.steward(p, "“" + why + "”"); }
        self.plots(p);
      } });
    } else {
      ["office"].concat(h.addon ? [] : (h.office ? E.ADDONS : [])).forEach(function (k) {
        if (k === "office" && h.office) { return; }
        var e = E.canBuild(h, k);
        choices.push({ label: "Build " + (k === "office" ? "a trade office" : k === "armory" ? "a small armory" : k === "craft" ? "a craft shop" : "stables") + " on your plot", note: E.BUILD[k].price + " gold · " + E.BUILD[k].does, act: function () {
          var err = E.build(h, k);
          self.steward(p, err ? "“" + err + "”" : "“The builders are done. " + E.BUILD[k].name + " stands on your plot.”" + (k === "office" ? " Now you can petition for a business charter." : ""));
        }, disabled: !!e && E.gold() >= E.BUILD[k].price });
      });
      if (!h.office) { choices.push({ label: "Build stables, an armory or a craft shop", note: "the office comes first", disabled: true, act: function () {} }); }
      if (h.office && !h.business) {
        choices.push({ label: "Petition to form a business", note: E.CHARTER + " gold for the charter", act: function () {
          var err = E.form(h);
          self.steward(p, err ? "“" + err + "”" : "“Granted. " + h.business.name + " is yours. Fill its positions from your office (H).”");
        } });
      }
      if (h.business) { choices.push({ label: "About " + h.business.name, act: function () { self.open(h.business); } }); }
    }
    choices.push({ label: "Back", act: function () { Dialogue.villager(p); } });
    var info = "Your references: " + (refs.length ? refs.slice(0, 6).map(function (q) { return q.name; }).join(", ") + (refs.length > 6 ? " and " + (refs.length - 6) + " more" : "") : "nobody yet") + " · your gold: " + E.gold() +
      " · plots for sale: " + E.freePlots(t.level).length;
    var text = said || (h ? "“How is the house? The lots either side are yours to build on: a trade office, and one more: stables, a small armory or a craft shop.”" :
      "“A house in " + t.name + "? We have plots with a house on them, walled, with room either side to build. " + E.HOME_PRICE + " gold, and I'll need " + E.REFERENCES + " people of standing to vouch for you.”");
    Dialogue.who = p;
    Dialogue.show(p.name + " · steward of " + t.name, text, info, choices);
  },
  plots: function (p) {
    var E = Estate, self = this, t = p.level.poi;
    var choices = E.freePlots(t.level).map(function (pl) {
      return { label: "The plot " + self.plotWhere(pl).replace(/^a plot /, ""), note: E.HOME_PRICE + " gold", act: function () {
        var err = E.buy(t, pl);
        self.steward(p, err ? "“" + err + "”" : "“Signed and sealed. Here are your keys. The house is " + self.plotWhere(pl).replace(/^a plot /, "") + ": look for the marker on your map.”");
      } };
    });
    choices.push({ label: "Back", act: function () { self.steward(p); } });
    Dialogue.who = p;
    Dialogue.show(p.name + " · plots for sale", "“Each has a house with a bed and a chest, and two empty lots: one for a trade office, one for stables, an armory or a craft shop.”", "Your gold: " + E.gold(), choices);
  },
  report: function (p) { this.open("market"); }
};
