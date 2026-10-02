// Transport adapter only. The independent algorithm is in live_ro_scan.js.
// This deliberately does not inherit FugueMax or expose a pretend tree API.
import { CPrimitive } from "@collabs/collabs";
import { LiveROScan } from "./live_ro_scan.js";

export class FugueMaxSimple extends CPrimitive {
  constructor(init) { super(init); this.scan = new LiveROScan(this.runtime.replicaID); }
  get length() { return this.scan.visibleItems.length; }
  *values() { yield* this.scan.values; }
  insert(index, ...values) {
    this.scan.check(index);
    values.forEach((value, offset) => this.sendPrimitive(JSON.stringify(this.scan.makeInsert(index + offset, value))));
  }
  delete(index, count = 1) {
    this.scan.check(index, count);
    for (let i = 0; i < count; i++) this.sendPrimitive(JSON.stringify(this.scan.makeDelete(index)));
  }
  receivePrimitive(message) {
    const op = JSON.parse(typeof message === "string" ? message : new TextDecoder().decode(message));
    this.scan.integrate(op);
  }
  savePrimitive() { return new TextEncoder().encode(JSON.stringify(this.scan.save())); }
  loadPrimitive(bytes) {
    if (bytes !== null) this.scan.load(JSON.parse(new TextDecoder().decode(bytes)));
  }
}
