// Right-click on the map: what you can do with what's there.
//   - Next to you (or under you): doors (open, shut, unlock with a key, pick the lock), chests and
//     stashes (open, unlock, pick), furniture you can search, people (talk, attack), bodies (search).
//   - Anywhere: "Look" (the info box, as before) and "Walk here".
// With nothing to do there, a right-click just shows the info box.
// Also here: timed actions (Player.startTask): picking a lock and searching take several turns, during
// which the world moves on; any key stops them, and so does being seen.
var Interact = {
  el: null,

  isOpen: function () { return !!this.el && !this.el.hidden; },
  close: function () { if (this.el) { this.el.hidden = true; } },

  _make: function () {
    if (this.el) { return; }
    var el = this.el = document.createElement("div");
    el.id = "actmenu"; el.className = "window"; el.hidden = true;
    document.body.appendChild(el);
    var self = this;
    window.addEventListener("mousedown", function (e) { if (self.isOpen() && !el.contains(e.target)) { self.close(); } }, true);
    window.addEventListener("keydown", function (e) {
      if (!self.isOpen()) { return; }
      e.preventDefault(); e.stopImmediatePropagation();
      var n = parseInt(e.key, 10);
      if (n >= 1 && n <= 9) { var b = el.querySelectorAll("button")[n - 1]; if (b && !b.disabled) { b.click(); } return; }
      self.close();
    }, true);
  },

  // Right-click at map square pos (screen point cx, cy).
  open: function (pos, cx, cy) {
    this._make();
    var acts = this.actions(Game.level, pos[0], pos[1]);
    // Nothing to do there but walk (the world map, open ground): right-click stays the info box.
    if (!acts.some(function (a) { return !a.walk; })) { MapUI.showInfo(pos, cx, cy); return; }
    acts.push({ label: "Look", act: function () { MapUI.showInfo(pos, cx, cy); } });
    var el = this.el, self = this;
    el.innerHTML = "";
    var h = document.createElement("header");
    h.textContent = this.title(Game.level, pos[0], pos[1]);
    el.appendChild(h);
    acts.forEach(function (a, i) {
      var b = document.createElement("button");
      b.className = "choice";
      b.textContent = (i + 1) + ". " + a.label + (a.note ? "  (" + a.note + ")" : "");
      b.disabled = !!a.disabled;
      b.addEventListener("click", function () { self.close(); a.act(); });
      el.appendChild(b);
    });
    el.hidden = false;
    var w = el.offsetWidth || 240, hh = el.offsetHeight || 120;
    el.style.left = Math.max(4, Math.min(window.innerWidth - w - 4, cx + 10)) + "px";
    el.style.top = Math.max(4, Math.min(window.innerHeight - hh - 4, cy - 6)) + "px";
  },

  title: function (L, x, y) {
    var k = x + "," + y, b = Game.beingAt(x, y, L), cell = L.cells[k];
    if (b) { return b.name || (b.stats && b.stats.name) || "Someone"; }
    if (L.chests && L.chests[k]) { return L.chests[k].name; }
    if (L.stash && L.stash[k]) { return L.stash[k].name; }
    return cell ? MapUI.tileName(cell) : "Here";
  },

  // The things you can do with square (x, y).
  actions: function (L, x, y) {
    var p = Game.player, k = x + "," + y, cell = L.cells[k], out = [], self = this;
    if (!cell || !p || !p.isMyTurn()) { return out; }
    if (L.fog && !L.memory[k]) { return out; }
    var near = Math.max(Math.abs(p.getX() - x), Math.abs(p.getY() - y)) <= 1;
    var inv = p.inventory, picks = inv.count("lockpick");
    var lockActs = function (lock, what, open) {
      if (Homes.hasKey(inv, lock)) {
        out.push({ label: "Unlock the " + what + " with the key", act: function () { Homes.unlock(lock); UI.show("You unlock the " + what + "."); if (open) { open(); } Game.render(); } });
      }
      out.push({ label: "Pick the lock", note: picks ? "DC " + lock.dc + ", " + picks + " lockpick" + (picks > 1 ? "s" : "") : "you need a lockpick", disabled: !picks,
        act: function () { self.pick(L, lock, what, open); } });
    };
    var being = Game.beingAt(x, y, L);
    if (being && near && being !== p && !being.companion) {
      if (!being.hostile) { out.push({ label: "Talk", act: function () { being.interact(p); } }); }
      if (being instanceof Villager) {
        out.push({ label: "Attack " + (being.name || "them").split(" ")[0], note: being.hostile ? "" : "a crime", act: function () { p.attackTarget(being); } });
      }
    }
    // Doors.
    var lock = Homes.lockAt(L, k), isDoor = Roofs.DOORS[cell.type] || cell.type === "cdoor";
    if (isDoor && near) {
      if (lock) {
        lockActs(lock, "door", null);
      } else if (Roofs.applies(L) && Roofs.isDoor(L, k)) {
        var opened = Roofs.isOpen(L, k);
        out.push({ label: opened ? "Shut the door" : "Open the door", disabled: opened && !!Game.beingAt(x, y, L) || (opened && p.getX() === x && p.getY() === y),
          act: function () { Roofs.setDoor(L, k, !opened); UI.show(opened ? "You shut the door." : "You open the door."); p._endTurn(); } });
      }
    }
    // Chests, stashes and bodies.
    var box = (L.chests && L.chests[k]) || (L.stash && L.stash[k]);
    if (box && near) {
      var what = box.glyph === "%" ? "body" : box.lock ? "chest" : "chest";
      var openBox = function () { InventoryUI.openChest(box); };
      if (box.lock && !box.lock.open) { lockActs(box.lock, what === "body" ? "chest" : what, openBox); }
      else { out.push({ label: box.glyph === "%" ? "Search the body" : "Open " + (box.name.indexOf("In the") === 0 ? "it" : "the " + box.name.toLowerCase()), note: box.isEmpty() ? "empty" : box.owner && box.owner !== "body" ? "not yours" : "", act: openBox }); }
    }
    // Furniture to search.
    if (Homes.searchable(cell) && near && L.homeAt) {
      var recent = Homes.searchedRecently(L, k);
      out.push({ label: "Search the " + Homes.SEARCH[cell.type], note: recent ? "searched lately" : Homes.SEARCH_MINUTES + " minutes, noisy", disabled: recent,
        act: function () { self.search(L, k); } });
    }
    // The cell bunk, the jail stairs, the trapdoor.
    if (cell.type === "pbunk" && near && Crime.prison && Crime.prison.jail === L) { out.push({ label: "Lie on the bunk", act: function () { Crime.bunk(); } }); }
    if (!near && !(being && being.hostile)) {
      out.push({ label: "Walk here", walk: true, act: function () { p.travelTo(x, y); } });
    }
    return out;
  },

  // Picking a lock: PICK_MINUTES turns a try. Snapping a pick makes a little noise.
  pick: function (L, lock, what, open) {
    var p = Game.player;
    if (!p.inventory.count("lockpick")) { UI.show("You need a lockpick."); return; }
    var hi = L.homeAt ? L.homeAt[p.getX() + "," + p.getY()] : undefined;
    p.startTask({
      turns: Homes.PICK_MINUTES, label: "You work at the lock of the " + what,
      done: function () {
        var r = Homes.pickRoll(lock);
        if (r.ok) {
          Homes.unlock(lock);
          UI.show("Click. The " + what + " is open (d20 " + r.roll + " = " + r.total + " vs DC " + lock.dc + ").");
          if (!lock.jail) { Crime.commit("lockpick"); }
          if (open) { open(); }
        } else if (r.snap) {
          p.inventory.remove("lockpick", 1);
          InventoryUI.refresh();
          UI.show("Snap! The lockpick breaks (d20 " + r.roll + " = " + r.total + " vs DC " + lock.dc + ").");
          Crime.noise(L, p.getX(), p.getY(), 3, "a snap");
        } else {
          UI.show("The pins slip back. No luck this time (d20 " + r.roll + " = " + r.total + " vs DC " + lock.dc + "). Try again?");
        }
      }
    });
  },

  // Searching furniture: noisy, slow, sometimes worth it.
  search: function (L, k) {
    var p = Game.player, what = Homes.SEARCH[L.cells[k].type];
    var q = k.split(",").map(Number);
    Crime.noise(L, q[0], q[1], Homes.SEARCH_NOISE, "rummaging");
    p.startTask({
      turns: Homes.SEARCH_MINUTES, label: "You search the " + what,
      done: function () {
        Crime.noise(L, q[0], q[1], Homes.SEARCH_NOISE, "rummaging");
        var c = Homes.search(L, k);
        if (!c) { UI.show("You search the " + what + ". Nothing worth taking."); return; }
        if (c.lock && !c.lock.open) { UI.show("Behind everything in the " + what + ": a strongbox. It's locked (right-click the " + what + " to try it)."); return; }
        UI.show(c.name.indexOf("Strongbox") === 0 ? "Hidden at the back of the " + what + ": a strongbox!" : "You find something in the " + what + ".");
        InventoryUI.openChest(c);
      }
    });
  }
};

// ---- Timed actions ----
// t: { turns, label, done() }. One turn passes per step; done() runs on the last.
Player.prototype.startTask = function (t) {
  if (!this._myTurn) { return; }
  this.stopTravel();
  t.i = 0;
  this.task = t;
  UI.show(t.label + "...");
  this._taskStep();
};
Player.prototype.stopTask = function (why) {
  if (!this.task) { return; }
  this.task = null;
  if (this._taskTimer) { clearTimeout(this._taskTimer); this._taskTimer = null; }
  if (why) { UI.log(why, "warn"); }
};
Player.prototype._continueTask = function () {
  var self = this;
  if (Game.enemyInSight()) { this.stopTask("You stop: someone's coming at you."); return; }
  this._taskTimer = setTimeout(function () { self._taskTimer = null; self._taskStep(); }, 50);
};
Player.prototype._taskStep = function () {
  var t = this.task;
  if (!t || !this._myTurn || !Game.running || UI.isBlocking()) { return; }
  t.i++;
  if (t.i >= t.turns) {
    this.task = null;
    t.done();
    if (this._myTurn && Game.running) { this._endTurn(); }
    return;
  }
  this._endTurn();
};
