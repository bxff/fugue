// Deterministic exploration of causal histories, NOT edit-order equivalence.
// Each operation can see any causally closed subset of previous operations.
// No N7, ghost-pair transformation, normalizer, or random generation is used.
// The clumping sensors use authored origins, not storage parents. Retained
// tombstones count as prior origin references/obstructions; deleted endpoints
// themselves are not required to have visible adjacency.
import assert from "node:assert/strict";
import { CRuntime } from "@collabs/collabs";

const args = process.argv.slice(2);
const option = (name, fallback) => args.includes(name) ? args[args.indexOf(name) + 1] : fallback;
const depth = Number(option("--depth", "4"));
const maxFailures = Number(option("--max-failures", "3"));
const writers = Number(option("--writers", "0"));
assert.ok(Number.isInteger(depth) && depth >= 1 && depth <= 6);
assert.ok(Number.isInteger(writers) && writers >= 0 && writers <= 3);
const { FugueMaxSimple: List } = await import(option("--module", "./next_live_boundary_prototype.js"));
const compareScan = args.includes("--compare-scan");
const Scan = compareScan ? (await import("./live_ro_scan_collabs.js")).FugueMaxSimple : null;
const stats = { histories: 0, authoredViews: 0, schedules: 0, snapshots: 0,
  forwardPremises: 0, backwardPremises: 0, concurrentTieChecks: 0,
  externalReverseChecks: 0, ancestryChecks: 0, ancestryMismatches: [], failures: [] };

function makeDoc(id, events = []) {
  const runtime = new CRuntime({ debugReplicaID: id });
  const list = runtime.registerCollab("array", init => new List(init));
  const scanList = compareScan ? runtime.registerCollab("scan", init => new Scan(init)) : null;
  const out = [];
  runtime.on("Send", ({ message }) => out.push(message));
  for (const event of events) runtime.receive(event.message);
  return { runtime, list, scanList, out, get visible() {
    const result = [...list.values()];
    if (scanList) assert.deepEqual([...scanList.values()], result, "flat scan and V2 visible orders differ");
    return result;
  } };
}
function editDoc(doc, kind, index, token) {
  doc.runtime.transact(() => {
    for (const list of [doc.list, doc.scanList].filter(Boolean)) {
      if (kind === "insert") list.insert(index, token);
      else list.delete(index, 1);
    }
  });
}
function makeAuthor(actor, events, mask) {
  // Resume own history by replaying the local calls at their original causal
  // contexts. Receiving one's own frames into a fresh same-ID runtime is not
  // a valid substitute for that author history.
  const d = makeDoc(actor); let known = 0;
  function learn(target) {
    for (let i = 0; i < events.length; i++) if ((target & (1 << i)) && !(known & (1 << i))) {
      assert.notEqual(events[i].actor, actor);
      d.runtime.receive(events[i].message); known |= 1 << i;
    }
  }
  for (let i = 0; i < events.length; i++) if ((mask & (1 << i)) && events[i].actor === actor) {
    const e = events[i]; learn(e.dependencies); assert.deepEqual(d.visible, e.before);
    editDoc(d, e.kind, e.index, e.token);
    assert.deepEqual(d.out.shift(), e.message, "same local causal history must reproduce its message");
    known |= 1 << i;
  }
  learn(mask); return d;
}
function retained(doc) {
  const result = [];
  function walk(node) {
    for (const child of node.leftChildren) walk(child);
    if (node !== doc.list.tree.root) {
      // Published deletion clears node.value; identity and insertion metadata
      // remain. Do not mistake removing a value for moving the tombstone.
      result.push(doc.list.insertions.get(JSON.stringify([node.id.sender, node.id.counter])).value);
    }
    for (const child of node.rightChildren) walk(child);
  }
  walk(doc.list.tree.root);
  if (doc.scanList) {
    assert.deepEqual(doc.scanList.scan.items.map(item => item.value), result,
      "flat scan and V2 retained orders differ");
    for (const op of doc.list.insertions.values()) {
      const scanOp = doc.scanList.scan.item(op.id);
      assert.deepEqual(scanOp.leftOrigin, op.leftOrigin.sender === "" ? null : op.leftOrigin,
        "flat scan must preserve the authored LO, not substitute its derived scan reference");
      assert.deepEqual(scanOp.rightOrigin, op.liveRightOrigin, "authored live ROs differ");
    }
  }
  return result;
}
function closed(events, mask) {
  return events.every((e, i) => !(mask & (1 << i)) || (e.dependencies & mask) === e.dependencies);
}
function brief(events) { return events.map(({ message, ...event }) => event); }
function verify(doc, events) {
  const all = retained(doc), visible = doc.visible;
  const position = new Map(all.map((token, i) => [token, i]));
  const insertions = events.filter(e => e.kind === "insert");
  const byToken = new Map(insertions.map(e => [e.token, e]));
  const encoded = new Map([...doc.list.insertions.values()].map(op => [op.value, op]));
  function descendant(token, ancestor) {
    if (ancestor === null) return true;
    for (let cursor = token; cursor !== null; cursor = byToken.get(cursor)?.lo ?? null) {
      if (cursor === ancestor) return true;
    }
    return false;
  }
  for (const e of insertions) {
    assert.ok(e.lo === null || position.get(e.lo) < position.get(e.token), "authored LO bound lost");
    assert.ok(e.ro === null || position.get(e.token) < position.get(e.ro), "authored RO bound lost");
    // Investigate whether the storage decision has an equivalent description
    // using authored origins alone. A mismatch is recorded separately: this
    // proposed characterization is not itself the correctness oracle.
    const semanticInside = e.ro !== null && descendant(e.ro, e.lo);
    stats.ancestryChecks++;
    if ((encoded.get(e.token).side === "L") !== semanticInside && stats.ancestryMismatches.length < 3) {
      stats.ancestryMismatches.push({ token: e.token, lo: e.lo, ro: e.ro, semanticInside, events: brief(events) });
    }
    for (const other of insertions) {
      if (e.token < other.token && e.lo === other.lo && e.ro !== other.ro &&
          !semanticInside && !(other.ro !== null && descendant(other.ro, other.lo))) {
        const a = e.ro === null ? Infinity : position.get(e.ro);
        const b = other.ro === null ? Infinity : position.get(other.ro);
        stats.externalReverseChecks++;
        assert.equal(position.get(e.token) < position.get(other.token), a > b,
          "reverse ordering lost between external boundaries with a shared authored LO");
      }
      if (e.actor >= other.actor || e.lo !== other.lo || e.ro !== other.ro) continue;
      const i = events.indexOf(e), j = events.indexOf(other);
      if ((e.dependencies & (1 << j)) || (other.dependencies & (1 << i))) continue;
      stats.concurrentTieChecks++;
      assert.ok(position.get(e.token) < position.get(other.token), "concurrent identical-origin ID order lost");
    }
    if (!visible.includes(e.token)) continue;
    if (e.lo !== null && visible.includes(e.lo) && !insertions.some(other =>
      other.lo === e.lo && position.get(other.token) < position.get(e.token))) {
      stats.forwardPremises++;
      if (visible.indexOf(e.lo) + 1 !== visible.indexOf(e.token)) return {
        property: "forward adjacency", pair: [e.lo, e.token], all, visible };
    }
    if (e.ro !== null && visible.includes(e.ro) && !insertions.some(other =>
      other.ro === e.ro && position.get(other.token) > position.get(e.token))) {
      const obstruction = e.lo !== byToken.get(e.ro).lo && all.some(token =>
        (e.lo === null || position.get(e.lo) < position.get(token)) &&
        position.get(token) < position.get(e.ro) && !descendant(token, e.lo));
      if (!obstruction) {
        stats.backwardPremises++;
        if (visible.indexOf(e.token) + 1 !== visible.indexOf(e.ro)) return {
          property: "backward adjacency without an authored-LO obstruction",
          pair: [e.token, e.ro], all, visible };
      }
    }
  }
  return null;
}
function reverseTopological(events) {
  const result = []; let known = 0;
  while (result.length < events.length) {
    const index = events.findLastIndex((e, i) => !(known & (1 << i)) &&
      (e.dependencies & known) === e.dependencies);
    assert.notEqual(index, -1);
    result.push(events[index]); known |= 1 << index;
  }
  return result;
}
function explore(events = [], priorOrder = []) {
  if (stats.failures.length >= maxFailures) return;
  if (events.length) {
    stats.histories++;
    try {
      const observer = makeDoc("observer", events), order = retained(observer);
      assert.deepEqual(order.filter(token => priorOrder.includes(token)), priorOrder,
        "new operations reversed established retained order");
      const failure = verify(observer, events);
      if (failure) stats.failures.push({ ...failure, events: brief(events) });
      const reverse = makeDoc("reverse", reverseTopological(events));
      assert.deepEqual(retained(reverse), order, "causal delivery order changes retained order");
      assert.deepEqual(reverse.visible, observer.visible); stats.schedules += 2;
      const restored = makeDoc("restored"); restored.runtime.load(observer.runtime.save());
      assert.deepEqual(retained(restored), order, "snapshot changes retained order");
      assert.deepEqual(restored.visible, observer.visible); stats.snapshots++;
      priorOrder = order;
    } catch (error) {
      stats.failures.push({ property: error.message, events: brief(events) });
    }
  }
  if (events.length === depth || stats.failures.length >= maxFailures) return;
  for (let mask = 0; mask < 2 ** events.length; mask++) {
    if (!closed(events, mask)) continue;
    const actors = writers ? Array.from({ length: writers }, (_, i) => `a${i}`) : [`a${events.length}`];
    for (const actor of actors) {
      if (events.some((e, i) => e.actor === actor && !(mask & (1 << i)))) continue;
      const view = makeAuthor(actor, events, mask).visible; stats.authoredViews++;
      for (const kind of ["insert", "delete"]) {
        for (let index = 0; index < view.length + (kind === "insert" ? 1 : 0); index++) {
          const author = makeAuthor(actor, events, mask);
          const event = { actor, kind, index, dependencies: mask, before: [...view] };
          if (kind === "insert") {
            Object.assign(event, { token: `e${events.length}`, lo: view[index - 1] ?? null, ro: view[index] ?? null });
            editDoc(author, "insert", index, event.token);
            assert.deepEqual(author.visible, [...view.slice(0, index), event.token, ...view.slice(index)]);
          } else {
            event.token = view[index];
            editDoc(author, "delete", index);
            assert.deepEqual(author.visible, view.filter((_, i) => i !== index));
          }
          assert.equal(author.out.length, 1); event.message = author.out[0];
          explore([...events, event], priorOrder);
          if (stats.failures.length >= maxFailures) return;
        }
      }
    }
  }
}
explore();
console.log(JSON.stringify({ depth, writers: writers || "fresh author per operation", compareScan, ...stats }, null, 2));
assert.equal(stats.failures.length, 0,
  "candidate contract failure: inspect feasibility and origins before claiming a new semantic counterexample");
