// Lost left-origin grouping: a representation regression, not an impossibility
// result for live origins or a derivation of N7. No edit-order equivalence, snapshot,
// publication rule, or rewriting of existing origins participates in the test.
import assert from "node:assert/strict";
import { CRuntime } from "@collabs/collabs";
import { checkOriginForestOrder } from "./fuzz_tombstone_properties.js";
import { loadPublishedNextLiveProbe } from "./published_next_live_probe.js";

const option = process.argv.indexOf("--module");
const literalPatch = process.argv.includes("--published-next-live");
assert.ok(!literalPatch || option === -1, "Choose --module OR --published-next-live");
const moduleName = literalPatch ? "published + next-live lookup only"
  : option === -1 ? "fugue-max-simple" : process.argv[option + 1];
const ListClass = literalPatch ? await loadPublishedNextLiveProbe()
  : (await import(moduleName)).FugueMaxSimple;
const START = "<start>";
const END = "<end>";

function readInsert(message) {
  const text = new TextDecoder().decode(message);
  const start = text.indexOf('{"type":"insert"');
  assert.notEqual(start, -1);
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    if (text[i] === "{") depth++;
    if (text[i] === "}" && --depth === 0) return JSON.parse(text.slice(start, i + 1));
  }
  throw new Error("Missing insertion payload");
}

function run(xID, yID) {
  const characters = new Map();
  const tokensByID = new Map();
  function make(id) {
    const runtime = new CRuntime({ debugReplicaID: id });
    const updates = [];
    runtime.on("Send", ({ message }) => updates.push(message));
    const list = runtime.registerCollab("array", (init) => new ListClass(init));
    return {
      runtime,
      get values() { return [...list.values()]; },
      insert(index, token) {
        const before = this.values;
        runtime.transact(() => list.insert(index, token));
        const update = updates.shift();
        const op = readInsert(update);
        const ro = op.side === "L" ? op.parent : op.rightOrigin;
        const encodedRightOrigin = ro === null ? END : tokensByID.get(JSON.stringify(ro));
        assert.notEqual(encodedRightOrigin, undefined);
        tokensByID.set(JSON.stringify(op.id), token);
        characters.set(token, {
          token,
          leftOrigin: index === 0 ? START : before[index - 1],
          rightOrigin: before[index] ?? END,
          encodedRightOrigin,
        });
        return update;
      },
      delete(index) {
        runtime.transact(() => list.delete(index, 1));
        return updates.shift();
      },
    };
  }

  const base = make("a");
  const a = base.insert(0, "A");
  const b = base.insert(1, "B");
  const fork = (id) => {
    const doc = make(id);
    doc.runtime.receive(a);
    doc.runtime.receive(b);
    return doc;
  };
  // C and D are concurrent live continuations of B, with C < D by ID.
  const c = fork("c").insert(2, "C");
  const d = fork("d").insert(2, "D");
  const deletion = base.delete(1);

  // Both authors know the SAME deletion before inserting. Each sees a
  // different surviving continuation: AC or AD. Neither sees the other's edit.
  const xAuthor = fork(xID);
  xAuthor.runtime.receive(deletion);
  xAuthor.runtime.receive(c);
  assert.deepEqual(xAuthor.values, ["A", "C"]);
  const x = xAuthor.insert(1, "X");
  const yAuthor = fork(yID);
  yAuthor.runtime.receive(deletion);
  yAuthor.runtime.receive(d);
  assert.deepEqual(yAuthor.values, ["A", "D"]);
  const y = yAuthor.insert(1, "Y");

  const merged = fork("merge");
  for (const update of [c, d, deletion, x, y]) merged.runtime.receive(update);
  const state = merged.values;
  assert.ok(state.indexOf("C") < state.indexOf("D"));
  const trace = {
    seed: "minimal-next-live-ro-order/trace/0",
    generation: { module: moduleName, steps: 0, clients: 6 },
    commands: [],
    characters,
    logs: new Map([["merge", [{ commandIndex: 0, state }]]]),
  };
  const violation = checkOriginForestOrder(trace);
  return {
    xID, yID,
    result: state.join(""),
    origins: Object.fromEntries(["B", "C", "D", "X", "Y"].map((t) => [t, characters.get(t)])),
    violation: violation?.witness ?? null,
  };
}

const results = [run("m", "z"), run("z", "m")];
console.log(JSON.stringify({ implementation: moduleName, results }, null, 2));
assert.ok(results.every((r) => r.violation === null),
  "same-LO right-origin forest roots must preserve reverse external-RO order");
