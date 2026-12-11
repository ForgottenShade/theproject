// The Game object ties it all together. The world map (overworld) holds two towns and two
// dungeons; each town and each dungeon level is its own level with its own scheduler, and one
// engine runs whichever level you're on. Every map is 160 x 50 cells. The camera shows a window
// of it (zoom with + / - or the mouse wheel) that follows the player.
var Game = {
  WIDTH: 320,  // dungeon levels
  HEIGHT: 100,
  WORLD: [640, 200], // the world map

  // Zoom levels: how many cells the camera shows. The first one is the whole map.
  ZOOMS: [[640, 200], [320, 100], [160, 50], [128, 40], [96, 30], [80, 25], [64, 20], [48, 15], [32, 10]],
  zoom: 5,
  display: null,
  engine: null,
  player: null,
  pedro: null,
  overworld: null,
  dungeon: null,  // the dungeon level you're on (or were on last)
  level: null,    // the level the player is on now
  running: false, // false before the first world and after winning or losing
  visible: {},    // cells the player can see this turn (dungeon only)
  hover: null,    // the map cell under the mouse, as [x, y]
  _lightCache: {},

  init: function () {
    // Square cells, each 1.25 times the size of its glyph (PAD), so there's room round every character.
    this.display = new ROT.Display({ width: 80, height: 25, fontSize: 18, spacing: this.PAD, forceSquareRatio: true });
    this._smoothBackgrounds(this.display);
    var canvas = this.display.getContainer();
    document.getElementById("game").appendChild(canvas);
    this.setZoom(this.zoom);

    // Mouse: click a cell to walk there (click an enemy to attack it, a townsperson to talk or
    // trade, yourself to use what's here). The wheel zooms.
    var self = this;
    canvas.addEventListener("click", function (e) {
      if (!self.running || !self.player || UI.isBlocking()) { return; }
      var pos = self.screenToMap(self.display.eventToPosition(e));
      if (!pos) { return; }
      self.player.travelTo(pos[0], pos[1]);
    });
    canvas.addEventListener("mousemove", function (e) {
      if (!self.running || UI.isBlocking()) { return; }
      var h = self.screenToMap(self.display.eventToPosition(e));
      if (String(h) !== String(self.hover)) { self.hover = h; self.render(); }
    });
    canvas.addEventListener("mouseleave", function () {
      if (self.hover && self.running) { self.hover = null; self.render(); }
    });
    canvas.addEventListener("wheel", function (e) {
      e.preventDefault();
      self.zoomBy(e.deltaY > 0 ? -1 : 1);
    }, { passive: false });
    // Refit the view when the window changes size (once per frame at most).
    var pending = false;
    window.addEventListener("resize", function () {
      if (pending) { return; }
      pending = true;
      requestAnimationFrame(function () { pending = false; self.fit(); });
    });
  },

  // ---- Camera ----

  // The view fills the space between the status bar and the message log. A zoom level sets the
  // smallest part of the map that must fit (ZOOMS[i] cells): the font is the biggest that fits
  // that span, then the view grows to fill the rest of the window (never past the map's edges).
  // fit() runs again whenever the window changes size or you go to a level of another size.
  view: [80, 25],
  PAD: 1.25, // a cell is this many times the size of the glyph in it (square cells)
  TINY: 5,   // glyphs smaller than this (px) aren't drawn: colours only
  // Marks on flat natural ground (grass, sand, plains, open water) aren't drawn: the colour says it all.
  // Trees, hills, mountains, rocks, buildings, roads and places keep theirs.
  FLAT: { ".": 1, ",": 1, "'": 1, '"': 1, "`": 1, "~": 1, "\u00b7": 1 },
  SIMPLE_ZOOMS: 1, // zoom levels 0..this are colours only whatever the cell size (spool: the 2 farthest zooms)

  setZoom: function (i) {
    this.zoom = Math.max(0, Math.min(this.ZOOMS.length - 1, i));
    this.fit();
  },

  fit: function () {
    var box = document.getElementById("game");
    var availW = Math.max(200, box.clientWidth - 4), availH = Math.max(120, box.clientHeight - 4);
    var W = this.level ? this.level.width : this.WIDTH, H = this.level ? this.level.height : this.HEIGHT;
    var z = this.zoom === 0 ? [W, H] : this.ZOOMS[this.zoom]; // zoom 0: the whole map, whatever its shape
    var span = [Math.min(z[0], W), Math.min(z[1], H)];
    // The biggest square cell that fits the span; the glyph is 1/PAD of it. Far out the cells get too
    // small to read a letter: below TINY px the map is drawn as colours only (much faster), with the
    // people as dots of their colour and a ring round you (_mark).
    var cell = Math.min(availW / span[0], availH / span[1]);
    var font = Math.max(1, Math.floor(cell / this.PAD));
    this._tiny = font < this.TINY || this.zoom <= this.SIMPLE_ZOOMS; // the farthest zooms are always colours only
    this.display.setOptions({ width: span[0], height: span[1], fontSize: font });
    var size = this.display.computeSize(availW, availH);
    this.view = [Math.max(span[0], Math.min(W, size[0])), Math.max(span[1], Math.min(H, size[1]))];
    this.display.setOptions({ width: this.view[0], height: this.view[1] });
    if (this.running && this.level && this.player) { this.render(); }
  },

  // dir +1 zooms in (fewer, bigger cells), -1 zooms out.
  zoomBy: function (dir) {
    this.setZoom(this.zoom + dir);
  },

  // Top-left map cell the camera shows: centred on the player, kept inside the map.
  // Middle-drag moves the camera off the player (src/ui/MapUI.js): Game.pan holds where it was left,
  // until you take a step or change level.
  pan: null,
  camera: function () {
    var z = this.view;
    var W = this.level ? this.level.width : this.WIDTH, H = this.level ? this.level.height : this.HEIGHT;
    var p = this.player;
    var ox = 0, oy = 0;
    if (this.pan && this.pan.level === this.level) {
      return [Math.max(0, Math.min(Math.max(0, W - z[0]), this.pan.x)), Math.max(0, Math.min(Math.max(0, H - z[1]), this.pan.y))];
    }
    if (p && z[0] < W) { ox = Math.max(0, Math.min(W - z[0], p.getX() - Math.floor(z[0] / 2))); }
    if (p && z[1] < H) { oy = Math.max(0, Math.min(H - z[1], p.getY() - Math.floor(z[1] / 2))); }
    return [ox, oy];
  },

  screenToMap: function (pos) {
    if (!pos || pos[0] < 0) { return null; }
    var c = this.camera();
    return [pos[0] + c[0], pos[1] + c[1]];
  },

  // ---- Time ----

  hour: function () { return Clock.hour(); },

  passTime: function (minutes, asleep) {
    if (!isFinite(minutes) || minutes < 0) { minutes = 1; } // never let a bad step time (e.g. a ship that can't move) stall the clock
    Clock.advance(minutes, asleep);
    Economy.advance(minutes); // towns, caravans and tax collectors, once per game hour
    Social.advance();         // townsfolk meet every hour; births and deaths at midnight
    Adventurers.advance();    // travelling adventurers move between taverns
    Vehicles.advance();       // feed, wages and upkeep at midnight, foals, wind, pirates, thieves
    Estate.advance();         // your businesses: workshops, sales and wages at midnight; merchant caravans on the road
    Weather.advance();        // winds, clouds, rain, snow and storms, hour by hour (src/game/Weather.js)
    if (this.level && this.level.locks) { Homes.relock(this.level); } // owners lock up again in the morning
  },

  // ---- Worlds and levels ----

  // A brand new world. Towns and dungeon levels are made the first time you go in.
  // settings: the new game setup's { temp, sea, rain } (src/game/WorldSetup.js); none = the usual world.
  newWorld: function (settings) {
    if (this.engine) { this.engine.lock(); }
    var setup = WorldSetup.set(settings || WorldSetup.DEFAULTS);
    if (this.player) { this.player.stopListening(); }
    this.dungeon = null;
    this.pedro = null;
    this.running = true;
    Clock.reset();
    Social.reset();
    Crime.reset();
    Companion.reset();
    Quests.reset();
    Vehicles.reset();
    Estate.reset();

    this.overworld = Overworld.generate(this.WORLD[0], this.WORLD[1]);
    this.overworld.setup = { temp: setup.temp, sea: setup.sea, rain: setup.rain }; // kept with the world (and in saves)
    Wilds.reset(this.overworld); // every other square's ground-level map, made when you get there (src/game/Wilds.js)
    Weather.reset(this.overworld); // winds round the oceans, rain on the hills, storms (src/game/Weather.js)
    Economy.init(this.overworld);
    Adventurers.reset(this.overworld);
    this.overworld.scheduler = new ROT.Scheduler.Simple(); // just the player: caravans move with the clock
    // Fog on the world map too (Sight.world). Everyone knows where the towns (and their harbours) are; roads you find.
    var ow = this.overworld;
    ow.fog = true;
    ow.memory = {};
    for (var ck in ow.cells) {
      var c = ow.cells[ck], poi = ow.pois[ck];
      if (c.harbour || (poi && (poi.kind === "town" || poi.type === "fortress"))) { ow.memory[ck] = { ch: c.ch, fg: c.fg, bg: c.bg }; } // roads you find for yourself
    }
    this.player = new Player(this.overworld.start[0], this.overworld.start[1]);
    this.overworld.scheduler.add(this.player, true);

    var ab = this.player.stats.abilities;
    UI.show("The town of Caracas (⌂) is just nearby: press E on it to go in. Ω are capitals, > dungeons, C caravans (walk into one to trade), $ tax collectors. B shows the borders. Roads are twice as quick.");
    UI.log("Your fighter rolled (4d6, drop lowest): " + Combat.ABILITIES.map(function (k) {
      return k.toUpperCase() + " " + ab[k];
    }).join(", ") + ". HP " + this.player.stats.maxHp + ", AC " + this.player.getAC() + ".");
    InventoryUI.refresh();
    this._switchTo(this.overworld, this.overworld.start);
  },

  // The overworld place at (x, y), if any: { kind: "town"|"dungeon", name, ... }.
  poiAt: function (x, y) {
    if (!this.overworld) { return null; }
    var k = x + "," + y, c = this.overworld.cells[k];
    return this.overworld.pois[k] || (c && c.landmark) || null; // (the Eye's rings are part of it too)
  },

  _newScheduler: function (level) {
    level.scheduler = new ROT.Scheduler.Simple();
    level.scheduler.add(this.player, true);
    level.beings.forEach(function (b) { level.scheduler.add(b, true); });
  },

  // Go into the town at overworld position `pos` (default: the home town).
  // `where(level)`: the tile to come in on (walking in from the next square at ground level).
  // The level of the town at world position pos, made the first time it's needed.
  townLevel: function (pos) {
    var poi = this.poiAt(pos[0], pos[1]);
    if (!poi.level) {
      // A capital is twice the area of a town (sqrt 2 times as wide and as tall).
      var W = Math.round(Town.SIZE[0] * (poi.capital ? Math.SQRT2 : 1)), H = Math.round(Town.SIZE[1] * (poi.capital ? Math.SQRT2 : 1));
      poi.level = Town.generate(W, H, poi.name, poi);
      poi.level.worldPos = pos;
      this._newScheduler(poi.level);
    }
    return poi.level;
  },

  enterTown: function (pos, byShip, where) {
    pos = pos || this.overworld.town;
    var poi = this.poiAt(pos[0], pos[1]);
    // Wanted in this kingdom: the gate's shut to you (src/systems/Crime.js).
    if (Crime.refuse(pos, byShip, where)) { return; }
    var town = this.townLevel(pos);
    Town.syncGuards(town);
    Watch.sync(town); // passers-by where their walk has got to, locks done up again
    Adventurers.sync(town); // who's staying at the tavern today
    town.beings.forEach(function (b) { b.placeForTime(); });
    var fac = poi.faction !== undefined ? Economy.faction(poi.faction) : null;
    UI.show("You walk into " + poi.name + (fac ? (poi.capital ? ", capital of the " : ", a " + Economy.placeWord(poi) + " of the ") + fac.name + " (pop. " + Economy.popText(poi) + ")" : "") +
      (poi.small ? ". " + town.shopNames + "." : ". Shops: the tavern (beds, food), the blacksmith and the general store (it trades goods too).") +
      (poi.capital ? " The castle is in the middle: " + fac.leader + " sits on the throne." : "") +
      " The land here: " + (Biomes.name(town.biome) || "grassland").toLowerCase() + (town.shore ? ", on the shore of " + (town.shore.kind === "lake" ? "a lake" : "the sea") : "") + "." +
      (town.water === "river" ? " A river runs through town: cross it on a bridge (=)." : town.water === "stream" ? " A stream runs through town." : "") +
      (town.harbour ? " There's a harbour with a shipyard." : "") + " X or the map edge leaves. V: your caravan and ships.");
    var at = town.start;
    if (byShip && town.harbour) { at = Companion._spotNear(town, town.harbour.quay[0]) || town.harbour.quay[0]; }
    if (where) { at = where(town) || at; }
    this._switchTo(town, at);
  },

  // Go into the terrain landmark at overworld position `pos` (src/game/Landmarks.js).
  enterLandmark: function (pos, where) {
    var poi = this.poiAt(pos[0], pos[1]);
    poi.fromWilds = !!(this.level && this.level.wilds); // (a cave: climbing out takes you back to the ground there)
    pos = poi.pos; // (from anywhere on the Eye's rings: you come back out at its middle)
    if (!poi.level) {
      poi.level = Landmarks.generate(poi);
      poi.level.worldPos = pos;
      poi.worldPos = pos;
      poi.levels = [poi.level];
      this._newScheduler(poi.level);
    }
    var L = poi.level, def = Landmarks.TYPES[poi.type];
    UI.show(poi.name + ", " + (def.article || "a") + " " + def.name.toLowerCase() + ". " + (Landmarks.INTRO[poi.type] || "") +
      (L.fog ? " It's dark in here. The stairs (<) lead back out." : " Walk off the edge onto the next square, or press X for the world map."));
    this._switchTo(L, (where && !L.fog && where(L)) || L.start);
  },

  leaveTown: function () {
    var pos = this.level.worldPos;
    UI.show(this.level.wilds ? "You look up from the ground at the world map." : "You leave " + this.level.townName + " and head out into the wilds.");
    if (this.level.site) { this.level.site.visited = true; }
    this._switchTo(this.overworld, pos);
  },

  // Go down into the dungeon at overworld position `pos` (default: the one with the ananas).
  enterDungeon: function (pos) {
    pos = pos || this.overworld.entrance;
    var poi = this.poiAt(pos[0], pos[1]);
    if (!poi.levels) { poi.levels = []; poi.worldPos = pos; }
    poi.fromWilds = !!(this.level && this.level.wilds);
    UI.show("You enter " + poi.name + " (level 1 of " + GameMap.DEPTH + "). F attacks, Q dodges. Stairs > lead deeper, < back up." +
      (poi.mapped ? " Your map shows the first " + poi.mapped + " levels." : "") +
      (poi.ananas ? " The ananas is somewhere at the bottom." : ""));
    var level = this._dungeonLevel(poi, 1);
    this._switchTo(level, level.start);
  },

  // A bought map (src/systems/Adventurer.js): the first `levels` levels of a dungeon are made now if
  // they haven't been, and their layout (floors, walls, doors, stairs; not chests) goes into the
  // level's memory, drawn dimmed like anywhere you've been and left.
  revealDungeon: function (poi, levels) {
    if (!poi.levels) { poi.levels = []; poi.worldPos = poi.pos; }
    for (var d = 1; d <= Math.min(levels, GameMap.DEPTH); d++) {
      var level = this._dungeonLevel(poi, d);
      for (var k in level.cells) {
        if (level.memory[k]) { continue; }
        var c = level.cells[k];
        level.memory[k] = { ch: c.ch, fg: c.fg, bg: c.bg, indoor: c.indoor };
      }
    }
    poi.mapped = Math.max(poi.mapped || 0, Math.min(levels, GameMap.DEPTH));
    // The map shows where the dungeon is, too.
    var ow = this.overworld, ek = poi.pos.join(","), ec = ow.cells[ek];
    if (ow.memory && ec && !ow.memory[ek]) { ow.memory[ek] = { ch: ec.ch, fg: ec.fg, bg: ec.bg }; this.lookChanged(ow); }
  },

  // Level `depth` (1 = top) of a dungeon, made the first time it's visited.
  _dungeonLevel: function (poi, depth) {
    if (!poi.levels) { poi.levels = []; poi.worldPos = poi.pos; }
    if (!poi.levels[depth - 1]) {
      var level = GameMap.generate(this.WIDTH, this.HEIGHT, {
        depth: depth, deepest: depth === GameMap.DEPTH, ananas: poi.ananas, dungeon: poi
      });
      if (level.pedro) { this.pedro = level.pedro; }
      this._newScheduler(level);
      poi.levels[depth - 1] = level;
      Quests.onLevel(poi, level); // quest items, thieves and captives waiting for this level
    }
    return poi.levels[depth - 1];
  },

  // Take the stairs on the current dungeon level: dir +1 = down (>), -1 = up (<).
  takeStairs: function (dir) {
    var level = this.level;
    var poi = level.dungeon;
    var depth = level.depth + dir;
    if (level.site) { Sites.takeStairs(level, dir); return; } // a crypt's vaults
    if (depth < 1 || (level.landmark && dir < 0)) { // (a cave or a blue hole has just the one level)
      this._climbOut(poi);
      return;
    }
    var next = this._dungeonLevel(poi, depth);
    UI.show(dir > 0 ? "You go down to level " + depth + ". It feels more dangerous here." : "You climb up to level " + depth + ".");
    this._switchTo(next, dir > 0 ? next.start : next.down);
  },

  // Stairs in a building (src/game/Floors.js): dir +1 = up (<), -1 = down (>). You come out on the
  // same square one floor up or down. Upstairs shares the town's clock and people (they carry on below).
  climb: function (dir) {
    var from = this.level, to = Floors.next(from, dir);
    if (!to) { return; }
    var ground = from.ground || from;
    to.scheduler = ground.scheduler;
    var pos = [this.player.getX(), this.player.getY()];
    if (!to.cells[pos.join(",")]) { return; }
    UI.show(dir > 0 ? (to.floorNo === 1 ? "You climb the stairs." : "You climb up to the next floor.") + " What you can see through the windows and over the walls is drawn as it is; what you saw before is dimmed. > goes back down." :
      to === ground ? "You go back downstairs." : "You go down a floor.");
    this._switchTo(to, pos);
  },

  // Go to a fortress, ruin, crypt or monument (src/game/Sites.js).
  enterSite: function (pos, where) {
    var poi = this.poiAt(pos[0], pos[1]);
    if (!poi.level) {
      poi.level = Sites.generate(poi);
      poi.level.worldPos = poi.pos;
      poi.worldPos = poi.pos;
      this._newScheduler(poi.level);
    }
    Sites.onEnter(poi);
    UI.show(Sites.intro(poi));
    this._switchTo(poi.level, (where && where(poi.level)) || poi.level.start);
  },

  // Older name, kept for the selftest: climbing out of the dungeon from wherever you are.
  leaveDungeon: function () {
    this._climbOut(this.level.dungeon);
  },

  // Out of a dungeon or a cave: back to where you went in (the ground there, or the world map).
  _climbOut: function (poi) {
    UI.show("You climb back out into the daylight.");
    if (poi.fromWilds && Wilds.ow === this.overworld) {
      var q = poi.pos || poi.worldPos;
      Wilds.go(q[0], q[1], function () { return Wilds.hub(q[0], q[1]); }, null);
      UI.show("You climb back out into the daylight.");
      return;
    }
    this._switchTo(this.overworld, poi.worldPos);
  },

  // Called whenever the player's bag changes: carrying the ananas wins the game.
  checkWin: function () {
    if (this.running && this.player.inventory.count("ananas") > 0) {
      this.running = false;
      this.engine.lock();
      this.player.stopListening();
      InventoryUI.closeChest();
      UI.show("Hooray! You got the ananas and won this game. Press Esc for the menu.");
      UI.banner("You found the ananas!", "Pedro will be furious.");
    }
  },

  gameOver: function (text, title, sub) {
    this.running = false;
    this.engine.lock();
    this.player.stopListening();
    InventoryUI.closeChest();
    InventoryUI.closeShop();
    this.render();
    UI.log(text + " Press Esc for the menu.", "hurt");
    UI.banner(title || "Game over", sub || "");
  },

  // A monster died: take it out of the turn order and leave what it carried on the floor
  // (its `loot` bag: gear, gold, and any quest item it had).
  monsterDied: function (monster) {
    var level = monster.level;
    level.scheduler.remove(monster);
    var i = level.beings.indexOf(monster);
    if (i >= 0) { level.beings.splice(i, 1); }
    var key = monster.getX() + "," + monster.getY();
    var loot = monster.loot ? monster.loot.slots.filter(Boolean) : [];
    if (monster.carrying) { UI.log("It was carrying something: the " + Items.get(monster.carrying).name.toLowerCase() + "!", "hit"); }
    if (!loot.length) { return; }
    var pile = level.chests[key];
    if (!pile) {
      pile = new Container(monster.stats.boss ? "Pedro's remains" : "Remains of a " + monster.stats.name.toLowerCase(), 4, 2);
      pile.glyph = "%";
      level.chests[key] = pile;
    }
    loot.forEach(function (s) { pile.add(s.id, s.qty); });
  },

  // Can the player see this being right now?
  canPlayerSee: function (being) {
    if (being.level && being.level !== this.level) { return false; }
    if (!this.level.fog) { return true; }
    if (!this.visible) { return false; }
    return !!this.visible[being.getX() + "," + being.getY()];
  },

  // The nearest hostile the player can see, if any.
  enemyInSight: function () {
    if (!this.level || !this.level.beings) { return null; }
    if (this.level.fog && !this.visible) { this.visible = Sight.forPlayer(this.level, this.player.getX(), this.player.getY()); }
    var p = this.player, best = null, bd = Infinity;
    this.level.beings.forEach(function (b) {
      if (!b.hostile || !b.isAlive() || !this.canPlayerSee(b)) { return; }
      var d = p.distanceTo(b);
      if (d < bd) { bd = d; best = b; }
    }, this);
    return best;
  },

  // Put the player on `level` at `pos`, and run that level's scheduler.
  _switchTo: function (level, pos) {
    if (this.engine) { this.engine.lock(); }
    Vehicles.onSwitch(this.level, level, pos); // the caravan waits outside (or at the stables), and rejoins you
    this.level = level;
    Roofs.reset(level); // work out its rooms afresh (things get built)
    Terrain.reset(level);
    if (level.name === "dungeon") { this.dungeon = level; }
    this.hover = null;
    this.visible = null;
    this.pan = null;
    this.player.stopTravel();
    this.player._x = pos[0];
    this.player._y = pos[1];
    Companion.follow(level, pos); // companions come along (not shown on the world map)
    this.fit();
    this.engine = new ROT.Engine(level.scheduler);
    this.engine.start(); // the player acts first, which draws the screen
  },

  cellAt: function (x, y) {
    return this.level.cells[x + "," + y];
  },

  // Who's standing at (x, y) on `level` (default: the current level), apart from the player.
  beingAt: function (x, y, level) {
    level = level || this.level;
    if (!level || !level.beings) { return null; }
    for (var i = 0; i < level.beings.length; i++) {
      var b = level.beings[i];
      if (b.getX() === x && b.getY() === y && !b.hidden && b.isAlive()) { return b; }
    }
    return null;
  },

  // What the scenery at a cell looks like: ground, with a chest on top if there is one.
  _look: function (key) {
    var cell = this.level.cells[key];
    var look = { ch: cell.ch, fg: cell.fg, bg: cell.bg, indoor: cell.indoor };
    if (this.level.doorsOpen && this.level.doorsOpen[key]) { look.ch = "'"; } // an open door (src/game/Roofs.js)
    var chest = this.level.chests[key];
    if (chest) {
      look.ch = chest.glyph || "*";
      look.fg = chest.isEmpty() ? "#7a6a50" : "#ffd24a";
    }
    return look;
  },

  // ---- Faction borders (B on the world map) ----

  showBorders: false,
  showPeople: false, // the people panel in towns (P)
  _borderCache: {},

  toggleBorders: function (on) {
    this.showBorders = on === undefined ? !this.showBorders : !!on;
    UI.factions();
    if (this.running) { this.render(); }
  },

  // Tint the ground with its faction's colour (or its fief's shade of it, in a kingdom split
  // between lords); the cells along a kingdom's border get a strong edge, along a fief's a softer one.
  _borderLook: function (level, x, y, look) {
    var k0 = x + "," + y, f = level.owner[k0];
    if (f === undefined) { return look; }
    var fiefs = level.fief, me = fiefs ? fiefs[k0] : undefined, edge = 0;
    for (var i = 0; i < 8 && edge < 2; i += 2) {
      var nk = (x + ROT.DIRS[8][i][0]) + "," + (y + ROT.DIRS[8][i][1]), o = level.owner[nk];
      if (o !== undefined && o !== f) { edge = 2; }
      else if (me !== undefined && o === f && fiefs[nk] !== me) { edge = 1; }
    }
    var color = me !== undefined ? level.fiefs[me].color || Economy.faction(f).color : Economy.faction(f).color;
    var key = look.bg + color + edge;
    var bg = this._borderCache[key];
    if (!bg) {
      bg = ROT.Color.toHex(ROT.Color.interpolate(ROT.Color.fromString(look.bg), ROT.Color.fromString(color), edge === 2 ? 0.75 : edge ? 0.58 : 0.35));
      this._borderCache[key] = bg;
    }
    return { ch: look.ch, fg: look.fg, bg: bg, indoor: look.indoor };
  },

  // Outdoors, colours are tinted by the time of day (indoor tiles keep their own light).
  _lit: function (color, light, lightKey) {
    if (!color || !light) { return color; }
    var key = lightKey + color;
    var c = this._lightCache[key];
    if (!c) {
      c = ROT.Color.toHex(ROT.Color.multiply(ROT.Color.fromString(color), light));
      this._lightCache[key] = c;
    }
    return c;
  },

  // ---- Smooth backgrounds ----
  // rot.js draws every cell as a flat square. Natural ground and water are instead painted underneath
  // as one smooth picture: each cell's colour is a pixel of a small image that is stretched over the
  // map with bilinear filtering, so colours fade from square to square. Land and water are separate
  // pictures, each cut to its own cells, so a shore stays sharp. On the world map each cell is 3x3
  // pixels first, so the fade between biomes is a thin band at the edge of a square, not a wash.
  // render() fills _bgJob; the display paints it when it redraws (same frame as the glyphs).
  _rgbCache: {}, _rgbN: 0,
  _rgb: function (color) {
    var c = this._rgbCache[color];
    if (!c) {
      if (++this._rgbN > 50000) { this._rgbCache = {}; this._rgbN = 0; }
      c = this._rgbCache[color] = ROT.Color.fromString(color);
    }
    return c;
  },
  _smoothBackgrounds: function (display) {
    var be = display._backend, self = this, clear = be.clear.bind(be);
    // A cell on smooth ground has a see-through background and often no mark at all (flat ground): skip the
    // empty fill and the empty text, which are most of the cells on the world map.
    var CLEAR = "rgba(0,0,0,0)";
    be._drawNoCache = function (data, clearBefore) {
      var x = data[0], y = data[1], ch = data[2], bg = data[4], cx = this._ctx;
      if (clearBefore && bg !== CLEAR) {
        var b = this._options.border;
        cx.fillStyle = bg;
        cx.fillRect(x * this._spacingX + b, y * this._spacingY + b, this._spacingX - b, this._spacingY - b);
      }
      if (!ch || ch === " ") { return; }
      cx.fillStyle = data[3];
      cx.fillText(ch, (x + 0.5) * this._spacingX, Math.ceil((y + 0.5) * this._spacingY));
    };
    be.clear = function () {
      clear();
      if (self._farOn && self._farCanvas) {
        // Colours-only far zoom: one pixel a cell, stretched over the canvas (_renderFar).
        var cx = be._ctx; cx.imageSmoothingEnabled = false;
        cx.drawImage(self._farCanvas, 0, 0, cx.canvas.width, cx.canvas.height);
        return;
      }
      if (self._bgJob) { self._paintBackgrounds(be._ctx, self._bgJob); }
    };
  },
  _paintBackgrounds: function (ctx, job) {
    var W = job.w, H = job.h, N = W * H, grp = job.grp, rgb = job.rgb, K = job.k;
    var cw = ctx.canvas.width, chh = ctx.canvas.height;
    var sc = this._bgCanvases || (this._bgCanvases = { low: document.createElement("canvas"), mask: document.createElement("canvas"), off: document.createElement("canvas"), comp: document.createElement("canvas") });
    // Same picture as last time (the mouse moved, a being stepped): reuse it.
    var last = this._bgLast, comp = sc.comp;
    if (last && last.w === W && last.h === H && last.k === K && last.hole === job.hole && comp.width === cw && comp.height === chh && this._sameBytes(last.grp, grp) && this._sameBytes(last.rgb, rgb)) {
      ctx.drawImage(comp, 0, 0);
      return;
    }
    this._bgLast = job;
    if (comp.width !== cw || comp.height !== chh) { comp.width = cw; comp.height = chh; }
    var cctx = comp.getContext("2d");
    cctx.clearRect(0, 0, cw, chh);
    var solid = false, col = new Uint8Array(N * 3), has = new Uint8Array(N), q = new Int32Array(N);
    for (var g = 1; g <= 2; g++) {
      // This group's cells keep their colours; every other cell takes the colour of the nearest one
      // (so the edges of the picture don't fade towards black or the other group).
      var qh = 0, qt = 0;
      has.fill(0);
      for (var i = 0; i < N; i++) {
        if (grp[i] === g) { has[i] = 1; q[qt++] = i; col[i * 3] = rgb[i * 3]; col[i * 3 + 1] = rgb[i * 3 + 1]; col[i * 3 + 2] = rgb[i * 3 + 2]; }
      }
      if (!qt) { continue; }
      while (qh < qt) {
        var j = q[qh++], x = j % W, y = (j - x) / W;
        for (var d = 0; d < 4; d++) {
          var nx = x + (d === 0 ? 1 : d === 1 ? -1 : 0), ny = y + (d === 2 ? 1 : d === 3 ? -1 : 0);
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) { continue; }
          var n = ny * W + nx;
          if (has[n]) { continue; }
          has[n] = 1; col[n * 3] = col[j * 3]; col[n * 3 + 1] = col[j * 3 + 1]; col[n * 3 + 2] = col[j * 3 + 2];
          q[qt++] = n;
        }
      }
      // The picture (K x K pixels a cell) and the mask (one pixel a cell, drawn without smoothing).
      var low = sc.low, mask = sc.mask;
      if (low.width !== W * K || low.height !== H * K) { low.width = W * K; low.height = H * K; }
      if (mask.width !== W || mask.height !== H) { mask.width = W; mask.height = H; }
      var lctx = low.getContext("2d"), img = lctx.createImageData(W * K, H * K), px = img.data, LW = W * K;
      for (var cy = 0; cy < H; cy++) {
        for (var cx = 0; cx < W; cx++) {
          var ci = (cy * W + cx) * 3;
          for (var ky = 0; ky < K; ky++) {
            var o = ((cy * K + ky) * LW + cx * K) * 4;
            for (var kx = 0; kx < K; kx++, o += 4) { px[o] = col[ci]; px[o + 1] = col[ci + 1]; px[o + 2] = col[ci + 2]; px[o + 3] = 255; }
          }
        }
      }
      lctx.putImageData(img, 0, 0);
      var mctx = mask.getContext("2d"), mimg = mctx.createImageData(W, H), mp = mimg.data;
      for (var m = 0; m < N; m++) { if (grp[m] === g) { mp[m * 4 + 3] = 255; } }
      mctx.putImageData(mimg, 0, 0);
      var off = sc.off;
      if (off.width !== cw || off.height !== chh) { off.width = cw; off.height = chh; }
      var octx = off.getContext("2d");
      octx.globalCompositeOperation = "copy";
      octx.imageSmoothingEnabled = true;
      octx.imageSmoothingQuality = "low"; // plain bilinear: no ringing at sharp edges
      if (g === 1 && !job.hole) {
        // Land with nothing unexplored in view: no cut needed (water is laid over it cut to shape, and buildings,
        // roads and the like bring their own background), so it goes straight on: 3 full-size copies fewer.
        cctx.imageSmoothingEnabled = true; cctx.imageSmoothingQuality = "low";
        cctx.drawImage(low, 0, 0, cw, chh);
        solid = true;
        continue;
      }
      if (g === 2 && !job.hole && solid) {
        // Water over solid land: punch the water cells out of the land, then lay the water underneath.
        // Two full-size copies instead of three.
        cctx.globalCompositeOperation = "destination-out"; cctx.imageSmoothingEnabled = false;
        cctx.drawImage(mask, 0, 0, cw, chh);
        cctx.globalCompositeOperation = "destination-over"; cctx.imageSmoothingEnabled = true; cctx.imageSmoothingQuality = "low";
        cctx.drawImage(low, 0, 0, cw, chh);
        cctx.globalCompositeOperation = "source-over";
        continue;
      }
      octx.drawImage(low, 0, 0, cw, chh);
      octx.globalCompositeOperation = "destination-in";
      octx.imageSmoothingEnabled = false;
      octx.drawImage(mask, 0, 0, cw, chh);
      octx.globalCompositeOperation = "source-over";
      cctx.drawImage(off, 0, 0);
    }
    ctx.drawImage(comp, 0, 0);
  },
  _sameBytes: function (a, b) {
    if (a.length !== b.length) { return false; }
    for (var i = 0; i < a.length; i++) { if (a[i] !== b[i]) { return false; } }
    return true;
  },

  // Redraw the screen: the part of the level the camera shows. In a dungeon, only what the
  // player can see is drawn as it is now; the rest is drawn from memory (dimmed), or not at all.
  // Colours-only zoom (_tiny): a ring round the player, so you can find yourself on a map of tiny cells.
  _mark: function (cam) {
    var box = document.getElementById("game"), el = document.getElementById("player-mark");
    if (!box) { return; }
    if (!this._tiny) { if (el) { el.hidden = true; } return; }
    if (!el) { el = document.createElement("div"); el.id = "player-mark"; box.appendChild(el); }
    var cv = this.display.getContainer(), r = cv.getBoundingClientRect();
    var cw = r.width / this.view[0], chh = r.height / this.view[1];
    var px = r.left + (this.player.getX() - cam[0] + 0.5) * cw, py = r.top + (this.player.getY() - cam[1] + 0.5) * chh;
    el.hidden = false;
    el.style.left = Math.round(px) + "px"; el.style.top = Math.round(py) + "px";
  },

  // ---- Far zoom: colours only ----
  // When the cells are too small for a letter, the map is one picture with a pixel per cell. Each cell's
  // colour (its roof, or its ground with what's on it, shaded by the terrain, tinted by borders) is kept
  // (Game._farCache) and only worked out again when it can have changed: the whole map when you enter or
  // leave a room (roofs) or toggle borders, otherwise just what's around you (a door, a chest) and, on
  // fogged maps, what you can see now. Daylight, dimming for remembered cells and lamplight are then
  // simple multiplications per pixel. Returns { draw, done }: draw() puts a being, a ship or the hover
  // on the picture (as a dot of its colour); done() hands the picture to the display.
  _farBase: function (level, cam, VW, VH, light, glow, roofs, open, relief, borders, snow, snowM) {
    var self = this, W = level.width, H = level.height, fog = !!level.fog, vis = this.visible;
    var sig = (roofs ? Object.keys(open).sort().join(".") : "") + "|" + (borders ? 1 : 0) + "|" + (fog ? 1 : 0);
    // Kept beside the level, not on it, so saves don't carry it.
    var cache = this._farCache || (this._farCache = new WeakMap()), F = cache.get(level);
    var colour = function (x, y, i) {
      var k = x + "," + y, look = null, cell = level.cells[k];
      if (fog) {
        look = level.memory[k];
        if (!look) { F.known[i] = 0; return; }
        if (borders) { look = self._borderLook(level, x, y, look); }
      } else {
        if (!cell) { F.known[i] = 0; return; }
        var roof = roofs && Roofs.cover(level, k, open);
        if (roof) {
          var c0 = self._rgb(Terrain.tint(roof.bg, relief ? relief[i] : 1));
          F.rgb[i * 3] = c0[0]; F.rgb[i * 3 + 1] = c0[1]; F.rgb[i * 3 + 2] = c0[2]; F.known[i] = 1; F.indoor[i] = 0;
          return;
        }
        look = self._look(k);
        if (borders) { look = self._borderLook(level, x, y, look); }
      }
      var c = self._rgb(relief && relief[i] !== 1 ? Terrain.tint(look.bg, relief[i]) : look.bg);
      F.rgb[i * 3] = c[0]; F.rgb[i * 3 + 1] = c[1]; F.rgb[i * 3 + 2] = c[2]; F.known[i] = 1; F.indoor[i] = look.indoor ? 1 : 0;
    };
    if (!F || F.W !== W || F.H !== H || F.sig !== sig || F.relief !== relief || F.dirty) {
      F = { W: W, H: H, sig: sig, relief: relief, rgb: new Uint8Array(W * H * 3), known: new Uint8Array(W * H), indoor: new Uint8Array(W * H) };
      cache.set(level, F);
      for (var y0 = 0; y0 < H; y0++) { for (var x0 = 0; x0 < W; x0++) { colour(x0, y0, y0 * W + x0); } }
    } else {
      // Things change near you (doors, chests, a field cut): refresh the squares round you.
      var px = this.player.getX(), py = this.player.getY(), R = 14;
      for (var ry = Math.max(0, py - R); ry <= Math.min(H - 1, py + R); ry++) {
        for (var rx = Math.max(0, px - R); rx <= Math.min(W - 1, px + R); rx++) { colour(rx, ry, ry * W + rx); }
      }
    }
    // On fogged maps: what you see now is in memory, so its colour can be new.
    var seen = null;
    if (fog && vis) {
      seen = new Uint8Array(W * H);
      for (var vk in vis) {
        var c2 = vk.indexOf(","), vx = +vk.slice(0, c2), vy = +vk.slice(c2 + 1);
        if (vx < 0 || vy < 0 || vx >= W || vy >= H) { continue; }
        seen[vy * W + vx] = 1; colour(vx, vy, vy * W + vx);
      }
    }
    // The picture.
    var cv = this._farCanvas || (this._farCanvas = document.createElement("canvas"));
    if (cv.width !== VW || cv.height !== VH) { cv.width = VW; cv.height = VH; }
    var cctx = cv.getContext("2d"), img = cctx.createImageData(VW, VH), px4 = img.data;
    var L0 = light ? light[0] / 255 : 1, L1 = light ? light[1] / 255 : 1, L2 = light ? light[2] / 255 : 1;
    var rgb = F.rgb, known = F.known, indoor = F.indoor;
    for (var sy = 0; sy < VH; sy++) {
      var y = sy + cam[1];
      if (y < 0 || y >= H) { continue; }
      for (var sx = 0; sx < VW; sx++) {
        var x = sx + cam[0];
        if (x < 0 || x >= W) { continue; }
        var i = y * W + x, o = (sy * VW + sx) * 4;
        px4[o + 3] = 255;
        if (!known[i]) { continue; } // black
        var r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2];
        if (seen && !seen[i]) { r = r * 0.25 + 7.5; g = g * 0.25 + 9; b = b * 0.25 + 16.5; } // remembered: faded (Sight.dim)
        if (snow && !indoor[i] && snowM[i]) { var sa = snow * snowM[i] / 255; r += (226 - r) * sa; g += (232 - g) * sa; b += (242 - b) * sa; } // lying snow
        if (light && !indoor[i]) { r *= L0; g *= L1; b *= L2; }
        px4[o] = r; px4[o + 1] = g; px4[o + 2] = b;
      }
    }
    var put = function (x, y, c, lit) {
      var sx = x - cam[0], sy = y - cam[1];
      if (sx < 0 || sy < 0 || sx >= VW || sy >= VH || !c) { return; }
      var o = (sy * VW + sx) * 4;
      px4[o] = lit ? c[0] * lit[0] / 255 : c[0]; px4[o + 1] = lit ? c[1] * lit[1] / 255 : c[1]; px4[o + 2] = lit ? c[2] * lit[2] / 255 : c[2]; px4[o + 3] = 255;
    };
    // Lamplight from windows after dark.
    if (glow && light) {
      for (var gk in glow) {
        var c3 = gk.indexOf(","), gx = +gk.slice(0, c3), gy = +gk.slice(c3 + 1), gi = gy * W + gx;
        if (gx < cam[0] || gy < cam[1] || gx >= cam[0] + VW || gy >= cam[1] + VH || !known[gi] || indoor[gi] || (seen && !seen[gi])) { continue; }
        put(gx, gy, [rgb[gi * 3], rgb[gi * 3 + 1], rgb[gi * 3 + 2]], Floors.glowLight(light, Math.round(glow[gk] * 10) / 10));
      }
    }
    return {
      // A being (mark: a dot of its own colour) or the background someone gives (a ship, the hover).
      draw: function (x, y, ch, fg, bg, indoor, group, mark) {
        var col = mark || (ch && ch !== " " && !group) ? fg : bg; // things show as their glyph's colour
        if (!col || col.indexOf("rgba") === 0) { return; }
        put(x, y, self._rgb(col), light && !indoor ? light : null);
      },
      done: function () { cctx.putImageData(img, 0, 0); }
    };
  },

  _litN: 0,
  // Something changed what a level's squares look like away from you (a map bought, a road found): its kept looks go.
  lookChanged: function (level) { var N = this._nearCache && level && this._nearCache.get(level); if (N) { N.dirty = true; } },
  // The cells you can see now, as one flag per cell (y * W + x).
  _visArray: function (level, visible) {
    var W = level.width, H = level.height, a = new Uint8Array(W * H);
    for (var k in visible) {
      var c = k.indexOf(","), x = +k.slice(0, c), y = +k.slice(c + 1);
      if (x >= 0 && y >= 0 && x < W && y < H) { a[y * W + x] = 1; }
    }
    return a;
  },
  // Each square's look kept per level (not saved: kept beside it, like _farCache). Thrown away whole when
  // what you see in rooms, the borders or the shading change; round you (doors, chests, a field cut) and
  // wherever you can see now, worked out again every time.
  _nearLooks: function (level, roofSig, borders, relief) {
    var cache = this._nearCache || (this._nearCache = new WeakMap()), N = cache.get(level), W = level.width, H = level.height;
    var sig = roofSig + "|" + (borders ? 1 : 0) + "|" + (level.fog ? 1 : 0);
    if (!N || N.W !== W || N.H !== H || N.sig !== sig || N.relief !== relief || N.dirty) {
      N = { W: W, H: H, sig: sig, relief: relief, ok: new Uint8Array(W * H), dok: new Uint8Array(W * H), look: new Array(W * H), dim: new Array(W * H) };
      cache.set(level, N);
    }
    var p = this.player, px = p.getX(), py = p.getY(), R = 14;
    for (var y = Math.max(0, py - R); y <= Math.min(H - 1, py + R); y++) {
      for (var x = Math.max(0, px - R); x <= Math.min(W - 1, px + R); x++) { N.ok[y * W + x] = 0; N.dok[y * W + x] = 0; }
    }
    if (level.fog && this._sightAt && this._sightAt[0] === level && N.seen !== this._sightAt[3]) {
      // A new look round: what you see now may have changed (and is in memory afresh).
      N.seen = this._sightAt[3];
      var v = this._sightAt[4];
      for (var i = 0; i < v.length; i++) { if (v[i]) { N.ok[i] = 0; N.dok[i] = 0; } }
    }
    return N;
  },

  render: function () {
    var level = this.level;
    var p = this.player;
    this.display.clear();
    var z = this.view;
    var cam = this.camera();
    var light = level.outdoor ? Clock.light() : null;
    var lightKey = light ? light.join(",") + "|" : "";
    if (Object.keys(this._lightCache).length > 20000) { this._lightCache = {}; }

    if (typeof Dev !== "undefined") { Dev.tick(); }
    for (var ck in level.chests) { if (level.chests[ck].questPile && level.chests[ck].isEmpty()) { delete level.chests[ck]; } } // picked-up quest items
    var below = level.ground || null; // upstairs: the settlement below, seen out of the windows
    // While you pan the map (middle-drag) you haven't moved: what you can see is the same as last time.
    var sameSight = this.pan && this._sightAt && this._sightAt[0] === level && this._sightAt[1] === p.getX() && this._sightAt[2] === p.getY() && this._sightAt[3];
    if (level.fog && sameSight) {
      this.visible = this._sightAt[3];
    } else if (level.fog) {
      this.visible = Sight.forPlayer(level, p.getX(), p.getY());
      this._sightAt = [level, p.getX(), p.getY(), this.visible, this._visArray(level, this.visible)];
      for (var key in this.visible) {
        if (level.cells[key]) { level.memory[key] = this._look(key); }
        else if (below) { var seen = Floors.belowLook(level, key); if (seen) { level.seen[key] = seen; } }
      }
    } else {
      this.visible = null;
    }
    var borders = this.showBorders && level === this.overworld && level.owner;
    var self = this;
    // Lamplight from windows after dark (src/game/Floors.js).
    var glow = light && light[0] + light[1] + light[2] < 640 ? Floors.lamps(below || level) : null;
    // Roofs over buildings: all but the room you're in (src/game/Roofs.js).
    var roofs = Roofs.applies(level), open = roofs ? Roofs.openRooms(level, p.getX(), p.getY()) : null;
    // Light from the upper left: slopes and shadows of tall things (src/game/Terrain.js).
    var relief = Terrain.applies(level) ? Terrain.shade(level) : null, LW = level.width;
    // Snow lying on the ground (settlement maps only): ground and roofs whiten, water doesn't (src/game/Weather.js).
    var snow = WeatherFX.snowAt(level), snowM = snow ? WeatherFX.snowMask(level) : null;
    this._roofOpen = open;
    // Backgrounds of natural ground and water are drawn smooth, blended from square to square
    // (_paintBackgrounds); here we note each one's colour and kind. grp: 0 crisp, 1 land, 2 water.
    var VW = z[0], VH = z[1];
    var grp = new Uint8Array(VW * VH), rgb = new Uint8Array(VW * VH * 3), raw = new Array(VW * VH);
    var CLEAR = "rgba(0,0,0,0)", hole = false; // hole: some cell in view is drawn as nothing (unexplored)
    // Far zoom (cells too small for a letter, not upstairs): the whole view is one small picture, a pixel
    // a cell, built from numbers instead of drawing 100,000+ cells one by one (_renderFar).
    var far = this._tiny && !below ? this._farBase(level, cam, VW, VH, light, glow, roofs, open, relief, borders, snow, snowM) : null;
    this._farOn = !!far;
    // Daylight colours for this light, looked up without building a key each time.
    var LMS = this._litMaps || (this._litMaps = {}), LM = light ? LMS[lightKey] : null;
    if (light && !LM) { if (++this._litN > 40) { this._litMaps = LMS = {}; this._litN = 0; } LM = LMS[lightKey] = {}; }
    var draw = far ? far.draw : function (x, y, ch, fg, bg, indoor, group, mark) {
      var sx = x - cam[0], sy = y - cam[1];
      if (sx < 0 || sy < 0 || sx >= z[0] || sy >= z[1]) { return; }
      if (snow && !indoor && bg) { var sw = snowM[y * LW + x]; if (sw) { bg = WeatherFX.snowTint(bg, snow, sw); if (group) { fg = WeatherFX.snowTint(fg, snow * 0.6, sw); } } }
      var bg0 = bg;
      if (light && !indoor) {
        var gs = glow && glow[x + "," + y];
        if (gs) {
          var gl = Floors.glowLight(light, Math.round(gs * 10) / 10), gk = gl.join(",") + "|";
          fg = self._lit(fg, gl, gk); bg = self._lit(bg, gl, gk);
        } else { fg = LM[fg] || (LM[fg] = self._lit(fg, light, lightKey)); bg = LM[bg] || (LM[bg] = self._lit(bg, light, lightKey)); }
      }
      var i = sy * VW + sx;
      if (group && bg) {
        var c = self._rgb(bg);
        grp[i] = group; raw[i] = bg0; rgb[i * 3] = c[0]; rgb[i * 3 + 1] = c[1]; rgb[i * 3 + 2] = c[2];
        bg = CLEAR;
      } else if (grp[i]) {
        // Something on top of smooth ground (a being, a ship): keep the ground under it unless it brings its own background.
        if (!bg0 || bg0 === raw[i]) { bg = CLEAR; } else { grp[i] = 0; }
      }
      if (self._tiny) {
        // Colours only. Something standing here (mark) shows as a dot of its own colour.
        if (mark) { bg = fg; grp[i] = 0; }
        ch = "";
      }
      self.display.draw(sx, sy, ch, fg, bg);
    };

    // How a square looks (before daylight): [ch, fg, bg, indoor, group], or null for nothing (unexplored).
    // lit: on a fogged map, whether you can see it now (else it's drawn dimmed, from memory).
    var cellLook = function (x, y, k, lit) {
      var look, cell = level.cells[k];
      if (level.fog) {
        if (!level.memory[k]) { return null; }
        look = lit ? level.memory[k] : Sight.dim(level.memory[k]);
        if (borders) { look = self._borderLook(level, x, y, look); }
      } else {
        if (!cell) { return null; }
        var roof = roofs && Roofs.cover(level, k, open);
        if (roof) { var rf = relief ? relief[y * LW + x] : 1; return [roof.ch, Terrain.tint(roof.fg, (1 + rf) / 2), Terrain.tint(roof.bg, rf), false, 0]; }
        look = self._look(k);
        if (borders) { look = self._borderLook(level, x, y, look); }
      }
      var fg = look.fg, bg = look.bg;
      if (relief) { var sf = relief[y * LW + x]; if (sf !== 1) { fg = Terrain.tint(fg, (1 + sf) / 2); bg = Terrain.tint(bg, sf); } }
      var bl0 = cell ? Tiles.blend(cell.type) : 0;
      return [bl0 && self.FLAT[look.ch] ? "" : look.ch, fg, bg, look.indoor, bl0]; // flat ground: just its colour
    };
    // The world map and ground level keep every square's look (Game._nearLooks), so a redraw, above all a pan,
    // only reads them back; they're worked out again where things can change (round you, what you see now).
    var NC = !far && !below && (level === this.overworld || level.wilds) ? this._nearLooks(level, roofs ? Object.keys(open).sort().join(".") : "", borders, relief) : null;
    if (NC) {
      var vis = level.fog ? this._sightAt[4] : null, W0 = level.width;
      for (var cy = 0; cy < z[1]; cy++) {
        var yy = cy + cam[1];
        for (var cx = 0; cx < z[0]; cx++) {
          var xx = cx + cam[0], ci = yy * W0 + xx, L0;
          if (vis && !vis[ci]) {
            if (!NC.dok[ci]) { NC.dim[ci] = cellLook(xx, yy, xx + "," + yy, false); NC.dok[ci] = 1; }
            L0 = NC.dim[ci];
          } else {
            if (!NC.ok[ci]) { NC.look[ci] = cellLook(xx, yy, xx + "," + yy, true); NC.ok[ci] = 1; }
            L0 = NC.look[ci];
          }
          if (!L0) { hole = true; continue; }
          draw(xx, yy, L0[0], L0[1], L0[2], L0[3], L0[4]);
        }
      }
    }
    for (var sy = 0; sy < (far || NC ? 0 : z[1]); sy++) {
      for (var sx = 0; sx < z[0]; sx++) {
        var x = sx + cam[0], y = sy + cam[1];
        var k = x + "," + y;
        var look, cell = level.cells[k];
        if (level.fog) {
          if (!level.memory[k]) {
            hole = true;
            if (below && !cell) {
              var bl = this.visible[k] ? Floors.belowLook(level, k) : level.seen[k] ? Sight.dim(level.seen[k]) : null;
              if (bl) { draw(x, y, bl.ch, bl.fg, bl.bg, bl.indoor); }
            }
            continue;
          }
          look = this.visible[k] ? level.memory[k] : Sight.dim(level.memory[k]);
          if (borders) { look = this._borderLook(level, x, y, look); }
        } else {
          if (!cell) { hole = true; continue; }
          var roof = roofs && Roofs.cover(level, k, open);
          if (roof) { var rf = relief ? relief[y * LW + x] : 1; draw(x, y, roof.ch, Terrain.tint(roof.fg, (1 + rf) / 2), Terrain.tint(roof.bg, rf), false); continue; }
          look = this._look(k);
          if (borders) { look = this._borderLook(level, x, y, look); }
        }
        if (relief) { var sf = relief[y * LW + x]; if (sf !== 1) { look = { ch: look.ch, fg: Terrain.tint(look.fg, (1 + sf) / 2), bg: Terrain.tint(look.bg, sf), indoor: look.indoor }; } }
        var bl0 = cell ? Tiles.blend(cell.type) : 0;
        draw(x, y, bl0 && this.FLAT[look.ch] ? "" : look.ch, look.fg, look.bg, look.indoor, bl0); // flat ground: just its colour
      }
    }
    this._bgJob = far ? null : { w: VW, h: VH, grp: grp, rgb: rgb, k: level === this.overworld ? 3 : 2, hole: hole };

    // The tell for a heavy attack: the cell it will land on glows red (if you can see the attacker).
    var dangers = {};
    (level.beings || []).forEach(function (b) {
      if (b.windup && b.isAlive() && this.canPlayerSee(b)) {
        var dk = b.windup.x + "," + b.windup.y;
        dangers[dk] = true;
        var dl = this._look(dk);
        draw(b.windup.x, b.windup.y, dl.ch, "#ffffff", "#b01010", true);
      }
    }, this);

    // The cell under the mouse.
    if (this.hover) {
      var hkey = this.hover.join(",");
      var hl = level.fog ? level.memory[hkey] : (level.cells[hkey] && ((roofs && Roofs.cover(level, hkey, open)) || this._look(hkey)));
      if (hl) {
        var hbg = ROT.Color.toHex(ROT.Color.add(ROT.Color.fromString(hl.bg), [45, 45, 60]));
        draw(this.hover[0], this.hover[1], hl.ch, hl.fg, hbg, hl.indoor);
      }
    }

    // Your parked caravans and anchored ships (and in town, at the stables and the berths).
    Vehicles.draw(level, draw);
    Estate.draw(level, draw); // your merchant caravans out on the roads

    // Upstairs: the people down below, where you can see them (not under a roof).
    if (below && this.visible) {
      below.beings.forEach(function (b) {
        var bk = b.getX() + "," + b.getY();
        if (b.hidden || !b.isAlive() || !this.visible[bk] || level.cells[bk] || Floors.roofed(level, bk)) { return; }
        var bc = below.cells[bk];
        draw(b.getX(), b.getY(), b.getChar(), b.getColor(), bc ? bc.bg : null, false);
      }, this);
    }

    // Beings on top: the player always, everyone else when in sight.
    var beings = [p].concat(level.beings || []);
    beings.forEach(function (b) {
      if (b !== p && (b.hidden || !b.isAlive() || !this.canPlayerSee(b))) { return; }
      var bkey = b.getX() + "," + b.getY();
      if (b !== p && roofs && Roofs.cover(level, bkey, open)) { return; } // inside another room, under its roof
      var cell = level.cells[bkey];
      if (dangers[bkey]) { draw(b.getX(), b.getY(), b.getChar(), b.getColor(), "#b01010", true, 0, true); return; }
      draw(b.getX(), b.getY(), b.getChar(), b.getColor(), cell ? cell.bg : null, cell && cell.indoor, 0, true);
    }, this);
    if (far) { far.done(); }
    this._mark(cam);
    WeatherFX.afterRender(level, cam); // clouds on the far zooms; rain, snow, dust and lightning up close
    UI.hud();
    if (typeof MapUI !== "undefined") { MapUI.afterRender(); } // names over places
  }
};
