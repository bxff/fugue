// CASE 1 — Live-RO ordering cycle. Diagnostic reproduction, not a semantic
// pass for a candidate that returns AXCD while failing the old RO comparison.
// Local placement + established survivor order +
// unchanged reverse-RO root ordering cannot all hold for the chosen live ROs.
// No N7/edit commutation, snapshot, or ghost equivalence is asserted.
import assert from "node:assert/strict";
import { CRuntime } from "@collabs/collabs";
import { FugueMaxSimple as Published } from "fugue-max-canonical";
import { loadPublishedNextLiveProbe } from "./published_next_live_probe.js";
import { checkOriginForestOrder } from "./fuzz_tombstone_properties.js";

const START = "<start>";
const END = "<end>";
function assertStableSurvivors(before, after) {
  const beforeSet = new Set(before);
  const afterSet = new Set(after);
  assert.deepEqual(after.filter((token) => beforeSet.has(token)),
    before.filter((token) => afterSet.has(token)), "Existing survivors must not reorder");
}
function readInsert(bytes) {
  // Probe tokens are single letters, so no braces occur in JSON strings.
  const text = new TextDecoder().decode(bytes);
  const start = text.indexOf('{"type":"insert"');
  assert.notEqual(start, -1);
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    if (text[i] === "{") depth++;
    if (text[i] === "}" && --depth === 0) return JSON.parse(text.slice(start, i + 1));
  }
  throw new Error("Missing insertion payload");
}

function run(ListClass, label) {
  const characters = new Map();
  const tokensByID = new Map();
  function doc(id) {
    const runtime = new CRuntime({ debugReplicaID: id });
    const pending = [];
    runtime.on("Send", ({ message }) => pending.push(message));
    const list = runtime.registerCollab("array", (init) => new ListClass(init));
    return {
      receive(message) {
        const before = this.state;
        runtime.receive(message);
        assertStableSurvivors(before, this.state);
      },
      get state() { return [...list.values()]; },
      insert(index, token) {
        const before = this.state;
        runtime.transact(() => list.insert(index, token));
        assertStableSurvivors(before, this.state);
        const message = pending.shift();
        assert.equal(pending.length, 0);
        const op = readInsert(message);
        const ro = op.side === "L" ? op.parent : op.rightOrigin;
        const encodedRightOrigin = ro === null ? END : tokensByID.get(JSON.stringify(ro));
        assert.notEqual(encodedRightOrigin, undefined);
        const liveRO = op.side === undefined && op.leftOrigin !== undefined ? op.rightOrigin : op.liveRightOrigin;
        const declaredLiveRightOrigin = liveRO === undefined ? undefined
          : liveRO === null ? END : tokensByID.get(JSON.stringify(liveRO));
        if (liveRO !== undefined) {
          assert.equal(declaredLiveRightOrigin, before[index] ?? END);
        }
        characters.set(token, {
          token, leftOrigin: before[index - 1] ?? START, encodedRightOrigin,
          declaredLiveRightOrigin,
        });
        tokensByID.set(JSON.stringify(op.id), token);
        return message;
      },
      delete(index) {
        const before = this.state;
        runtime.transact(() => list.delete(index, 1));
        assertStableSurvivors(before, this.state);
        const message = pending.shift();
        assert.equal(pending.length, 0);
        return message;
      },
    };
  }

  const a = doc("a").insert(0, "A");
  const left = doc("b");
  left.receive(a);
  const b = left.insert(1, "B");
  const c = left.insert(2, "C");
  const right = doc("d");
  right.receive(a);
  const d = right.insert(1, "D");

  // This real observer establishes C<D before X exists or B is deleted.
  // Delete-free FugueMax keeps the forward-typed BC run ahead of D.
  const observer = doc("observer");
  for (const update of [a, b, c, d]) observer.receive(update);
  const earlier = observer.state;
  assert.equal(earlier.join(""), "ABCD");

  // The editing author has not seen D. Deleting B leaves AC, so insertion at
  // index 1 requires X<C. Both C and D survive the entire experiment.
  const editor = doc("x");
  for (const update of [a, b, c]) editor.receive(update);
  const deletion = editor.delete(1);
  assert.equal(editor.state.join(""), "AC");
  const x = editor.insert(1, "X");
  const local = editor.state;
  assert.equal(local.join(""), "AXC");
  observer.receive(deletion);
  const afterDeletion = observer.state;
  assert.equal(afterDeletion.join(""), "ACD");
  observer.receive(x);
  editor.receive(d);
  const merged = observer.state;
  assert.deepEqual(editor.state, merged);
  assert.equal(merged.join(""), "AXCD");

  // Actual operation dependencies form A -> B -> C -> delete(B) -> X;
  // D depends only on A. These are all five topological delivery orders.
  const chain = [
    { name: "A", update: a }, { name: "B", update: b },
    { name: "C", update: c }, { name: "delete B", update: deletion },
    { name: "X", update: x },
  ];
  const deliveries = [];
  for (let i = 1; i <= chain.length; i++) {
    const schedule = [...chain.slice(0, i), { name: "D", update: d }, ...chain.slice(i)];
    const replay = doc(`schedule-${i}`);
    const states = [];
    for (const { name, update } of schedule) {
      replay.receive(update); // Also checks survivor stability at every step.
      states.push({ delivered: name, state: replay.state.join("") });
    }
    assert.equal(replay.state.join(""), "AXCD");
    deliveries.push(states);
  }

  const trace = {
    seed: "live-ro-ordering-cycle/trace/0", commands: [], characters,
    generation: { module: label, steps: 0, clients: 5 },
    logs: new Map([["observer", [{ commandIndex: 0, state: merged }]]]),
  };
  const violation = checkOriginForestOrder(trace);
  // V1's stored position B is not its recorded live RO C. Check the latter
  // separately so a passing structural comparison cannot hide the same cycle.
  const hasDeclaredLiveRO = [...characters.values()].every((info) =>
    info.declaredLiveRightOrigin !== undefined);
  const declaredLiveROViolation = hasDeclaredLiveRO ? checkOriginForestOrder({
    ...trace, characters: new Map([...characters].map(([token,info]) => [token,{
      ...info, encodedRightOrigin: info.declaredLiveRightOrigin,
    }])),
  }) : null;
  return { label, earlier: earlier.join(""), local: local.join(""),
    observerTimeline: [earlier, afterDeletion, merged].map((state) => state.join("")),
    merged: merged.join(""), origins: Object.fromEntries(characters),
    deliveries, violation: violation?.witness ?? null,
    violationOriginConvention:"encoded structural reference",
    declaredLiveROCheck: hasDeclaredLiveRO ? {
      applicable:true, violation:declaredLiveROViolation?.witness ?? null,
    } : {applicable:false} };
}

const baseline = run(Published, "published FugueMax");
const patched = run(await loadPublishedNextLiveProbe(), "published + next-live lookup only");
// Additional candidate check: run the same fixed history and all five delivery
// schedules. The raw-live-RO oracle may still fail under a revised contract;
// report that difference rather than relabeling it as a published-rule pass.
const moduleIndex = process.argv.indexOf("--module");
const requirePlacement = process.argv.includes("--require-placement");
if (requirePlacement) assert.notEqual(moduleIndex, -1, "--require-placement requires an explicit candidate --module");
if (moduleIndex !== -1) {
  const moduleName = process.argv[moduleIndex + 1];
  const candidate = run((await import(moduleName)).FugueMaxSimple, moduleName);
  console.log(JSON.stringify({caseName:"Case 1 — Live-RO ordering cycle",
    diagnosticOnly:!requirePlacement,
    ...(requirePlacement ? {contract:"authored placement and stable survivors; old live-RO comparison not required", placementPass:true} : {}),
    generalResolutionEstablished:false, candidate}, null, 2));
}
assert.equal(baseline.origins.X.encodedRightOrigin, "B");
assert.equal(baseline.violation, null);
assert.equal(patched.origins.X.encodedRightOrigin, "C");
assert.equal(patched.origins.X.leftOrigin, "A");
assert.equal(patched.origins.D.leftOrigin, "A");
assert.equal(patched.origins.D.encodedRightOrigin, END);
assert.equal(patched.origins.C.leftOrigin, "B");
assert.notEqual(patched.violation, null);

function forestRoot(result, token) {
  const lo = result.origins[token].leftOrigin;
  while (result.origins[result.origins[token].encodedRightOrigin]?.leftOrigin === lo) {
    token = result.origins[token].encodedRightOrigin;
  }
  return token;
}
assert.equal(forestRoot(baseline, "X"), "B");
assert.equal(forestRoot(baseline, "D"), "D");
assert.equal(forestRoot(patched, "X"), "X");
assert.equal(forestRoot(patched, "D"), "D");

// Independently of tree layout or implementation: enumerate every order of
// the three surviving tokens participating in the constraints.
const orders = ["XCD", "XDC", "CXD", "CDX", "DXC", "DCX"];
const constraints = [
  { before: "X", after: "C", reason: "requested insertion into AC" },
  { before: "C", after: "D", reason: "earlier observed ABCD; survivors cannot reorder" },
  { before: "D", after: "X", reason: "same-LO roots: RO(D)=END > RO(X)=C" },
];
const satisfy = (edges) => orders.filter((order) => edges.every(({ before, after }) =>
  order.indexOf(before) < order.indexOf(after)));
assert.deepEqual(satisfy(constraints), []);
for (let i = 0; i < constraints.length; i++) {
  assert.ok(satisfy(constraints.filter((_, j) => i !== j)).length > 0);
}
console.log(JSON.stringify({ baseline, patched, constraints, satisfyingOrders: [] }, null, 2));
console.log("CASE 1 DIAGNOSTIC: X<C<D<X is unsatisfiable. Reproducing this conflict is NOT a candidate semantic pass. N7 was not assumed.");
if (requirePlacement) console.log("CASE 1 PLACEMENT PASS: AXCD in all five deliveries. The revised contract does NOT require D<X. This is not a maximal-NI or N7 pass.");
