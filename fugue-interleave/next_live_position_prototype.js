// REJECTED for desired live-RO clumping: the concurrent C,D / late X witness
// returns AXCD instead of ACXD. Kept to reproduce the failed ancestor-lifting
// idea; see notes/2026-09-05-next-live-ro/LIVE_RO_BACKWARD_TRADEOFF.md.
// Research prototype, NOT a replacement for the published algorithm.
// Uses the published implementation's private JS tree API deliberately so the
// insertion/ordering changes can be reviewed in isolation. Not wire-compatible
// with unmodified FugueMax. Does not implement raw N7 commutation or splice.
import { FugueMaxSimple as Published } from "fugue-max-canonical";

const FORMAT = "next-live-position-v1";
const key = (id) => JSON.stringify([id.sender, id.counter]);
const decode = (message) => JSON.parse(typeof message === "string"
  ? message : new TextDecoder().decode(message));

export class FugueMaxSimple extends Published {
  get format() { return FORMAT; }
  constructor(init) {
    super(init);
    this.insertions = new Map();
    this.deletions = new Map();

    // Next-live insertion can produce same-author siblings after deletion.
    // Unlike the inherited sender-only comparison, this is a total order.
    // Later same-author insertions precede earlier ones at an identical slot.
    this.tree.insertIntoSiblings = (node) => {
      const siblings = node.side === "R"
        ? node.parent.rightChildren : node.parent.leftChildren;
      const before = (a, b) => {
        if (node.side === "R" && a.rightOrigin !== b.rightOrigin) {
          return this.tree.isLess(b.rightOrigin, a.rightOrigin);
        }
        return a.id.sender < b.id.sender ||
          (a.id.sender === b.id.sender && a.id.counter > b.id.counter);
      };
      let index = 0;
      while (index < siblings.length && !before(node, siblings[index])) index++;
      siblings.splice(index, 0, node);
    };
  }

  // Recover the actual LO from the retained representation. No visibility test:
  // a deleted element with a live continuation still carries an LO relationship.
  leftOriginOf(node) {
    if (node === this.tree.root) return null;
    while (node.side === "L") node = node.parent;
    return node.parent;
  }

  insertOne(index, value) {
    if (!Number.isSafeInteger(index) || index < 0 || index > this.length) {
      throw new RangeError("insertion index out of bounds");
    }
    const lo = index === 0 ? this.tree.root
      : this.tree.getByIndex(this.tree.root, index - 1);
    const liveRO = index === this.length ? null
      : this.tree.getByIndex(this.tree.root, index);

    // If liveRO reaches lo through LO links, place before the first element
    // after lo on that chain. Example: C -> B -> A gives position B for gap A,C.
    // This is the new ordering decision; blindly reverse-comparing C with end
    // would recreate the live-RO cycle. Inert ghosts not on this chain are ignored.
    let position = null;
    for (let current = liveRO; current !== null && current !== this.tree.root;) {
      const parentLO = this.leftOriginOf(current);
      if (parentLO === lo) { position = current; break; }
      current = parentLO;
    }
    const msg = {
      type: "insert", id: { sender: this.runtime.replicaID, counter: this.counter++ },
      value, prototype: this.format,
      leftOrigin: lo.id,
      liveRightOrigin: liveRO === null ? null : liveRO.id,
      parent: position === null ? lo.id : position.id,
      side: position === null ? "R" : "L",
    };
    // This legacy field is a structural ordering boundary, not the live RO.
    // Left-side insertions use parent as their structural position instead.
    if (position === null) msg.rightOrigin = msg.liveRightOrigin;
    this.sendPrimitive(JSON.stringify(msg));
  }

  receivePrimitive(message, meta) {
    const op = decode(message);
    if (op.type === "insert") {
      if (op.prototype !== this.format) throw new Error("Unsupported prototype insertion format");
      if (this.insertions.has(key(op.id))) return;
      super.receivePrimitive(JSON.stringify(op), meta);
      const actualLO = this.leftOriginOf(this.tree.getByID(op.id));
      if (key(actualLO.id) !== key(op.leftOrigin)) throw new Error("Authored LO was not preserved");
      this.insertions.set(key(op.id), op);
    } else if (op.type === "delete") {
      super.receivePrimitive(JSON.stringify(op), meta);
      this.deletions.set(key(op.id), op);
    } else throw new Error("Unknown prototype operation");
  }

  // Replay immutable operations with all structural dependencies present.
  // Avoid inheriting a snapshot reconstruction that only waits for RO, not
  // parent/LO ancestry. This intentionally favors auditability over compactness.
  savePrimitive() {
    return new TextEncoder().encode(JSON.stringify({ format: this.format,
      insertions: [...this.insertions.values()], deletions: [...this.deletions.values()] }));
  }

  loadPrimitive(bytes) {
    if (bytes === null) return;
    if (this.insertions.size !== 0) throw new Error("Load requires a fresh prototype instance");
    const saved = decode(bytes);
    if (saved.format !== this.format) throw new Error("Unsupported prototype snapshot");
    const available = new Set([key(this.tree.root.id)]);
    const pending = [...saved.insertions];
    while (pending.length !== 0) {
      let progressed = false;
      for (let i = pending.length - 1; i >= 0; i--) {
        const op = pending[i];
        const deps = [op.parent, op.leftOrigin, op.liveRightOrigin, op.rightOrigin]
          .filter((id) => id !== null && id !== undefined);
        // The inherited nodesByID arrays are indexed by each author's counter.
        // Replay must preserve that author's insertion order even when no
        // structural reference connects two of their retained insertions.
        if (op.id.counter > 0) deps.push({ sender: op.id.sender, counter: op.id.counter - 1 });
        if (!deps.every((id) => available.has(key(id)))) continue;
        this.receivePrimitive(JSON.stringify(op));
        available.add(key(op.id));
        if (op.id.sender === this.runtime.replicaID) this.counter = Math.max(this.counter, op.id.counter + 1);
        pending.splice(i, 1);
        progressed = true;
      }
      if (!progressed) throw new Error("Missing or cyclic prototype snapshot dependencies");
    }
    for (const op of saved.deletions) this.receivePrimitive(JSON.stringify(op));
  }
}
