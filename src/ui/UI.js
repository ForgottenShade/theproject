// Small UI helpers: the message log, the status bar (HUD), the end-of-game banner, the main menu,
// and a flag that tells the player whether keys should go to a window instead.
var UI = {
  lines: [], // the last few messages, newest last: { text, cls }

  show: function (text) {
    this.lines = text ? [{ text: text, cls: "" }] : [];
    this._drawLog();
  },
  // Add a line under the current ones (combat rolls, what Pedro does). cls: hit | hurt | miss | warn
  log: function (text, cls) {
    this.lines.push({ text: text, cls: cls || "" });
    if (this.lines.length > 4) { this.lines.shift(); }
    this._drawLog();
  },
  clear: function () {
    this.show("");
  },
  _drawLog: function () {
    var el = document.getElementById("message");
    el.innerHTML = "";
    this.lines.forEach(function (l) {
      var div = document.createElement("div");
      div.className = "msg " + l.cls;
      div.textContent = l.text;
      el.appendChild(div);
    });
  },

  // The status bar above the map: your HP, AC and attack, and the enemy's when you can see it.
  hud: function () {
    var el = document.getElementById("hud");
    var p = Game.player;
    if (!p) { el.innerHTML = ""; return; }
    el.innerHTML = "";
    var me = document.createElement("div");
    me.className = "hud-side";
    var atk = Combat.playerAttack(p);
    me.append(
      this._bar("HP", p.stats.hp, p.stats.maxHp, "#3fbf5f"),
      this._chip("AC " + p.getAC()),
      this._chip(atk.name + " " + Combat.signed(atk.bonus) + " (" + atk.dice + (atk.extra ? " +" + atk.extra : "") + ")")
    );
    me.append(
      this._bar("Food", Math.round(p.satiation), 100, p.satiation <= 25 ? "#d08020" : "#b09030"),
      this._bar("Fatigue", Math.round(p.fatigue), 100, p.fatigue >= 75 ? "#a04080" : "#6060a0"),
      this._chip((Clock.isNight() ? "\u263e " : "\u2600 ") + Clock.text(), "clock"),
      this._weatherChip(),
      this._chip(this._where())
    );
    var wanted = typeof Crime !== "undefined" && Crime.hudText(); // your bounty in this kingdom (src/systems/Crime.js)
    if (wanted) { me.append(this._chip(wanted, "danger")); }
    if (Game.level && Game.level.social) {
      var pb = this._chip((Game.showPeople ? "Hide" : "Show") + " people (P)", "button" + (Game.showPeople ? " on" : ""));
      pb.addEventListener("click", function () { Game.showPeople = !Game.showPeople; UI.hud(); });
      me.append(pb);
    }
    if (Game.level === Game.overworld) {
      var btn = this._chip((Game.showBorders ? "Hide" : "Show") + " borders (B)", "button" + (Game.showBorders ? " on" : ""));
      btn.addEventListener("click", function () { Game.toggleBorders(); });
      me.append(btn);
    }
    // Your caravan or ship (V).
    if (typeof Vehicles !== "undefined" && Vehicles.outfits.length) {
      var sh = Vehicles.ship(), cv = Vehicles.caravan();
      var vb = this._chip(sh ? "\u0394 " + sh.name + " \u00b7 wind \u2192 " + Vehicles.DIR_NAMES[Vehicles.wind] + " (V)" : cv ? "\u03c0 " + cv.name + " (V)" : "Caravans & ships (V)", "button");
      vb.addEventListener("click", function () { FleetUI.toggle(); });
      me.append(vb);
    }
    // Your homes and businesses (H).
    if (typeof Estate !== "undefined" && Estate.homes.length) {
      var hb = this._chip("\u2302 " + (Estate.businesses.length ? "Home & business" : "Home") + " (H)", "button");
      hb.addEventListener("click", function () { EstateUI.toggle(); });
      me.append(hb);
    }
    Companion.list.forEach(function (c) {
      var chip = UI._bar(c.first + (c.downed ? " DOWN" : ""), c.stats.hp, c.stats.maxHp, c.downed ? "#b01010" : "#3f9fbf");
      chip.title = c.name + ": " + Companion.BEHAVIOURS[c.behaviour].name.toLowerCase() + " (T to talk)";
      me.append(chip);
    });
    el.appendChild(me);
    this.factions();
    this.people();

    var e = Game.level && Game.enemyInSight();
    if (e) {
      var them = document.createElement("div");
      them.className = "hud-side enemy";
      them.append(
        this._chip(e.stats.name + " (" + e.stats.cls + ")"),
        this._bar("HP", e.stats.hp, e.stats.maxHp, "#d04040"),
        this._chip("AC " + e.getAC())
      );
      if (e.windup) { them.append(this._chip("WINDING UP!", "danger")); }
      else if (e.offBalance) { them.append(this._chip("off balance", "status")); }
      el.appendChild(them);
    }
  },
  // The season, the weather and the wind where you are (src/game/Weather.js). Hover for how it slows travel.
  _weatherChip: function () {
    var w = typeof Weather !== "undefined" && Weather.here();
    if (!w) { return this._chip(typeof Weather !== "undefined" && Weather._ow ? Weather.seasonName() : ""); }
    var q = Weather.playerPos(), f = Weather.travelFactor(q[0], q[1], typeof Vehicles !== "undefined" && !!Vehicles.ship() && Game.level === Game.overworld);
    var el = this._chip(Weather.ICONS[w.kind] + " " + Weather.text(w) + " \u00b7 " + w.t + "\u00b0C \u00b7 " + Weather.windText(w) + " \u00b7 " + Weather.seasonName(), "weather");
    el.title = "Travel " + (f > 1.01 ? Math.round((f - 1) * 100) + "% slower in this weather" : "at the usual pace") + (w.snow > 1 ? "; snow on the ground " + Math.round(w.snow) + " cm" : "") + ".";
    return el;
  },

  _where: function () {
    var l = Game.level;
    if (!l) { return ""; }
    if (l.devRoom) { return "Dev test room \u00b7 X goes back"; }
    if (l.name === "jail" || l.name === "den") { return l.townName; }
    if (l.name === "town") {
      var t = l.poi;
      return t && t.stock ? l.townName + " \u00b7 pop. " + Economy.popText(t) + " \u00b7 " + Economy.goodsText(t) : l.townName;
    }
    if (l.ground) { return (l.townName || "") + " \u00b7 upstairs" + (l.floorNo > 1 ? " (floor " + (l.floorNo + 1) + ")" : ""); }
    if (l.site && l.name !== "dungeon") { return l.site.name + " \u00b7 " + Sites.TYPES[l.site.type].name; }
    if (l.site) { return l.site.name + ", vault " + l.depth; }
    if (l.wilds) { return l.townName + " \u00b7 ground level \u00b7 square " + l.worldPos.join(", "); }
    if (l.landmark) { return l.landmark.name + " \u00b7 " + Landmarks.TYPES[l.landmark.type].name; }
    if (l.name === "dungeon") { return (l.dungeon ? l.dungeon.name : "Dungeon") + ", level " + l.depth; }
    // On the world map: the kind of land you're standing on (or the town / dungeon's land).
    var c = Game.player && l.cells[Game.player.getX() + "," + Game.player.getY()];
    var poi = c && Game.poiAt(Game.player.getX(), Game.player.getY());
    var land = c && c.sea && !(poi && poi.biome) ? Overworld.SEAS[c.sea] : Biomes.name(poi && poi.biome ? poi.biome : c && (c.bridgeOver || c.type));
    return "World map" + (land ? " \u00b7 " + land : c && c.type === "wriver" ? " \u00b7 River" : c && c.type === "wstream" ? " \u00b7 Stream" : "");
  },

  // The faction panel (left side of the screen) while the borders are shown on the world map:
  // each faction's treasury, soldiers and castle, and its towns with their people and goods.
  factions: function () {
    var el = document.getElementById("factions");
    var show = Game.running && Game.showBorders && Game.level === Game.overworld && Economy.factions.length > 0;
    el.hidden = !show;
    if (!show) { return; }
    el.innerHTML = "";
    Economy.factions.forEach(function (f) {
      var box = document.createElement("div");
      box.className = "faction";
      box.style.borderColor = f.color;
      var h = document.createElement("div");
      h.className = "faction-name";
      h.style.color = f.color;
      h.textContent = f.name;
      var who = document.createElement("div");
      who.className = "faction-meta";
      who.textContent = f.leader + " \u00b7 treasury " + Math.floor(f.treasury) + "g (taxes ~" + Math.round(f.taxRate || 0) + "g/day) \u00b7 " + f.soldiers + " soldiers" +
        (f.unpaid ? " (" + f.unpaid + " fired)" : "") + " \u00b7 castle " + Math.round(f.castle) + "%";
      box.append(h, who);
      // A people shared with other factions (a kingdom that broke up), or a realm of vassal lords.
      if (f.culture) {
        var kin = f.culture.factions.filter(function (o) { return o !== f.index; }).map(function (o) { return Economy.faction(o).name; });
        var cu = document.createElement("div");
        cu.className = "faction-meta";
        cu.textContent = "The " + f.culture.name + " people" + (kin.length ? ", like the " + kin.join(" and the ") : ", under " + f.fiefs.length + " lords");
        box.appendChild(cu);
      }
      // A kingdom split between lords lists its places fief by fief.
      var groups = f.fiefs && f.fiefs.length ? f.fiefs.map(function (fi) { return { fief: fi, towns: fi.towns }; }) : [{ fief: null, towns: f.towns }];
      groups.forEach(function (g) {
        if (g.fief) {
          var fh = document.createElement("div");
          fh.className = "fief-name";
          fh.style.color = g.fief.color;
          var near = Object.keys(g.fief.borders).map(function (o) {
            var b = g.fief.borders[o];
            return Economy.fief(+o).name + (b.length ? " (" + Math.round(100 * b.river / b.length) + "% river)" : "");
          });
          fh.textContent = "\u2691 " + g.fief.name + " \u2014 " + g.fief.lord + (near.length ? " \u2014 borders " + near.join(", ") : "");
          box.appendChild(fh);
        }
        g.towns.forEach(function (t) {
          if (t.small) { return; }
          var row = document.createElement("div");
          row.className = "faction-town";
          row.textContent = (t.capital ? "\u03a9 " : "\u2302 ") + t.name + " \u2014 " + Economy.popText(t) + " \u2014 " + Economy.goodsText(t) +
            " \u2014 " + Math.round(t.income) + "g/day" + (t.hungry ? " \u2014 hungry!" : "");
          box.appendChild(row);
        });
        // Hamlets and crossroads inns on one line.
        var small = g.towns.filter(function (t) { return t.small; });
        if (small.length) {
          var sr = document.createElement("div");
          sr.className = "faction-town faction-small";
          sr.textContent = small.map(function (t) { return (t.small === "crossroads" ? "\u256c " : "\u2229 ") + t.name + (t.goods.length ? " (" + Economy.goodsText(t) + ")" : ""); }).join(" \u00b7 ");
          box.appendChild(sr);
        }
      });
      el.appendChild(box);
    });
    if (Economy.news.length) {
      var news = document.createElement("div");
      news.className = "faction-news";
      news.textContent = Economy.news.map(function (n) { return "Day " + n.day + ": " + n.text; }).join("\n");
      el.appendChild(news);
    }
  },

  // The people panel (P in a town): every household, who's married or courting, how they feel
  // about you, and the town's recent births, deaths and weddings.
  people: function () {
    var el = document.getElementById("people");
    var L = Game.level;
    var show = Game.running && Game.showPeople && L && L.social;
    el.hidden = !show;
    if (!show) { return; }
    el.innerHTML = "";
    var c = Social.census(L);
    var head = document.createElement("div");
    head.className = "faction-name";
    head.textContent = "People of " + L.townName + " (" + c.people + ")";
    var meta = document.createElement("div");
    meta.className = "faction-meta";
    meta.textContent = c.children + " children \u00b7 " + c.elders + " over 65 \u00b7 " + c.couples + " couples \u00b7 " + c.friends + " friendships \u00b7 " + c.rivals + " rivalries";
    el.append(head, meta);
    var live = L.social.people.filter(function (p) { return p.alive; });
    L.social.homes.forEach(function (h, i) {
      var folk = live.filter(function (p) { return p.home === h; });
      if (!folk.length) { return; }
      folk.sort(function (a, b) { return Social.age(b) - Social.age(a); });
      var box = document.createElement("div");
      box.className = "household";
      var names = {};
      folk.forEach(function (p) { names[p.surname] = (names[p.surname] || 0) + 1; });
      var t = document.createElement("div");
      t.className = "household-name";
      t.textContent = "House " + (i + 1) + ": " + Object.keys(names).sort(function (a, b) { return names[b] - names[a]; }).join(" / ");
      box.appendChild(t);
      folk.forEach(function (p) {
        var row = document.createElement("div");
        row.className = "person";
        var pt = Social.partner(p), you = Social.shown(p, "player");
        row.textContent = p.first + " " + p.surname + ", " + Social.ageText(p) + " " + (p.role === "shopkeeper" ? "(" + p.work.name + ")" : "(" + p.role + ")") +
          (pt ? (Social.spouse(p) ? " \u2665 married to " : " \u2661 courting ") + pt.first : "") +
          " \u00b7 you " + (you > 0 ? "+" : "") + you + Social.playerFlairText(p).replace(/^, /, " ") + (p.companion ? " (with you)" : "");
        row.style.color = Villager.COLORS[p.role] || "#ccc";
        box.appendChild(row);
      });
      el.appendChild(box);
    });
    if (L.social.log.length) {
      var news = document.createElement("div");
      news.className = "faction-news";
      news.textContent = L.social.log.slice(-8).map(function (n) { return "Day " + n.day + ": " + n.text; }).join("\n");
      el.appendChild(news);
    }
  },

  _chip: function (text, cls) {
    var s = document.createElement("span");
    s.className = "chip " + (cls || "");
    s.textContent = text;
    return s;
  },
  _bar: function (label, value, max, color) {
    var wrap = document.createElement("span");
    wrap.className = "bar";
    var fill = document.createElement("span");
    fill.className = "fill";
    fill.style.width = Math.round(100 * value / max) + "%";
    fill.style.background = color;
    var text = document.createElement("span");
    text.className = "bar-text";
    text.textContent = label + " " + value + "/" + max;
    wrap.append(fill, text);
    return wrap;
  },

  // True while the main menu, a chest or a shop window is open (the inventory alone doesn't block walking).
  isBlocking: function () {
    return Menu.isOpen() || (typeof Interact !== "undefined" && Interact.isOpen()) || InventoryUI.chest !== null || InventoryUI.shop !== null || Dialogue.isOpen() || (typeof FleetUI !== "undefined" && FleetUI.isOpen()) || (typeof EstateUI !== "undefined" && EstateUI.isOpen());
  },

  banner: function (title, sub) {
    var el = document.getElementById("banner");
    el.querySelector("h2").textContent = title;
    el.querySelector("p").textContent = sub;
    el.hidden = false;
    setTimeout(function () { el.hidden = true; }, 2500);
  }
};

// Dev mode (Esc > Options): perfect vision (no fog anywhere: Sight.forPlayer), you can't be hurt,
// gold never runs out, no hunger or tiredness, an extra dialogue line (in orange) to set anyone's
// opinion of you to -100, 0 or 100, and anyone joins you for free (Companion.terms).
var Dev = {
  on: false,
  GOLD: 999, // a full stack, refilled every turn
  // Time per turn (Options, dev mode only): every turn takes exactly this many minutes, whatever you do,
  // so weather systems, seasons and the like can be watched moving. 0 = normal times.
  step: 0,

  set: function (on) {
    this.on = !!on;
    var box = document.getElementById("opt-dev");
    if (box) { box.checked = this.on; }
    var row = document.getElementById("opt-step-row");
    if (row) { row.hidden = !this.on; }
    var room = document.getElementById("opt-devroom");
    if (room) { room.hidden = !this.on; }
    if (Game.running) {
      UI.log(this.on ? "Dev mode on: perfect vision, infinite HP and gold, no hunger or fatigue." : "Dev mode off.", "warn");
      this.tick();
      InventoryUI.refresh();
      Game.render();
    }
  },

  setStep: function (m) {
    this.step = Math.max(0, Math.round(+m || 0));
    var sel = document.getElementById("opt-step");
    if (sel) { sel.value = String(this.step); }
    try { localStorage.setItem("theproject.devStep", String(this.step)); } catch (e) { /* no storage */ }
  },

  // How long this turn takes: `minutes` normally, the fixed time per turn when it's set.
  turnMinutes: function (minutes) {
    return this.on && this.step > 0 && isFinite(minutes) ? this.step : minutes;
  },

  // Every redraw while it's on: topped up.
  tick: function () {
    if (!this.on || !Game.player) { return; }
    var p = Game.player, inv = p.inventory;
    p.stats.hp = p.stats.maxHp;
    p.satiation = 100;
    p.fatigue = 0;
    var g = inv.count("gold");
    if (g < this.GOLD) { inv.add("gold", this.GOLD - g); }
  },

  // Set what someone thinks of you, and the friend / rival flairs that go with it.
  setOpinion: function (p, v) {
    p.opinions.player = v;
    var pf = p.playerFlairs = p.playerFlairs || {};
    delete pf.platonic; delete pf.rivalry;
    if (v <= -100) { pf.rivalry = true; delete pf.romantic; }
    else if (v >= 100) { pf.platonic = true; }
    else { delete pf.romantic; }
  }
};

// The main menu. While a game runs, Esc opens it as the pause menu, with a Game tab and an Options tab.
var Menu = {
  el: null,
  isOpen: function () { return !!this.el && !this.el.hidden; },

  init: function () {
    this.el = document.getElementById("menu");
    var self = this;
    document.getElementById("menu-new").addEventListener("click", function () { WorldSetup.open(); }); // the setup screen first (src/game/WorldSetup.js)
    document.getElementById("menu-resume").addEventListener("click", function () { self.close(); });
    document.getElementById("menu-controls").addEventListener("click", function () {
      var c = document.getElementById("menu-help");
      c.hidden = !c.hidden;
      if (!c.hidden) { Keys.render(c); } // the key list, rebindable (src/ui/Keys.js)
      self.el.classList.toggle("keys-open", !c.hidden);
    });
    document.getElementById("menu-quit").addEventListener("click", function () { window.close(); });
    document.getElementById("tab-game").addEventListener("click", function () { self.tab("game"); });
    document.getElementById("tab-options").addEventListener("click", function () { self.tab("options"); });
    document.getElementById("opt-dev").addEventListener("change", function (e) { Dev.set(e.target.checked); });
    var roomBtn = document.getElementById("opt-devroom");
    if (roomBtn) { roomBtn.addEventListener("click", function () { DevRoom.enter(); }); } // src/game/DevRoom.js
    var stepSel = document.getElementById("opt-step");
    if (stepSel) {
      var keep = 0;
      try { keep = +localStorage.getItem("theproject.devStep") || 0; } catch (e) { /* no storage */ }
      Dev.setStep(keep);
      stepSel.addEventListener("change", function (e) { Dev.setStep(e.target.value); });
    }
    this.open();
  },

  tab: function (which) {
    document.getElementById("menu-main").hidden = which !== "game";
    document.getElementById("menu-options").hidden = which !== "options";
    document.getElementById("tab-game").classList.toggle("active", which === "game");
    document.getElementById("tab-options").classList.toggle("active", which === "options");
  },

  open: function () {
    document.getElementById("menu-resume").hidden = !Game.running;
    document.getElementById("menu-tabs").hidden = !Game.running;
    document.getElementById("menu-title").textContent = Game.running ? "Paused" : "The Project";
    document.getElementById("menu-new").textContent = "New game";
    if (typeof WorldSetup !== "undefined" && WorldSetup.el) { WorldSetup.el.hidden = true; }
    document.getElementById("opt-dev").checked = Dev.on;
    document.getElementById("menu-help").hidden = true;
    this.el.classList.remove("keys-open");
    this.tab("game");
    this.el.hidden = false;
    document.getElementById(Game.running ? "menu-resume" : "menu-new").focus();
  },

  close: function () {
    this.el.hidden = true;
    if (document.activeElement) { document.activeElement.blur(); }
  },

  newWorld: function () {
    this.close();
    Game.newWorld();
  }
};
