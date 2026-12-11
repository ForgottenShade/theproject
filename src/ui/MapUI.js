// Mouse extras for the map, and movable windows.
//   - Hover over a town or a place on the world map: its name floats above it. N shows the names of
//     every place you know on screen at once. In a settlement, hovering over a building names it.
//   - Middle-click and drag moves the map away from your character (the camera stays where you leave
//     it until you take a step or change level).
//   - Right-click anything you can see (or remember) for more about it: a place, the land, a building
//     and who lives there, a person, a monster.
//   - Every window (bag, character, chest, shop, companion, caravans and ships, this info box) and the
//     dialogue, people and faction panels can be dragged around by their title bar.
var MapUI = {
  showNames: false,
  _pan: null,

  init: function () {
    var self = this, canvas = Game.display.getContainer();
    this.label = document.getElementById("maplabel");
    this.names = document.getElementById("mapnames");
    this.info = document.getElementById("info");
    document.getElementById("info-close").addEventListener("click", function () { self.closeInfo(); });

    // Middle-drag: pan the camera.
    canvas.addEventListener("mousedown", function (e) {
      if (e.button !== 1 || !Game.running || !Game.level) { return; }
      e.preventDefault();
      var cam = Game.camera();
      self._pan = { x: e.clientX, y: e.clientY, cam: cam };
      document.body.classList.add("panning");
    });
    window.addEventListener("mousemove", function (e) {
      if (!self._pan) { return; }
      var r = canvas.getBoundingClientRect(), cw = r.width / Game.view[0], ch = r.height / Game.view[1];
      var dx = Math.round((e.clientX - self._pan.x) / cw), dy = Math.round((e.clientY - self._pan.y) / ch);
      var want = { level: Game.level, x: self._pan.cam[0] - dx, y: self._pan.cam[1] - dy };
      if (!Game.pan || Game.pan.x !== want.x || Game.pan.y !== want.y) {
        Game.pan = want;
        var c = Game.camera(); Game.pan.x = c[0]; Game.pan.y = c[1]; // (kept inside the map)
        Game.render();
      }
    });
    window.addEventListener("mouseup", function (e) {
      if (e.button === 1 && self._pan) { self._pan = null; document.body.classList.remove("panning"); }
    });
    canvas.addEventListener("auxclick", function (e) { if (e.button === 1) { e.preventDefault(); } });

    // Right-click: what's this?
    canvas.addEventListener("contextmenu", function (e) {
      e.preventDefault();
      if (!Game.running || !Game.level || UI.isBlocking()) { return; }
      var pos = Game.screenToMap(Game.display.eventToPosition(e));
      if (pos) { Interact.open(pos, e.clientX, e.clientY); } // what you can do there, or what it is (src/ui/Interact.js)
    });
    canvas.addEventListener("mousemove", function () { self.afterRender(); });
    canvas.addEventListener("mouseleave", function () { self.label.hidden = true; });

    // Dragging windows by their title bars.
    document.querySelectorAll(".window").forEach(function (el) { self.draggable(el, "header"); });
    this.draggable(document.getElementById("dialogue"), ".dlg-title");
    this.draggable(document.getElementById("people"), ".faction-name");
    this.draggable(document.getElementById("factions"), ".faction-name, .faction-drag");
  },

  // ---- Names over places ----

  // The place at a world-map square, if the player knows it's there.
  knownPlace: function (x, y) {
    var ow = Game.overworld;
    if (!ow || Game.level !== ow) { return null; }
    var poi = Game.poiAt(x, y);
    if (!poi) { return null; }
    var k = (poi.pos || [x, y]).join(",");
    if (ow.fog && !ow.memory[k] && !ow.memory[x + "," + y] && !(typeof Dev !== "undefined" && Dev.on)) { return null; }
    return poi;
  },
  kindText: function (poi) {
    if (poi.kind === "town") { return Economy.placeWord(poi); }
    if (poi.kind === "landmark") { return Landmarks.TYPES[poi.type].name.toLowerCase(); }
    if (poi.kind === "site") { return poi.type === "monument" ? "monument" : Sites.TYPES[poi.type].name.toLowerCase(); }
    return "dungeon";
  },
  // A building (or a castle's tower, keep, courtyard) at a settlement square.
  buildingAt: function (level, x, y) {
    var L = level.ground || level;
    var inRect = function (b) { return b.left !== undefined && x >= b.left - 1 && x <= b.right + 1 && y >= b.top - 1 && y <= b.bottom + 1; };
    var list = (L.buildings || []).slice();
    var castle = L.castle;
    if (castle) {
      list = list.concat(castle.buildings || []);
      if (castle.keep) { list.push(castle.keep); }
      if (castle.hall) { list.push(castle.hall); }
      (castle.towers || []).forEach(function (t) { list.push({ name: t.name, kind: "tower", left: t.rect[0] + 1, right: t.rect[2] - 1, top: t.rect[1] + 1, bottom: t.rect[3] - 1, tower: t }); });
    }
    if (L.harbour && L.harbour.yard) { list.push(L.harbour.yard); }
    return list.filter(inRect)[0] || null;
  },
  buildingName: function (L, b) {
    if (!b) { return null; }
    if (b.name) { return b.name; }
    if (b.kind === "home" && L.social) {
      var i = L.social.homes.indexOf(b);
      var folk = L.social.people.filter(function (p) { return p.alive && p.home === b; });
      return folk.length ? "The " + folk[0].surname + " house" : "An empty house";
    }
    return b.kind ? b.kind.charAt(0).toUpperCase() + b.kind.slice(1) : null;
  },

  // Called after every redraw: the name over the hovered place, and all names with N.
  afterRender: function () {
    if (!this.label) { return; }
    var h = Game.hover, text = null;
    if (Game.running && h && !this._pan) {
      if (Game.level === Game.overworld) {
        var poi = this.knownPlace(h[0], h[1]);
        if (poi) { text = poi.name + " · " + this.kindText(poi); }
      } else if (Game.level && (Game.level.name === "town" || Game.level.site || Game.level.ground)) {
        var b = this.buildingAt(Game.level, h[0], h[1]);
        if (b && (!Game.level.fog || Game.level.memory[h.join(",")])) { text = this.buildingName(Game.level.ground || Game.level, b); }
      }
    }
    if (text) {
      var pos = this.screenOf(h[0], h[1]);
      this.label.textContent = text;
      this.label.style.left = pos[0] + "px";
      this.label.style.top = pos[1] + "px";
      this.label.hidden = !pos[2];
    } else { this.label.hidden = true; }
    this._drawNames();
    this._drawHomes();
  },

  // ---- Tracking markers for your homes (src/systems/Estate.js) ----
  // On the world map, over each capital where you own a home; in that city, over your house. When it's
  // off the screen the marker sits at the edge of the map, with an arrow pointing to it and how far it is.
  homeMarks: function () {
    var L = Game.level, out = [];
    if (!Game.running || !L || typeof Estate === "undefined") { return out; }
    if (L === Game.overworld) {
      Estate.homes.forEach(function (h) { out.push({ x: h.town.pos[0], y: h.town.pos[1], text: "\u2302 Home · " + h.town.name }); });
    } else {
      var G = L.ground || L, h = G.poi && Estate.homeIn(G.poi);
      if (h && G.name === "town") {
        var b = h.plot.house;
        out.push({ x: Math.round((b.left + b.right) / 2), y: b.top - 1, text: "\u2302 Your home" });
      }
    }
    return out;
  },
  _drawHomes: function () {
    var box = document.getElementById("homemarks");
    if (!box) { return; }
    box.innerHTML = "";
    var marks = this.homeMarks();
    if (!marks.length) { return; }
    var r = Game.display.getContainer().getBoundingClientRect(), self = this, p = Game.player;
    var ARROWS = ["\u2191", "\u2197", "\u2192", "\u2198", "\u2193", "\u2199", "\u2190", "\u2196"];
    marks.forEach(function (m) {
      var at = self.screenOf(m.x, m.y), el = document.createElement("div");
      el.className = "homemark";
      if (at[2]) {
        el.textContent = m.text;
        el.style.left = at[0] + "px"; el.style.top = at[1] + "px";
      } else {
        // Off screen: on the edge, towards it.
        var mx = r.left + r.width / 2, my = r.top + r.height / 2, dx = at[0] - mx, dy = at[1] - my;
        var k = Math.min((r.width / 2 - 70) / Math.max(1, Math.abs(dx)), (r.height / 2 - 14) / Math.max(1, Math.abs(dy)));
        var dist = Math.max(Math.abs(m.x - p.getX()), Math.abs(m.y - p.getY()));
        var dir = (Math.round(Math.atan2(dx, -dy) / (Math.PI / 4)) + 8) % 8;
        el.className += " edge";
        el.textContent = ARROWS[dir] + " " + m.text + " (" + dist + ")";
        el.style.left = (mx + dx * k) + "px"; el.style.top = (my + dy * k + 8) + "px";
      }
      box.appendChild(el);
    });
  },
  // Where a map square is on the page: [x of its middle, y of its top, on screen?].
  screenOf: function (x, y) {
    var r = Game.display.getContainer().getBoundingClientRect(), cam = Game.camera(), z = Game.view;
    var sx = x - cam[0], sy = y - cam[1];
    return [r.left + (sx + 0.5) * r.width / z[0], r.top + sy * r.height / z[1], sx >= 0 && sy >= 0 && sx < z[0] && sy < z[1]];
  },
  toggleNames: function (on) {
    this.showNames = on === undefined ? !this.showNames : !!on;
    this._drawNames();
    if (Game.running) { UI.show(this.showNames ? "Place names shown (N hides them)." : "Place names hidden."); }
  },
  _drawNames: function () {
    var box = this.names;
    if (!box) { return; }
    box.innerHTML = "";
    var ow = Game.overworld;
    if (!this.showNames || !Game.running || Game.level !== ow) { box.hidden = true; return; }
    box.hidden = false;
    var self = this, seen = {};
    for (var k in ow.pois) {
      var poi = ow.pois[k];
      if (seen[poi.name]) { continue; }
      var q = poi.pos;
      if (!this.knownPlace(q[0], q[1])) { continue; }
      var at = this.screenOf(q[0], q[1]);
      if (!at[2]) { continue; }
      seen[poi.name] = true;
      var el = document.createElement("div");
      el.className = "placename " + poi.kind + (poi.capital ? " capital" : "");
      el.textContent = poi.name;
      el.style.left = at[0] + "px";
      el.style.top = at[1] + "px";
      box.appendChild(el);
    }
  },

  // ---- Right-click info ----

  closeInfo: function () { this.info.hidden = true; this.infoAt = null; },
  isInfoOpen: function () { return this.info && !this.info.hidden; },

  showInfo: function (pos, cx, cy) {
    var lines = this.describe(Game.level, pos[0], pos[1]);
    if (!lines) { return; }
    document.getElementById("info-title").textContent = lines.title;
    var body = document.getElementById("info-body");
    body.innerHTML = "";
    lines.rows.forEach(function (r) {
      var d = document.createElement("div");
      d.className = "info-row" + (r.cls ? " " + r.cls : "");
      d.textContent = r.text || r;
      body.appendChild(d);
    });
    var el = this.info;
    el.hidden = false;
    this.infoAt = pos;
    if (!el.classList.contains("dragged")) {
      var w = el.offsetWidth || 300, h = el.offsetHeight || 150;
      el.style.left = Math.max(4, Math.min(window.innerWidth - w - 4, cx + 14)) + "px";
      el.style.top = Math.max(4, Math.min(window.innerHeight - h - 4, cy - 10)) + "px";
    }
  },

  // { title, rows: [text | { text, cls }] } for what's at (x, y), or null.
  describe: function (L, x, y) {
    var k = x + "," + y, rows = [], title = null, self = this;
    var below = L.ground && !L.cells[k];
    var known = !L.fog || L.memory[k] || (below && L.seen[k]);
    if (!known) { return { title: "Unknown", rows: ["You haven't seen what's there."] }; }
    var visible = !L.fog || (Game.visible && Game.visible[k]);
    var cell = below ? L.ground.cells[k] : L.cells[k];
    if (!cell) { return null; }
    var ow = Game.overworld;
    if (L === ow) {
      var poi = this.knownPlace(x, y);
      if (poi) {
        title = poi.name;
        rows = this.placeInfo(poi);
      }
      var land = (cell.sea && Overworld.SEAS[cell.sea] + (cell.depth ? " (" + (cell.depth > 0.75 ? "abyssal" : cell.depth > 0.45 ? "very deep" : "deep") + ")" : "")) || Biomes.name(cell.bridgeOver || cell.type) || this.tileName(cell);
      rows.push({ text: "Land: " + (land || "unknown") + (cell.road ? " (road)" : "") + (cell.type === "wriver" ? " (river)" : cell.type === "wstream" ? " (stream)" : ""), cls: "dim" });
      var mins = cell.road ? L.roadMinutes : cell.minutes || (Tiles[cell.type] && Tiles[cell.type].minutes) || L.minutesPerTurn;
      if (cell.passable) { rows.push({ text: "A step here takes about " + mins + " minutes on foot.", cls: "dim" }); }
      else { rows.push({ text: Tiles[cell.type] && Tiles[cell.type].peak ? "Too steep to climb." : "You can't walk here.", cls: "dim" }); }
      if (L.owner && L.owner[k] !== undefined && Economy.factions.length) {
        var fief = Economy.fief(L.fief && L.fief[k]);
        rows.push({ text: "Belongs to the " + (fief ? fief.name + " (" + fief.lord + "), in the " : "") + Economy.faction(L.owner[k]).name + ".", cls: "dim" });
      }
      var dist = Math.max(Math.abs(x - Game.player.getX()), Math.abs(y - Game.player.getY()));
      if (dist) { rows.push({ text: dist + " squares from you (" + Sites.direction({ pos: [Game.player.getX(), Game.player.getY()] }, { pos: [x, y] }) + ").", cls: "dim" }); }
      if (!title) { title = land || "The wilds"; }
    } else {
      var b = (L.name === "town" || L.site || L.ground) ? this.buildingAt(L, x, y) : null;
      title = b ? this.buildingName(L.ground || L, b) : this.tileName(cell) || "Here";
      if (b) { rows = rows.concat(this.buildingInfo(L.ground || L, b)); }
      if (!b || title !== this.tileName(cell)) { rows.push({ text: (this.tileName(cell) || cell.type) + (cell.passable ? "" : " (in the way)"), cls: "dim" }); }
      if (L.chests && L.chests[k] && !below) { rows.push(L.chests[k].isEmpty() ? L.chests[k].name + ", empty." : L.chests[k].name + ": walk onto it and press E to open it."); }
    }
    // Who's there.
    var who = visible && !below ? Game.beingAt(x, y, L) : null;
    if (!who && below && visible) { who = Game.beingAt(x, y, L.ground); }
    if (x === Game.player.getX() && y === Game.player.getY() && L === Game.level) { rows.unshift({ text: "You are here.", cls: "you" }); }
    if (who) { rows = rows.concat(this.beingInfo(who)); }
    return { title: title, rows: rows };
  },
  placeInfo: function (poi) {
    var rows = [], f = poi.faction !== undefined && Economy.factions.length ? Economy.faction(poi.faction) : null;
    if (poi.kind === "town") {
      rows.push((poi.capital ? "Capital of the " : "A " + Economy.placeWord(poi) + " of the ") + (f ? f.name : "realm") + ". Population " + Economy.popText(poi) + ".");
      if (poi.small) { rows.push(poi.small === "crossroads" ? "An inn where the roads meet, and a few houses." : "A few houses round an inn."); }
      rows.push((poi.goods && poi.goods.length ? "Makes " + Economy.goodsText(poi) + ". " : "Makes nothing to trade. ") + "Income about " + Math.round(poi.income || 0) + " gold a day." + (poi.hungry ? " Short of grain!" : ""));
      if (poi.capital && f) { rows.push(f.leader + " rules from the castle. " + f.soldiers + " soldiers, treasury " + Math.floor(f.treasury) + " gold."); }
      var fief = Economy.fief(poi.fief);
      if (fief) { rows.push(fief.seat === poi && !fief.crown ? "Seat of the " + fief.name + ": " + fief.lord + " holds it from the crown." : "In the " + fief.name + " (" + fief.lord + ")."); }
      if (poi.port) { rows.push("A " + poi.port.kind + " port with a shipyard."); }
      rows.push("The land: " + ((Biomes.name(poi.biome) || "grassland").toLowerCase()) + (poi.shore ? ", on the shore of " + (poi.shore.kind === "lake" ? "a lake" : "the sea") : "") + ".");
      if (typeof Estate !== "undefined" && Estate.homeIn(poi)) { var eh = Estate.homeIn(poi); rows.push({ text: "Your home is here" + (eh.business ? ", and " + eh.business.name : "") + ".", cls: "you" }); }
      else if (poi.capital) { rows.push({ text: "The steward sells homes here.", cls: "dim" }); }
      if (poi.level) { rows.push({ text: "You've been there.", cls: "dim" }); }
    } else if (poi.kind === "landmark") {
      rows.push(Landmarks.TYPES[poi.type].name + ". " + (Landmarks.INTRO[poi.type] || ""));
      if (poi.dark) { rows.push("Dark inside: monsters and treasure."); }
    } else if (poi.kind === "site") {
      var t = poi.type;
      if (t === "fortress") { rows.push("A fortress of the " + (f ? f.name : "realm") + ", held by " + (poi.garrison || 12) + " soldiers. The quartermaster sells arms; the commander pays for clearing out bandits."); }
      if (t === "ruins") { rows.push("Ruins of an older town." + (poi.level ? (Sites.cleared(poi) ? " You cleared the bandits out." : " Bandits are camped there.") : " Smoke has been seen there: bandits, people say.")); }
      if (t === "crypt") { rows.push("A graveyard with a mausoleum. The vaults below go " + Sites.VAULTS + " levels down; the dead there don't rest easy."); }
      if (t === "monument") { rows.push(Sites.VARIANT_NAMES[poi.variant].charAt(0).toUpperCase() + Sites.VARIANT_NAMES[poi.variant].slice(1) + ". Pilgrims, a shrine that heals, a hostel." + (f ? " In the lands of the " + f.name + "." : "")); }
      if (poi.visited) { rows.push({ text: "You've been there.", cls: "dim" }); }
    } else {
      rows.push("A dungeon, " + GameMap.DEPTH + " levels deep." + (poi.ananas ? " The ananas is at the bottom." : "") + (poi.mapped ? " You have a map of the first " + poi.mapped + " levels." : ""));
    }
    rows.push({ text: "Press E on it to go in.", cls: "dim" });
    return rows;
  },
  buildingInfo: function (L, b) {
    var rows = [];
    var kinds = { tavern: "The tavern: beds, food and drink, and the hiring board.", blacksmith: "The forge: weapons and armour.", general: "The general store: provisions, gear and trade goods.",
      stables: "Horses, donkeys, carts and wagons; stabling and fodder.", shipyard: "Ships built and sold; berths in the harbour.", keep: "The keep: the great hall and the throne.",
      tower: "A tower: stairs up to a lookout on top.", barracks: "Where the soldiers sleep.", chapel: "A chapel.", hall: "The commander's hall.", armoury: "The armoury.",
      granary: "The granary.", quarry: "The stonecutter's yard.", smelter: "The smelter.", weavers: "The weavers' hall.",
      steward: "The city's steward: homes, building permits, business charters and the trade goods market.",
      office: "Your trade office: the business's books and coffers (walk into the desk).", armory: "Your smithy: smiths at work, and a sale chest for gear.",
      craft: "Your craft shop: crafters at work, and a sale chest for consumables." };
    if (b.kind === "stables" && b.estate) { rows.push("Your stables: your caravans stay here for nothing, and set out to trade from here."); }
    else if (kinds[b.kind]) { rows.push(kinds[b.kind]); }
    if (b.kind === "estate") { rows.push(typeof Estate !== "undefined" && Estate.homeOf(b.plot) ? "Your house: a bed (free) and a chest." : "A house on a walled plot, for sale: ask the steward by the square."); }
    if (b.kind === "home" && L.social) {
      var folk = L.social.people.filter(function (p) { return p.alive && p.home === b; });
      if (folk.length) { rows.push("Lives here: " + folk.map(function (p) { return p.first + " (" + Social.ageText(p) + ")"; }).join(", ") + "."); }
    }
    if (b.upstairs || b.kind === "tower" || b.kind === "keep" || b.kind === "hall") { rows.push({ text: "Has an upper floor (stairs <).", cls: "dim" }); }
    if (b.keeper) { rows.push("Kept by " + b.keeper.name + "."); }
    return rows;
  },
  beingInfo: function (b) {
    var rows = [];
    if (b.hostile && b.stats) {
      rows.push({ text: b.stats.name + " — " + b.stats.cls + ". HP " + b.stats.hp + "/" + b.stats.maxHp + ", AC " + b.getAC() + ".", cls: "foe" });
      if (b.stats.attack) { rows.push({ text: "Attacks with " + b.stats.attack.name + " (+" + b.stats.attack.bonus + ", " + b.stats.attack.dice + ")" + (b.stats.heavy ? ", and can wind up a heavy blow." : "."), cls: "foe" }); }
      return rows;
    }
    var name = b.name || (b.stats && b.stats.name) || "Someone";
    var role = b.companion ? "your companion" : b.role === "shopkeeper" && b.work && b.work.name ? b.work.name : b.role;
    rows.push({ text: name + (role ? ", " + role : "") + (b.opinions && Social.age ? " (" + Social.ageText(b) + ")" : "") + ".", cls: "person" });
    if (b.opinions) {
      var you = Social.shown(b, "player");
      rows.push({ text: "Thinks of you: " + (you > 0 ? "+" : "") + you + Social.playerFlairText(b) + ".", cls: "person" });
    }
    if (b instanceof Caravan) { rows.push("Walk into it to trade goods."); }
    return rows;
  },
  TILE_NAMES: { road: "Road", floor: "Floor", bdoor: "Door", bwall: "Wall", bwindow: "Window", cwall: "Stone wall", cobble: "Cobbles", tfloor: "Stone floor",
    moat: "Moat", ditch: "Ditch", dbridge: "Bridge", portcullis: "Gateway", ustairs: "Stairs up", dstairs: "Stairs down", ufloor: "Floorboards", uwall: "Wall",
    uwindow: "Window", rampart: "Wall-walk", merlon: "Battlements", throne: "Throne", field: "Field", grass: "Grass", tree: "Tree", bed: "Bed", ubed: "Bed",
    hearth: "Hearth", anvil: "Anvil", stall: "Stall", hay: "Hay", well: "Well", dummy: "Training dummy", target: "Archery target", flag: "Flagpole",
    table: "Table", cot: "Cot", altar: "Altar", pew: "Pew", rack: "Weapon rack", crate: "Crates", desk: "Desk", shelf: "Shelves", grave: "Grave",
    gwall: "Graveyard wall", rwall: "Broken wall", rubble: "Rubble", rfloor: "Old flagstones", tent: "Tent", campfire: "Campfire", plaza: "Plaza",
    monstone: "The monument", menhir: "Standing stone", pstep: "Pyramid", pstair: "Pyramid steps", statue: "Statue", plaque: "Plaque (E to read)",
    shrine: "Shrine (E to pray)", sarcoph: "Sarcophagus", niche: "Burial niche", vwall: "Vault wall", vfloor: "Vault floor", stairsUp: "Stairs up",
    stairsDown: "Stairs down", wall: "Wall", corridor: "Passage", wood: "Wooden floor", stone: "Stone floor", door: "Door", triver: "River", tstream: "Stream",
    bridge: "Bridge", deepwater: "Deep water", quay: "Quay", pier: "Pier", noticeboard: "Hiring board", stabledesk: "Stables desk", yarddesk: "Shipyard desk",
    yew: "Yew tree", garden: "Garden", yard: "Yard", pfence: "Fence", pgate: "Gate", lot: "Building lot", lotstake: "Surveyor's stake", hbed: "Bed",
    stewarddesk: "Steward's desk", ledgerdesk: "Ledger desk", workbench: "Workbench", furnace: "Forge",
    chair: "Chair", wardrobe: "Wardrobe", cupboard: "Cupboard", dresser: "Dresser", barrel: "Barrel", rug: "Rug", plant: "Potted plant",
    cdoor: "Cell door", pbunk: "Prison bunk", jailstairs: "Stairs down to the cells", jailup: "Stairs up", trapdoor: "Trapdoor" },
  tileName: function (cell) {
    if (!cell) { return null; }
    return this.TILE_NAMES[cell.type] || Biomes.name(cell.type) || (cell.type.charAt(0).toUpperCase() + cell.type.slice(1));
  },

  // ---- Dragging windows ----

  draggable: function (el, handle) {
    if (!el) { return; }
    el.addEventListener("mousedown", function (e) {
      if (e.button !== 0 || !e.target.closest(handle) || e.target.closest("button, input, select, a")) { return; }
      e.preventDefault();
      var r = el.getBoundingClientRect();
      el.style.position = "fixed";
      el.style.margin = "0";
      el.style.transform = "none";
      el.style.right = "auto"; el.style.bottom = "auto";
      el.style.left = r.left + "px"; el.style.top = r.top + "px";
      el.classList.add("dragged");
      var off = [e.clientX - r.left, e.clientY - r.top];
      var move = function (ev) {
        var w = el.offsetWidth, h = el.offsetHeight;
        el.style.left = Math.max(-w + 60, Math.min(window.innerWidth - 60, ev.clientX - off[0])) + "px";
        el.style.top = Math.max(0, Math.min(window.innerHeight - 30, ev.clientY - off[1])) + "px";
      };
      var up = function () { window.removeEventListener("mousemove", move); window.removeEventListener("mouseup", up); };
      window.addEventListener("mousemove", move);
      window.addEventListener("mouseup", up);
    });
  }
};
