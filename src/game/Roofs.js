// Roofs: from outside, a building shows its roof, not what's inside. Step in and the roof over the
// room you're standing in lifts off (and the walls round it); the building's other rooms stay roofed
// until you go into them. Standing in a doorway shows the rooms on both sides.
// Doors: on a roof a door shows as + (shut) or ' (open), so you can see where the ways in are.
// Walk through a door and it stays open; C shuts (or opens) a door next to you. An open door joins
// what's on its two sides: the roof stays off every room you can reach through open doors from where
// you stand, and from outside you can see into a room whose door to the street is open. With every
// door in a house open, you see the whole house.
// Works on any outdoor level drawn without fog (towns, capitals, sites, open landmarks, ground level).
//
// Rooms are worked out from the cells the first time a level is drawn (and again when you come back
// to it, or when something is built there, Roofs.reset): indoor cells joined side by side make a room;
// doors split rooms; walls next to a room belong to it (an inner wall to both rooms).
var Roofs = {
  // Indoor-flagged tiles that are not under a roof (lava and fires keep their own light, that's all).
  OPEN_AIR: { lava: 1, fire: 1, embers: 1, shroom: 1, vent: 1, campfire: 1 },
  DOORS: { bdoor: 1, udoor: 1, door: 1 },
  // Roof looks: [glyph, fg, bg]; each building gets one (from where it is).
  LOOKS: [
    ["▒", "#b4684c", "#5c3024"], // terracotta tiles
    ["▒", "#8e9aac", "#3a4352"], // slate
    ["▒", "#d4b45c", "#685226"], // thatch
    ["▒", "#a87c52", "#4a3420"]  // wooden shingles
  ],

  reset: function (level) { if (level) { level._roofs = null; if (Game._farCache) { Game._farCache.delete(level); } } }, // and the far-zoom picture

  _isRoom: function (c) {
    if (!c) { return false; }
    var t = Tiles[c.type];
    return !!t && (t.indoor || t.roof) && !this.OPEN_AIR[c.type];
  },
  _isWall: function (c) {
    if (!c || c.passable || c.open) { return false; }
    var t = Tiles[c.type];
    return !!t && !t.indoor && Tiles.blend(c.type) !== 2;
  },

  // The room map of a level: { room: { key: id }, walls: { key: [ids] }, doors: { key: [ids] }, look: { key: look } }.
  of: function (level) {
    if (level._roofs) { return level._roofs; }
    var cells = level.cells, W = level.width, H = level.height, self = this;
    var room = {}, doors = {}, walls = {}, outside = {}, n = 0;
    var D4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (var key in cells) {
      var c = cells[key];
      if (room[key] !== undefined || !this._isRoom(c) || this.DOORS[c.type]) { continue; }
      var id = n++, stack = [key];
      room[key] = id;
      while (stack.length) {
        var k = stack.pop(), p = k.split(","), x = +p[0], y = +p[1];
        for (var d = 0; d < 4; d++) {
          var nk = (x + D4[d][0]) + "," + (y + D4[d][1]), nc = cells[nk];
          if (room[nk] === undefined && this._isRoom(nc) && !this.DOORS[nc.type]) { room[nk] = id; stack.push(nk); }
        }
      }
    }
    if (!n) { level._roofs = { room: room, walls: walls, doors: doors, outside: outside, look: {}, none: true }; return level._roofs; }
    // Doors and walls: the rooms they touch.
    var touch = function (k, x, y, diag) {
      var ids = [];
      for (var dx = -1; dx <= 1; dx++) {
        for (var dy = -1; dy <= 1; dy++) {
          if ((!dx && !dy) || (!diag && dx && dy)) { continue; }
          var r = room[(x + dx) + "," + (y + dy)];
          if (r !== undefined && ids.indexOf(r) < 0) { ids.push(r); }
        }
      }
      return ids;
    };
    for (var k2 in cells) {
      var c2 = cells[k2];
      if (room[k2] !== undefined) { continue; }
      var q = k2.split(","), x2 = +q[0], y2 = +q[1];
      if (this._isRoom(c2) && this.DOORS[c2.type]) {
        var di = touch(k2, x2, y2, false);
        if (di.length) { doors[k2] = di; }
        for (var od = 0; od < 4; od++) {
          var ok = (x2 + D4[od][0]) + "," + (y2 + D4[od][1]), oc = cells[ok];
          if (oc && room[ok] === undefined && !this.DOORS[oc.type] && (oc.passable || oc.open) && !this._isRoom(oc)) { outside[k2] = true; }
        }
      } else if (this._isWall(c2)) {
        var wi = touch(k2, x2, y2, true);
        if (wi.length) { walls[k2] = wi; }
      }
    }
    // Buildings: rooms that share a wall or a door; each building gets one roof look.
    var parent = [];
    for (var i = 0; i < n; i++) { parent[i] = i; }
    var find = function (a) { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
    var join = function (ids) { for (var j = 1; j < ids.length; j++) { parent[find(ids[j])] = find(ids[0]); } };
    for (var wk in walls) { join(walls[wk]); }
    for (var dk in doors) { join(doors[dk]); }
    var lookOf = {};
    var pick = function (id, k) {
      var b = find(id);
      if (lookOf[b] === undefined) {
        var p2 = k.split(","), h = Math.imul(+p2[0] | 0, 73856093) ^ Math.imul(+p2[1] | 0, 19349663) ^ (level.width * 31);
        lookOf[b] = self._style(level, ((h >>> 0) % 1000) / 1000);
      }
      return lookOf[b];
    };
    var look = {};
    var put = function (k, ids) {
      var st = pick(ids[0], k), y3 = +k.split(",")[1];
      look[k] = { ch: st[0], fg: st[1], bg: y3 % 2 ? st[3] : st[2], roof: true };
    };
    for (var rk in room) { put(rk, [room[rk]]); }
    for (var wk2 in walls) { put(wk2, walls[wk2]); }
    for (var dk2 in doors) { put(dk2, doors[dk2]); }
    level._roofs = { room: room, walls: walls, doors: doors, outside: outside, look: look };
    return level._roofs;
  },

  // A roof style for a building: mostly what the land has to hand (thatch in hot and dry places, slate
  // in the cold, tiles and shingles elsewhere), with some mixing. [glyph, fg, bg, bg of the odd rows].
  _style: function (level, r) {
    var poi = level.poi || level.site || (level.worldPos && Game.overworld && Game.overworld.pois[level.worldPos.join(",")]) || {};
    var b = poi.biome || "";
    var hot = /desert|savannah|jungle|swamp|island|floodplain|shill|jhill|dhill|terraced/.test(b), cold = /taiga|tundra|glacier|thill|uhill|snow/.test(b);
    var i = cold ? (r < 0.6 ? 1 : r < 0.85 ? 3 : 0) : hot ? (r < 0.55 ? 2 : r < 0.85 ? 0 : 3) : (r < 0.45 ? 0 : r < 0.7 ? 3 : r < 0.85 ? 1 : 2);
    var L = this.LOOKS[i];
    var odd = ROT.Color.toHex(ROT.Color.multiply(ROT.Color.fromString(L[2]), [215, 215, 215]));
    return [L[0], L[1], L[2], odd];
  },

  // ---- Doors ----
  OPEN_FG: "#ffd080",
  isDoor: function (level, key) { return !!this.of(level).doors[key]; },
  isOpen: function (level, key) { return !!(level.doorsOpen && level.doorsOpen[key]); },
  setDoor: function (level, key, open) {
    level.doorsOpen = level.doorsOpen || {};
    if (open) { level.doorsOpen[key] = true; } else { delete level.doorsOpen[key]; }
  },
  // C: shut an open door next to you, or open a shut one. Returns a message, or null if there's no door.
  toggleNear: function (level, x, y) {
    if (!this.applies(level)) { return null; }
    var R = this.of(level), shut = null, opn = null;
    for (var i = 0; i < 8; i++) {
      var d = ROT.DIRS[8][i], k = (x + d[0]) + "," + (y + d[1]);
      if (!R.doors[k]) { continue; }
      if (this.isOpen(level, k)) { if (!shut && !Game.beingAt(x + d[0], y + d[1])) { shut = k; } } else if (!opn) { opn = k; }
    }
    if (shut) { this.setDoor(level, shut, false); return "You shut the door."; }
    if (opn) { this.setDoor(level, opn, true); return "You open the door."; }
    return R.doors[x + "," + y] ? "Step off the doorway to shut the door." : null;
  },

  // The rooms open to view with the player at (x, y): { id: true }. Your own room (or both sides of
  // the doorway you're in), and everything joined to it through open doors; outside counts as a place
  // too ("out"), so an open front door shows the room behind it from the street.
  openRooms: function (level, x, y) {
    var R = this.of(level), k = x + "," + y, out = {};
    var here = R.room[k] !== undefined ? [R.room[k]] : (R.doors[k] || []).slice();
    if (R.room[k] === undefined && (!R.doors[k] || R.outside[k])) { here.push("out"); }
    var self = this, open = [];
    for (var dk in R.doors) { if (this.isOpen(level, dk)) { open.push(R.outside[dk] ? R.doors[dk].concat(["out"]) : R.doors[dk]); } }
    var stack = here.slice();
    here.forEach(function (id) { out[id] = true; });
    while (stack.length) {
      var id = stack.pop();
      open.forEach(function (ids) {
        if (ids.indexOf(id) < 0) { return; }
        ids.forEach(function (o) { if (!out[o]) { out[o] = true; stack.push(o); } });
      });
    }
    delete out.out;
    return out;
  },

  // The roof over `key`, or null if it's not roofed (or its room is open).
  cover: function (level, key, open) {
    var R = this.of(level);
    if (R.none) { return null; }
    var r = R.room[key];
    if (r !== undefined) { return open[r] ? null : R.look[key]; }
    var ids = R.walls[key] || R.doors[key];
    if (!ids) { return null; }
    for (var i = 0; i < ids.length; i++) { if (open[ids[i]]) { return null; } }
    if (R.doors[key]) { return { ch: this.isOpen(level, key) ? "'" : "+", fg: this.OPEN_FG, bg: R.look[key].bg, roof: true }; }
    return R.look[key];
  },

  // Does this level have roofs at all? (Dungeons, caves and upper floors don't.)
  applies: function (level) {
    return !!level && !level.fog && !level.ground && level !== Game.overworld;
  }
};
