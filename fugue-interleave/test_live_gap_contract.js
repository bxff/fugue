// Deterministic contract checks, not an oracle for the old RO characterization.
// Enumerate small ordinary editing contexts, then independent forward/backward
// runs. Expected properties come from authored positions and run identities,
// not the candidate's tree. No randomness, splice, or transport-state API.
import assert from "node:assert/strict";
import { CRuntime } from "@collabs/collabs";

const args = process.argv.slice(2);
const option = (name, fallback) => args.includes(name)
  ? args[args.indexOf(name) + 1] : fallback;
const { FugueMaxSimple: List } = await import(option("--module", "./next_live_boundary_prototype.js"));
const depth = Number(option("--depth", "4"));
assert.ok(Number.isInteger(depth) && depth >= 0 && depth <= 5);
const stats = { contexts: 0, runComparisons: 0, deliveries: 0, ghostComparisons: 0, snapshots: 0,
  case2CompetingRunDeliveries: 0, externalBucketDeliveries: 0 };
let fresh = 0;

function stable(before, after) {
  assert.deepEqual(after.filter(x => before.includes(x)), before.filter(x => after.includes(x)),
    "existing surviving identities changed relative order");
}
function doc(id, messages = []) {
  const runtime = new CRuntime({ debugReplicaID: id });
  const list = runtime.registerCollab("array", init => new List(init));
  const sent = [];
  runtime.on("Send", ({ message }) => sent.push(message));
  const d = {
    runtime, list,
    get state() { return [...list.values()]; },
    receive(ms) {
      for (const m of ms) {
        const before = d.state;
        runtime.receive(m);
        stable(before, d.state);
      }
    },
    insert(index, value) {
      const before = d.state;
      runtime.transact(() => list.insert(index, value));
      assert.deepEqual(d.state, [...before.slice(0, index), value, ...before.slice(index)]);
      return sent.shift();
    },
    delete(index) {
      const before = d.state;
      runtime.transact(() => list.delete(index, 1));
      assert.deepEqual(d.state, before.filter((_, i) => i !== index));
      return sent.shift();
    },
  };
  d.receive(messages);
  return d;
}

// Includes deleted ancestors with surviving descendants at depth four, not
// just inserting/deleting at the end of a flat document. Distinct histories
// with equal visible text are deliberately NOT deduplicated.
function* contexts(commands = [], state = [], insertCount = 0) {
  yield commands;
  if (commands.length === depth) return;
  for (let i = 0; i <= state.length; i++) {
    const value = `e${insertCount}`;
    yield* contexts([...commands, ["insert", i, value]],
      [...state.slice(0, i), value, ...state.slice(i)], insertCount + 1);
  }
  for (let i = 0; i < state.length; i++) {
    yield* contexts([...commands, ["delete", i]], state.filter((_, j) => j !== i), insertCount);
  }
}
function* interleave(a, b, prefix = []) {
  if (!a.length && !b.length) { yield prefix; return; }
  if (a.length) yield* interleave(a.slice(1), b, [...prefix, a[0]]);
  if (b.length) yield* interleave(a, b.slice(1), [...prefix, b[0]]);
}
function run(d, gap, direction, name) {
  const tokens = [`${name}0`, `${name}1`];
  const messages = tokens.map((token, i) => d.insert(gap + (direction === "forward" ? i : 0), token));
  return { messages, tokens: direction === "forward" ? tokens : [...tokens].reverse() };
}
function contiguous(state, tokens) {
  const start = state.indexOf(tokens[0]);
  assert.notEqual(start, -1);
  assert.deepEqual(state.slice(start, start + tokens.length), tokens,
    "an independent typed run was split or reversed");
}
function snapshot(d) {
  const restored = doc(`snapshot-${fresh++}`);
  restored.runtime.load(d.runtime.save());
  assert.deepEqual(restored.state, d.state);
  stats.snapshots++;
  return restored;
}

for (const commands of contexts()) {
  stats.contexts++;
  const base = doc("base");
  const prefix = commands.map(([kind, ...params]) => base[kind](...params));
  try {
    for (let gap = 0; gap <= base.state.length; gap++) {
      for (const directionA of ["forward", "backward"]) {
        for (const directionB of ["forward", "backward"]) {
         for (let otherGap = 0; otherGap <= base.state.length; otherGap++) {
          const a = doc("a", prefix), b = doc("b", prefix);
          const ra = run(a, gap, directionA, "p"), rb = run(b, otherGap, directionB, "q");
          let expected;
          for (const delivery of interleave(ra.messages, rb.messages)) {
            const observer = doc(`observer-${fresh++}`, prefix);
            observer.receive(delivery);
            contiguous(observer.state, ra.tokens);
            contiguous(observer.state, rb.tokens);
            assert.deepEqual(observer.state.filter(x => base.state.includes(x)), base.state);
            if (expected) assert.deepEqual(observer.state, expected, "delivery-order divergence");
            else expected = observer.state;
            stats.deliveries++;
          }
          a.receive(rb.messages); b.receive(ra.messages);
          assert.deepEqual(a.state, expected); assert.deepEqual(b.state, expected);
          // Resume actual edits after restoration, not merely compare saves.
          const restored = snapshot(a), peer = snapshot(b);
          const marker = restored.insert(gap, "resume");
          peer.receive([marker]);
          assert.deepEqual(restored.state, peer.state);
          stats.runComparisons++;
         }
        }
      }

      // A ghost may be local or received in two deliveries with no intervening
      // edit. Compare surviving outputs, then make a further ordinary edit.
      // Vary its position independently of the later insertion gap.
      for (let ghostGap = 0; ghostGap <= base.state.length; ghostGap++) {
        for (const mode of ["absent", "local", "remote-staged"]) {
          const a = doc("a", prefix), b = doc("b", prefix);
          const ghost = [];
          if (mode !== "absent") {
            const owner = mode === "local" ? a : doc("ghost-owner", prefix);
            ghost.push(owner.insert(ghostGap, "ghost"), owner.delete(ghostGap));
            if (mode === "remote-staged") a.receive(ghost);
          }
          const ra = run(a, gap, "forward", "p"), rb = run(b, gap, "backward", "q");
          a.receive(rb.messages); b.receive([...ghost, ...ra.messages]);
          assert.deepEqual(a.state, b.state);
          const marker = a.insert(a.state.indexOf("p1"), "continuation");
          b.receive([marker]);
          assert.deepEqual(a.state, b.state);
          // Compare with the same context/operations absent the inert ghost.
          const cleanA = doc("a", prefix), cleanB = doc("b", prefix);
          const cleanP = run(cleanA, gap, "forward", "p"), cleanQ = run(cleanB, gap, "backward", "q");
          cleanA.receive(cleanQ.messages); cleanB.receive(cleanP.messages);
          cleanA.insert(cleanA.state.indexOf("p1"), "continuation");
          assert.deepEqual(a.state, cleanA.state, "inert history introduced a surviving-order variant");
          stats.ghostComparisons++;
        }
      }
    }
  } catch (error) {
    throw new Error(`Context: ${JSON.stringify(commands)}`, { cause: error });
  }
}

// Challenge the Case 2 adjacency promise rather than silently universalizing
// it: two authors both target live D without knowing concurrent C. They cannot
// BOTH be immediately adjacent to D. Their independent runs must stay whole,
// before D and after C, under either sender ordering and every causal shuffle.
for (const ids of [["x", "y"], ["y", "x"]]) {
  const base = doc("base");
  const prefix = [base.insert(0, "A"), base.insert(1, "B")];
  const c = doc("c", prefix).insert(2, "C"), d = doc("d", prefix).insert(2, "D");
  const a = doc(ids[0], [...prefix, d]), b = doc(ids[1], [...prefix, d]);
  const da = a.delete(1), db = b.delete(1);
  const ra = run(a, 1, "forward", "p"), rb = run(b, 1, "backward", "q");
  const expected = ["A", "C", ...(ids[0] < ids[1]
    ? [...ra.tokens, ...rb.tokens] : [...rb.tokens, ...ra.tokens]), "D"];
  for (const schedule of interleave([da, ...ra.messages], [db, ...rb.messages])) {
    const observer = doc(`competing-${fresh++}`, [...prefix, c, d]);
    assert.deepEqual(observer.state, ["A", "B", "C", "D"]);
    observer.receive(schedule);
    assert.deepEqual(observer.state, expected);
    contiguous(observer.state, ra.tokens); contiguous(observer.state, rb.tokens);
    snapshot(observer);
    stats.case2CompetingRunDeliveries++;
  }
}

// Preserve the useful reverse-boundary rule where it really applies: A and
// the right boundaries are independently inserted positions. Every author
// knows A and only its own chosen boundary. Thus all three runs compete after
// A, unlike Case 1/Case 2. Check distinct boundaries, a shared bucket, and end.
for (const targets of [[1, 2, 3], [1, 2, 2], [1, 2, null]]) {
  const tokens = ["A", "B", "C", "D"];
  const anchors = tokens.map((token, i) => doc(String(i)).insert(0, token));
  const branches = targets.map((target, i) => {
    const author = doc(`r${i}`, target === null ? [anchors[0]] : [anchors[0], anchors[target]]);
    return { target, sender: `r${i}`, ...run(author, 1, i === 1 ? "backward" : "forward", `r${i}-`) };
  });
  const ordered = [...branches].sort((a, b) =>
    (b.target ?? 4) - (a.target ?? 4) || a.sender.localeCompare(b.sender));
  const expected = ["A", ...ordered.flatMap(branch => branch.tokens), "B", "C", "D"];
  for (const firstTwo of interleave(branches[0].messages, branches[1].messages)) {
    for (const schedule of interleave(firstTwo, branches[2].messages)) {
      const observer = doc(`buckets-${fresh++}`, anchors);
      observer.receive(schedule);
      assert.deepEqual(observer.state, expected);
      for (const branch of branches) contiguous(observer.state, branch.tokens);
      stats.externalBucketDeliveries++;
    }
  }
}
console.log(JSON.stringify(stats));
console.log("PASS: bounded live-gap/run/ghost contracts. This is NOT raw N7, maximal non-interleaving, or a completeness proof.");
