// Every kind of ground in the game. Each map cell stores { type, ch, fg, bg, passable },
// built from these definitions with a little random colour variation for texture.
var Tiles = {
  // Overworld
  water:    { ch: "~", fg: "#5aa0e8", bg: "#12305a", passable: true,  vary: 18 },
  plain:    { ch: ".", fg: "#8fd07a", bg: "#1d3a1a", passable: true,  vary: 10, alt: '"' },
  hill:     { ch: "n", fg: "#c8ac6a", bg: "#3a3418", passable: true,  vary: 12 },
  mountain: { ch: "^", fg: "#e8e8e8", bg: "#56524e", passable: false, vary: 14 },
  entrance: { ch: ">", fg: "#ffffff", bg: "#7a2a10", passable: true,  vary: 0 },
  // Rivers and streams run from the hills to the sea (Overworld._rivers). You can wade across: a step
  // into a river takes 45 minutes, into a stream 25. Where a road crosses a river there's a bridge.
  wriver:   { ch: "\u2248", fg: "#c0e8ff", bg: "#2a72c0", passable: true,  vary: 10, minutes: 45 },
  wstream:  { ch: "~", fg: "#c8f0ff", bg: "#2f8296", passable: true,  vary: 10, minutes: 25 },
  wbridge:  { ch: "=", fg: "#f0d0a0", bg: "#6a5030", passable: true,  vary: 6 },

  // Dungeon
  wood:     { ch: ".", fg: "#c08850", bg: "#3b2614", passable: true,  vary: 6, alt: "_" },
  stone:    { ch: ".", fg: "#9a9a9a", bg: "#2a2a2c", passable: true,  vary: 8, alt: "," },
  corridor: { ch: ".", fg: "#777777", bg: "#1c1c1e", passable: true,  vary: 6 },
  door:     { ch: "+", fg: "#e0a050", bg: "#4a2c10", passable: true,  vary: 0 },
  wall:     { ch: "#", fg: "#9c8670", bg: "#3a3028", passable: false, vary: 16 },
  stairsUp:   { ch: "<", fg: "#ffffff", bg: "#3a4a6a", passable: true,  vary: 0 },
  stairsDown: { ch: ">", fg: "#ffffff", bg: "#6a3a1a", passable: true,  vary: 0 },

  // Overworld: a town you can enter
  town:     { ch: "\u2302", fg: "#ffe0a0", bg: "#6a4a20", passable: true, vary: 0 },
  // A capital (a town with a castle) and the roads between towns
  capital:  { ch: "\u03a9", fg: "#fff4c0", bg: "#7a5a28", passable: true, vary: 0 },
  wroad:    { ch: "\u00b7", fg: "#e0c090", bg: "#5a4628", passable: true, vary: 8, alt: ":" },

  // Towns (indoor tiles keep their own light at night)
  grass:    { ch: ".", fg: "#7cc46a", bg: "#1f3d1a", passable: true,  vary: 10, alt: '"', open: true },
  tree:     { ch: "\u2663", fg: "#3f9a3a", bg: "#16301a", passable: true,  vary: 16, open: true },
  // Town ground for each kind of land (Town.LANDS). All open ground: buildings, fields, rivers and
  // shores can go on it.
  sand:     { ch: ".", fg: "#f0d890", bg: "#8a7032", passable: true, vary: 10, alt: ",", open: true },
  dune:     { ch: "~", fg: "#ffe6a8", bg: "#a88438", passable: true, vary: 10, open: true },
  cactus:   { ch: "\u03a8", fg: "#60b050", bg: "#8a7032", passable: true, vary: 12, open: true },
  boulder:  { ch: "o", fg: "#c8a880", bg: "#7a5a30", passable: true, vary: 12, open: true },
  drygrass: { ch: '"', fg: "#d8c060", bg: "#5a5020", passable: true, vary: 10, alt: ".", open: true },
  acacia:   { ch: "\u2663", fg: "#a0a040", bg: "#5a5020", passable: true, vary: 12, open: true },
  jgrass:   { ch: '"', fg: "#50c060", bg: "#123a16", passable: true, vary: 12, alt: ".", open: true },
  jtree:    { ch: "\u2660", fg: "#30c048", bg: "#0c2e10", passable: true, vary: 16, alt: "\u2663", open: true },
  snow:     { ch: ".", fg: "#e8f0f8", bg: "#7a8a98", passable: true, vary: 8, alt: "'", open: true },
  pine:     { ch: "\u2660", fg: "#3a8a5a", bg: "#5a6a72", passable: true, vary: 12, open: true },
  shrub:    { ch: "*", fg: "#a8b090", bg: "#4a5048", passable: true, vary: 12, open: true },
  ice:      { ch: "\u2591", fg: "#f0f8ff", bg: "#a0c0d8", passable: true, vary: 8, open: true },
  mud:      { ch: ".", fg: "#8a7a50", bg: "#2a2818", passable: true, vary: 10, alt: ",", open: true },
  mangrove: { ch: "\u2663", fg: "#5a9a40", bg: "#1a2a18", passable: true, vary: 14, open: true },
  reeds:    { ch: '"', fg: "#a8c870", bg: "#1e3a30", passable: true, vary: 12, alt: "|", open: true },
  marsh:    { ch: "~", fg: "#80c0b0", bg: "#1a4048", passable: true, vary: 12, open: true },
  palm:     { ch: "\u2663", fg: "#60d060", bg: "#8a7a40", passable: true, vary: 12, open: true },
  steppegr: { ch: '"', fg: "#c8c488", bg: "#4a4a2a", passable: true, vary: 10, alt: ".", open: true },
  // The shore of a lake or the sea at the edge of a town's map: too deep to wade.
  deepwater: { ch: "~", fg: "#7ab8f0", bg: "#163e70", passable: false, vary: 14 },
  road:     { ch: ".", fg: "#c8a878", bg: "#4a3a26", passable: true,  vary: 8, alt: ":" },
  field:    { ch: "\u2248", fg: "#d8c050", bg: "#3d3416", passable: true,  vary: 10 },
  bwall:    { ch: "#", fg: "#d0b890", bg: "#5a4630", passable: false, vary: 10 },
  floor:    { ch: ".", fg: "#c09060", bg: "#3b2a18", passable: true,  vary: 6, indoor: true },
  bdoor:    { ch: "+", fg: "#ffd080", bg: "#5a3410", passable: true,  vary: 0, indoor: true },
  bed:      { ch: "\u0398", fg: "#e0e0ff", bg: "#3a3060", passable: true,  vary: 0, indoor: true },
  counter:  { ch: "=", fg: "#e0b070", bg: "#4a2c10", passable: false, vary: 0, indoor: true },
  anvil:    { ch: "\u03c0", fg: "#c0c0d0", bg: "#3b2a18", passable: false, vary: 0, indoor: true },
  hearth:   { ch: "&", fg: "#ff8030", bg: "#4a1a08", passable: false, vary: 0, indoor: true },
  // Capitals: the castle
  cwall:    { ch: "#", fg: "#c8c8d0", bg: "#55555e", passable: false, vary: 8 },
  cobble:   { ch: ".", fg: "#b0b0b8", bg: "#3a3a40", passable: true,  vary: 6, alt: "," },
  throne:   { ch: "\u03a8", fg: "#ffd24a", bg: "#4a1a4a", passable: false, vary: 0, indoor: true },
  // Town businesses for the trade goods
  rock:     { ch: "*", fg: "#b8b0a0", bg: "#4a4540", passable: false, vary: 10 },
  furnace:  { ch: "&", fg: "#ffb040", bg: "#4a2010", passable: false, vary: 0, indoor: true },
  loom:     { ch: "\u00a7", fg: "#e070e0", bg: "#3b2a18", passable: false, vary: 0, indoor: true },
  granary:  { ch: "o", fg: "#e8d070", bg: "#3b2a18", passable: false, vary: 0, indoor: true },
  // A town on a river or a stream (Town._river): rivers are too deep to cross except on a bridge;
  // streams are shallow enough to wade.
  triver:   { ch: "\u2248", fg: "#a8d8ff", bg: "#2262a8", passable: false, vary: 12 },
  tstream:  { ch: "~", fg: "#c8f0ff", bg: "#2f8296", passable: true,  vary: 10 },
  bridge:   { ch: "=", fg: "#e8c890", bg: "#5a4228", passable: true,  vary: 6 },

  // Stables, shipyards and the tavern's hiring board (src/systems/Vehicles.js). Tiles with `use`
  // open a service when you walk into them.
  stall:     { ch: "\u2016", fg: "#b08048", bg: "#3b2a18", passable: false, vary: 0, indoor: true },
  hay:       { ch: "%", fg: "#e8d070", bg: "#3b2a18", passable: true, vary: 8, indoor: true },
  stabledesk: { ch: "=", fg: "#ffb060", bg: "#5a3410", passable: false, vary: 0, indoor: true, use: "stables" },
  yarddesk:  { ch: "=", fg: "#90d0ff", bg: "#2a3a5a", passable: false, vary: 0, indoor: true, use: "shipyard" },
  noticeboard: { ch: "\u2261", fg: "#fff0b0", bg: "#6a4418", passable: false, vary: 0, indoor: true, use: "notices" },
  quay:      { ch: "#", fg: "#a8a090", bg: "#4a4238", passable: true, vary: 6, alt: "." },
  pier:      { ch: "=", fg: "#e0b878", bg: "#5a3e22", passable: true, vary: 6 },
  slipway:   { ch: "\u2550", fg: "#d8b070", bg: "#4a3a26", passable: true, vary: 4 },
  timber:    { ch: "\u2261", fg: "#c89058", bg: "#3a2a1a", passable: false, vary: 6 },

  // Make one cell of a given type. Colours are nudged randomly so large areas look textured.
  make: function (type, x, y) {
    var t = this[type];
    var cell = { type: type, ch: t.ch, fg: t.fg, bg: t.bg, passable: t.passable, indoor: !!t.indoor };
    if (t.minutes) { cell.minutes = t.minutes; }
    if (t.open) { cell.open = true; }
    if (t.vary) {
      // 48 shades of each kind, made once and reused (much quicker on big maps).
      var shades = t._shades;
      if (!shades || shades.fg !== t.fg || shades.bg !== t.bg) {
        shades = t._shades = [];
        shades.fg = t.fg; shades.bg = t.bg;
        for (var s = 0; s < 48; s++) {
          shades.push([ROT.Color.toHex(ROT.Color.randomize(ROT.Color.fromString(t.fg), t.vary)),
            ROT.Color.toHex(ROT.Color.randomize(ROT.Color.fromString(t.bg), Math.round(t.vary / 2)))]);
        }
      }
      var sh = shades[Math.floor(ROT.RNG.getUniform() * 48)];
      cell.fg = sh[0];
      cell.bg = sh[1];
    }
    if (t.alt && ROT.RNG.getUniform() < 0.15) { cell.ch = t.alt; }
    // Wood floors: darken every other row so they read as planks.
    if (type === "wood" && y % 2) {
      cell.bg = ROT.Color.toHex(ROT.Color.multiply(ROT.Color.fromString(cell.bg), [200, 200, 200]));
    }
    // Walls: a brick pattern, mortar lines on alternating columns per row.
    if (type === "wall" && (x + (y % 2) * 2) % 4 === 0) {
      cell.bg = ROT.Color.toHex(ROT.Color.multiply(ROT.Color.fromString(cell.bg), [170, 170, 170]));
    }
    return cell;
  }
};
