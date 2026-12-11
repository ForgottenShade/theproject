// Weather: winds, clouds, rain, snow, thunderstorms and dust storms over the world map.
//
// The model works on a coarse grid over the world map (one weather square = Weather.G x G world squares).
//
//   Seasons: a year is Clock.YEAR days (day 1 = the first day of spring in the north). The north
//     (top half of the map) has summer while the south has winter.
//   Pressure: three belts each side of the equator (low at the equator, high round the tropics,
//     low in the middle latitudes, high at the poles), plus a high over each warm ocean (the great
//     subtropical highs), plus the land: low over land in summer (it heats up), high in winter.
//     The belts drift north and south with the seasons.
//   Wind: flows round the highs (clockwise in the north, anticlockwise in the south, the way the
//     spinning world turns it), and a little out of the highs into the lows (more over rough land
//     than over smooth sea). That gives the trade winds, the westerlies and the polar easterlies, and
//     winds that circle the oceans all year. Where land meets sea the summer low / winter high over the
//     land makes monsoon winds that blow in from the sea in summer and out to sea in winter.
//   Moisture: warm sea fills the air with water; the air is carried downwind. Over land it loses a
//     little all the time, and a lot where the wind pushes it uphill (it rises, cools and rains).
//     So the windward side of hills and mountains is wet and cloudy, and the land behind them dry
//     (a rain shadow).
//   Weather systems: rain fronts start over moist sea and are blown along by the wind (round the
//     oceans, onto the coasts); thunderstorms grow where it's hot and wet; dust storms rise over hot
//     dry deserts and steppes. Each lives a few days, swelling and fading.
//   What falls: snow where it's freezing, thunderstorms where it's hot and the clouds are towering,
//     rain otherwise; dust storms where it's dry and the wind is strong.
//   Snow lies on the ground where it falls and melts when it's warm (shown at ground level only).
//
// Weather changes travel: every kind of weather slows you on the world map (and at ground level), and
// the wind speeds up or slows down sailing ships by their heading (Vehicles.shipMinutes).
// Drawing (clouds on the far zooms, rain/snow/dust/lightning up close, snow on the ground) is WeatherFX below.
var Weather = {
  G: 4,          // world squares per weather square
  TARGET: 70,    // weather systems alive at once (about)
  STEP: 0.012,   // weather squares a system drifts an hour per knot of wind
  KINDS: ["clear", "cloudy", "rain", "storm", "snow", "dust"],
  NAMES: { clear: "Clear", cloudy: "Overcast", rain: "Rain", storm: "Thunderstorm", snow: "Snow", dust: "Dust storm" },
  ICONS: { clear: "☀", cloudy: "☁", rain: "☂", storm: "ϟ", snow: "❄", dust: "≋" },
  // Travel: minutes on land are multiplied by base + per * intensity (0-1); at sea by sea + seaPer * intensity.
  SLOW: {
    clear:  { base: 1,    per: 0,    sea: 1,    seaPer: 0 },
    cloudy: { base: 1,    per: 0,    sea: 1,    seaPer: 0 },
    rain:   { base: 1.15, per: 0.3,  sea: 1.03, seaPer: 0.07 },
    storm:  { base: 1.4,  per: 0.4,  sea: 1.2,  seaPer: 0.3 },
    snow:   { base: 1.25, per: 0.6,  sea: 1.1,  seaPer: 0.15 },
    dust:   { base: 1.35, per: 0.65, sea: 1.1,  seaPer: 0.2 }
  },
  DUSTY: { desert: 1, erg: 1, dhill: 1, dmountain: 1, steppe: 0.7, savannah: 0.5, shill: 0.5 },

  // Saved (Save.STATE): the systems, the snow on the ground, the hour last worked out, our random state.
  systems: [],
  snow: null,
  _hour: null,
  _seed: 1,
  _last: null,   // the weather where you were last hour ("kind"), to tell you when it changes

  // Worked out from the world (not saved; rebuilt after loading).
  _ow: null, _day: null,

  // ---- Our own random numbers (so the weather doesn't shift the world's rot.js random sequence) ----
  rand: function () {
    var t = (this._seed = (this._seed + 0x6D2B79F5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  },

  // A new world: no systems yet; snow where it's freezing; a few days of weather run ahead so it starts mid-flow.
  reset: function (ow) {
    this._seed = (Math.floor(ROT.RNG.getUniform() * 2147483647) ^ 0x5bd1e995) | 0;
    this.systems = [];
    this._ow = null; this._day = null;
    this.ensure(ow);
    var N = this.GW * this.GH;
    this.snow = new Float32Array(N);
    for (var i = 0; i < N; i++) { if (this.T[i] < 0 && this.land[i] > 0.2) { this.snow[i] = Math.min(80, -this.T[i] * 3); } }
    this._hour = Math.floor(Clock.minutes / 60);
    for (var h = 0; h < 72; h++) { this._hourly(this._hour - 72 + h, true); }
    this._fields(this._hour);
    this._last = null;
  },

  // Build what's worked out from the world (after a new world or loading a save).
  ensure: function (ow) {
    ow = ow || Game.overworld;
    if (!ow) { return false; }
    if (this._ow === ow && this.U) { return true; }
    this._ow = ow;
    this._set = WorldSetup.get(ow.setup ? ow : { setup: WorldSetup.DEFAULTS }); // old saves: the usual world
    var G = this.G, W = ow.width, H = ow.height, GW = Math.ceil(W / G), GH = Math.ceil(H / G), N = GW * GH;
    this.GW = GW; this.GH = GH;
    var land = new Float32Array(N), elev = new Float32Array(N), dust = new Float32Array(N), T = ow.tect;
    var cnt = new Float32Array(N), KEYS = Overworld.keys(W, H);
    for (var y = 0; y < H; y++) {
      for (var x = 0; x < W; x++) {
        var i = y * W + x, c = ow.cells[KEYS[i]], g = Math.floor(y / G) * GW + Math.floor(x / G);
        cnt[g]++;
        if (!c || c.type === "water" || c.type === "lake") { continue; }
        var t = Tiles[c.type] || {};
        land[g]++;
        elev[g] += (t.peak ? 1.8 : c.type === "pass" ? 1.1 : t.elev === "hill" ? 0.8 : 0.2) + (T ? 0.6 * Math.max(0, T.relief[i]) + 0.4 * Math.max(0, T.elev[i]) : 0);
        dust[g] += this.DUSTY[c.type] || 0;
      }
    }
    for (var j = 0; j < N; j++) { var n = cnt[j] || 1; land[j] /= n; elev[j] /= n; dust[j] /= n; }
    this.land = land; this.elev = elev; this.dust = dust;
    this.landS = this._blur(land, GW, GH, 4, 2);   // continents and oceans, for pressure
    this.landM = this._blur(land, GW, GH, 3, 1);   // land near the coast, for the monsoons
    this.landT = this._blur(land, GW, GH, 2, 2);   // nearby land, for how hot summers get
    var N2 = N;
    this.U = new Float32Array(N2); this.V = new Float32Array(N2); this.T = new Float32Array(N2);
    this.M = new Float32Array(N2); this.R = new Float32Array(N2); this.P = new Float32Array(N2);
    this.C = new Float32Array(N2); this.D = new Float32Array(N2); this.K = new Uint8Array(N2);
    this.I = new Float32Array(N2); this.X = new Float32Array(N2); // X: storm (convective) share of the cloud
    this.GU = new Float32Array(N2); this.GV = new Float32Array(N2); // gusts from the systems
    // Wind strength: scaled once (at the first day of spring) so the middle of the range is about 12 knots.
    this._scale = 1;
    this._climate(0);
    var sp = [];
    for (var k = 0; k < N; k++) { sp.push(Math.hypot(this.U[k], this.V[k])); }
    sp.sort(function (a, b) { return a - b; });
    this._scale = 12 / Math.max(1e-6, sp[Math.floor(sp.length * 0.5)]);
    this._day = null;
    this._climateFor(Clock.minutes);
    if (!this.snow || this.snow.length !== N) { this.snow = new Float32Array(N); }
    this._fields(Math.floor(Clock.minutes / 60));
    return true;
  },

  _blur: function (src, W, H, r, passes) {
    var a = Float32Array.from(src), b = new Float32Array(a.length);
    for (var p = 0; p < passes; p++) {
      for (var y = 0; y < H; y++) {
        for (var x = 0; x < W; x++) {
          var s = 0, n = 0;
          for (var d = -r; d <= r; d++) { var xx = x + d; if (xx < 0 || xx >= W) { continue; } s += a[y * W + xx]; n++; }
          b[y * W + x] = s / n;
        }
      }
      for (var y2 = 0; y2 < H; y2++) {
        for (var x2 = 0; x2 < W; x2++) {
          var s2 = 0, n2 = 0;
          for (var d2 = -r; d2 <= r; d2++) { var yy = y2 + d2; if (yy < 0 || yy >= H) { continue; } s2 += b[yy * W + x2]; n2++; }
          a[y2 * W + x2] = s2 / n2;
        }
      }
    }
    return a;
  },

  // ---- Seasons ----
  // phase: 0 = first day of spring in the north, 0.25 midsummer, 0.5 autumn, 0.75 midwinter.
  phase: function (minutes) { return ((minutes === undefined ? Clock.minutes : minutes) / 1440 / Clock.YEAR) % 1; },
  // +1 at the height of northern summer, -1 at the height of northern winter.
  summer: function (minutes) { return Math.sin(2 * Math.PI * this.phase(minutes)); },
  lat: function (gy) { return (this.GH / 2 - (gy + 0.5)) / (this.GH / 2); }, // +1 the north pole (top), -1 the south

  _climateFor: function (minutes) {
    var day = Math.floor(minutes / 1440);
    if (this._day === day) { return; }
    this._day = day;
    this._climate(this.phase(day * 1440 + 720));
  },

  // Pressure, wind, temperature, moisture and rain on the hills, for a time of year.
  _climate: function (phase) {
    var GW = this.GW, GH = this.GH, N = GW * GH, s = Math.sin(2 * Math.PI * phase);
    var P = this.P, U = this.U, V = this.V, T = this.T, land = this.land, landS = this.landS, elev = this.elev;
    var shift = 0.08 * s; // the belts follow the sun north in northern summer
    for (var gy = 0; gy < GH; gy++) {
      var lat = this.lat(gy), phi = lat - shift, a = Math.abs(phi), hs = lat >= 0 ? s : -s;
      var belt = -Math.cos(2 * Math.PI * phi / 0.6);
      var sub = Math.exp(-Math.pow((a - 0.3) / 0.16, 2)), mon = Math.exp(-Math.pow((a - 0.25) / 0.22, 2));
      var base = 27 - 52 * Math.pow(Math.abs(lat), 1.4), amp = 4 + 22 * Math.abs(lat);
      for (var gx = 0; gx < GW; gx++) {
        var i = gy * GW + gx, L = landS[i];
        P[i] = 0.7 * belt + 2.2 * (1 - L) * sub - 1.8 * hs * (this.landM[i] - 0.4) * mon;
        T[i] = base + amp * hs * 0.5 * (0.45 + 0.75 * this.landT[i]) - 7 * elev[i] + this._set.temp * WorldSetup.TEMP_C;
      }
    }
    // Wind from the pressure.
    for (var y = 0; y < GH; y++) {
      var la = this.lat(y), cor = Math.min(1, Math.abs(la) / 0.12) * (la >= 0 ? 1 : -1);
      for (var x = 0; x < GW; x++) {
        var k = y * GW + x;
        var gxp = (P[y * GW + Math.min(GW - 1, x + 1)] - P[y * GW + Math.max(0, x - 1)]) / 2 * GW / 40;
        var gyp = (P[Math.min(GH - 1, y + 1) * GW + x] - P[Math.max(0, y - 1) * GW + x]) / 2 * GH / 12.5;
        var fr = 0.25 + 0.45 * land[k];
        // Round the highs (clockwise in the north: gradient points to the high, so (gy, -gx)); out of them by friction.
        U[k] = (cor * gyp - fr * gxp) * this._scale;
        V[k] = (-cor * gxp - fr * gyp) * this._scale;
        var sp = Math.hypot(U[k], V[k]);
        if (land[k] > 0.5) { var f = 0.8 - 0.1 * Math.min(1, elev[k]); U[k] *= f; V[k] *= f; } // land slows the wind
        if (sp > 40) { U[k] *= 40 / sp; V[k] *= 40 / sp; }
      }
    }
    this._moisture();
  },

  // Moisture carried downwind from the sea; rain where it's pushed up hills (and a rain shadow behind).
  _moisture: function () {
    var GW = this.GW, GH = this.GH, N = GW * GH, U = this.U, V = this.V, T = this.T, land = this.land, elev = this.elev;
    var M = this.M, R = this.R, M2 = new Float32Array(N), up = new Float32Array(N), loss = new Float32Array(N);
    var ux = new Float32Array(N), uy = new Float32Array(N);
    for (var i = 0; i < N; i++) {
      var sp = Math.hypot(U[i], V[i]) || 1, st = Math.min(1, sp / 8) / sp; // light winds carry the air less far
      var x = i % GW, y = (i - x) / GW;
      ux[i] = Math.max(0, Math.min(GW - 1.001, x - U[i] * st));
      uy[i] = Math.max(0, Math.min(GH - 1.001, y - V[i] * st));
      var ue = this._bil(elev, ux[i], uy[i]);
      var rise = Math.max(0, elev[i] - ue);
      loss[i] = land[i] < 0.5 ? 0 : 0.035 + 0.55 * rise + (elev[i] > 1.2 ? 0.05 : 0) + (T[i] < -10 ? 0.03 : 0);
      M[i] = land[i] < 0.5 ? this._evap(T[i]) : 0.3;
    }
    for (var it = 0; it < 45; it++) {
      for (var j = 0; j < N; j++) {
        if (land[j] < 0.5) { M2[j] = this._evap(T[j]); continue; }
        var jx = j % GW, jy = (j - jx) / GW;
        var nb = (M[jy * GW + Math.max(0, jx - 1)] + M[jy * GW + Math.min(GW - 1, jx + 1)] + M[Math.max(0, jy - 1) * GW + jx] + M[Math.min(GH - 1, jy + 1) * GW + jx]) / 4;
        var m = this._bil(M, ux[j], uy[j]) * 0.8 + nb * 0.2; // carried by the wind, and mixing a little
        up[j] = m;
        M2[j] = m * (1 - Math.min(0.9, loss[j]));
      }
      M.set(M2);
    }
    for (var k = 0; k < N; k++) {
      R[k] = land[k] < 0.5 ? 0 : Math.min(1, up[k] * Math.min(0.9, loss[k]) / 0.08);
    }
  },
  _evap: function (t) { return Math.max(0.15, Math.min(1, 0.25 + t / 32)) * (1 + this._set.rain * WorldSetup.RAIN_EVAP); },
  _set: { temp: 0, sea: 0, rain: 0 }, // the world's setup (src/game/WorldSetup.js), from ensure()
  // Weather systems alive at once: more in a wet world, fewer in a dry one.
  target: function () { return Math.round(this.TARGET * (1 + this._set.rain * WorldSetup.RAIN_SYSTEMS)); },
  _bil: function (A, x, y) {
    var GW = this.GW, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    var x1 = Math.min(GW - 1, x0 + 1), y1 = Math.min(this.GH - 1, y0 + 1);
    return (A[y0 * GW + x0] * (1 - fx) + A[y0 * GW + x1] * fx) * (1 - fy) + (A[y1 * GW + x0] * (1 - fx) + A[y1 * GW + x1] * fx) * fy;
  },

  // ---- Time ----

  advance: function () {
    if (!Game.overworld || !this.ensure()) { return; }
    var hour = Math.floor(Clock.minutes / 60);
    if (this._hour === null) { this._hour = hour; }
    if (this._hour >= hour) { return; }
    // A long sleep or a long voyage: at most a few days are worked through hour by hour.
    if (hour - this._hour > 24 * 6) { this._hour = hour - 24 * 6; }
    while (this._hour < hour) { this._hour++; this._hourly(this._hour); }
    this._fields(this._hour);
    this.syncWind();
    this._tell();
    if (typeof WeatherFX !== "undefined") { WeatherFX.changed(); }
  },

  _hourly: function (hour, quiet) {
    var GW = this.GW, GH = this.GH;
    this._climateFor(hour * 60);
    // Systems drift with the wind, swell and fade.
    var keep = [];
    for (var s = 0; s < this.systems.length; s++) {
      var sy = this.systems[s], i = this._idx(sy.x, sy.y);
      sy.x += (this.U[i] + (sy.dx || 0)) * this.STEP;
      sy.y += (this.V[i] + (sy.dy || 0)) * this.STEP;
      var dry = this.land[i] > 0.5 && this.M[i] < 0.3;
      sy.age += sy.kind === 2 ? (this.dust[i] < 0.3 ? 3 : 1) : 1 + (dry ? 1.5 : 0) + (sy.kind === 1 && this.T[i] < 12 ? 2 : 0);
      if (sy.age < sy.life && sy.x > -sy.r && sy.y > -sy.r && sy.x < GW + sy.r && sy.y < GH + sy.r) { keep.push(sy); }
    }
    this.systems = keep;
    // New ones.
    for (var n = 0; n < 3 && this.systems.length < this.target(); n++) {
      if (this.rand() < 0.5) { this._spawn(); }
    }
    if (!quiet) { this._fields(hour); }
    else { this._fields(hour, true); }
    // Snow piles up and melts.
    var S = this.snow, K = this.K, I = this.I, N = GW * GH, dh = this._diurnal(hour);
    if (!S) { return; }
    for (var j = 0; j < N; j++) {
      var t = this.T[j] + dh;
      if (K[j] === 4) { S[j] = Math.min(150, S[j] + 2.2 * I[j]); }
      else if (S[j] > 0 && t > 0) { S[j] = Math.max(0, S[j] - 0.22 * t * (K[j] === 2 || K[j] === 3 ? 2 : 1)); }
    }
  },

  _idx: function (x, y) {
    var gx = Math.max(0, Math.min(this.GW - 1, Math.floor(x))), gy = Math.max(0, Math.min(this.GH - 1, Math.floor(y)));
    return gy * this.GW + gx;
  },
  _diurnal: function (hour) { return -4 * Math.cos(2 * Math.PI * (((hour % 24) + 24) % 24 - 15) / 24); },

  // A new system, where it's likely to start: rain fronts over moist sea (and on the hills), thunderstorms
  // where it's hot and wet, dust storms over hot dry deserts.
  _spawn: function () {
    var GW = this.GW, GH = this.GH;
    var r = this.rand(), kind = r < 0.72 ? 0 : r < 0.88 ? 1 : 2;
    for (var tries = 0; tries < 40; tries++) {
      var x = this.rand() * GW, y = this.rand() * GH, i = this._idx(x, y);
      var M = this.M[i], T = this.T[i], sea = this.land[i] < 0.5, p;
      if (kind === 0) { p = sea ? M * 0.9 : (0.3 * M + 0.6 * this.R[i]); }
      else if (kind === 1) { p = T > 18 && M > 0.45 ? (T - 18) / 12 * M : 0; }
      else { p = !sea && this.dust[i] > 0.4 && M < 0.35 && T > 12 ? this.dust[i] * (1 - M) * Math.min(1, (T - 12) / 12) : 0; }
      if (this.rand() >= p) { continue; }
      var ang = this.rand() * Math.PI * 2;
      this.systems.push({
        kind: kind, x: x, y: y,
        r: kind === 0 ? 3 + this.rand() * 6 : kind === 1 ? 1.5 + this.rand() * 2.5 : 2 + this.rand() * 3,
        s: kind === 0 ? 0.6 + this.rand() * 0.6 : kind === 1 ? 0.8 + this.rand() * 0.5 : 0.7 + this.rand() * 0.5,
        age: 0, life: kind === 0 ? 48 + this.rand() * 96 : kind === 1 ? 10 + this.rand() * 20 : 18 + this.rand() * 36,
        dx: Math.cos(ang) * 2, dy: Math.sin(ang) * 2 // a little drift of its own
      });
      return;
    }
  },

  // Clouds, rain, snow, storms and dust everywhere, for an hour.
  _fields: function (hour, light) {
    var GW = this.GW, GH = this.GH, N = GW * GH, C = this.C, D = this.D, X = this.X, K = this.K, I = this.I;
    var GU = this.GU, GV = this.GV;
    // Clouds hug the windward hills all the time.
    for (var i = 0; i < N; i++) { C[i] = 0.6 * this.R[i]; D[i] = 0; X[i] = 0; GU[i] = 0; GV[i] = 0; }
    for (var s = 0; s < this.systems.length; s++) {
      var sy = this.systems[s], life = Math.sin(Math.PI * Math.min(1, sy.age / sy.life)), str = sy.s * Math.min(1, 0.25 + life);
      var r = sy.r, x0 = Math.max(0, Math.floor(sy.x - r)), x1 = Math.min(GW - 1, Math.ceil(sy.x + r));
      var y0 = Math.max(0, Math.floor(sy.y - r)), y1 = Math.min(GH - 1, Math.ceil(sy.y + r));
      for (var y = y0; y <= y1; y++) {
        for (var x = x0; x <= x1; x++) {
          var dx = (x + 0.5 - sy.x) / r, dy = (y + 0.5 - sy.y) / r, d2 = dx * dx + dy * dy;
          if (d2 >= 1) { continue; }
          var f = (1 - d2) * (1 - d2) * str, j = y * GW + x;
          if (sy.kind === 2) { D[j] += f; }
          else {
            C[j] += f * (sy.kind === 1 ? 1.2 : 1);
            if (sy.kind === 1) { X[j] += f; }
          }
          // Storms blow: gusts along the wind (dust storms hardest).
          var g = f * (sy.kind === 0 ? 0.5 : 1);
          var j0 = j, sp = Math.hypot(this.U[j0], this.V[j0]) || 1;
          GU[j] += this.U[j0] / sp * g * 14; GV[j] += this.V[j0] / sp * g * 14;
        }
      }
    }
    var dh = this._diurnal(hour);
    for (var k = 0; k < N; k++) {
      var c = Math.min(1.4, C[k]), t = this.T[k] + dh, m = this.M[k];
      var p = Math.max(0, Math.min(1, (c - 0.45) / 0.55)) * (0.45 + 0.55 * m) + 0.35 * this.R[k] * this.R[k];
      p = Math.min(1, p);
      var kind = 0;
      if (p > 0.06) {
        kind = t <= 0.5 ? 4 : (X[k] > 0.35 && t > 10 && p > 0.25 ? 3 : 2);
      } else if (D[k] > 0.2 && this.land[k] >= 0.5 && this.dust[k] > 0.3 && m < 0.45) {
        kind = 5; p = Math.min(1, D[k] * this.dust[k] * 1.4);
      } else if (c > 0.35) { kind = 1; }
      K[k] = kind; I[k] = kind <= 1 ? 0 : p;
    }
  },

  // ---- Asking ----

  // The weather on world square (wx, wy).
  at: function (wx, wy) {
    if (!this.ensure()) { return { kind: "clear", i: 0, u: 0, v: 0, kn: 0, dir: 0, t: 15, snow: 0, cloud: 0 }; }
    var g = this._idx(wx / this.G, wy / this.G);
    var u = this.U[g] + this.GU[g], v = this.V[g] + this.GV[g], kn = Math.hypot(u, v);
    return {
      kind: this.KINDS[this.K[g]], i: this.I[g], u: u, v: v, kn: kn, dir: this.dirOf(u, v),
      t: Math.round(this.T[g] + this._diurnal(Math.floor(Clock.minutes / 60))), snow: this.snow ? this.snow[g] * this.snowShare(wx, wy) : 0, cloud: Math.min(1, this.C[g]), g: g
    };
  },
  // Snow lies deep only on icy land (glaciers, snowy peaks): everywhere else (tundra, fells, taiga...) only
  // this share of the snow in the air settles, so those lands keep their own look.
  ICY: { glacier: 1, snowpeak: 1 },
  SNOW_SHARE: 0.35,
  icy: function (wx, wy) {
    var ow = Game.overworld, c = ow && ow.cells && ow.cells[wx + "," + wy];
    return !!(c && this.ICY[c.type]);
  },
  snowShare: function (wx, wy) { return this.icy(wx, wy) ? 1 : this.SNOW_SHARE; },
  // Index into ROT.DIRS[8] (0 = north, 2 = east...) of the way the wind blows towards.
  dirOf: function (u, v) {
    var a = Math.atan2(u, -v);
    return ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
  },
  // The world square the player is on (whatever map they're on), or null underground.
  playerPos: function () {
    var L = Game.level, p = Game.player;
    if (!L || !p) { return null; }
    if (L === Game.overworld) { return [p.getX(), p.getY()]; }
    var base = L.ground || L;
    if (base.fog && !L.ground) { return null; } // a dungeon or a cave
    return base.worldPos || null;
  },
  here: function () { var q = this.playerPos(); return q ? this.at(q[0], q[1]) : null; },

  // Minutes for a step are multiplied by this (land, or atSea for ships).
  slows: true, // (the selftest turns this off where it times steps exactly)
  travelFactor: function (wx, wy, atSea) {
    if (!this.slows) { return 1; }
    var w = this.at(wx, wy), d = this.SLOW[w.kind];
    var f = atSea ? d.sea + d.seaPer * w.i : d.base + d.per * w.i;
    if (!atSea && w.snow > 5) { f *= 1 + Math.min(0.5, (w.snow - 5) / 80); } // wading through lying snow
    if (atSea && w.kn > 34) { f *= 1.15; } // a gale: reefed sails, heaving seas
    return f;
  },

  // Your ship's wind is the wind where you are.
  syncWind: function () {
    var q = this.playerPos();
    if (!q || typeof Vehicles === "undefined") { return; }
    var w = this.at(q[0], q[1]);
    Vehicles.wind = w.dir;
    Vehicles.windKnots = Math.round(w.kn);
  },

  text: function (w) {
    if (!w) { return ""; }
    var heavy = w.i > 0.66 ? "Heavy " : w.i < 0.25 && w.kind !== "cloudy" && w.kind !== "clear" ? "Light " : "";
    var name = this.NAMES[w.kind];
    return heavy + (heavy ? name.toLowerCase() : name);
  },
  windText: function (w) {
    if (!w) { return ""; }
    var kn = Math.round(w.kn);
    if (kn < 3) { return "calm"; }
    return "wind → " + Vehicles.DIR_NAMES[w.dir] + " " + kn + " kn" + (kn >= 34 ? " (gale)" : "");
  },
  seasonName: function () {
    var p = this.phase(), q = Math.floor(((p + 0.125) % 1) * 4); // spring centred on 0.125 ... (0 = start of spring)
    var north = ["Spring", "Summer", "Autumn", "Winter"][Math.floor(p * 4) % 4];
    var q2 = this.playerPos(), south = q2 && Game.overworld && q2[1] >= Game.overworld.height / 2;
    var names = ["Spring", "Summer", "Autumn", "Winter"];
    return south ? names[(names.indexOf(north) + 2) % 4] : north;
  },

  // Tell the player when the weather where they are changes.
  _tell: function () {
    var w = this.here();
    if (!w) { return; }
    var k = w.kind === "clear" || w.kind === "cloudy" ? "dry" : w.kind;
    if (this._last === null) { this._last = k; return; }
    if (k === this._last) { return; }
    var was = this._last;
    this._last = k;
    if (typeof UI === "undefined") { return; }
    var msg = { rain: "It starts to rain.", storm: "Thunder rolls overhead: a storm breaks.", snow: "Snow begins to fall.", dust: "A wall of dust sweeps in on the wind." }[k];
    if (!msg) { msg = was === "dust" ? "The dust storm blows itself out." : was === "snow" ? "The snow stops." : "The " + (was === "storm" ? "storm passes" : "rain stops") + "."; }
    UI.log(msg + (k !== "dry" ? " Travel is slower." : ""), k === "storm" || k === "dust" ? "warn" : undefined);
  }
};

// ---- Drawing the weather ----
// A canvas over the map (pointer events pass through). On the far zooms (colours only) it shows the
// clouds (and faintly on the closer zooms of the world map, so you can tell which squares have weather): on the world map the real cloud cover drifting round the oceans, storms dark, snow clouds white,
// dust tan, lightning flickering in the thunderheads; on a settlement map the clouds over that square
// drifting with the wind. Up close it shows what's falling: rain streaks, snowflakes, blowing dust,
// lightning flashes. Snow on the ground is drawn by Game.render (snowAt / snowTint) on settlement maps.
// The overlay is drawn from a small cached picture plus a few hundred particles a frame, and only animates
// while something is falling or flashing in view, so it doesn't slow the map.
var WeatherFX = {
  on: true,
  el: null, ctx: null,
  _parts: [],
  _flash: 0, _bolt: null, _nextBolt: 0,
  _raf: 0, _lastT: 0,
  _view: null,      // what's in view: { kind per weather square (world) or one for the settlement, ... }
  _dirty: true,

  changed: function () { this._dirty = true; },

  _canvas: function () {
    if (this.el) { return this.el; }
    // Inside the map's box, centred over the map canvas the same way the box centres that (so lining it up
    // never has to measure the page, which would cost a layout on every redraw).
    var c = document.createElement("canvas"), box = document.getElementById("game");
    c.id = "weather";
    c.style.cssText = "position:absolute;pointer-events:none;z-index:3;left:50%;top:50%;transform:translate(-50%,-50%);max-width:none;max-height:none;";
    if (!box.style.position) { box.style.position = "relative"; }
    box.appendChild(c);
    this.el = c; this.ctx = c.getContext("2d");
    return c;
  },

  applies: function (level) {
    return !!level && (level === Game.overworld || (!!level.outdoor && (!level.fog || !!level.ground)));
  },

  hide: function () {
    if (this.el) { this.el.hidden = true; }
    this._view = null;
    this._stop();
  },

  // After every Game.render: line the overlay up with the map, and work out what's in view.
  afterRender: function (level, cam) {
    if (!this.on || !Game.running || !this.applies(level) || !Weather.ensure()) { this.hide(); return; }
    var c = this._canvas(), gc = Game.display.getContainer();
    var w = Math.max(1, gc.width), h = Math.max(1, gc.height);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; c.style.width = w + "px"; c.style.height = h + "px"; this._dirty = true; }
    if (c.hidden) { c.hidden = false; }
    var world = level === Game.overworld, tiny = !!Game._tiny;
    var key = [level === Game.overworld ? "w" : "s", tiny ? 1 : 0, cam[0], cam[1], Game.view[0], Game.view[1], w, h, Weather._hour, world ? "" : level.worldPos].join("|");
    if (key !== this._key || this._dirty) {
      this._key = key; this._dirty = false;
      this._build(level, cam, w, h, world, tiny);
    }
    var v = this._view;
    if (v && v.blank && !v.animate) {
      // Nothing to show here (clear skies up close): clear once, then leave it alone.
      this._stop();
      if (!this._isBlank) { this.ctx.clearRect(0, 0, c.width, c.height); this._isBlank = true; this._parts = []; }
      return;
    }
    this._isBlank = false;
    this._draw(performance.now());
    if (v && v.animate) { this._start(); } else { this._stop(); }
  },

  // What's in view, and the still picture (haze, clouds) under the particles.
  _build: function (level, cam, w, h, world, tiny) {
    var VW = Game.view[0], VH = Game.view[1], cw = w / VW, ch = h / VH, G = Weather.G;
    // The still layer (haze, clouds) is a list of drawing steps, each one scaled drawImage or fill straight
    // onto the overlay (no full-size picture in between).
    var ops = [], sx = { push: function (f) { ops.push(f); } };
    var v = { ops: ops, clip: [Math.max(0, -cam[0] * cw), Math.max(0, -cam[1] * ch), Math.min(w, (level.width - cam[0]) * cw), Math.min(h, (level.height - cam[1]) * ch)], world: world, tiny: tiny, cam: cam, cw: cw, ch: ch, w: w, h: h, animate: false, storms: [], kinds: null, blank: false };
    if (world) {
      // Weather squares in view.
      var gx0 = Math.floor(cam[0] / G), gy0 = Math.floor(cam[1] / G), gx1 = Math.floor((cam[0] + VW - 1) / G), gy1 = Math.floor((cam[1] + VH - 1) / G);
      v.g0 = [gx0, gy0]; v.gw = gx1 - gx0 + 1; v.gh = gy1 - gy0 + 1;
      v.k = new Uint8Array(v.gw * v.gh); v.i = new Float32Array(v.gw * v.gh);
      var any = false;
      for (var gy = gy0; gy <= gy1; gy++) {
        for (var gx = gx0; gx <= gx1; gx++) {
          var gi = gy * Weather.GW + gx, li = (gy - gy0) * v.gw + (gx - gx0);
          v.k[li] = Weather.K[gi]; v.i[li] = Weather.I[gi];
          if (Weather.K[gi] >= 2) { any = true; }
          if (Weather.K[gi] === 3) { v.storms.push([(gx * G + G / 2 - cam[0]) * cw, (gy * G + G / 2 - cam[1]) * ch, G * cw, Weather.I[gi]]); }
        }
      }
      // Far zooms: the clouds. Closer in: every square where something is falling gets a clear wash and
      // streaks in the colour of what falls (dry squares stay clear), with the falling itself drawn on top.
      if (tiny) { this._clouds(sx, cam, VW, VH, w, h, 1); v.animate = v.storms.length > 0; }
      else { this._wet(sx, cam, VW, VH, w, h); v.animate = any; }
    } else {
      var q = level.ground ? level.ground.worldPos : level.worldPos, wx = q ? Weather.at(q[0], q[1]) : null;
      v.here = wx;
      if (wx) {
        if (tiny) { v.blank = !this._townClouds(sx, wx, w, h, cam, cw, ch); v.animate = wx.kind === "storm"; }
        else {
          var col = this.HAZE[wx.kind];
          if (col) { var fill = "rgba(" + col[0] + "," + col[1] + "," + col[2] + "," + (col[3] * (0.4 + 0.6 * wx.i)).toFixed(3) + ")"; sx.push(function (c) { c.fillStyle = fill; c.fillRect(0, 0, w, h); }); }
          v.animate = wx.kind !== "clear" && wx.kind !== "cloudy";
          v.blank = !col;
        }
        if (wx.kind === "storm") { v.storms.push([w / 2, h / 2, Math.max(w, h), wx.i]); }
      }
      var cell = Game.player && (level.cells[Game.player.getX() + "," + Game.player.getY()]);
      v.indoor = !!(cell && cell.indoor);
    }
    this._view = v;
    if (!v.storms.length) { this._flash = 0; this._bolt = null; } // (no lightning left over from somewhere else)
    // Particles from another view don't belong here.
    if (this._partsKey !== (world ? "w" : "s") + (tiny ? 1 : 0)) { this._parts = []; this._partsKey = (world ? "w" : "s") + (tiny ? 1 : 0); }
  },

  HAZE: { rain: [70, 80, 100, 0.16], storm: [30, 34, 50, 0.3], snow: [220, 228, 240, 0.12], dust: [170, 125, 70, 0.34] },

  // ---- Clouds (full on the far zooms, faint closer in on the world map) ----

  // Smooth repeating noise (value noise on a wrapping lattice): 0-1.
  _noise: function (x, y, P, seed) {
    var xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    var h = function (a, b) {
      a = ((a % P) + P) % P; b = ((b % P) + P) % P;
      var t = Math.imul(a * 374761393 + b * 668265263 + seed * 2246822519, 1274126177);
      t = Math.imul(t ^ (t >>> 13), 1274126177);
      return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
    };
    var sxf = fx * fx * (3 - 2 * fx), syf = fy * fy * (3 - 2 * fy);
    var a0 = h(xi, yi), a1 = h(xi + 1, yi), b0 = h(xi, yi + 1), b1 = h(xi + 1, yi + 1);
    return (a0 + (a1 - a0) * sxf) * (1 - syf) + (b0 + (b1 - b0) * sxf) * syf;
  },
  _fbm: function (x, y, P, seed) {
    return 0.55 * this._noise(x, y, P, seed) + 0.3 * this._noise(x * 2, y * 2, P * 2, seed + 7) + 0.15 * this._noise(x * 4, y * 4, P * 4, seed + 13);
  },
  CLOUD: { cloudy: [228, 230, 236], rain: [176, 182, 194], storm: [74, 78, 96], snow: [246, 248, 255], dust: [196, 152, 92], clear: [235, 238, 244] },

  // The world's clouds: one picture, half a world square a pixel, made once an hour.
  _cloudPic: function () {
    var ow = Game.overworld, key = Weather._hour + "|" + Weather.systems.length;
    if (this._cloudKey === key && this._cloudCv) { return this._cloudCv; }
    this._cloudKey = key;
    var W = Math.ceil(ow.width / 2), H = Math.ceil(ow.height / 2), G = Weather.G;
    var cv = this._cloudCv || (this._cloudCv = document.createElement("canvas"));
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    var cx = cv.getContext("2d"), img = cx.createImageData(W, H), px = img.data;
    var t = (Weather._hour || 0), drift = t * 0.35;
    for (var y = 0; y < H; y++) {
      for (var x = 0; x < W; x++) {
        var fx = (x * 2 + 1) / G - 0.5, fy = (y * 2 + 1) / G - 0.5;
        fx = Math.max(0, Math.min(Weather.GW - 1.001, fx)); fy = Math.max(0, Math.min(Weather.GH - 1.001, fy));
        var c = Math.min(1.2, Weather._bil(Weather.C, fx, fy)), d = Weather._bil(Weather.D, fx, fy);
        var n = this._fbm((x + drift) / 7, y / 7, 1000, 3);
        var a = Math.max(0, Math.min(1, (c * (0.3 + 1.4 * n) - 0.36) * 2.2));
        var da = Math.max(0, Math.min(1, (d * (0.6 + 0.8 * n) - 0.25) * 1.8));
        // The colour: blended between the four weather squares round this point (no hard edges).
        var o = (y * W + x) * 4, rgb = this._mixCol(fx, fy);
        if (da > a) { var dc = this.CLOUD.dust, t = da; rgb = [rgb[0] + (dc[0] - rgb[0]) * t, rgb[1] + (dc[1] - rgb[1]) * t, rgb[2] + (dc[2] - rgb[2]) * t]; a = da; }
        px[o] = rgb[0]; px[o + 1] = rgb[1]; px[o + 2] = rgb[2]; px[o + 3] = Math.round(a * 225);
      }
    }
    cx.putImageData(img, 0, 0);
    return cv;
  },
  _mixCol: function (x, y) {
    var GW = Weather.GW, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, x1 = Math.min(GW - 1, x0 + 1), y1 = Math.min(Weather.GH - 1, y0 + 1);
    var K = Weather.K, C = this.CLOUD, N = Weather.KINDS, r = [0, 0, 0];
    var add = function (i, wt) { var c = C[N[K[i]]] || C.cloudy; if (N[K[i]] === "dust" || N[K[i]] === "clear") { c = C.cloudy; } r[0] += c[0] * wt; r[1] += c[1] * wt; r[2] += c[2] * wt; };
    add(y0 * GW + x0, (1 - fx) * (1 - fy)); add(y0 * GW + x1, fx * (1 - fy)); add(y1 * GW + x0, (1 - fx) * fy); add(y1 * GW + x1, fx * fy);
    return r;
  },
  // ---- Where it's raining (closer zooms of the world map) ----
  // Wash colour and alpha, and the streak / flake colour and alpha, for rain, storm, snow and dust.
  WET: {
    2: [[50, 105, 205, 0.34], [170, 205, 255, 0.75]],
    3: [[30, 30, 80, 0.5], [205, 210, 255, 0.8]],
    4: [[235, 242, 255, 0.36], [255, 255, 255, 0.95]],
    5: [[200, 145, 70, 0.42], [240, 200, 140, 0.75]]
  },
  WET_PX: 3, // pixels a world square in the picture
  // One picture of the whole world (WET_PX pixels a world square), made again only when the weather changes.
  _wetPic: function () {
    var ow = Game.overworld, K = Weather.K, I = Weather.I, n = K.length, hsh = 0;
    for (var i = 0; i < n; i++) { if (K[i] >= 2) { hsh = (Math.imul(hsh, 31) + i * 8 + K[i] + Math.round(I[i] * 4) * 16) | 0; } }
    var key = ow.width + "x" + ow.height + "|" + hsh;
    if (this._wetKey === key && this._wetCv) { return this._wetCv; }
    this._wetKey = key;
    var P = this.WET_PX, G = Weather.G, GW = Weather.GW, W = ow.width * P, H = ow.height * P;
    var cv = this._wetCv || (this._wetCv = document.createElement("canvas"));
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    var cx = cv.getContext("2d"), img = cx.createImageData(W, H), px = img.data, GP = G * P;
    for (var y = 0; y < H; y++) {
      var gy = Math.min(Weather.GH - 1, Math.floor(y / GP));
      for (var x = 0; x < W; x++) {
        var g = gy * GW + Math.min(GW - 1, Math.floor(x / GP)), k = K[g];
        if (k < 2) { continue; }
        var d = this.WET[k], sc = 0.75 + 0.25 * Math.min(1, I[g]), c = d[0];
        // Rain and storms: slanting streaks; snow: flakes; dust: streaks along the wind (sideways).
        var mark = k === 4 ? ((x % 6 === 1 && y % 6 === 1) || (x % 6 === 4 && y % 6 === 4)) : k === 5 ? (y % 5 === 0 && (x + y * 3) % 9 < 6) : ((x + Math.floor(y / 2)) % 6 === 0);
        if (mark) { c = d[1]; }
        var o = (y * W + x) * 4;
        px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; px[o + 3] = Math.round(c[3] * sc * 255);
      }
    }
    cx.putImageData(img, 0, 0);
    return cv;
  },
  _wet: function (sx, cam, VW, VH, w, h) {
    var cv = this._wetPic(), P = this.WET_PX;
    sx.push(function (c) { c.imageSmoothingEnabled = true; c.imageSmoothingQuality = "low"; c.drawImage(cv, cam[0] * P, cam[1] * P, VW * P, VH * P, 0, 0, w, h); });
  },
  _clouds: function (sx, cam, VW, VH, w, h, alpha) {
    var cv = this._cloudPic();
    sx.push(function (c) { c.globalAlpha *= alpha; c.imageSmoothingEnabled = true; c.imageSmoothingQuality = "low"; c.drawImage(cv, cam[0] / 2, cam[1] / 2, VW / 2, VH / 2, 0, 0, w, h); c.globalAlpha /= alpha; });
  },

  // A settlement's clouds: a repeating cloud picture for that square's cover, drifting with its wind.
  _townClouds: function (sx, wx, w, h, cam, cw, ch) {
    var cover = Math.round(Math.min(1, wx.cloud + (wx.kind === "dust" ? 0.6 : 0)) * 10) / 10;
    if (cover < 0.2) { return false; }
    var key = cover + wx.kind;
    if (this._tileKey !== key) {
      this._tileKey = key;
      var S = 128, tc = this._tile || (this._tile = document.createElement("canvas"));
      tc.width = S; tc.height = S;
      var c = tc.getContext("2d"), img = c.createImageData(S, S), px = img.data, col = this.CLOUD[wx.kind] || this.CLOUD.cloudy;
      for (var y = 0; y < S; y++) {
        for (var x = 0; x < S; x++) {
          var n = this._fbm(x / 16, y / 16, 8, 11);
          var a = Math.max(0, Math.min(1, (n - (1 - cover) * 0.85) * 2.6));
          var o = (y * S + x) * 4;
          px[o] = col[0]; px[o + 1] = col[1]; px[o + 2] = col[2]; px[o + 3] = Math.round(a * 175);
        }
      }
      c.putImageData(img, 0, 0);
      this._pattern = null;
    }
    var pat = this._pattern || (this._pattern = this.ctx.createPattern(this._tile, "repeat"));
    // Two map cells a cloud pixel; the clouds drift with the wind as the minutes pass.
    var drift = Clock.minutes * 0.04, scale = 2 * cw;
    var ox = -(cam[0] + wx.u * drift) * cw, oy = -(cam[1] + wx.v * drift) * ch;
    if (pat.setTransform) { pat.setTransform(new DOMMatrix([scale, 0, 0, scale, ox, oy])); }
    sx.push(function (c) { c.fillStyle = pat; c.fillRect(0, 0, w, h); });
    return true;
  },

  // ---- Particles, lightning ----

  _start: function () {
    if (this._raf) { return; }
    var self = this;
    var loop = function (t) {
      self._raf = 0;
      if (!self._view || !self._view.animate || !self.el || self.el.hidden) { return; }
      self._draw(t);
      self._raf = requestAnimationFrame(loop);
    };
    this._raf = requestAnimationFrame(loop);
  },
  _stop: function () { if (this._raf) { cancelAnimationFrame(this._raf); this._raf = 0; } },

  // What's falling at screen point (x, y): [kind index, intensity].
  _sample: function (v, x, y) {
    if (!v.world) { var h = v.here; return h ? [Weather.KINDS.indexOf(h.kind), h.i] : [0, 0]; }
    var G = Weather.G, mx = v.cam[0] + x / v.cw, my = v.cam[1] + y / v.ch;
    var gx = Math.floor(mx / G) - v.g0[0], gy = Math.floor(my / G) - v.g0[1];
    if (gx < 0 || gy < 0 || gx >= v.gw || gy >= v.gh) { return [0, 0]; }
    var li = gy * v.gw + gx;
    return [v.k[li], v.i[li]];
  },

  _draw: function (t) {
    var v = this._view, c = this.ctx;
    if (!v || !c) { return; }
    var dt = this._lastT ? Math.min(0.1, (t - this._lastT) / 1000) : 0.016;
    this._lastT = t;
    var w = v.w, h = v.h;
    c.clearRect(0, 0, w, h);
    c.globalAlpha = v.indoor ? 0.35 : 1;
    if (v.ops.length) {
      var k = v.clip; c.save(); c.beginPath(); c.rect(k[0], k[1], k[2] - k[0], k[3] - k[1]); c.clip();
      for (var oi = 0; oi < v.ops.length; oi++) { v.ops[oi](c); }
      c.restore();
    }
    // Lightning: now and then in a storm in view.
    if (v.storms.length && t > this._nextBolt) {
      var st = v.storms[Math.floor(Math.random() * v.storms.length)];
      this._flash = 1; this._flashAt = st;
      this._bolt = v.tiny ? null : this._makeBolt(st, w, h);
      this._nextBolt = t + (1200 + Math.random() * 4000) / Math.max(0.3, st[3]);
    }
    if (this._flash > 0) {
      var f = this._flashAt, a = this._flash * (v.tiny ? 0.7 : 0.35);
      var gr = c.createRadialGradient(f[0], f[1], 0, f[0], f[1], f[2] * (v.tiny ? 0.8 : 1));
      gr.addColorStop(0, "rgba(235,240,255," + a.toFixed(3) + ")"); gr.addColorStop(1, "rgba(235,240,255,0)");
      c.fillStyle = gr; c.fillRect(0, 0, w, h);
      if (this._bolt && this._flash > 0.5) {
        c.strokeStyle = "rgba(255,255,255," + (this._flash).toFixed(2) + ")"; c.lineWidth = 2; c.beginPath();
        c.moveTo(this._bolt[0][0], this._bolt[0][1]);
        for (var b = 1; b < this._bolt.length; b++) { c.lineTo(this._bolt[b][0], this._bolt[b][1]); }
        c.stroke();
      }
      this._flash = Math.max(0, this._flash - dt * 4);
    }
    if (!v.tiny) { this._particles(c, v, dt); }
    c.globalAlpha = 1;
  },
  _makeBolt: function (st, w, h) {
    var x = st[0] + (Math.random() - 0.5) * st[2] * 0.6, y = 0, pts = [[x, Math.max(0, st[1] - st[2] / 2)]];
    y = pts[0][1];
    var end = Math.min(h, st[1] + st[2] * 0.3 * Math.random());
    while (y < end) { y += 8 + Math.random() * 18; x += (Math.random() - 0.5) * 22; pts.push([x, y]); }
    return pts;
  },

  _particles: function (c, v, dt) {
    var parts = this._parts, w = v.w, h = v.h;
    // How many: by the area and what's falling (sampled at a few points).
    // How many: about one for every 1000 square pixels where something falls, more the heavier it is.
    // New ones start inside the squares where it's falling (v.wet: screen boxes with their weather).
    var wet = v.wet;
    if (!wet) {
      wet = v.wet = []; var sum = 0;
      if (!v.world) { if (v.here && Weather.K && v.here.kind !== "clear" && v.here.kind !== "cloudy") { wet.push([0, 0, w, h, Weather.KINDS.indexOf(v.here.kind), v.here.i]); sum = v.here.i * w * h; } }
      else {
        var G = Weather.G, bw = G * v.cw, bh = G * v.ch;
        for (var li = 0; li < v.k.length; li++) {
          if (v.k[li] < 2) { continue; }
          var gx = li % v.gw, gy = (li - gx) / v.gw, bx = (v.g0[0] + gx) * G * v.cw - v.cam[0] * v.cw, by = (v.g0[1] + gy) * G * v.ch - v.cam[1] * v.ch;
          wet.push([bx, by, bw, bh, v.k[li], v.i[li]]); sum += v.i[li] * bw * bh;
        }
      }
      v.target = Math.min(900, Math.round(sum / 1000));
    }
    for (var tries = 0; parts.length < v.target && tries < 80 && wet.length; tries++) {
      var b = wet[Math.floor(Math.random() * wet.length)];
      if (Math.random() > 0.2 + b[5]) { continue; }
      parts.push(this._newPart(b[4], b[0] + Math.random() * b[2], b[1] + Math.random() * b[3], v));
    }
    c.lineCap = "round";
    var keep = [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
      if (p.kind === 4) { p.x += Math.sin(p.life * 3 + p.ph) * 12 * dt; }
      if (p.life <= 0 || p.x < -20 || p.y < -20 || p.x > w + 20 || p.y > h + 20) { continue; }
      if (v.world && (i & 7) === 0 && this._sample(v, p.x, p.y)[0] !== p.kind) { continue; }
      keep.push(p);
      if (p.kind === 2 || p.kind === 3) {
        c.strokeStyle = p.kind === 3 ? "rgba(190,205,240,0.6)" : "rgba(170,190,230,0.5)"; c.lineWidth = 1;
        c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03); c.stroke();
      } else if (p.kind === 4) {
        c.fillStyle = "rgba(250,252,255,0.85)"; c.fillRect(p.x, p.y, p.sz, p.sz);
      } else if (p.kind === 5) {
        c.strokeStyle = "rgba(205,160,95,0.55)"; c.lineWidth = p.sz;
        c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * 0.05, p.y - p.vy * 0.05); c.stroke();
      }
    }
    this._parts = keep;
  },
  _newPart: function (kind, x, y, v) {
    var u = 0, vv = 0;
    if (v.world) {
      var G = Weather.G, gi = Weather._idx((v.cam[0] + x / v.cw) / G, (v.cam[1] + y / v.ch) / G);
      u = Weather.U[gi] + Weather.GU[gi]; vv = Weather.V[gi] + Weather.GV[gi];
    } else if (v.here) { u = v.here.u; vv = v.here.v; }
    var p = { kind: kind, x: x, y: y, ph: Math.random() * 6 };
    if (kind === 2 || kind === 3) { // rain: falls down the screen, slanted by the wind
      p.vx = u * 9 + (Math.random() - 0.5) * 20; p.vy = 520 + vv * 5 + Math.random() * 120; p.life = 0.25 + Math.random() * 0.5;
      if (kind === 3) { p.vx *= 1.6; p.vy *= 1.2; }
    } else if (kind === 4) { // snow: drifts down and with the wind
      p.vx = u * 3 + (Math.random() - 0.5) * 10; p.vy = 30 + vv * 2 + Math.random() * 25; p.life = 2 + Math.random() * 3; p.sz = Math.random() < 0.3 ? 2.5 : 1.6;
    } else { // dust: blown hard along the wind
      var sp = Math.hypot(u, vv) || 1;
      p.vx = u / sp * (260 + Math.random() * 200); p.vy = vv / sp * (260 + Math.random() * 200) + (Math.random() - 0.5) * 30; p.life = 0.4 + Math.random() * 0.8; p.sz = 1 + Math.random() * 2;
    }
    return p;
  },

  // ---- Snow on the ground (settlement maps only, drawn by Game.render) ----

  SNOW_MAX: 0.5, // most snow drawn on a wild map off the ice
  SNOW_TOWN: 0.3, // and in a town, fortress or other settlement map
  // How snowy this level's ground is (0-1); 0 on the world map, indoors and underground.
  snowAt: function (level) {
    if (!this.on || !level || level === Game.overworld || !level.outdoor || (level.fog && !level.ground)) { return 0; }
    var q = (level.ground || level).worldPos;
    if (!q || !Weather.ensure()) { return 0; }
    var w = Weather.at(q[0], q[1]);
    var s = Math.max(0, Math.min(1, (w.snow - 0.5) / 18));
    // Off the ice it never whites the ground out; in a town less still, so streets and walls stay easy to read.
    if (!Weather.icy(q[0], q[1])) { s = Math.min(s, level.wilds ? this.SNOW_MAX : this.SNOW_TOWN); }
    return Math.round(s * 10) / 10;
  },
  // Which cells take snow (not water), with a patchy weight per cell (0-255). Kept per level.
  snowMask: function (level) {
    var m = this._masks || (this._masks = new WeakMap()), e = m.get(level);
    var W = level.width, H = level.height;
    if (e && e.length === W * H) { return e; }
    e = new Uint8Array(W * H);
    for (var k in level.cells) {
      var c = level.cells[k], i = k.indexOf(","), x = +k.slice(0, i), y = +k.slice(i + 1);
      if (Tiles.blend(c.type) === 2 || /water|river|stream|lake|sea|ford|pool/.test(c.type)) { continue; }
      var hsh = Math.imul(x * 73856093 ^ y * 19349663, 2654435761) >>> 0;
      e[y * W + x] = 150 + ((hsh >>> 8) % 106);
    }
    m.set(level, e);
    return e;
  },
  resetMask: function (level) { if (this._masks && level) { this._masks.delete(level); } },
  _tints: {}, _tintN: 0,
  // A background colour with snow on it.
  snowTint: function (bg, amt, weight) {
    var a = Math.round(amt * weight / 255 * 8) / 8;
    if (a <= 0 || !bg || bg.charAt(0) !== "#") { return bg; }
    var key = bg + a, c = this._tints[key];
    if (!c) {
      if (++this._tintN > 20000) { this._tints = {}; this._tintN = 0; }
      var rgb = ROT.Color.fromString(bg);
      c = this._tints[key] = ROT.Color.toHex([Math.round(rgb[0] + (226 - rgb[0]) * a), Math.round(rgb[1] + (232 - rgb[1]) * a), Math.round(rgb[2] + (242 - rgb[2]) * a)]);
    }
    return c;
  }
};
