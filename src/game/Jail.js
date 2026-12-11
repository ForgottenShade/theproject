// Underground: the jail cells under a town's watch house, the prison under a capital's castle, and the
// fence's den under a capital's back streets.
//   - A jail is a corridor with cells either side (barred doors, locked: the jailer has the keys, or
//     pick the lock, DC 15), a bunk in each cell, and the warden's room at the far end with the jailer
//     and the evidence chest (your things while you're inside; locked, DC 14). The stairs up are at the
//     other end. A capital's prison under the castle is bigger, with more cells.
//   - The fence's den: down a trapdoor in a shop or workshop in a capital. The fence buys anything,
//     stolen or not, at a third of its price, and sells lockpicks and the odd bit of kit.
// Each is its own small level, made the first time it's needed (town.jail, town.den).
var Fence = function (x, y, opts) {
  Villager.call(this, x, y, { name: opts.name, role: "fence", work: null, home: null, level: opts.level, faction: opts.faction });
  this._color = "#c890ff";
};
Fence.prototype = Object.create(Villager.prototype);
Fence.prototype.constructor = Fence;
Fence.prototype.act = function () { if (this.cs) { Crime.act(this); } };
Fence.prototype.placeForTime = function () {};
Fence.prototype.interact = function () {
  var L = this.level;
  if (!L.shop) { L.shop = Shops.create("fence", "The fence's goods", this); }
  L.shop.keeper = this;
  UI.show(this.name + ": “No names, no questions. I'll take anything, hot or not, at a third of what it's worth.”");
  InventoryUI.openShop(L.shop);
};

var Jail = {
  get: function (town) {
    if (!town || !town.watch || !town.watch.jail) { return null; }
    if (!town.jail) {
      town.jail = this._build(town);
      Game._newScheduler(town.jail);
    }
    return town.jail;
  },

  _build: function (town) {
    Castle.register(); Homes.register();
    var big = !!(town.poi && town.poi.capital);
    var W = big ? 58 : 40, H = 15, cells = {}, self = this;
    var set = function (x, y, t) { cells[x + "," + y] = Tiles.make(t, x, y); };
    for (var x = 0; x < W; x++) { for (var y = 0; y < H; y++) { set(x, y, "wall"); } }
    var CY = 7, WR = W - 12; // corridor row; the warden's room starts at WR
    for (var cx = 1; cx < WR; cx++) { set(cx, CY, "stone"); }
    set(1, CY, "jailup");
    var key = (town.keyTag || town.townName || "town") + "#jail";
    var J = {
      name: "jail", townName: (town.townName || "Town") + (big ? " castle prison" : " jail"), width: W, height: H, cells: cells, chests: {},
      fog: true, memory: {}, outdoor: false, minutesPerTurn: 1, beings: [], jailOf: town, worldPos: town.worldPos, locks: {},
      jailKey: key, cellRects: [], start: [2, CY]
    };
    // Cells: 3 x 3 rooms above and below the corridor, a barred door onto it and a bunk.
    for (var x0 = 4; x0 + 3 < WR - 1; x0 += 4) {
      [-1, 1].forEach(function (side) {
        var y0 = side < 0 ? CY - 4 : CY + 2, dy = side < 0 ? CY - 1 : CY + 1;
        for (var ix = x0; ix < x0 + 3; ix++) { for (var iy = y0; iy < y0 + 3; iy++) { set(ix, iy, "stone"); } }
        set(x0 + 1, dy, "cdoor");
        J.locks[(x0 + 1) + "," + dy] = { key: key, dc: 15, jail: true };
        set(x0, side < 0 ? y0 : y0 + 2, "pbunk");
        J.cellRects.push({ rect: [x0, y0, x0 + 2, y0 + 2], door: [x0 + 1, dy], spot: [x0 + 2, side < 0 ? y0 + 1 : y0 + 1] });
      });
    }
    // The warden's room.
    for (var wx = WR; wx < W - 1; wx++) { for (var wy = 2; wy < H - 2; wy++) { set(wx, wy, "stone"); } }
    set(WR - 1, CY, "door");
    set(W - 4, 3, "desk"); set(W - 5, 3, "desk");
    set(W - 2, 2, "rack");
    var evAt = (W - 2) + "," + (H - 3);
    var ev = new Container("Evidence chest", 6, 4);
    ev.lock = { key: key, dc: 14 };
    J.chests[evAt] = ev;
    J.evidenceAt = evAt;
    // Your cell is the first; prisoners' cells are the rest (empty for now).
    var mine = J.cellRects[0];
    J.cell = mine.spot; J.cellRect = mine.rect; J.cellDoor = mine.door;
    // The jailer, at the desk.
    var fac = Economy.faction(town.poi.faction);
    var jailer = new Guard(W - 6, CY, { name: "Jailer " + ROT.RNG.getItem(Social.SURNAMES), rank: "jailer", level: J, faction: fac, post: [W - 6, CY], station: "jail" });
    J.beings.push(jailer);
    J.watch = { guards: [jailer], post: [W - 6, CY], postName: "jailer", jail: null };
    J.crime = { known: false, unsolved: [], reported: {}, resisted: false };
    J.freeCellsAll = Object.keys(cells).filter(function (k) { return cells[k].passable; });
    return J;
  },

  // Shut and lock your cell door.
  lockUp: function (J) {
    var k = J.cellDoor.join(",");
    if (J.locks[k]) { J.locks[k].open = false; }
  },

  // Down the stairs in the watch house (or the castle keep).
  go: function (town) {
    var J = this.get(town);
    if (!J) { return; }
    Game.player.stopListening();
    UI.show("You go down to " + (town.poi && town.poi.capital ? "the castle prison" : "the cells under the watch house") + ". The stairs (<) lead back up.");
    Game._switchTo(J, J.start);
  },
  // Up the stairs: out of the jail (or the den), back into town.
  up: function (L) {
    var town = L.jailOf || L.denOf;
    if (L.jailOf && Crime.prison && Crime.prison.jail === L) { Crime.escaped(); }
    var at = L.jailOf ? town.watch.jail : town.den.at;
    Game.player.stopListening();
    UI.show("You climb back up into " + (town.townName || "town") + ".");
    Game._switchTo(town, Companion._spotNear(town, at) || at);
  },

  // ---- The fence's den (capitals) ----
  // A trapdoor in one of the city's shops or workshops (Watch.setup calls this).
  placeDen: function (level) {
    if (!level.poi || !level.poi.capital) { return; }
    var cands = level.buildings.filter(function (b) {
      return (b.kind === "shop" || b.kind === "workshop") && b.inside && b.inside.length >= 9 && !b.keeper;
    });
    if (!cands.length) { return; }
    // Out of the way: the one furthest from the square.
    var c = level.watch ? level.watch.centre : [level.width / 2, level.height / 2];
    cands.sort(function (a, b) { return Watch._d(b, c) - Watch._d(a, c); });
    var b = cands[Math.floor(ROT.RNG.getUniform() * Math.min(4, cands.length))];
    var at = Watch._stairsIn(level, b);
    if (!at) { return; }
    level.cells[at.join(",")] = Tiles.make("trapdoor", at[0], at[1]);
    level.den = { at: at, building: level.buildings.indexOf(b), name: b.name };
  },
  den: function (town) {
    if (!town.den) { return null; }
    if (!town.den.level) {
      var W = 30, H = 12, cells = {};
      var set = function (x, y, t) { cells[x + "," + y] = Tiles.make(t, x, y); };
      for (var x = 0; x < W; x++) { for (var y = 0; y < H; y++) { set(x, y, x === 0 || y === 0 || x === W - 1 || y === H - 1 ? "wall" : "stone"); } }
      set(2, 2, "jailup");
      for (var cx = 18; cx < 26; cx++) { set(cx, 5, "counter"); }
      set(4, 9, "crate"); set(5, 9, "crate"); set(7, 9, "barrel"); set(26, 2, "barrel"); set(27, 2, "crate");
      var L = { name: "den", townName: "The Undercroft (" + (town.townName || "town") + ")", width: W, height: H, cells: cells, chests: {}, fog: true, memory: {},
        outdoor: false, minutesPerTurn: 1, beings: [], denOf: town, worldPos: town.worldPos, start: [3, 3] };
      var fence = new Fence(22, 4, { name: ROT.RNG.getItem(["Quiet", "One-Eyed", "Lucky", "Old"]) + " " + ROT.RNG.getItem(Social.MALE.concat(Social.FEMALE)), level: L,
        faction: Economy.faction(town.poi.faction) });
      L.beings.push(fence);
      L.freeCellsAll = Object.keys(cells).filter(function (k) { return cells[k].passable; });
      town.den.level = L;
      Game._newScheduler(L);
    }
    return town.den.level;
  },
  goDen: function (town) {
    var L = this.den(town);
    if (!L) { return; }
    Game.player.stopListening();
    UI.show("You climb down through the trapdoor into the Undercroft. Someone behind the counter is watching you. The ladder (<) leads back up.");
    Game._switchTo(L, L.start);
  }
};
