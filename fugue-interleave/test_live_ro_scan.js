// Plain LO/RO API checks: no Fugue tree implementation or transport involved.
import assert from "node:assert/strict";
import { LiveROScan } from "./live_ro_scan.js";

const doc = (id, operations = []) => {
  const result = new LiveROScan(id);
  for (const op of operations) result.integrate(structuredClone(op));
  return result;
};
const text = d => d.values.join("");
const stats = { namedSchedules: 0, controls: 0 };

// Negative control: keeping the flat scan but feeding it raw authored LO
// without the derived scan reference recreates the earlier Case 1 divergence.
{
  class RawLOScan extends LiveROScan { scanLeft(item) { return item.leftOrigin; } }
  const base = doc("a"), A = base.insert(0, "A"), B = base.insert(1, "B"), C = base.insert(2, "C");
  const D = doc("d", [A]).insert(1, "D"), editor = doc("x", [A, B, C]);
  const deletion = editor.delete(1), X = editor.insert(1, "X");
  const results = [[A, B, C, D, deletion, X], [A, B, C, deletion, X, D]].map(operations => {
    const d = new RawLOScan("observer"); operations.forEach(op => d.integrate(op)); return text(d);
  });
  assert.deepEqual(results, ["AXCD", "ADXC"]);
  stats.controls++;
}
for (const number of [1, 2]) {
  const base = doc("a"), A = base.insert(0, "A"), B = base.insert(1, "B");
  const C = number === 1 ? base.insert(2, "C") : doc("c", [A, B]).insert(2, "C");
  const D = number === 1 ? doc("d", [A]).insert(1, "D") : doc("d", [A, B]).insert(2, "D");
  const author = doc("x", [A, B, number === 1 ? C : D]);
  const deletion = author.delete(1), X = author.insert(1, "X");
  assert.deepEqual(X.leftOrigin, A.id);
  assert.deepEqual(X.rightOrigin, number === 1 ? C.id : D.id);
  assert.deepEqual(author.scanLeft(author.item(X.id)), B.id,
    "derived scan reference is B, but authored LO remains A");
  assert.deepEqual(Object.keys(X), ["type", "id", "value", "leftOrigin", "rightOrigin"]);
  const chain = number === 1 ? [B, C, deletion, X] : [D, deletion, X];
  const independent = number === 1 ? D : C;
  for (let i = 0; i <= chain.length; i++) {
    const observer = doc("observer", number === 1 ? [A] : [A, B]);
    for (const op of [...chain.slice(0, i), independent, ...chain.slice(i)]) {
      const before = observer.values; observer.integrate(op); const after = observer.values;
      assert.deepEqual(after.filter(x => before.includes(x)), before.filter(x => after.includes(x)));
    }
    assert.equal(text(observer), number === 1 ? "AXCD" : "ACXD");
    const saved = JSON.parse(JSON.stringify(observer.save()));
    const restored = doc("restored"); restored.load(saved);
    assert.deepEqual(restored.items, observer.items);
    observer.integrate(X); // Idempotent redelivery, including after tombstoning B.
    assert.deepEqual(restored.values, observer.values);
    const Q = restored.insert(restored.values.indexOf("X") + 1, "Q");
    observer.integrate(Q); assert.deepEqual(observer.values, restored.values);
    stats.namedSchedules++;
  }
}

// Reverse external boundaries, not the conflicting comparison from Case 1.
{
  const A = doc("a").insert(0, "A"), B = doc("b").insert(0, "B"), C = doc("c").insert(0, "C");
  const x = doc("x", [A, C]), y = doc("y", [A, B]);
  const X = x.insert(1, "X"), Y = y.insert(1, "Y");
  assert.deepEqual(x.scanLeft(x.item(X.id)), A.id);
  assert.deepEqual(y.scanLeft(y.item(Y.id)), A.id);
  for (const updates of [[X, Y], [Y, X]]) assert.equal(text(doc("observer", [A, B, C, ...updates])), "AXYBC");
  stats.controls++;
}

// Persist a writer, then continue with fresh IDs and transmit its deletion.
{
  const a = doc("a"), A = a.insert(0, "A"), B = a.insert(1, "B");
  const restored = doc("a"); restored.load(JSON.parse(JSON.stringify(a.save())));
  const X = restored.insert(1, "X"); assert.equal(X.id.counter, 2);
  const removal = restored.delete(restored.values.indexOf("B"));
  const peer = doc("peer", [A, B, X, removal]);
  assert.deepEqual(peer.values, restored.values);
  assert.throws(() => doc("bad", [X]), /Missing causal origin/);
  assert.throws(() => restored.insert(-1, "bad"), RangeError);
  assert.throws(() => restored.delete(99), RangeError);
  stats.controls++;
}
console.log(JSON.stringify(stats));
console.log("PASS: flat LO/RO API, both named cases, external reverse ordering, retained history, and snapshot continuation.");
