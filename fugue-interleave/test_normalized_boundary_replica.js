// Fixed semantic regressions for the NEW publication-aware protocol model.
// The legacy per-operation suite is intentionally unchanged and still rejects
// the bare V2 kernel. All replacements below are ordinary insert/delete calls;
// publish() is the actual network handoff, not an explicit splice declaration.
import assert from "node:assert/strict";
import { NormalizedBoundaryReplica as Replica } from "./normalized_boundary_replica.js";

const stats = { n3Deliveries: 0, n7Deliveries: 0, namedCaseDeliveries: 0, controls: 0 };
const text = d => d.values.join("");
function stable(before, after) {
  assert.deepEqual(after.filter(x => before.includes(x)), before.filter(x => after.includes(x)));
}
function receive(d, frames) {
  for (const frame of frames) { const before = d.values; d.receive(frame); stable(before, d.values); }
}
function doc(id, frames = []) { const d = new Replica(id); receive(d, frames); return d; }
function publish(d) {
  const before = d.values, frames = d.publish();
  assert.deepEqual(d.values, before, "sealing must not change the local visible sequence");
  return frames;
}
function insert(d, index, value) {
  const before = d.values;
  d.insert(index, value);
  assert.deepEqual(d.values, [...before.slice(0, index), value, ...before.slice(index)]);
}
function remove(d, index) {
  const before = d.values; d.delete(index);
  assert.deepEqual(d.values, before.filter((_, i) => i !== index));
}
function inserted(d, index, value) { insert(d, index, value); return publish(d); }
function* permutations(xs) {
  if (!xs.length) { yield []; return; }
  for (let i = 0; i < xs.length; i++) {
    for (const rest of permutations(xs.filter((_, j) => j !== i))) yield [xs[i], ...rest];
  }
}

// Original figure and its smaller A/B/C reduction, not just N7's AYB shape.
function original(mode, full, persistPending = false) {
  const A = inserted(doc("0"), 0, "A");
  const ownerB = doc("1"), B = inserted(ownerB, 0, "B");
  const C = inserted(doc("2"), 0, "C");
  const D = full ? inserted(doc("3"), 0, "D") : [];
  const X = inserted(doc("4", [...A, ...C]), 1, "X");
  const Z = full ? inserted(doc("5", [...A, ...D]), 1, "Z") : [];
  let y = doc("6", A), deletion = [];
  if (mode !== "absent") receive(y, B);
  if (mode === "delivered-dead") {
    remove(ownerB, 0); deletion = publish(ownerB); receive(y, deletion);
  }
  if (mode === "delete-insert") { remove(y, 1); insert(y, 1, "Y"); }
  else {
    insert(y, 1, "Y");
    if (persistPending) {
      const before = y.values;
      y = Replica.restore(y.save()); // Retire the old instance; no network handoff.
      assert.deepEqual(y.values, before);
    }
    if (mode === "insert-delete") remove(y, 2);
  }
  const Y = publish(y);
  assert.equal(Y.length, 1, "the still-unsent interval becomes one causal frame");
  const prefix = [...A, ...(mode === "absent" ? [] : B), ...C, ...D, ...deletion];
  const suffix = [...X, ...Z, ...Y];
  const expected = full ? "AYZXCD" : "AYXC";
  for (const delivery of permutations(suffix)) {
    const observer = doc("observer", prefix);
    receive(observer, delivery);
    assert.equal(text(observer), expected);
    const restored = Replica.restore(observer.save());
    assert.equal(text(restored), expected);
    stats.n3Deliveries++;
  }
  return Y;
}
for (const full of [false, true]) {
  for (const mode of ["absent", "delivered-dead", "insert-delete", "delete-insert"]) original(mode, full);
  assert.deepEqual(original("insert-delete", full, true), original("insert-delete", full),
    "private save/load must not silently split the unpublished interval");
  assert.deepEqual(original("insert-delete", full), original("delete-insert", full),
    "raw edit orders should generate the same committed message, not merely the same string");
}

function n7(deleteFirst, cID, mID) {
  const base = doc("0"), A = inserted(base, 0, "A"), B = inserted(base, 1, "B");
  const Y = inserted(doc("7", [...A, ...B]), 1, "Y");
  const prefix = [...A, ...B, ...Y];
  const c = doc(cID, prefix), m = doc(mID, prefix);
  const M = inserted(m, 2, "M");
  if (deleteFirst) { remove(c, 2); insert(c, 2, "C"); }
  else { insert(c, 2, "C"); remove(c, 3); }
  const C = publish(c);
  for (const schedule of permutations([...M, ...C])) {
    const observer = doc("observer", prefix); receive(observer, schedule);
    assert.equal(text(observer), "AYCM"); stats.n7Deliveries++;
  }
  return C;
}
for (const [c, m] of [["9", "3"], ["3", "9"]]) assert.deepEqual(n7(false, c, m), n7(true, c, m));

// The two named ordering cases retain their original histories. Only the last
// author's unsent delete+insert interval is committed atomically.
for (const number of [1, 2]) {
  const base = doc("a"), A = inserted(base, 0, "A");
  let B, C, D;
  if (number === 1) {
    const bc = doc("b", A); B = inserted(bc, 1, "B"); C = inserted(bc, 2, "C");
    D = inserted(doc("d", A), 1, "D");
  } else {
    B = inserted(base, 1, "B");
    C = inserted(doc("c", [...A, ...B]), 2, "C");
    D = inserted(doc("d", [...A, ...B]), 2, "D");
  }
  const editor = doc("x", [...A, ...B, ...(number === 1 ? C : D)]);
  remove(editor, 1); insert(editor, 1, "X");
  const X = publish(editor);
  const observer = doc("observer", [...A, ...B, ...C, ...D]);
  assert.equal(text(observer), "ABCD"); receive(observer, X);
  const expected = number === 1 ? "AXCD" : "ACXD";
  assert.equal(text(observer), expected);
  // All interleavings of the independent continuation with the causal chain.
  const chain = number === 1 ? [...B, ...C, ...X] : [...D, ...X];
  const concurrent = number === 1 ? D : C;
  for (let i = 0; i <= chain.length; i++) {
    const replay = doc("replay", number === 1 ? A : [...A, ...B]);
    receive(replay, [...chain.slice(0, i), ...concurrent, ...chain.slice(i)]);
    assert.equal(text(replay), expected); stats.namedCaseDeliveries++;
  }
}

// A published Y must NOT be rewritten when its later deletion of B is sent.
// This is the exposed half of the indistinguishability diagnostic, and keeps
// the delete-free reverse-RO clumping result and survivor stability intact.
{
  const A = inserted(doc("0"), 0, "A"), B = inserted(doc("1"), 0, "B"), C = inserted(doc("2"), 0, "C");
  const X = inserted(doc("4", [...A, ...C]), 1, "X");
  const author = doc("6", [...A, ...B]), Y = inserted(author, 1, "Y");
  const observer = doc("observer", [...A, ...B, ...C, ...X, ...Y]);
  assert.equal(text(observer), "AXYBC"); remove(author, 2); receive(observer, publish(author));
  assert.equal(text(observer), "AXYC"); stats.controls++;
}

// The ghost can be published alive and only become inert at a receiver later.
// Publication does not permanently make an otherwise unreferenced ghost matter.
for (const mode of ["absent", "local-unsent", "remote-staged"]) {
  let r = doc("0"); const s = doc("1"), ghost = doc("2");
  const S = inserted(s, 0, "S");
  if (mode === "local-unsent") { insert(r, 0, "g"); remove(r, 0); }
  let G = [], delG = [];
  if (mode === "remote-staged") {
    G = inserted(ghost, 0, "g"); receive(r, G);
    r = Replica.restore(r.save());
    remove(ghost, 0); delG = publish(ghost); receive(r, delG);
  }
  const R = inserted(r, 0, "R"); receive(r, S); receive(s, [...G, ...delG, ...R]);
  assert.equal(text(r), "RS"); assert.equal(text(s), "RS"); stats.controls++;
}

// A genuine P->Q run spanning backspace remains a run; no explicit splice.
for (const pID of ["0", "9"]) {
  const base = doc("7"), A = inserted(base, 0, "A"), B = inserted(base, 1, "B");
  const p = doc(pID, [...A, ...B]), y = doc("5", [...A, ...B]);
  insert(p, 1, "P"); remove(p, 2); insert(p, 2, "Q");
  const P = publish(p), Y = inserted(y, 1, "Y");
  receive(p, Y); receive(y, P);
  assert.ok(["APQY", "AYPQ"].includes(text(p))); assert.equal(text(y), text(p)); stats.controls++;
}

// Receiving another context seals local work but may leave its frame unsent.
// Persistence retains that outbox, with edits before and after the receive.
{
  let a = doc("a"), b = doc("b");
  insert(a, 0, "A"); const B = inserted(b, 0, "B"); receive(a, B);
  insert(a, a.values.length, "C"); const before = a.values;
  a = Replica.restore(a.save()); assert.deepEqual(a.values, before);
  receive(b, publish(a)); assert.deepEqual(a.values, b.values); stats.controls++;
}

// New adversarial check: a received insert/delete ghost must not secretly
// split an OUTGOING unpublished replacement interval. No local edit happens
// while the remote ghost is live, and neither Y nor delete(B) is handed off.
function ghostInsidePendingEdits(Class, includeGhost, persistWindow = false, unrelatedEdit = false) {
  const A = inserted(doc("0"), 0, "A"), B = inserted(doc("1"), 0, "B"), C = inserted(doc("2"), 0, "C");
  const X = inserted(doc("4", [...A, ...C]), 1, "X");
  let y = new Class("6"); receive(y, [...A, ...B]); insert(y, 1, "Y");
  let ghostFrames = [];
  if (includeGhost) {
    const g = doc("8"); const G = inserted(g, 0, "g"); receive(y, G);
    if (unrelatedEdit) insert(y, 1, "U"); // LO=A, RO=Y; neither origin is g.
    if (persistWindow) y = Replica.restore(y.save());
    remove(g, 0); const delG = publish(g); receive(y, delG);
    ghostFrames = [...G, ...delG];
  }
  if (!includeGhost && unrelatedEdit) insert(y, 1, "U");
  assert.equal(text(y), unrelatedEdit ? "AUYB" : "AYB");
  remove(y, y.values.indexOf("B")); const Y = publish(y);
  const observer = doc("observer", [...A, ...B, ...C, ...X, ...ghostFrames]);
  receive(observer, Y); return text(observer);
}
class SealOnEveryReceive extends Replica {
  receive(frame) { this.sealLocalEdits(); this.runtime.receive(frame); }
}
assert.equal(ghostInsidePendingEdits(SealOnEveryReceive, false), "AYXC");
assert.equal(ghostInsidePendingEdits(SealOnEveryReceive, true), "AXYC",
  "negative control: a neutral incoming pair incorrectly sealed Y early");
assert.equal(ghostInsidePendingEdits(Replica, false), "AYXC");
assert.equal(ghostInsidePendingEdits(Replica, true), "AYXC",
  "receiving an inert ghost must not change the unpublished edit equivalence");
assert.equal(ghostInsidePendingEdits(Replica, true, true), "AYXC",
  "private persistence must retain the ability to recognize a neutral receive interval");
assert.equal(ghostInsidePendingEdits(Replica, false, false, true), "AUYXC");
assert.equal(ghostInsidePendingEdits(Replica, true, true, true), "AUYXC",
  "an edit in another gap does not turn g into a meaningful origin");
stats.controls += 5;

// Neutralizing the RECEIVE boundary must not garbage-collect the tombstone:
// a live continuation authored elsewhere can arrive after the apparent ghost.
{
  const A = inserted(doc("a"), 0, "A"), owner = doc("b", A);
  const B = inserted(owner, 1, "B");
  const Z = inserted(doc("z", [...A, ...B]), 2, "Z"); // Held in flight.
  const y = doc("y", A); insert(y, 1, "Y"); receive(y, B);
  remove(owner, 1); const deletion = publish(owner); receive(y, deletion);
  const Y = publish(y); const before = y.values; receive(y, Z); stable(before, y.values);
  const other = doc("other", [...A, ...B, ...Z, ...deletion, ...Y]);
  assert.deepEqual(other.values, y.values);
  assert.deepEqual([...y.values].sort(), ["A", "Y", "Z"]);
  const b = [...y.list.insertions.values()].find(op => op.value === "B");
  assert.equal(y.list.tree.getByID(b.id).isDeleted, true); stats.controls++;
}

// A local edit actually referencing received B prevents reopening that
// history. This is not an inert ghost, even if B is subsequently deleted.
{
  const A = inserted(doc("a"), 0, "A"), owner = doc("b", A);
  const B = inserted(owner, 1, "B"), y = doc("y", A);
  insert(y, 1, "Y"); receive(y, B);
  insert(y, y.values.indexOf("B") + 1, "Q");
  assert.equal(y.remoteWindow, null, "an authored origin is a real dependency");
  remove(owner, 1); const deletion = publish(owner); receive(y, deletion);
  const own = publish(y), observer = doc("observer", [...A, ...B, ...deletion, ...own]);
  assert.deepEqual(observer.values, y.values);
  const q = [...y.list.insertions.values()].find(op => op.value === "Q");
  const b = [...y.list.insertions.values()].find(op => op.value === "B");
  assert.deepEqual(q.leftOrigin, b.id); stats.controls++;
}

// Existing S1/S2 controls, with real publication after each deletion. These
// are not replacement intervals: deleting an anchor only projects it away.
for (const chain of [false, true]) {
  const A = inserted(doc("0"), 0, "A"), B = inserted(doc("1"), 0, "B");
  const C = inserted(doc("2"), 0, "C"), D = chain ? inserted(doc("3"), 0, "D") : [];
  const edits = chain ? [
    ...inserted(doc("7", [...A, ...B]), 1, "P"),
    ...inserted(doc("8", [...A, ...C]), 1, "Q"),
    ...inserted(doc("9", [...A, ...D]), 1, "R"),
  ] : [
    ...inserted(doc("9", [...A, ...C]), 1, "X"),
    ...inserted(doc("3", [...A, ...B]), 1, "Y"),
  ];
  const prefix = [...A, ...B, ...C, ...D, ...edits];
  const editor = doc("6", prefix), observer = doc("observer", prefix);
  assert.equal(text(editor), chain ? "ARQPBCD" : "AXYBC");
  for (const target of chain ? ["B", "C", "D"] : ["B"]) {
    const projected = editor.values.filter(value => value !== target);
    remove(editor, editor.values.indexOf(target)); receive(observer, publish(editor));
    assert.deepEqual(observer.values, projected);
    assert.deepEqual(Replica.restore(observer.save()).values, projected);
  }
  stats.controls++;
}

// C3: publishing a deletion before typing Y must not itself decide whether
// Y precedes an unknown Z. Keep the late reference and compare real handoffs.
for (const yID of ["1", "8"]) {
  const outcomes = [];
  for (const handoff of [false, true]) {
    const base = doc("4"), A = inserted(base, 0, "A"), B = inserted(base, 1, "B");
    const prefix = [...A, ...B], Z = inserted(doc("9", prefix), 2, "Z");
    const y = doc(yID, prefix); remove(y, 1);
    const early = handoff ? publish(y) : [];
    insert(y, 1, "Y"); const late = publish(y);
    const observer = doc("observer", [...prefix, ...Z]);
    receive(observer, [...early, ...late]); receive(y, Z);
    assert.equal(text(observer), text(y));
    assert.ok(["AYZ", "AZY"].includes(text(y)));
    outcomes.push(text(y)); stats.controls++;
  }
  assert.equal(outcomes[0], outcomes[1], "a deletion handoff alone must not determine Y/Z order");
}

console.log(JSON.stringify(stats));
console.log("PASS in the publication-aware model: raw N3/N7, both named cases, staged/local ghosts, exposed-history stability, forward runs, and pending persistence. Not a drop-in kernel test or universal clumping proof.");
