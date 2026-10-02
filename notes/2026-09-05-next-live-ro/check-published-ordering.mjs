// Bounded diagnostic search, not a proof. Includes retained deleted nodes
// when checking the direct RO-comparison condition in the published baseline.
import assert from "node:assert/strict";
import { FugueMaxSimple as Published } from "fugue-max-canonical";
import {
  generateTrace, checkOriginForestOrder, checkStepProjection,
  checkConvergence, checkForwardNonInterleaving,
} from "../../fugue-interleave/fuzz_tombstone_properties.js";

const args = process.argv.slice(2);
const argument = (name, fallback) => {
  const index = args.indexOf(name);
  return index < 0 ? fallback : args[index + 1];
};
const traces = Number(argument("--traces", "2000"));
const steps = Number(argument("--steps", "70"));
const clients = Number(argument("--clients", "4"));
assert.ok(Number.isSafeInteger(traces) && traces > 0);
assert.ok(Number.isSafeInteger(steps) && steps > 0);
assert.ok(Number.isSafeInteger(clients) && clients >= 2);
const seed = argument("--seed", "published-origin-choice-2026-09-06");

// Observe the original integration without changing any of its operations.
class ObservedPublished extends Published {
  static reset() {
    this.tokens = new Map();
    this.history = new Map();
  }
  receivePrimitive(message, meta) {
    const op = JSON.parse(typeof message === "string" ? message : new TextDecoder().decode(message));
    if (op.type === "insert") ObservedPublished.tokens.set(JSON.stringify(op.id), op.value);
    super.receivePrimitive(message, meta);
    const state = [];
    const visit = (node) => {
      for (const child of node.leftChildren) visit(child);
      if (node !== this.tree.root) {
        const token = ObservedPublished.tokens.get(JSON.stringify(node.id));
        assert.notEqual(token, undefined);
        state.push(token); // Retain deleted tokens, whose node.value is null.
      }
      for (const child of node.rightChildren) visit(child);
    };
    visit(this.tree.root);
    const actor = this.runtime.replicaID;
    if (!ObservedPublished.history.has(actor)) ObservedPublished.history.set(actor, []);
    const events = ObservedPublished.history.get(actor);
    events.push({ commandIndex: events.length, state });
  }
}

const counts = { visibleROOrder: 0, retainedROOrder: 0, stepProjection: 0,
  convergence: 0, conservativeForwardNI: 0 };
const options = { module: "fugue-max-canonical", steps, clients };
let firstFailure = null;
for (let i = 0; i < traces; i++) {
  ObservedPublished.reset();
  const trace = generateTrace(ObservedPublished, `${seed}/trace/${i}`, options);
  const checks = {
    visibleROOrder: checkOriginForestOrder(trace),
    retainedROOrder: checkOriginForestOrder({ ...trace, logs: ObservedPublished.history }),
    stepProjection: checkStepProjection(trace),
    convergence: checkConvergence(trace),
    conservativeForwardNI: checkForwardNonInterleaving(trace),
  };
  for (const [name, failure] of Object.entries(checks)) {
    if (failure !== null) {
      counts[name]++;
      firstFailure ??= { sensor: name, traceIndex: i, failure };
    }
  }
  if ((i + 1) % 500 === 0) console.error(`Checked ${i + 1}/${traces}`);
}
console.log(JSON.stringify({ seed, traces, ...options, counts, firstFailure,
  scope: "Fixed operation histories; no N7, ghost equivalence, or snapshot premise. Finite search only." }, null, 2));
if (firstFailure !== null) process.exitCode = 1;
