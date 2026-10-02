// Experimental v2, NOT a completed FugueMax correction.
// Preserve the authored live gap, but do not lift its right boundary to a
// deleted LO ancestor. Reuses v1's deterministic ID comparison and snapshot
// replay, not its failed placement rule. Incompatible with v1 wire/snapshots.
import { FugueMaxSimple as RetainedPositionPrototype } from "./next_live_position_prototype.js";
import { FugueMaxSimple as Published } from "fugue-max-canonical";

const key = (id) => JSON.stringify([id.sender,id.counter]);
const decode = (message) => JSON.parse(typeof message === "string"
  ? message : new TextDecoder().decode(message));

export class FugueMaxSimple extends RetainedPositionPrototype {
  get format() { return "next-live-boundary-v2"; }

  // Semantic LO is explicit. The storage attachment is NOT an LO definition.
  leftOriginOf(node) {
    if (node === this.tree.root) return null;
    const op = this.insertions.get(key(node.id));
    if (op === undefined) throw new Error("Missing authored origin metadata");
    return this.tree.getByID(op.leftOrigin);
  }

  insertOne(index,value) {
    if (!Number.isSafeInteger(index) || index < 0 || index > this.length) {
      throw new RangeError("insertion index out of bounds");
    }
    const lo = index === 0 ? this.tree.root
      : this.tree.getByIndex(this.tree.root,index-1);
    const ro = index === this.length ? null
      : this.tree.getByIndex(this.tree.root,index);

    // Storage-only ancestry chooses how to encode the requested live gap.
    // If R is after L inside L's storage subtree, place immediately before R.
    // Otherwise place after L, with R as its immutable external boundary.
    // Never substitute B for live D merely because LO(D)=B and LO(B)=A.
    let inside = false;
    for (let node = ro; node !== null; node = node.parent) {
      if (node === lo) { inside = true; break; }
    }
    const op = {
      type:"insert", id:{sender:this.runtime.replicaID,counter:this.counter++},
      value, prototype:this.format, leftOrigin:lo.id,
      liveRightOrigin:ro === null ? null : ro.id,
      parent:inside ? ro.id : lo.id, side:inside ? "L" : "R",
    };
    if (!inside) op.rightOrigin=op.liveRightOrigin;
    this.sendPrimitive(JSON.stringify(op));
  }

  receivePrimitive(message,meta) {
    const op = decode(message);
    if (op.type === "insert") {
      if (op.prototype !== this.format) throw new Error("Unsupported v2 insertion format");
      if (this.insertions.has(key(op.id))) return;
      // Require the recorded live-gap endpoints to exist, without deriving
      // either endpoint from the receiver's current visible state.
      this.tree.getByID(op.leftOrigin);
      if (op.liveRightOrigin !== null) this.tree.getByID(op.liveRightOrigin);
      Published.prototype.receivePrimitive.call(this,JSON.stringify(op),meta);
      this.insertions.set(key(op.id),op);
    } else if (op.type === "delete") {
      Published.prototype.receivePrimitive.call(this,JSON.stringify(op),meta);
      this.deletions.set(key(op.id),op);
    } else throw new Error("Unknown v2 operation");
  }
}
