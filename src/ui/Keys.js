// Key bindings: every action and the keys that do it. Rebind them in the menu (Controls); the choice is
// kept in localStorage. Player.js and src/main.js look keys up here (Keys.is), and Keys.apply()
// rebuilds Player's key tables after a change. Esc (menu / close) and the dialogue's number keys are fixed.
var Keys = {
  // [action, label, default keys]
  ACTIONS: [
    ["up", "Move up", ["ArrowUp", "w", "8"]],
    ["upright", "Move up-right", ["PageUp", "9"]],
    ["right", "Move right", ["ArrowRight", "d", "6"]],
    ["downright", "Move down-right", ["PageDown", "3"]],
    ["down", "Move down", ["ArrowDown", "s", "2"]],
    ["downleft", "Move down-left", ["End", "1"]],
    ["left", "Move left", ["ArrowLeft", "a", "4"]],
    ["upleft", "Move up-left", ["Home", "7"]],
    ["wait", "Wait", [".", "5", "Clear"]],
    ["use", "Use / enter", ["e", "Enter", " "]],
    ["attack", "Attack", ["f"]],
    ["dodge", "Dodge", ["q"]],
    ["leave", "Leave map", ["x"]],
    ["door", "Shut / open door", ["c"]],
    ["talk", "Talk to companion", ["t"]],
    ["bag", "Bag", ["i", "Tab"]],
    ["journal", "Quests", ["j"]],
    ["fleet", "Caravan / ship", ["v"]],
    ["estate", "Home & business", ["h"]],
    ["borders", "Borders", ["b"]],
    ["names", "Place names", ["n"]],
    ["people", "People", ["p"]],
    ["zoomin", "Zoom in", ["+", "="]],
    ["zoomout", "Zoom out", ["-", "_"]]
  ],
  // Shown in the list but not rebindable.
  FIXED: [["Menu / close", "Esc"], ["Walk to", "Left click"], ["Info", "Right click"], ["Pan map", "Middle drag"], ["Zoom", "Wheel"]],
  MOVES: ["up", "upright", "right", "downright", "down", "downleft", "left", "upleft"], // ROT.DIRS[8] order
  STORE: "theproject.keys",
  map: null,

  norm: function (k) { return k && k.length === 1 ? k.toLowerCase() : k; },
  defaults: function () {
    var m = {};
    this.ACTIONS.forEach(function (a) { m[a[0]] = a[2].slice(); });
    return m;
  },
  load: function () {
    this.map = this.defaults();
    try {
      var saved = JSON.parse(localStorage.getItem(this.STORE) || "null");
      if (saved) { for (var id in saved) { if (this.map[id] && Array.isArray(saved[id])) { this.map[id] = saved[id]; } } }
    } catch (e) { /* ignore a broken store */ }
    this.apply();
  },
  save: function () { try { localStorage.setItem(this.STORE, JSON.stringify(this.map)); } catch (e) { /* ignore */ } },
  reset: function () { this.map = this.defaults(); this.save(); this.apply(); },

  // Does key k do action id?
  is: function (id, k) {
    if (!this.map) { this.load(); }
    var n = this.norm(k);
    return (this.map[id] || []).some(function (b) { return b === n || b === k; });
  },
  // Which action a key does (or null).
  actionOf: function (k) {
    if (!this.map) { this.load(); }
    for (var id in this.map) { if (this.is(id, k)) { return id; } }
    return null;
  },
  // Bind key k to action id (slot i, or a new slot), taking it off any other action.
  bind: function (id, k, i) {
    var n = this.norm(k), self = this;
    for (var o in this.map) { this.map[o] = this.map[o].filter(function (b) { return self.norm(b) !== n; }); }
    var list = this.map[id];
    if (i === undefined || i >= list.length) { list.push(n); } else { list[i] = n; }
    this.save();
    this.apply();
  },
  unbind: function (id, i) { this.map[id].splice(i, 1); this.save(); this.apply(); },

  // Player's key tables (it looks keys up in objects).
  apply: function () {
    if (typeof Player === "undefined") { return; }
    var self = this, table = function (id) {
      var t = {};
      self.map[id].forEach(function (k) { t[k] = true; if (k.length === 1) { t[k.toUpperCase()] = true; } });
      return t;
    };
    var km = {};
    this.MOVES.forEach(function (id, d) { self.map[id].forEach(function (k) { km[k] = d; if (k.length === 1) { km[k.toUpperCase()] = d; } }); });
    Player.KEY_MAP = km;
    Player.INTERACT_KEYS = table("use");
    Player.ATTACK_KEYS = table("attack");
    Player.DODGE_KEYS = table("dodge");
    Player.WAIT_KEYS = table("wait");
    Player.EXIT_KEYS = table("leave");
    Player.TALK_KEYS = table("talk");
    Player.DOOR_KEYS = table("door");
    var help = document.getElementById("help");
    if (help) { help.textContent = this.summary(); }
  },

  NAMES: { " ": "Space", ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→", PageUp: "PgUp", PageDown: "PgDn", Escape: "Esc" },
  label: function (k) { return this.NAMES[k] || (k.length === 1 ? k.toUpperCase() : k); },
  // The one-line reminder under the map.
  summary: function () {
    var self = this, first = function (id) { return self.map[id].length ? self.label(self.map[id][0]) : "-"; };
    return ["Move " + this.MOVES.slice(0, 8).filter(function (_, i) { return i % 2 === 0; }).map(first).join(""), "Use " + first("use"), "Attack " + first("attack"),
      "Dodge " + first("dodge"), "Wait " + first("wait"), "Door " + first("door"), "Leave " + first("leave"), "Bag " + first("bag"), "Quests " + first("journal"),
      "Talk " + first("talk"), "Fleet " + first("fleet"), "Home " + first("estate"), "Borders " + first("borders"), "Names " + first("names"),
      "People " + first("people"), "Zoom " + first("zoomin") + "/" + first("zoomout"), "Menu Esc"].join(" · ");
  },

  // ---- The Controls list in the menu ----
  _capture: null,
  render: function (box) {
    var self = this;
    box.innerHTML = "";
    var table = document.createElement("div");
    table.className = "keys";
    this.ACTIONS.forEach(function (a) {
      var row = document.createElement("div"), name = document.createElement("span");
      row.className = "keyrow";
      name.textContent = a[1];
      row.appendChild(name);
      var cell = document.createElement("span");
      cell.className = "keycell";
      self.map[a[0]].forEach(function (k, i) {
        var b = document.createElement("button");
        b.className = "keycap";
        b.textContent = self._capture && self._capture.id === a[0] && self._capture.i === i ? "..." : self.label(k);
        b.title = "Click to change, right-click to remove";
        b.addEventListener("click", function () { self._startCapture(box, a[0], i); });
        b.addEventListener("contextmenu", function (e) { e.preventDefault(); self.unbind(a[0], i); self.render(box); });
        cell.appendChild(b);
      });
      var add = document.createElement("button");
      add.className = "keycap add";
      add.textContent = self._capture && self._capture.id === a[0] && self._capture.i === self.map[a[0]].length ? "..." : "+";
      add.title = "Add a key";
      add.addEventListener("click", function () { self._startCapture(box, a[0], self.map[a[0]].length); });
      cell.appendChild(add);
      row.appendChild(cell);
      table.appendChild(row);
    });
    this.FIXED.forEach(function (f) {
      var row = document.createElement("div");
      row.className = "keyrow fixed";
      row.innerHTML = "<span></span><span class=\"keycell\"><span class=\"keycap\"></span></span>";
      row.firstChild.textContent = f[0];
      row.querySelector(".keycap").textContent = f[1];
      table.appendChild(row);
    });
    box.appendChild(table);
    var reset = document.createElement("button");
    reset.className = "keyreset";
    reset.textContent = "Reset to defaults";
    reset.addEventListener("click", function () { self.reset(); self.render(box); });
    box.appendChild(reset);
  },
  _startCapture: function (box, id, i) {
    var self = this;
    if (this._listener) { window.removeEventListener("keydown", this._listener, true); }
    this._capture = { id: id, i: i };
    this._listener = function (e) {
      e.preventDefault();
      e.stopImmediatePropagation();
      window.removeEventListener("keydown", self._listener, true);
      self._listener = null;
      var c = self._capture;
      self._capture = null;
      if (e.key !== "Escape" && e.key !== "Shift" && e.key !== "Control" && e.key !== "Alt" && e.key !== "Meta") { self.bind(c.id, e.key, c.i); }
      self.render(box);
    };
    window.addEventListener("keydown", this._listener, true);
    this.render(box);
  },
  capturing: function () { return !!this._capture; }
};
