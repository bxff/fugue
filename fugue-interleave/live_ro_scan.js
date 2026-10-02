// Flat-list counterpart of the live-boundary V2 candidate, not unmodified
// YjsMod. The bounded scan is informed by josephg/reference-crdts, crdts.ts,
// c539474087701c778c52b2974019f07c5bce8e23 (integrateYjsMod).
// Wire inserts contain actual live LO/RO only: no parent, side, or tree.
// No N7 normalization or special replacement operation is implemented.

const key = id => id === null ? null : JSON.stringify([id.sender, id.counter]);
const same = (a, b) => key(a) === key(b);
const precedesID = (a, b) => a.sender < b.sender ||
  (a.sender === b.sender && a.counter > b.counter);

export class LiveROScan {
  constructor(replicaID) {
    this.replicaID = replicaID;
    this.counter = 0;
    this.items = []; // Includes tombstones; this is the only stored order.
    this.byID = new Map();
    this.scanLeftCache = new Map(); // Derived from origins, never transmitted.
  }

  get visibleItems() { return this.items.filter(item => !item.deleted); }
  get values() { return this.visibleItems.map(item => item.value); }
  item(id) {
    const found = this.byID.get(key(id));
    if (found === undefined) throw new Error(`Missing causal origin ${key(id)}`);
    return found;
  }
  check(index, count = 0) {
    if (!Number.isSafeInteger(index) || !Number.isSafeInteger(count) || index < 0 ||
        count < 0 || index + count > this.visibleItems.length) throw new RangeError("Invalid visible range");
  }
  makeInsert(index, value) {
    this.check(index);
    const visible = this.visibleItems;
    return { type: "insert", id: { sender: this.replicaID, counter: this.counter++ }, value,
      leftOrigin: visible[index - 1]?.id ?? null, rightOrigin: visible[index]?.id ?? null };
  }
  makeDelete(index) {
    this.check(index, 1);
    return { type: "delete", id: this.visibleItems[index].id };
  }
  insert(index, value) { const op = this.makeInsert(index, value); this.integrate(op); return op; }
  delete(index) { const op = this.makeDelete(index); this.integrate(op); return op; }

  // Does the right boundary belong to an existing LO continuation after L?
  // null means start on the left, but end on the right: end is never inside.
  rightContinuesLeft(item) {
    if (item.rightOrigin === null) return false;
    let cursor = item.rightOrigin;
    while (cursor !== null) {
      if (same(cursor, item.leftOrigin)) return true;
      cursor = this.item(cursor).leftOrigin;
    }
    return item.leftOrigin === null;
  }

  // In the internal-boundary case, scan among the RO's own predecessors.
  // Example: X=(A,C), C=(B,end) -> scanLeft(X)=B, while authored LO(X)=A.
  // Reuse C's scan reference, NOT its visible neighbor on this receiver.
  scanLeft(item) {
    const id = key(item.id);
    if (this.scanLeftCache.has(id)) return this.scanLeftCache.get(id);
    const result = this.rightContinuesLeft(item)
      ? this.scanLeft(this.item(item.rightOrigin)) : item.leftOrigin;
    this.scanLeftCache.set(id, result);
    return result;
  }

  integrate(operation) {
    if (operation.type === "delete") { this.item(operation.id).deleted = true; return; }
    if (operation.type !== "insert") throw new Error("Unknown operation");
    if (this.byID.has(key(operation.id))) return;
    if (operation.leftOrigin !== null) this.item(operation.leftOrigin);
    if (operation.rightOrigin !== null) this.item(operation.rightOrigin);
    if (operation.id.counter > 0) this.item({ sender: operation.id.sender, counter: operation.id.counter - 1 });
    const item = { ...operation, deleted: false };
    const ranks = new Map(this.items.map((other, index) => [key(other.id), index]));
    const leftRank = id => id === null ? -1 : ranks.get(key(id));
    const rightRank = id => id === null ? this.items.length : ranks.get(key(id));
    const left = leftRank(this.scanLeft(item)), right = rightRank(item.rightOrigin);
    if (!(left < right)) throw new Error("Invalid scan interval");

    // Walk from the scan-left reference toward RO. A candidate position can
    // be held while examining nested content; advancing it blindly splits
    // the content that belongs with another origin interval.
    let destination = left + 1, holding = false;
    for (let cursor = left + 1; cursor < right; cursor++) {
      if (!holding) destination = cursor;
      const other = this.items[cursor];
      const otherLeft = leftRank(this.scanLeft(other));
      if (otherLeft < left) break;
      if (otherLeft === left) {
        const otherRight = rightRank(other.rightOrigin);
        if (otherRight === right && precedesID(item.id, other.id)) break;
        holding = otherRight < right;
      }
      if (!holding) destination = cursor + 1;
    }
    this.items.splice(destination, 0, item);
    this.byID.set(key(item.id), item);
    if (item.id.sender === this.replicaID) this.counter = Math.max(this.counter, item.id.counter + 1);
  }

  save() {
    return { format: "live-ro-scan-v1", insertions: this.items.map(({ deleted, ...op }) => op),
      deleted: this.items.filter(item => item.deleted).map(item => item.id) };
  }
  load(snapshot) {
    if (snapshot.format !== "live-ro-scan-v1" || this.items.length) throw new Error("Invalid scan snapshot/load target");
    const pending = [...snapshot.insertions];
    while (pending.length) {
      let progress = false;
      for (let i = pending.length - 1; i >= 0; i--) {
        const op = pending[i], dependencies = [op.leftOrigin, op.rightOrigin];
        if (op.id.counter > 0) dependencies.push({ sender: op.id.sender, counter: op.id.counter - 1 });
        if (!dependencies.every(id => id === null || this.byID.has(key(id)))) continue;
        this.integrate(op); pending.splice(i, 1); progress = true;
      }
      if (!progress) throw new Error("Missing/cyclic snapshot dependencies");
    }
    for (const id of snapshot.deleted) this.integrate({ type: "delete", id });
  }
}
