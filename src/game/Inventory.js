// A grid of slots holding stacks: { id, qty }. Used for the player's 4x4 bag and for chests.
var Container = function (name, cols, rows) {
  this.name = name;
  this.cols = cols;
  this.rows = rows;
  this.slots = new Array(cols * rows).fill(null);
};

Container.prototype.isEmpty = function () {
  return this.slots.every(function (s) { return !s; });
};

Container.prototype.count = function (id) {
  return this.slots.reduce(function (n, s) { return n + (s && s.id === id ? s.qty : 0); }, 0);
};

// Stacks can carry tags (src/systems/Crime.js, src/game/Homes.js): stolen (taken from someone), and
// for keys the lock they open (key) and what it says on the tag (label). Stacks only merge when their
// tags match.
Container.TAGS = ["stolen", "key", "label"];
Container.same = function (a, b) { return !!a.stolen === !!(b && b.stolen) && (a.key || null) === ((b && b.key) || null); };
Container.tag = function (s, tags) {
  if (!tags) { return s; }
  Container.TAGS.forEach(function (t) { if (tags[t]) { s[t] = tags[t]; } });
  return s;
};

// Add qty of an item: top up existing stacks first, then use empty slots.
// Returns how many didn't fit. tags: { stolen, key, label } (optional).
Container.prototype.add = function (id, qty, tags) {
  var max = Items.get(id).maxStack;
  for (var i = 0; i < this.slots.length && qty > 0; i++) {
    var s = this.slots[i];
    if (s && s.id === id && s.qty < max && Container.same(s, tags)) {
      var move = Math.min(qty, max - s.qty);
      s.qty += move;
      qty -= move;
    }
  }
  for (var j = 0; j < this.slots.length && qty > 0; j++) {
    if (!this.slots[j]) {
      var put = Math.min(qty, max);
      this.slots[j] = Container.tag({ id: id, qty: put }, tags);
      qty -= put;
    }
  }
  return qty;
};

// Move the stack in src slot si onto dst slot di (drag and drop):
//   empty target      -> the stack moves there
//   same stackable    -> merge as much as fits, the rest stays behind
//   anything else     -> the two stacks swap places
Container.transfer = function (src, si, dst, di) {
  var a = src.slots[si];
  if (!a || (src === dst && si === di)) { return; }
  if (src !== dst && Container.onTake) { Container.onTake(src, dst, a); }
  var b = dst.slots[di];
  if (!b) {
    dst.slots[di] = a;
    src.slots[si] = null;
  } else if (b.id === a.id && Items.get(a.id).maxStack > 1 && Container.same(a, b)) {
    var move = Math.min(a.qty, Items.get(a.id).maxStack - b.qty);
    b.qty += move;
    a.qty -= move;
    if (a.qty <= 0) { src.slots[si] = null; }
  } else {
    dst.slots[di] = a;
    src.slots[si] = b;
  }
};

// Shift-click: send a whole stack to wherever it fits in the other container.
Container.quickMove = function (src, si, dst) {
  var a = src.slots[si];
  if (!a) { return; }
  if (src !== dst && Container.onTake) { Container.onTake(src, dst, a); }
  var left = dst.add(a.id, a.qty, a);
  if (left > 0) { a.qty = left; } else { src.slots[si] = null; }
  return left;
};

// Take qty of an item out (last stacks first). Returns how many were actually removed.
Container.prototype.remove = function (id, qty) {
  var removed = 0;
  for (var i = this.slots.length - 1; i >= 0 && removed < qty; i--) {
    var s = this.slots[i];
    if (s && s.id === id) {
      var take = Math.min(s.qty, qty - removed);
      s.qty -= take;
      removed += take;
      if (s.qty <= 0) { this.slots[i] = null; }
    }
  }
  return removed;
};
