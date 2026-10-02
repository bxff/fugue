// Deterministic algebra checks on arbitrary small local edit sequences.
// The oracle does not know Fugue trees, ROs, or N1/N7 fixture names.
import assert from "node:assert/strict";
import { UnpublishedEdits } from "./unpublished_edit_normal_form.js";

function* histories(length, remaining = 3, commands = []) {
  yield commands;
  if (!remaining) return;
  for (let i = 0; i <= length; i++) {
    yield* histories(length + 1, remaining - 1, [...commands, ["insert", i, "x"]]);
  }
  for (let i = 0; i < length; i++) {
    yield* histories(length - 1, remaining - 1, [...commands, ["delete", i]]);
  }
}
function batch(base, commands) {
  const result = new UnpublishedEdits(base);
  for (const [kind, ...params] of commands) result[kind](...params);
  return result;
}
function verify(base, edited) {
  const values = edited.values;
  const normal = edited.seal();
  const deleted = new Set(normal.deletionIDs);
  assert.equal(deleted.size, normal.deletionIDs.length);
  assert.ok([...deleted].every(id => base.some(item => item.id === id)));
  const replay = base.filter(item => !deleted.has(item.id))
    .map(item => ({ ref: { existing: item.id }, value: item.value }));
  normal.insertions.forEach((op, ordinal) => {
    assert.deepEqual(op.left, replay[op.index - 1]?.ref ?? null);
    assert.deepEqual(op.right, replay[op.index]?.ref ?? null);
    replay.splice(op.index, 0, { ref: { inserted: ordinal }, value: op.value });
  });
  assert.deepEqual(replay.map(item => item.value), values);
  assert.deepEqual(replay, normal.final);
  assert.deepEqual(edited.seal(), normal);
  assert.throws(() => edited.insert(0, "too late"), /sealed/);
  return normal;
}

const counts = { contexts: 0, normalForms: 0, commutationPairs: 0, ghostPairs: 0 };
for (let initialLength = 0; initialLength <= 3; initialLength++) {
  // Identical character values deliberately make value-based diffing invalid.
  const base = Array.from({ length: initialLength }, (_, i) => ({ id: `old-${i}`, value: "x" }));
  for (const prefix of histories(initialLength)) {
    counts.contexts++;
    const initial = batch(base, prefix);
    const length = initial.values.length;
    verify(base, initial); counts.normalForms++;
    for (let index = 0; index < length; index++) {
      for (let count = 1; count <= Math.min(2, length - index); count++) {
        for (const insertCount of [1, 2]) {
          const first = batch(base, prefix), second = batch(base, prefix);
          for (let i = 0; i < insertCount; i++) first.insert(index + i, "replacement");
          first.delete(index + insertCount, count);
          second.delete(index, count);
          for (let i = 0; i < insertCount; i++) second.insert(index + i, "replacement");
          assert.deepEqual(verify(base, first), verify(base, second), JSON.stringify({ prefix, index, count }));
          counts.commutationPairs++;
        }
      }
    }
    for (let gap = 0; gap <= length; gap++) {
      const clean = batch(base, prefix), ghost = batch(base, prefix);
      ghost.insert(gap, "x"); ghost.delete(gap);
      // The later insertion catches accidental allocation of a permanent ID
      // to the erased ghost. Its canonical identity must be unchanged too.
      clean.insert(gap, "later"); ghost.insert(gap, "later");
      assert.deepEqual(verify(base, clean), verify(base, ghost));
      counts.ghostPairs++;
    }
  }
}
console.log(JSON.stringify(counts));
console.log("PASS: unpublished normal forms preserve identity-aware final state, raw adjacent-edit commutation, and local ghost cancellation. Not a CRDT convergence or maximal-clumping proof.");
