// The new game setup: world temperature, sea level and rainfall, each a slider from -100 to 100 (0 = the
// usual world). Menu > New game opens it; Start makes the world with them.
//   temp: hotter or colder everywhere: shifts the biome bands (src/game/Biomes.js) and the weather's
//         temperatures (src/game/Weather.js), so more desert and jungle, or more tundra, glacier and snow.
//   sea:  sea level: higher drowns the coasts and lowlands (less land, more islands and lakes); lower
//         lays bare the continental shelves (more land). The deep ocean between continents stays sea.
//         (src/game/Tectonics.js)
//   rain: wetter or drier land: shifts the biomes (desert to swamp) and how much moisture the sea gives
//         the air and how many rain fronts and storms there are (src/game/Weather.js).
// The settings a world was made with are kept on it (Game.overworld.setup), so saves keep them.
var WorldSetup = {
  DEFAULTS: { temp: 0, sea: 0, rain: 0 },
  // The settings for the world being made (and, once it's made, the world's own: ow.setup).
  current: { temp: 0, sea: 0, rain: 0 },
  SLIDERS: [
    { id: "temp", name: "World temperature", words: ["Ice age", "Cold", "Cool", "Temperate", "Warm", "Hot", "Hothouse"] },
    { id: "sea",  name: "Sea level",         words: ["Very low", "Low", "Lowish", "Normal", "Highish", "High", "Very high"] },
    { id: "rain", name: "Rainfall",          words: ["Parched", "Dry", "Dryish", "Normal", "Damp", "Wet", "Drenched"] }
  ],
  // How far each setting moves things at +-100.
  TEMP_BIOME: 0.22,  // biome temperature (0 = pole, 1 = equator)
  TEMP_C: 9,         // weather degrees C
  SEA_ELEV: 0.16,    // tectonic elevation (continents are about 0.5 high inland)
  RAIN_BIOME: 0.22,  // biome wetness (0-1-ish)
  RAIN_EVAP: 0.5,    // the sea's moisture x (1 + this x rain)
  RAIN_SYSTEMS: 0.4, // weather systems alive x (1 + this x rain)

  // Settings as -1..1 numbers.
  get: function (ow) {
    var s = (ow && ow.setup) || this.current || this.DEFAULTS;
    var f = function (v) { v = +v; return isFinite(v) ? Math.max(-1, Math.min(1, v / 100)) : 0; };
    return { temp: f(s.temp), sea: f(s.sea), rain: f(s.rain) };
  },
  set: function (s) {
    var d = this.DEFAULTS, c = {};
    Object.keys(d).forEach(function (k) { var v = s && s[k] !== undefined ? Math.round(+s[k]) : d[k]; c[k] = isFinite(v) ? Math.max(-100, Math.min(100, v)) : d[k]; });
    this.current = c;
    return c;
  },
  // A word for a slider value.
  word: function (id, v) {
    var sl = this.SLIDERS.filter(function (s) { return s.id === id; })[0];
    var i = Math.round((Math.max(-100, Math.min(100, v)) + 100) / 200 * (sl.words.length - 1));
    return sl.words[i];
  },

  // ---- The setup screen, inside the main menu ----
  el: null,
  isOpen: function () { return !!this.el && !this.el.hidden; },
  init: function () {
    if (this.el) { return; }
    var self = this, box = document.querySelector("#menu .menu-box"), main = document.getElementById("menu-main");
    var el = document.createElement("div");
    el.id = "menu-setup";
    el.hidden = true;
    var h = '<h2 class="setup-title">New game</h2><p class="setup-note">Shape the world before you set out.</p>';
    this.SLIDERS.forEach(function (s) {
      h += '<label class="setup-row"><span class="setup-name">' + s.name + '</span><span class="setup-word" id="setup-' + s.id + '-word"></span>' +
        '<input type="range" id="setup-' + s.id + '" min="-100" max="100" step="5" value="0"></label>';
    });
    h += '<p class="setup-hint" id="setup-hint"></p>';
    h += '<div class="setup-buttons"><button id="setup-defaults">Defaults</button><button id="setup-back">Back</button><button id="setup-start">Start</button></div>';
    el.innerHTML = h;
    box.insertBefore(el, main.nextSibling);
    this.el = el;
    this.SLIDERS.forEach(function (s) {
      document.getElementById("setup-" + s.id).addEventListener("input", function () { self._read(); });
    });
    document.getElementById("setup-defaults").addEventListener("click", function () { self._fill(self.DEFAULTS); });
    document.getElementById("setup-back").addEventListener("click", function () { self.close(); });
    document.getElementById("setup-start").addEventListener("click", function () { self.start(); });
    el.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); self.close(); }
    });
  },
  _fill: function (s) {
    var self = this;
    this.SLIDERS.forEach(function (sl) { document.getElementById("setup-" + sl.id).value = s[sl.id]; });
    this._read();
  },
  _read: function () {
    var s = {}, self = this;
    this.SLIDERS.forEach(function (sl) {
      var v = +document.getElementById("setup-" + sl.id).value;
      s[sl.id] = v;
      document.getElementById("setup-" + sl.id + "-word").textContent = self.word(sl.id, v) + (v ? " (" + (v > 0 ? "+" : "") + v + ")" : "");
    });
    var g = this.get({ setup: s }), hint = [];
    hint.push(g.temp > 0.3 ? "More desert, savannah and jungle; less snow." : g.temp < -0.3 ? "More tundra, taiga and glacier; snowy winters." : "Climate bands as usual.");
    hint.push(g.sea > 0.3 ? "Less land: drowned coasts, more islands and lakes." : g.sea < -0.3 ? "More land: wide coastal plains." : "");
    hint.push(g.rain > 0.3 ? "Wetter: forests, marsh and more storms." : g.rain < -0.3 ? "Drier: steppe and desert, fewer rain fronts." : "");
    document.getElementById("setup-hint").textContent = hint.filter(Boolean).join(" ");
    this.set(s);
    return s;
  },
  open: function () {
    this.init();
    this._fill(this.current || this.DEFAULTS);
    document.getElementById("menu-main").hidden = true;
    document.getElementById("menu-tabs").hidden = true;
    document.getElementById("menu-options").hidden = true;
    this.el.hidden = false;
    document.getElementById("setup-start").focus();
  },
  close: function () {
    if (!this.el) { return; }
    this.el.hidden = true;
    Menu.tab("game");
    document.getElementById("menu-tabs").hidden = !Game.running;
    document.getElementById("menu-new").focus();
  },
  start: function () {
    this._read();
    this.el.hidden = true;
    Menu.close();
    Game.newWorld(this.current);
  }
};
