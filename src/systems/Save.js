// Saving and loading games.
//
// A save holds everything that changes while you play: the world map and what you know of it, every
// town, dungeon level, site and upper floor you've been to (with their people, chests and doors), you,
// your companions, caravans, ships, homes and businesses, quests, the clock, the kingdoms' economy and
// the random number generator. It is written as one gzipped file in the game's user-data folder
// (Electron's app.getPath("userData")/saves, see main.js and preload.js).
//
// The world map itself can't be made again from its seed (making it draws on the shared random number
// generator, in an order that depends on what you've done), so it is saved as it is. The ground-level
// maps of the wild squares are the exception: they are a function of the world's seed (src/game/Wilds.js),
// so they're left out and made again when needed; only what you left on them (chests) is kept.
//
// How: the game's objects point at each other in every direction (a townsperson knows their level, the
// level knows its townsfolk). snapshot() walks that graph once and gives every object a number; a
// pointer becomes { $r: n }. Objects made by a constructor (Player, Villager, Container...) note its
// name, so they get their methods back. Things that never change (tile kinds, item and monster tables:
// anything hanging off a module that isn't one of its STATE keys) are written as their path, e.g.
// { $s: "Tiles.grass" }, so after loading they are the very same objects again. Schedulers and the
// engine are rebuilt on load; functions and page elements are left out.
var Save = {
  VERSION: 1,
  SLOTS: 3,            // manual save slots (plus the autosave)
  AUTOSAVE_MINUTES: 5, // real minutes between autosaves while you play (and on leaving a level after that long)

  // Per module: the keys that change while you play. Everything else on a module is fixed data.
  STATE: {
    Game: ["overworld", "dungeon", "level", "player", "pedro", "running", "zoom", "showBorders", "showPeople"],
    Clock: ["minutes"],
    Social: ["people", "pairs", "settlements", "_nextId", "_hour"],
    Companion: ["list"],
    Quests: ["active", "done", "_id"],
    Vehicles: ["outfits", "hands", "notices", "markets", "wind", "windKnots", "ledger", "_nextId", "_hour"],
    Weather: ["systems", "snow", "_hour", "_seed", "_last"],
    Estate: ["homes", "businesses", "staff", "_nextId", "_hour"],
    Economy: ["factions", "towns", "caravans", "collectors", "news", "_minutes", "overworld"],
    Adventurers: ["list", "_hour", "_pool"],
    Crime: ["bounty", "prison", "_id"],
    Wilds: ["ow", "kept"],
    Overworld: ["tect", "trenches"],
    MapUI: ["showNames"],
    UI: ["lines"]
  },
  // Modules whose fixed data may be pointed at from the game's state.
  STATIC: ["Tiles", "Items", "Combat", "Biomes", "Town", "City", "Castle", "Landmarks", "Sites", "Floors", "Roofs", "Shops",
    "Social", "Companion", "Quests", "Vehicles", "Estate", "Economy", "Adventurers", "Wilds", "Overworld", "GameMap", "Clock", "Terrain"],
  // Built-in constructors that can be in the state.
  BUILTIN: { Date: Date, RegExp: RegExp },

  _ctors: null, _statics: null,
  _timer: null, _last: 0, busy: false,

  // ---- Files (through preload.js; without it, e.g. in a plain browser, there are no saves) ----

  available: function () { return typeof window.saveFiles !== "undefined"; },
  slotName: function (n) { return n === "auto" ? "autosave" : "slot" + n; },

  // [{ name, label, place, day, savedAt }] for every save, newest first.
  list: function () {
    if (!this.available()) { return Promise.resolve([]); }
    return window.saveFiles.list().then(function (l) { return (l || []).sort(function (a, b) { return b.savedAt - a.savedAt; }); });
  },

  // Save the game in a slot (1..SLOTS or "auto").
  save: function (slot) {
    if (!this.available()) { return Promise.reject(new Error("Saving needs the desktop app.")); }
    if (!Game.running || !Game.player) { return Promise.reject(new Error("There's no game to save.")); }
    var self = this, data;
    try { data = this.snapshot(); } catch (e) { return Promise.reject(e); }
    data.slot = String(slot);
    var name = this.slotName(slot);
    var meta = { name: name, slot: String(slot), place: data.place, day: data.day, savedAt: data.savedAt, version: this.VERSION };
    this.busy = true;
    return window.saveFiles.write(name, JSON.stringify(data), meta).then(function () {
      self.busy = false;
      self._last = Date.now();
      return meta;
    }, function (e) { self.busy = false; throw e; });
  },

  // Load the save named `name` (from list()) and carry on playing it.
  load: function (name) {
    if (!this.available()) { return Promise.reject(new Error("Loading needs the desktop app.")); }
    var self = this;
    return window.saveFiles.read(name).then(function (text) {
      if (!text) { throw new Error("That save is missing."); }
      self.restore(JSON.parse(text));
      self._last = Date.now();
      return true;
    });
  },

  remove: function (name) { return this.available() ? window.saveFiles.remove(name) : Promise.resolve(); },

  // ---- Autosave ----

  // Every AUTOSAVE_MINUTES while you play, when you're not in a window or a menu (checked every 20 s).
  startAutosave: function () {
    var self = this;
    if (this._timer) { return; }
    this._last = Date.now();
    this._timer = setInterval(function () { self.autosave(false); }, 20000);
  },

  autosave: function (force) {
    if (!this.available() || this.busy || !Game.running || !Game.player) { return Promise.resolve(null); }
    if (!force && (Date.now() - this._last < this.AUTOSAVE_MINUTES * 60000 || UI.isBlocking())) { return Promise.resolve(null); }
    return this.save("auto").then(function (m) { UI.log("Autosaved.", "info"); return m; }, function (e) { console.warn("autosave failed: " + e.message); return null; });
  },

  // ---- What a save says about itself (for the load list) ----

  placeName: function () {
    var L = Game.level, g = L && (L.ground || L);
    if (!L) { return ""; }
    if (L === Game.overworld) { return "World map"; }
    if (g.townName && !g.wilds) { return g.townName; }
    if (g.dungeon && g.dungeon.name) { return g.dungeon.name + (g.depth ? ", level " + g.depth : ""); }
    if (g.site && g.site.name) { return g.site.name; }
    if (g.landmark && g.landmark.name) { return g.landmark.name; }
    if (g.wilds) { return (g.townName || "Open country"); }
    return g.name || "";
  },

  // ---- Snapshot: game state -> plain data ----

  _registry: function () {
    if (this._ctors) { return; }
    var ctors = new Map(), byName = {};
    // Every global constructor function with methods on its prototype (Player, Villager, Container...).
    Object.getOwnPropertyNames(window).forEach(function (n) {
      if (!/^[A-Z]/.test(n)) { return; }
      var f;
      try { f = window[n]; } catch (e) { return; }
      if (typeof f !== "function" || !f.prototype || f === Object || f === Array) { return; }
      if (Object.getOwnPropertyNames(f.prototype).length <= 1 && !/^class/.test(Function.prototype.toString.call(f))) { return; }
      if (/\[native code\]/.test(Function.prototype.toString.call(f))) { return; }
      if (!ctors.has(f.prototype)) { ctors.set(f.prototype, n); byName[n] = f; }
    });
    this._ctors = ctors;
    this._byName = byName;
  },

  // Fixed data: everything reachable (a few levels deep) from a module's keys that aren't state.
  _staticMap: function () {
    var map = new Map(), self = this;
    var walk = function (v, path, depth) {
      if (!v || typeof v !== "object" || map.has(v) || depth > 4) { return; }
      if (v instanceof Node) { return; }
      map.set(v, path);
      if (Array.isArray(v)) { for (var i = 0; i < v.length && i < 5000; i++) { walk(v[i], path + "." + i, depth + 1); } return; }
      if (Object.getPrototypeOf(v) !== Object.prototype) { return; }
      for (var k in v) { if (Object.prototype.hasOwnProperty.call(v, k)) { walk(v[k], path + "." + k, depth + 1); } }
    };
    this.STATIC.forEach(function (name) {
      var m = window[name];
      if (!m) { return; }
      var state = self.STATE[name] || [];
      Object.keys(m).forEach(function (k) {
        if (state.indexOf(k) >= 0 || /^_/.test(k)) { return; }
        var v = m[k];
        if (v && typeof v === "object" && !(v instanceof Node)) { walk(v, name + "." + k, 0); }
      });
    });
    return map;
  },

  // rot.js's base scheduler class (ROT.Scheduler is a namespace of its kinds).
  _schedulerClass: function () { return Object.getPrototypeOf(ROT.Scheduler.Simple.prototype).constructor; },

  _resolveStatic: function (path) {
    var parts = path.split("."), v = window[parts[0]];
    for (var i = 1; i < parts.length && v != null; i++) { v = v[parts[i]]; }
    return v;
  },

  // Is this one of the wild ground-level maps (made again from the seed, never saved)?
  _wildKey: function (v) {
    if (!v.wilds || !v.cells || typeof Wilds === "undefined" || !Wilds.cache) { return null; }
    var found = null;
    Wilds.cache.forEach(function (L, k) { if (L === v) { found = k; } });
    return found;
  },

  // (In the dev test room you're saved back where you came from: src/game/DevRoom.js.)
  snapshot: function () {
    var undo = typeof DevRoom !== "undefined" ? DevRoom.outForSave() : null;
    try { return this._snapshot(); } finally { if (undo) { undo(); } }
  },

  _snapshot: function () {
    this._registry();
    var statics = this._staticMap(), ctors = this._ctors, self = this;
    var ids = new Map(), objs = [], queue = [];
    var skipped = {}, lost = {};
    var SKIP_KEYS = { scheduler: 1, engine: 1, _timer: 1 };

    var enc = function (v) {
      if (v === null || v === undefined) { return v === null ? null : { $u: 1 }; }
      var t = typeof v;
      if (t === "number") { return isFinite(v) ? v : { $n: String(v) }; }
      if (t === "string" || t === "boolean") { return v; }
      if (t !== "object") { return { $u: 1 }; } // functions, symbols: left out
      if (v instanceof Node || v === window) { return { $u: 1 }; }
      if (v instanceof ROT.Engine || v instanceof ROT.Display || v instanceof self._schedulerClass()) { return { $u: 1 }; }
      var sp = statics.get(v);
      if (sp) { return { $s: sp }; }
      var wk = self._wildKey(v);
      if (wk) { return { $w: wk }; }
      var id = ids.get(v);
      if (id === undefined) { id = objs.length; ids.set(v, id); objs.push(null); queue.push(v); }
      return { $r: id };
    };

    var root = {};
    for (var mod in this.STATE) {
      var m = window[mod];
      if (!m) { continue; }
      root[mod] = {};
      this.STATE[mod].forEach(function (k) { if (k in m) { root[mod][k] = m[k]; } });
    }
    // The wild maps in memory are made again on load: keep what's lying about on them.
    var kept = Object.assign({}, Wilds.kept);
    if (Wilds.cache) { Wilds.cache.forEach(function (L, k) { if (L.chests && Object.keys(L.chests).length) { kept[k] = L.chests; } }); }
    root.Wilds.kept = kept;
    // Where you are. (Upstairs in a wild square: back on the ground under you.)
    var L = Game.level, p = Game.player;
    root.at = { x: p.getX(), y: p.getY() };
    if (L && L.ground && this._wildKey(L.ground)) { root.at.level = L.ground; } else { root.at.level = L; }
    root.rng = ROT.RNG.getState();

    var rootEnc = enc(root);
    for (var qi = 0; qi < queue.length; qi++) {
      var o = queue[qi], rec;
      if (Array.isArray(o)) {
        rec = { a: o.map(enc) };
      } else if (o instanceof Map) {
        var e = [];
        o.forEach(function (val, key) { e.push([enc(key), enc(val)]); });
        rec = { c: "$Map", e: e };
      } else if (o instanceof Set) {
        var s = [];
        o.forEach(function (val) { s.push(enc(val)); });
        rec = { c: "$Set", e: s };
      } else if (ArrayBuffer.isView(o)) {
        rec = { c: "$T", t: o.constructor.name, a: Array.prototype.slice.call(o) };
      } else if (o instanceof Date) {
        rec = { c: "$Date", v: o.getTime() };
      } else {
        var proto = Object.getPrototypeOf(o), cname = null;
        if (proto && proto !== Object.prototype) {
          cname = ctors.get(proto) || null;
          if (!cname) { skipped[(proto.constructor && proto.constructor.name) || "?"] = 1; }
        }
        var props = {};
        for (var k in o) {
          if (!Object.prototype.hasOwnProperty.call(o, k) || SKIP_KEYS[k]) { continue; }
          var val = o[k];
          if (typeof val === "function") { lost[k] = (lost[k] || 0) + 1; continue; }
          props[k] = enc(val);
        }
        rec = { o: props };
        if (cname) { rec.c = cname; }
      }
      objs[qi] = rec;
    }
    this.lostFunctions = lost; // own function properties left out (the selftest checks there are none)
    var unknown = Object.keys(skipped);
    if (unknown.length) { console.warn("save: no constructor known for " + unknown.join(", ") + " (saved as plain objects)"); }
    return {
      game: "The Project", version: this.VERSION, savedAt: Date.now(),
      place: this.placeName(), day: Clock.text(), root: rootEnc, objs: objs
    };
  },

  // ---- Restore: plain data -> game state ----

  restore: function (data) {
    if (!data || data.game !== "The Project" || !data.objs) { throw new Error("That isn't a save of this game."); }
    if (data.version > this.VERSION) { throw new Error("That save is from a newer version of the game."); }
    this._registry();
    var objs = data.objs, live = new Array(objs.length), self = this, wild = [];
    // 1. Make every object (empty), with the right prototype.
    for (var i = 0; i < objs.length; i++) {
      var r = objs[i];
      if (r.a && !r.c) { live[i] = new Array(r.a.length); }
      else if (r.c === "$Map") { live[i] = new Map(); }
      else if (r.c === "$Set") { live[i] = new Set(); }
      else if (r.c === "$T") { live[i] = new window[r.t](r.a); }
      else if (r.c === "$Date") { live[i] = new Date(r.v); }
      else if (r.c && this._byName[r.c]) { live[i] = Object.create(this._byName[r.c].prototype); }
      else { live[i] = {}; }
    }
    var dec = function (v, holder, key) {
      if (v === null || typeof v !== "object") { return v; }
      if (v.$r !== undefined) { return live[v.$r]; }
      if (v.$s !== undefined) { return self._resolveStatic(v.$s); }
      if (v.$w !== undefined) { wild.push({ holder: holder, key: key, wk: v.$w }); return null; }
      if (v.$n !== undefined) { return Number(v.$n); }
      return undefined; // $u
    };
    // 2. Fill them in.
    for (var j = 0; j < objs.length; j++) {
      var rec = objs[j], o = live[j];
      if (rec.c === "$T" || rec.c === "$Date") { continue; }
      if (rec.c === "$Map") { rec.e.forEach(function (e) { o.set(dec(e[0]), dec(e[1])); }); continue; }
      if (rec.c === "$Set") { rec.e.forEach(function (e) { o.add(dec(e)); }); continue; }
      if (rec.a) { for (var ai = 0; ai < rec.a.length; ai++) { var dv = dec(rec.a[ai], o, ai); if (dv !== undefined) { o[ai] = dv; } } continue; }
      for (var k in rec.o) { var d = dec(rec.o[k], o, k); if (d !== undefined) { o[k] = d; } }
    }
    var root = dec(data.root);

    // 3. Stop the game that's running, and put the saved one in its place.
    if (Game.engine) { Game.engine.lock(); }
    if (Game.player) { Game.player.stopListening(); }
    if (typeof InventoryUI !== "undefined") { InventoryUI.closeChest(); InventoryUI.closeShop(); if (InventoryUI.companion) { InventoryUI.closeCompanion(); } }
    if (typeof Dialogue !== "undefined" && Dialogue.isOpen && Dialogue.isOpen() && Dialogue.close) { Dialogue.close(); }
    Clock.reset(); Social.reset(); Companion.reset(); Quests.reset(); Vehicles.reset(); Estate.reset();
    for (var mod in this.STATE) {
      if (!root[mod] || !window[mod]) { continue; }
      Object.assign(window[mod], root[mod]);
    }
    var ow = Game.overworld;
    var kept = root.Wilds.kept || {};
    Wilds.reset(ow);
    Wilds.kept = kept;
    Economy.overworld = ow;
    Economy._trees = {}; // route caches (they hold functions): worked out again when needed
    // Pointers to wild maps: made again now, from the seed.
    wild.forEach(function (w) {
      var q = w.wk.split(",").map(Number), L = Wilds.get(q[0], q[1]);
      if (w.holder) { w.holder[w.key] = L; } else { root.at.level = L; }
    });
    ROT.RNG.setState(root.rng);

    // 4. Every level gets a fresh scheduler (upstairs shares the one of the ground floor).
    var levels = [];
    for (var n = 0; n < live.length; n++) {
      var v = live[n];
      if (v && v.cells && Array.isArray(v.beings) && !Array.isArray(v)) { levels.push(v); }
    }
    Wilds.cache.forEach(function (L) { if (levels.indexOf(L) < 0) { levels.push(L); } });
    levels.forEach(function (L) { if (!L.ground && L !== ow) { Game._newScheduler(L); } });
    levels.forEach(function (L) { if (L.ground) { L.scheduler = L.ground.scheduler; } });
    ow.scheduler = new ROT.Scheduler.Simple();
    ow.scheduler.add(Game.player, true);

    // 5. Back where you were.
    var level = root.at.level || ow;
    if (!level.scheduler) { Game._newScheduler(level); }
    Game.running = true;
    Game.level = level;
    Roofs.reset(level);
    Terrain.reset(level);
    Game.hover = null; Game.visible = null; Game.pan = null;
    Game._lightCache = {}; Game._borderCache = {}; Game._bgLast = null;
    Game.player.stopTravel();
    Game.player._x = root.at.x;
    Game.player._y = root.at.y;
    if (typeof Menu !== "undefined" && Menu.isOpen()) { Menu.close(); }
    InventoryUI.refresh();
    UI.factions && UI.factions();
    Game.fit();
    Game.engine = new ROT.Engine(level.scheduler);
    Game.engine.start();
    UI.show("Loaded: " + data.place + ", " + data.day + ".");
    if (level.wilds) { Wilds.prefetch(level.worldPos ? level.worldPos[0] : 0, level.worldPos ? level.worldPos[1] : 0); }
  },

  // ---- Menu: Continue, Save game, Load game ----

  init: function () {
    var self = this;
    var main = document.getElementById("menu-main"), before = document.getElementById("menu-controls") || document.getElementById("menu-quit");
    if (!main) { return; }
    var btn = function (id, text) {
      var b = document.createElement("button");
      b.id = id; b.textContent = text;
      main.insertBefore(b, before);
      return b;
    };
    btn("menu-continue", "Continue").addEventListener("click", function () { self._continue(); });
    btn("menu-save", "Save game").addEventListener("click", function () { self._panel("save"); });
    btn("menu-load", "Load game").addEventListener("click", function () { self._panel("load"); });
    var panel = document.createElement("div");
    panel.id = "menu-saves";
    panel.hidden = true;
    panel.style.maxHeight = "40vh"; // a long list scrolls
    panel.style.overflowY = "auto";
    main.insertBefore(panel, before);
    this.panel = panel;
    // Show the right buttons whenever the menu opens.
    var open = Menu.open;
    Menu.open = function () { open.apply(Menu, arguments); self.refreshMenu(); };
    var quit = document.getElementById("menu-quit");
    if (quit) {
      // Save on the way out (before Menu's own handler closes the window).
      quit.addEventListener("click", function (e) {
        if (!Game.running || !self.available()) { return; }
        e.stopImmediatePropagation();
        self.autosave(true).then(function () { window.close(); });
      }, true);
    }
    this.startAutosave();
    this.refreshMenu();
  },

  refreshMenu: function () {
    if (!this.panel) { return; }
    var self = this;
    this.panel.hidden = true;
    document.getElementById("menu-save").hidden = !Game.running || !this.available();
    document.getElementById("menu-load").hidden = true;
    document.getElementById("menu-continue").hidden = true;
    this.list().then(function (l) {
      self._saves = l;
      document.getElementById("menu-load").hidden = !l.length;
      document.getElementById("menu-continue").hidden = Game.running || !l.length;
      if (!Game.running && l.length) { document.getElementById("menu-continue").focus(); }
    });
  },

  _continue: function () {
    var l = this._saves || [];
    if (l.length) { this._load(l[0].name); }
  },

  _load: function (name) {
    var self = this;
    this.load(name).catch(function (e) { self._note("Couldn't load: " + e.message); });
  },

  _note: function (text) {
    this.panel.hidden = false;
    var p = document.createElement("p");
    p.className = "save-note";
    p.textContent = text;
    this.panel.appendChild(p);
  },

  _when: function (t) {
    var d = new Date(t);
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric" }) + " " + d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  },

  // The list of slots: "save" writes one, "load" reads one.
  _panel: function (mode) {
    var self = this, panel = this.panel;
    if (!panel.hidden && panel.dataset.mode === mode) { panel.hidden = true; return; }
    panel.dataset.mode = mode;
    panel.innerHTML = "";
    panel.hidden = false;
    this.list().then(function (l) {
      self._saves = l;
      var by = {};
      l.forEach(function (s) { by[s.name] = s; });
      var rows = mode === "save" ? [] : (by.autosave ? [by.autosave] : []);
      for (var n = 1; n <= self.SLOTS; n++) {
        var nm = self.slotName(n);
        if (by[nm] || mode === "save") { rows.push(by[nm] || { name: nm, slot: String(n), empty: true }); }
      }
      rows.forEach(function (s) {
        var b = document.createElement("button");
        b.className = "save-slot";
        b.style.fontSize = "0.85em";
        var label = s.name === "autosave" ? "Autosave" : "Slot " + s.slot;
        b.textContent = label + ": " + (s.empty ? "empty" : s.place + ", " + s.day + " (" + self._when(s.savedAt) + ")");
        b.addEventListener("click", function () {
          if (mode === "load") { self._load(s.name); return; }
          b.disabled = true;
          b.textContent = label + ": saving...";
          self.save(Number(s.slot)).then(function () {
            panel.hidden = true;
            self.refreshMenu();
            UI.log("Saved in slot " + s.slot + ".", "info");
            Menu.close();
          }, function (e) { b.disabled = false; self._note("Couldn't save: " + e.message); });
        });
        panel.appendChild(b);
      });
      if (!rows.length) { self._note("No saves yet."); }
    });
  }
};
