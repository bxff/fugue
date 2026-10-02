// A required composition check, currently FAILING. Neutral remote history must
// remain neutral when another, surviving remote operation overlaps it.
// Enumerate schedules and independent-origin contexts; no random generation.
import assert from "node:assert/strict";
import { NormalizedBoundaryReplica as Replica } from "./normalized_boundary_replica.js";

const receive = (d, frames) => frames.forEach(frame => d.receive(frame));
function doc(id, frames = []) { const d = new Replica(id); receive(d, frames); return d; }
function inserted(d, index, value) { d.insert(index, value); return d.publish(); }
function* subsets(items) {
  for (let mask = 0; mask < 2 ** items.length; mask++) yield items.filter((_, i) => mask & (1 << i));
}
function* schedules(prefix = [], rest = ["insert", "delete", "ghost", "eraseGhost", "survivor"]) {
  if (!rest.length) { yield prefix; return; }
  for (const event of rest) {
    if (event === "delete" && !prefix.includes("insert")) continue;
    if (event === "eraseGhost" && !prefix.includes("ghost")) continue;
    yield* schedules([...prefix, event], rest.filter(item => item !== event));
  }
}
const stats = { comparisons: 0, failures: 0, withoutSurvivorFailures: 0, examples: [] };
for (let n = 1; n <= 3; n++) {
  const bases = Array.from({ length: n }, (_, i) => ({ value: String.fromCharCode(65 + i),
    frames: inserted(doc(String(i)), 0, String.fromCharCode(65 + i)) }));
  for (const known of subsets(bases)) for (const target of known) {
    for (const witnessKnown of subsets(bases)) for (let gap = 0; gap <= witnessKnown.length; gap++) {
      const witness = inserted(doc("4", witnessKnown.flatMap(item => item.frames)), gap, "X");
      for (const schedule of [...schedules([], ["insert", "delete", "ghost", "eraseGhost"]), ...schedules()]) {
        const clean = doc("6", known.flatMap(item => item.frames));
        const noisy = doc("6", known.flatMap(item => item.frames));
        const owner = doc("8"), G = inserted(owner, 0, "g");
        owner.delete(0); const deletion = owner.publish();
        const H = schedule.includes("survivor") ? inserted(doc("9"), 0, "H") : [];
        for (const event of schedule) {
          if (event === "ghost") receive(noisy, G);
          else if (event === "eraseGhost") receive(noisy, deletion);
          else if (event === "survivor") { receive(clean, H); receive(noisy, H); }
          else if (event === "insert") {
            const i = clean.values.indexOf(target.value), j = noisy.values.indexOf(target.value);
            assert.equal(clean.values[i - 1] ?? null, noisy.values[j - 1] ?? null,
              "the local insertion must not actually use g as an origin");
            clean.insert(i, "Y"); noisy.insert(j, "Y");
          } else {
            clean.delete(clean.values.indexOf(target.value));
            noisy.delete(noisy.values.indexOf(target.value));
          }
        }
        assert.deepEqual(clean.values, noisy.values, "local surviving states should agree");
        const prefix = [...bases.flatMap(item => item.frames), ...witness, ...H];
        const a = doc("observer", [...prefix, ...clean.publish()]);
        const b = doc("observer", [...prefix, ...G, ...deletion, ...noisy.publish()]);
        stats.comparisons++;
        if (JSON.stringify(a.values) !== JSON.stringify(b.values)) {
          stats.failures++;
          if (!schedule.includes("survivor")) stats.withoutSurvivorFailures++;
          if (stats.examples.length < 3) stats.examples.push({
            base: bases.map(item => item.value).join(""), known: known.map(item => item.value).join(""),
            target: target.value, witnessKnown: witnessKnown.map(item => item.value).join(""), gap,
            schedule, clean: a.values.join(""), noisy: b.values.join("") });
        }
      }
    }
  }
}
console.log(JSON.stringify(stats, null, 2));
assert.equal(stats.failures, 0,
  "an inert remote component must stay neutral inside a non-neutral receive interval");
