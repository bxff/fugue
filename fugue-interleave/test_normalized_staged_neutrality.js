// Deterministic paired histories, varying the committed context, every ghost
// gap, pending edit gap, and unrelated insert/delete. Reject choices that
// would actually use the ghost as an origin; count those exclusions explicitly.
// A concurrent witness exposes changed placement after the ghost disappears.
import assert from "node:assert/strict";
import { NormalizedBoundaryReplica as Replica } from "./normalized_boundary_replica.js";

function* histories(length = 0, remaining = 4, commands = []) {
  yield commands;
  if (!remaining) return;
  for (let i = 0; i <= length; i++) yield* histories(length + 1, remaining - 1,
    [...commands, ["insert", i, `b${commands.length}`]]);
  for (let i = 0; i < length; i++) yield* histories(length - 1, remaining - 1, [...commands, ["delete", i]]);
}
function receive(replica, frames) {
  for (const frame of frames) {
    const before = replica.values; replica.receive(frame); const after = replica.values;
    assert.deepEqual(after.filter(x => before.includes(x)), before.filter(x => after.includes(x)));
  }
}
function doc(id, frames = []) { const result = new Replica(id); receive(result, frames); return result; }
const counts = { contexts: 0, compared: 0, excludedActualGhostReferences: 0, pendingSnapshots: 0 };
for (const commands of histories()) {
  counts.contexts++;
  const base = doc("0"), prefix = [];
  for (const [kind, ...params] of commands) { base[kind](...params); prefix.push(...base.publish()); }
  const n = base.values.length;
  for (let insertGap = 0; insertGap <= n; insertGap++) {
    for (let ghostGap = 0; ghostGap <= n; ghostGap++) {
      for (const edit of ["insert", "delete"]) {
        for (let gap = 0; gap <= n + 1; gap++) {
          const plain = doc("1", prefix); let noisy = doc("1", prefix);
          plain.insert(insertGap, "I"); noisy.insert(insertGap, "I");
          const owner = doc("3", prefix); owner.insert(ghostGap, "g");
          const G = owner.publish(); receive(noisy, G);
          assert.deepEqual(noisy.values.filter(x => x !== "g"), plain.values);
          if (edit === "insert") {
            const lo = plain.values[gap - 1] ?? null, ro = plain.values[gap] ?? null;
            const index = ro === null ? noisy.values.length : noisy.values.indexOf(ro);
            if ((noisy.values[index - 1] ?? null) !== lo) {
              counts.excludedActualGhostReferences++; continue;
            }
            plain.insert(gap, "U"); noisy.insert(index, "U");
          } else {
            if (gap === plain.values.length) continue;
            const target = plain.values[gap];
            plain.delete(gap); noisy.delete(noisy.values.indexOf(target));
          }
          if (gap % 2 === 0) {
            noisy = Replica.restore(noisy.save()); counts.pendingSnapshots++;
          }
          owner.delete(owner.values.indexOf("g")); const deletion = owner.publish();
          receive(noisy, deletion);
          assert.deepEqual(noisy.values, plain.values);
          // Continue ordinary editing after the receive-only difference; this
          // can expose premature sealing of I even though g itself is gone.
          const old = base.values.find(token => plain.values.includes(token));
          const index = old === undefined ? plain.values.length : plain.values.indexOf(old);
          if (old !== undefined) { plain.delete(index); noisy.delete(index); }
          plain.insert(index, "J"); noisy.insert(index, "J");
          const P = plain.publish(), N = noisy.publish();
          const witness = doc("2", prefix); witness.insert(insertGap, "W"); const W = witness.publish();
          const cleanMerge = doc("clean", [...prefix, ...W, ...P]);
          const noisyMerge = doc("noisy", [...prefix, ...G, ...deletion, ...W, ...N]);
          assert.deepEqual(noisyMerge.values, cleanMerge.values,
            JSON.stringify({ commands, insertGap, ghostGap, edit, gap }));
          counts.compared++;
        }
      }
    }
  }
}
console.log(JSON.stringify(counts));
console.log("PASS: bounded staged-ghost neutrality across pending and unrelated local edits, with concurrent witnesses. Not an exhaustive distributed-history proof.");
