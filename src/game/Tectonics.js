// Tectonic plates for the world map (used by Overworld).
//   1. The map is cut into 16-22 plates: a Voronoi diagram whose distances are warped by noise, so
//      the plates have ragged, irregular outlines. Each plate drifts in its own direction.
//   2. Continents: 2-6 groups of neighbouring plates are continental (land), the rest are ocean.
//      Plates of different continents never touch, so there is always open sea between them. The
//      first continent (yours) is a ring of plates round one plate that becomes a mostly inland sea
//      (like the Mediterranean), open to the ocean through a narrow strait.
//   3. Elevation: continental plates rise from their edges inward, ocean plates sink; noise at three
//      scales makes the coast: peninsulas, gulfs, capes and offshore islands.
//   4. Relief from the plate boundaries, by how the two plates move against each other:
//        converging continents:      a great mountain range along the boundary, hills either side;
//        continent over ocean:       a coastal range a little inland (with volcanoes), a trench offshore;
//        converging oceans:          an arc of volcanic islands;
//        continents pulling apart:   a rift valley (low ground, rift lakes) with hilly shoulders;
//        plates sliding past:        a fault line: a line of hills with a narrow valley down the middle.
//      Some scattered hills come from noise, so the interiors aren't all flat.
//   5. Fjords: where a fault line or a mountain front meets the coast in the cold north or south, the
//      sea cuts a long narrow inlet inland along the fault, walled by steep hills.
// Everything is computed on flat typed arrays (index = y * W + x) to stay fast on big maps.
var Tectonics = {
  SEA: 0, PLAIN: 1, HILL: 2, MOUNTAIN: 3,

  generate: function (W, H, S) {
    var N = W * H, R = ROT.RNG, self = this;
    var u = function () { return R.getUniform(); };
    var noise = new ROT.Noise.Simplex(), warpN = new ROT.Noise.Simplex(), hillN = new ROT.Noise.Simplex();

    // ---- 1. Plates ----
    var C = R.getUniformInt(2, 6); // continents
    var K = R.getUniformInt(19, 23) + C * 2, plates = [];
    var minD = Math.sqrt(N / K) * 0.55;
    for (var t = 0; t < 4000 && plates.length < K; t++) {
      var px = u() * W, py = u() * H;
      if (plates.some(function (p) { return Math.hypot(p.x - px, (p.y - py) * 1.4) < minD; })) { continue; }
      var ang = u() * Math.PI * 2, sp = 0.3 + u() * 0.7;
      plates.push({ id: plates.length, x: px, y: py, w: u() * minD * 0.35, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp * 0.8, n: 0, sx: 0, sy: 0, edge: false, cont: -1 });
    }
    K = plates.length;
    var plate = new Int16Array(N);
    var WARP = 22 * S / 4 + 10, F1 = 70 * S / 4, F2 = 22 * S / 4;
    for (var y = 0; y < H; y++) {
      for (var x = 0; x < W; x++) {
        var wx = x + WARP * (warpN.get(x / F1, y / F1) + 0.45 * warpN.get(x / F2 + 31, y / F2 + 7));
        var wy = y + WARP * (warpN.get(x / F1 + 100, y / F1 + 100) + 0.45 * warpN.get(x / F2 + 77, y / F2 + 53));
        var best = 0, bd = Infinity;
        for (var k = 0; k < K; k++) {
          var p = plates[k], dx = wx - p.x, dy = (wy - p.y) * 1.25;
          var d = Math.sqrt(dx * dx + dy * dy) - p.w;
          if (d < bd) { bd = d; best = k; }
        }
        var i = y * W + x;
        plate[i] = best;
        var P = plates[best];
        P.n++; P.sx += x; P.sy += y;
        if (x < 3 || y < 3 || x >= W - 3 || y >= H - 3) { P.edge = true; }
      }
    }
    plates.forEach(function (p) { if (p.n) { p.cx = p.sx / p.n; p.cy = p.sy / p.n; } else { p.cx = p.x; p.cy = p.y; } });
    // Neighbours (how long a border each pair shares).
    var adj = plates.map(function () { return {}; });
    for (var i2 = 0; i2 < N; i2++) {
      var x2 = i2 % W;
      var a = plate[i2];
      if (x2 < W - 1 && plate[i2 + 1] !== a) { adj[a][plate[i2 + 1]] = (adj[a][plate[i2 + 1]] || 0) + 1; adj[plate[i2 + 1]][a] = (adj[plate[i2 + 1]][a] || 0) + 1; }
      if (i2 + W < N && plate[i2 + W] !== a) { adj[a][plate[i2 + W]] = (adj[a][plate[i2 + W]] || 0) + 1; adj[plate[i2 + W]][a] = (adj[plate[i2 + W]][a] || 0) + 1; }
    }
    var nbrs = function (k) { return Object.keys(adj[k]).filter(function (o) { return adj[k][o] >= 3; }).map(Number); };

    // ---- 2. Continents ----
    var sea = -1;
    // Your continent: a ring round an inland plate near the middle of the map.
    var inner = plates.filter(function (p) {
      return p.n > N / K * 0.8 && !p.edge && nbrs(p.id).every(function (o) { return !plates[o].edge || plates[o].n > N / K * 0.5; }) &&
        Math.abs(p.cx - W / 2) < W * 0.3 && Math.abs(p.cy - H / 2) < H * 0.28 && nbrs(p.id).length <= 7;
    });
    if (!inner.length) { Tectonics.why = "no inner plate"; return null; }
    inner.sort(function (a, b) { return (Math.abs(a.cx - W / 2) / W + Math.abs(a.cy - H / 2) / H + u() * 0.25) - (Math.abs(b.cx - W / 2) / W + Math.abs(b.cy - H / 2) / H + u() * 0.25); });
    sea = inner[0].id;
    plates[sea].inland = true;
    var conts = [[]];
    nbrs(sea).forEach(function (o) { plates[o].cont = 0; conts[0].push(o); });
    if (conts[0].length < 3) { Tectonics.why = "ring"; return null; }
    // Plates touching a continent (or the inland sea) can't belong to another continent.
    var blocked = function (k, ci) {
      if (k === sea || plates[k].cont >= 0) { return true; }
      return nbrs(k).some(function (o) { return o === sea || (plates[o].cont >= 0 && plates[o].cont !== ci); });
    };
    var want = [0, C <= 3 ? 4 : 3];
    for (var c = 2; c < C; c++) { want.push(R.getUniformInt(1, C <= 4 ? 3 : 2)); }
    for (var ci = 1; ci < C; ci++) {
      // Seed: the free plate furthest from every continent so far.
      var cand = plates.filter(function (p) { return !blocked(p.id, ci) && p.n > N / K * (ci === 1 ? 0.8 : 0.3); });
      if (!cand.length) { break; }
      var far = function (p) {
        var m = Infinity;
        plates.forEach(function (q) { if (q.cont >= 0) { m = Math.min(m, Math.hypot(q.cx - p.cx, (q.cy - p.cy) * 2)); } });
        return m + u() * W * 0.08 + (ci === 1 ? p.n / N * W : 0);
      };
      cand.sort(function (a, b) { return far(b) - far(a); });
      var seed = cand[0];
      seed.cont = ci;
      conts.push([seed.id]);
      for (var g = 1; g < want[ci]; g++) {
        var grow = [];
        conts[ci].forEach(function (k) { nbrs(k).forEach(function (o) { if (!blocked(o, ci) && grow.indexOf(o) < 0) { grow.push(o); } }); });
        if (!grow.length) { break; }
        var pick = grow[Math.floor(u() * grow.length)];
        plates[pick].cont = ci;
        conts[ci].push(pick);
      }
    }
    if (conts.length < 2) { return null; }
    var isCont = function (k) { return plates[k].cont >= 0; };

    // ---- 3. Elevation ----
    // Distance (in squares) from each continental cell to the nearest non-continental one, and back.
    var contMask = new Uint8Array(N);
    for (var i3 = 0; i3 < N; i3++) { contMask[i3] = isCont(plate[i3]) ? 1 : 0; }
    var dIn = this.distance(W, H, function (j) { return !contMask[j]; });  // inside continents: to the ocean plates
    var dOut = this.distance(W, H, function (j) { return contMask[j]; });  // in the oceans: to the continents
    var elev = new Float32Array(N), height = new Float32Array(N);
    var SH = 6 * S;
    var L1 = 34 * S, L2 = 12 * S, L3 = 4 * S;
    var mx = Math.max(10, 4 * S), my = Math.max(4, 2 * S);
    // Sea level (the new game setup, src/game/WorldSetup.js): higher floods the land everywhere; lower only lays
    // bare the shelves near the continents (fading out offshore), so continents never join across the ocean.
    var SL = typeof WorldSetup !== "undefined" ? WorldSetup.get().sea * WorldSetup.SEA_ELEV : 0;
    for (var y3 = 0; y3 < H; y3++) {
      for (var x3 = 0; x3 < W; x3++) {
        var j3 = y3 * W + x3;
        var base = contMask[j3] ? 0.5 * Math.min(1, dIn[j3] / SH) : -0.5 * Math.min(1, dOut[j3] / SH);
        if (plate[j3] === sea) { base = -0.55 * Math.min(1, dOut[j3] / (SH * 0.7)); } // the inland sea: deep quickly, so it's a real sea
        var e = base + 0.26 * noise.get(x3 / L1, y3 / L1) + 0.15 * noise.get(x3 / L2 + 40, y3 / L2 + 40) + 0.07 * noise.get(x3 / L3 + 90, y3 / L3 + 90);
        if (SL > 0) { e -= SL; }
        else if (SL < 0) { e -= SL * (contMask[j3] ? 1 : plate[j3] === sea ? 0.5 : Math.max(0, 1 - dOut[j3] / (SH * 0.6))); }
        height[j3] = e; // (without the edge of the map: rivers follow this)
        // No land at the very edge of the map.
        var ex = Math.min(x3, W - 1 - x3), ey = Math.min(y3, H - 1 - y3);
        e -= Math.max(0, 1 - ex / (mx * 2)) * 0.9 + Math.max(0, 1 - ey / (my * 2)) * 0.9;
        elev[j3] = e;
      }
    }

    // ---- 4. Relief from the plate boundaries ----
    var pairInfo = {};
    var info = function (a, b) {
      var key = a < b ? a + ":" + b : b + ":" + a;
      if (pairInfo[key]) { return pairInfo[key]; }
      var A = plates[a < b ? a : b], B = plates[a < b ? b : a];
      var nx = B.cx - A.cx, ny = B.cy - A.cy, nl = Math.hypot(nx, ny) || 1;
      nx /= nl; ny /= nl;
      var rvx = A.vx - B.vx, rvy = A.vy - B.vy;
      var conv = rvx * nx + rvy * ny;           // > 0: closing in
      var shear = Math.abs(rvx * -ny + rvy * nx); // sliding past
      var kind = conv > 0.25 ? "convergent" : conv < -0.3 ? "divergent" : shear > 0.3 ? "transform" : "quiet";
      pairInfo[key] = { a: A.id, b: B.id, conv: conv, shear: shear, kind: kind, key: key };
      return pairInfo[key];
    };
    // Every cell: the nearest plate boundary (its own plate's border), how far, and the plate across it.
    var srcOther = new Int16Array(N).fill(-1);
    var isB = new Uint8Array(N);
    for (var i4 = 0; i4 < N; i4++) {
      var x4 = i4 % W, y4 = (i4 - x4) / W;
      for (var dd = 0; dd < 4; dd++) {
        var nx4 = x4 + (dd === 0 ? 1 : dd === 1 ? -1 : 0), ny4 = y4 + (dd === 2 ? 1 : dd === 3 ? -1 : 0);
        if (nx4 < 0 || ny4 < 0 || nx4 >= W || ny4 >= H) { continue; }
        var o4 = plate[ny4 * W + nx4];
        if (o4 !== plate[i4]) { isB[i4] = 1; srcOther[i4] = o4; break; }
      }
    }
    var bd4 = this.distance(W, H, function (j) { return isB[j]; }, srcOther, 18 * S);
    var other = bd4.carry;
    var dist = bd4;
    var form = new Uint8Array(N), relief = new Float32Array(N);
    var g = function (d, c, w) { var z = (d - c) / w; return Math.exp(-z * z); };
    var volcanoes = [], faults = new Uint8Array(N);
    var s4 = S / 4;
    for (var i5 = 0; i5 < N; i5++) {
      var x5 = i5 % W, y5 = (i5 - x5) / W;
      var r = 0.5 * Math.max(0, hillN.get(x5 / (9 * S), y5 / (9 * S)) - 0.25) + 0.25 * Math.max(0, hillN.get(x5 / (3 * S) + 50, y5 / (3 * S)) - 0.15);
      var me = plate[i5], ot = other[i5], d5 = dist[i5] / s4; // distances in quarter-map squares... scaled to S = 4
      if (ot >= 0 && d5 < 60) {
        var pi = info(me, ot), cm = isCont(me), co = isCont(ot) && ot !== sea;
        var wob = 0.75 + 0.5 * (hillN.get(x5 / (14 * S) + 200, y5 / (14 * S) + 200) + 1) / 2; // ranges rise and fall along their length
        if (pi.kind === "convergent") {
          var cv = Math.min(1.6, pi.conv);
          if (cm && co) { r += cv * wob * (0.8 * g(d5, 0, 4.5) + 0.32 * g(d5, 0, 14)); }
          else if (cm) { r += cv * wob * (0.8 * g(d5, 8, 3.5) + 0.3 * g(d5, 8, 11)); }   // coastal range inland
          else if (!co && !cm && me !== sea && ot !== sea) { elev[i5] += 0.55 * cv * g(d5, 7, 2.5) * Math.max(0, hillN.get(x5 / (2.5 * S) + 300, y5 / (2.5 * S))) ; } // island arc
          else if (!cm) { elev[i5] -= 0.12 * cv * g(d5, 3, 4); }                         // trench
        } else if (pi.kind === "divergent") {
          var dv = Math.min(1.6, -pi.conv);
          if (cm && co) { elev[i5] -= 0.26 * dv * g(d5, 0, 3.5) * wob; r += 0.32 * dv * g(d5, 8, 3.5); }
        } else if (pi.kind === "transform") {
          if (cm) { r += 0.34 * Math.min(1.4, pi.shear) * wob * (g(d5, 4, 2.5)); if (d5 < 1.5) { faults[i5] = 1; } }
        }
      }
      relief[i5] = r;
    }
    var landN = 0;
    for (var i6 = 0; i6 < N; i6++) {
      if (elev[i6] <= 0) { form[i6] = this.SEA; continue; }
      landN++;
      // Low coastal strips stay plains; high relief makes hills, then mountains.
      var rr = relief[i6] * Math.min(1, 0.45 + elev[i6] * 2.2);
      form[i6] = rr > 0.62 ? this.MOUNTAIN : rr > 0.3 ? this.HILL : this.PLAIN;
      relief[i6] = rr;
    }

    var out = { W: W, H: H, height: height, plate: plate, plates: plates, conts: conts, sea: sea, elev: elev, relief: relief, form: form, dist: dist, other: other, faults: faults, pairInfo: pairInfo, info: info, isCont: isCont, landN: landN };
    if (!this._strait(out, S)) { Tectonics.why = "strait " + out.gate; return null; }
    out.fjords = this._fjords(out, S);
    // Volcanoes: the highest points of the coastal ranges and the island arcs.
    out.volcanoes = this._volcanoCandidates(out, S);
    return out;
  },

  // Multi-source BFS (8 directions): steps from the nearest cell where src(i) is true. With `carry`,
  // each cell also gets the carried value of its nearest source (result.carry). Stops at maxD.
  distance: function (W, H, src, carry, maxD) {
    var N = W * H, d = new Uint16Array(N).fill(65535), q = new Int32Array(N), qh = 0, qt = 0;
    var c = carry ? new Int16Array(N).fill(-1) : null;
    for (var i = 0; i < N; i++) { if (src(i)) { d[i] = 0; q[qt++] = i; if (c) { c[i] = carry[i]; } } }
    maxD = maxD || 65534;
    while (qh < qt) {
      var j = q[qh++], x = j % W, y = (j - x) / W, nd = d[j] + 1;
      if (nd > maxD) { continue; }
      for (var dy = -1; dy <= 1; dy++) {
        var yy = y + dy;
        if (yy < 0 || yy >= H) { continue; }
        for (var dx = -1; dx <= 1; dx++) {
          var xx = x + dx;
          if (xx < 0 || xx >= W || (!dx && !dy)) { continue; }
          var k = yy * W + xx;
          if (d[k] > nd) { d[k] = nd; q[qt++] = k; if (c) { c[k] = c[j]; } }
        }
      }
    }
    if (c) { d.carry = c; }
    return d;
  },

  // Water bodies (4-way connected sea cells): an array of component ids (-1 = land) and their sizes.
  waterComps: function (W, H, form) {
    var N = W * H, comp = new Int32Array(N).fill(-1), sizes = [], edge = [], q = new Int32Array(N);
    for (var i = 0; i < N; i++) {
      if (form[i] !== this.SEA || comp[i] >= 0) { continue; }
      var id = sizes.length, qh = 0, qt = 0, ed = false;
      comp[i] = id; q[qt++] = i;
      while (qh < qt) {
        var j = q[qh++], x = j % W, y = (j - x) / W;
        if (x === 0 || y === 0 || x === W - 1 || y === H - 1) { ed = true; }
        if (x > 0 && form[j - 1] === this.SEA && comp[j - 1] < 0) { comp[j - 1] = id; q[qt++] = j - 1; }
        if (x < W - 1 && form[j + 1] === this.SEA && comp[j + 1] < 0) { comp[j + 1] = id; q[qt++] = j + 1; }
        if (y > 0 && form[j - W] === this.SEA && comp[j - W] < 0) { comp[j - W] = id; q[qt++] = j - W; }
        if (y < H - 1 && form[j + W] === this.SEA && comp[j + W] < 0) { comp[j + W] = id; q[qt++] = j + W; }
      }
      sizes.push(qt); edge.push(ed);
    }
    return { comp: comp, sizes: sizes, edge: edge };
  },

  // The inland sea: the water on its plate. If it's cut off, a narrow strait is dug to the open sea
  // along the lowest ground; if it's wide open to the ocean, try another world.
  _strait: function (T, S) {
    var W = T.W, H = T.H, N = W * H, form = T.form, plate = T.plate, sea = T.sea;
    var wc = this.waterComps(W, H, form);
    // The biggest body of water on the inland plate.
    var count = {};
    for (var i = 0; i < N; i++) { if (plate[i] === sea && wc.comp[i] >= 0) { count[wc.comp[i]] = (count[wc.comp[i]] || 0) + 1; } }
    var main = -1, mn = 0;
    for (var k in count) { if (count[k] > mn) { mn = count[k]; main = +k; } }
    if (main < 0 || mn < 80 * S * S) { T.gate = 'small ' + mn; return false; } // too small to be a sea
    var inSea = function (j) { return wc.comp[j] === main && plate[j] === sea; };
    T.inlandMain = main;
    if (wc.edge[main]) {
      // Already open. Mostly enclosed? Count the sea cells on the plate's rim that open onto water outside it.
      var gate = 0;
      for (var g = 0; g < N; g++) {
        if (!inSea(g)) { continue; }
        var x = g % W;
        if ((x < W - 1 && plate[g + 1] !== sea && form[g + 1] === this.SEA) || (x > 0 && plate[g - 1] !== sea && form[g - 1] === this.SEA) ||
          (g + W < N && plate[g + W] !== sea && form[g + W] === this.SEA) || (g >= W && plate[g - W] !== sea && form[g - W] === this.SEA)) { gate++; }
      }
      T.gate = gate;
      if (gate <= 3 * S) { return true; }
      if (T.closed) { return false; }
      // Too open: raise a ragged neck of land along the plate's rim where it meets the open water,
      // then dig a strait through it (below).
      T.closed = true;
      var rimN = new ROT.Noise.Simplex();
      var toSea = this.distance(W, H, function (j) { return plate[j] === sea; }, null, 4 * S);
      var toOut = this.distance(W, H, function (j) { return plate[j] !== sea; }, null, 4 * S);
      for (var rI = 0; rI < N; rI++) {
        if (form[rI] !== this.SEA) { continue; }
        var rx = rI % W, ry = (rI - rx) / W, rd = plate[rI] === sea ? toOut[rI] : toSea[rI];
        if (rd <= (2.5 + 2 * (rimN.get(rx / 9, ry / 9) + 1)) * S / 4) { form[rI] = this.PLAIN; }
      }
      return this._strait(T, S);
    }
    // Cut off: dig the cheapest channel (low land is cheap) from the sea to the ocean.
    var cost = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1);
    var heap = new MinHeap();
    for (var s = 0; s < N; s++) { if (inSea(s)) { cost[s] = 0; heap.push(0, s); } }
    var hit = -1;
    while (heap.size()) {
      var top = heap.pop(), j = top.value;
      if (top.priority > cost[j]) { continue; }
      if (form[j] === this.SEA && wc.edge[wc.comp[j]]) { hit = j; break; }
      var xj = j % W, yj = (j - xj) / W;
      for (var d = 0; d < 4; d++) {
        var nx = xj + (d === 0 ? 1 : d === 1 ? -1 : 0), ny = yj + (d === 2 ? 1 : d === 3 ? -1 : 0);
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) { continue; }
        var n = ny * W + nx;
        var c = form[n] === this.SEA ? 0.2 : 1 + Math.max(0, T.elev[n]) * 6 + (form[n] === this.MOUNTAIN ? 20 : form[n] === this.HILL ? 3 : 0);
        if (cost[j] + c < cost[n]) { cost[n] = cost[j] + c; prev[n] = j; heap.push(cost[n], n); }
      }
    }
    if (hit < 0) { return false; }
    var half = Math.max(1, Math.round(S / 3)); // the strait is about 2-3 squares wide (x S / 4)
    T.strait = [];
    for (var p = hit; p >= 0 && !inSea(p); p = prev[p]) {
      var px = p % W, py = (p - px) / W;
      for (var ox = -half; ox <= half - 1; ox++) {
        for (var oy = -half; oy <= half - 1; oy++) {
          var q = (py + oy) * W + px + ox;
          if (px + ox > 0 && py + oy > 0 && px + ox < W - 1 && py + oy < H - 1 && form[q] !== this.SEA) { form[q] = this.SEA; T.strait.push(q); }
        }
      }
    }
    T.gate = 2 * half;
    return true;
  },

  // Fjords: narrow inlets cut inland along fault lines and mountain fronts that meet the coast in
  // the cold latitudes. Returns the list of cells dug (each fjord is a winding line of sea 1-2 wide).
  _fjords: function (T, S) {
    var W = T.W, H = T.H, N = W * H, form = T.form, self = this;
    var lat = function (y) { return Math.abs(y + 0.5 - H / 2) / (H / 2); };
    var coastD = this.distance(W, H, function (j) { return form[j] === self.SEA; }, null, 4);
    // Candidate mouths: land cells on a plate boundary (fault or range), next to the sea, far north or south.
    var mouths = [];
    for (var i = 0; i < N; i++) {
      if (form[i] === this.SEA || coastD[i] !== 1 || T.dist[i] > 1 || T.other[i] < 0) { continue; }
      var y = (i - i % W) / W;
      if (lat(y) < 0.5) { continue; }
      var pi = T.info(T.plate[i], T.other[i]);
      if (pi.kind === "divergent" || pi.kind === "quiet") { continue; }
      mouths.push(i);
    }
    // Shuffle, then cut up to 3-6 fjords at least 12 squares (x S/4... ) apart.
    for (var m = mouths.length - 1; m > 0; m--) { var r = Math.floor(ROT.RNG.getUniform() * (m + 1)); var tmp = mouths[m]; mouths[m] = mouths[r]; mouths[r] = tmp; }
    var want = ROT.RNG.getUniformInt(3, 6), made = [], cells = [];
    for (var f = 0; f < mouths.length && made.length < want; f++) {
      var s = mouths[f], sx = s % W, sy = (s - sx) / W;
      if (made.some(function (o) { return Math.hypot(o[0] - sx, o[1] - sy) < 14 * S; })) { continue; }
      // Walk inland along the boundary line: each step to the neighbouring boundary cell (same pair of
      // plates) that's furthest from the coast so far, a little wobble allowed.
      var path = [s], seen = {}, cur = s;
      seen[s] = true;
      var len = ROT.RNG.getUniformInt(6, 12) * S;
      for (var stp = 0; stp < len; stp++) {
        var cx = cur % W, cy = (cur - cx) / W, best = -1, bs = -Infinity;
        for (var dy = -1; dy <= 1; dy++) {
          for (var dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) { continue; }
            var nx = cx + dx, ny = cy + dy;
            if (nx < 2 || ny < 2 || nx >= W - 2 || ny >= H - 2) { continue; }
            var n = ny * W + nx;
            if (seen[n] || form[n] === this.SEA || T.dist[n] > 2) { continue; }
            var score = -T.dist[n] * 2 + (coastD[n] === 65535 ? 5 : coastD[n]) + ROT.RNG.getUniform() * 1.5;
            if (score > bs) { bs = score; best = n; }
          }
        }
        if (best < 0) { break; }
        seen[best] = true; path.push(best); cur = best;
      }
      if (path.length < 4 * S) { continue; }
      made.push([sx, sy]);
      var fj = { cells: [], mouth: [sx, sy], head: [cur % W, (cur - cur % W) / W] };
      path.forEach(function (p, idx) {
        var wide = idx < path.length * 0.6 && S >= 3; // wider toward the mouth
        var px = p % W, py = (p - px) / W;
        var pts = [[0, 0]].concat(wide ? [[1, 0], [0, 1]] : []);
        pts.forEach(function (o) {
          var q = (py + o[1]) * W + px + o[0];
          if (form[q] !== self.SEA) { form[q] = self.SEA; fj.cells.push(q); cells.push(q); }
        });
        // Steep walls: the land either side rises into hills (or mountains where it already was high).
        for (var wy = -2; wy <= 2; wy++) {
          for (var wx = -2; wx <= 2; wx++) {
            var w = (py + wy) * W + px + wx;
            if (w >= 0 && w < N && form[w] === self.PLAIN && ROT.RNG.getUniform() < 0.8) { form[w] = self.HILL; }
          }
        }
      });
      T.fjordList = (T.fjordList || []).concat([fj]);
    }
    return cells;
  },

  _volcanoCandidates: function (T, S) {
    var W = T.W, N = W * T.H, out = [];
    for (var i = 0; i < N; i++) {
      if (T.form[i] === this.SEA || T.other[i] < 0) { continue; }
      var pi = T.info(T.plate[i], T.other[i]);
      if (pi.kind !== "convergent") { continue; }
      var oc = !T.isCont(T.other[i]) || T.other[i] === T.sea, mc = T.isCont(T.plate[i]);
      if ((mc && oc && T.relief[i] > 0.45) || (!mc && oc)) { out.push(i); }
    }
    return out;
  }
};
