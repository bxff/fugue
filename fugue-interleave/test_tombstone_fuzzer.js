// Unit tests for the generalized sensors. These are checker tests, not CRDT
// scenario tests: they pin conservative handling of deleted/future siblings and
// the observed-order closure used by PR #36's method.

import assert from "node:assert/strict";
import { FugueMaxSimple as PublishedFugueMax } from "fugue-max-canonical";
import { FugueMaxSimple as CurrentFugueMax } from "fugue-max-simple";
import { FugueSimple } from "fugue-simple";
import {
  checkBackwardNonInterleaving,
  checkForwardNonInterleaving,
  checkInsertDeleteCommutation,
  checkLocalGhostNeutrality,
  checkReferencedTombstone,
  checkReverseROBuckets,
  checkOriginForestOrder,
  checkSnapshotRoundTrip,
  checkStagedGhostNeutrality,
  generateTrace,
  replayWithInvisibleGhost,
} from "./fuzz_tombstone_properties.js";

const START = "<start>";
const END = "<end>";

function character(token, leftOrigin = START, rightOrigin = END) {
  return [token, { token, leftOrigin, rightOrigin }];
}

function event(state, commandIndex = 0, inserted = state.at(-1)) {
  return {
    commandIndex,
    local: true,
    action: { kind: "insert", token: inserted },
    state,
  };
}

function synthetic(characters, logs) {
  return {
    seed: "synthetic/trace/0",
    generation: { clients: logs.size, steps: 0, module: "synthetic" },
    commands: [],
    characters: new Map(characters),
    logs,
  };
}

// A deleted sibling that was visibly earlier means B was not the earliest
// left-origin child; it must continue to exempt B after deletion.
{
  const trace = synthetic([
    character("a"),
    character("b", "a"),
    character("c", "b"),
    character("x", "a"),
    character("y", "x"),
  ], new Map([["r0", [
    event(["a", "b", "c", "x", "y"], 0),
    { commandIndex: 1, local: true, action: { kind: "delete", token: "b" }, state: ["a", "c", "x", "y"] },
  ]]]));
  assert.equal(checkForwardNonInterleaving(trace), null);
}

// A sibling inserted only in the future cannot retroactively excuse an
// already-observed interleaving.
{
  const trace = synthetic([
    character("a"),
    character("b", "a"),
    character("c", "a"),
    character("x"),
  ], new Map([["r0", [
    event(["a", "x", "b"], 0, "b"),
    event(["a", "c", "x", "b"], 1, "c"),
  ]]]));
  assert.equal(checkForwardNonInterleaving(trace)?.sensor, "forward-non-interleaving");
}

// A sibling seen by another replica likewise cannot rewrite the first
// replica's earlier state.
{
  const trace = synthetic([
    character("a"),
    character("b", "a"),
    character("c", "a"),
    character("x"),
  ], new Map([
    ["r0", [event(["a", "x", "b"], 0, "b")]],
    ["r1", [event(["a", "c", "b"], 1, "c")]],
  ]));
  assert.equal(checkForwardNonInterleaving(trace)?.sensor, "forward-non-interleaving");
}

// When a delivered/deleted sibling has no provable order relative to B, the
// checker must accept instead of inventing a total order.
{
  const trace = synthetic([
    character("a"),
    character("b", "a"),
    character("c", "a"),
    character("x"),
  ], new Map([["r0", [
    event(["c"], 0, "c"),
    event(["a", "x", "b"], 1, "b"),
  ]]]));
  assert.equal(checkForwardNonInterleaving(trace), null);
}

// Conversely, observed b<x and x<c prove b<c transitively, making the
// interleaving at a,z,b certain rather than unresolved.
{
  const trace = synthetic([
    character("a"),
    character("b", "a"),
    character("c", "a"),
    character("x"),
    character("z"),
  ], new Map([["r0", [
    event(["b", "x"], 0, "x"),
    event(["x", "c"], 1, "c"),
    event(["a", "z", "b"], 2, "b"),
  ]]]));
  assert.equal(checkForwardNonInterleaving(trace)?.sensor, "forward-non-interleaving");
}

// Backward checking is intentionally narrower: equal LOs make theorem 5
// impossible, while different LOs are conservatively left undecided.
{
  const equalOrigins = synthetic([
    character("l"),
    character("a", "l", "b"),
    character("b", "l"),
    character("x"),
  ], new Map([["r0", [event(["l", "a", "x", "b"], 0, "x")]]]));
  assert.equal(checkBackwardNonInterleaving(equalOrigins)?.sensor, "backward-non-interleaving");

  const differentOrigins = synthetic([
    character("l"),
    character("a", "l", "b"),
    character("b", START),
    character("x"),
  ], new Map([["r0", [event(["l", "a", "x", "b"], 0, "x")]]]));
  assert.equal(checkBackwardNonInterleaving(differentOrigins), null);
}

// Reverse sorting applies to forest ROOTS, not all same-LO items. B remains
// in the metadata even though it is deleted from both final visible states.
{
  const make = (state, tombstoneRO = false) => {
    const characters = [
      character("A"), character("B", "A"),
      character("C", "B"), character("D", "B"),
      character("X", "A", "C"), character("Y", "A", "D"),
    ].map(([token, info]) => [token, {
      ...info,
      encodedRightOrigin: tombstoneRO && (token === "X" || token === "Y")
        ? "B" : info.rightOrigin,
    }]);
    return synthetic(characters, new Map([["r0", [event(state)]]]));
  };
  assert.equal(checkOriginForestOrder(make(["A", "Y", "X", "C", "D"])), null);
  assert.equal(checkOriginForestOrder(make(["A", "X", "C", "Y", "D"]))?.sensor,
    "origin-forest-order");
  // Published X/Y with RO=B are internal to B's forest tree, not roots
  // with external ROs C/D. Either same-RO ID order is valid for this sensor.
  assert.equal(checkOriginForestOrder(make(["A", "X", "Y", "C", "D"], true)), null);
  assert.equal(checkOriginForestOrder(make(["A", "Y", "X", "C", "D"], true)), null);
}

// Integration smoke test: an independently generated arbitrary trace and an
// independently chosen ghost cut rediscover published FugueMax's root case.
{
  const options = { clients: 3, steps: 20 };
  const seed = "general-tombstone-traces-v1/trace/0";
  const trace = generateTrace(PublishedFugueMax, seed, options);
  const found = replayWithInvisibleGhost(
    PublishedFugueMax,
    trace,
    `${seed}/ghost/1`,
    1
  );
  assert.equal(found?.sensor, "ghost-neutrality");
  assert.notDeepEqual(found.witness.baseline, found.witness.withGhost);
  assert.equal(replayWithInvisibleGhost(
    CurrentFugueMax,
    generateTrace(CurrentFugueMax, seed, options),
    `${seed}/ghost/1`,
    1
  ), null);

  // This diagnostic no longer treats different internal buckets as a
  // semantic failure. Neither implementation exposes a visible variant for
  // this seed, so it is deliberately not part of the required profile.
  assert.equal(checkLocalGhostNeutrality(
    PublishedFugueMax,
    trace,
    `${seed}/local-ghost/0`,
    0
  ), null);
  assert.equal(checkLocalGhostNeutrality(
    CurrentFugueMax,
    generateTrace(CurrentFugueMax, seed, options),
    `${seed}/local-ghost/0`,
    0
  ), null);


  // Publication of the insert is not enough to make it permanently
  // meaningful. If a receiver makes no edit while it is visible, then a
  // separately published delete must make the pair neutral for later edits.
  assert.equal(checkStagedGhostNeutrality(
    PublishedFugueMax,
    trace,
    `${seed}/staged-ghost/0`,
    0
  )?.sensor, "staged-ghost-neutrality");
  assert.equal(checkStagedGhostNeutrality(
    CurrentFugueMax,
    generateTrace(CurrentFugueMax, seed, options),
    `${seed}/staged-ghost/0`,
    0
  ), null);

  // The converse is a safety control: an edit performed during that live
  // interval really references the token. It must survive, converge, and be a
  // pure late insertion. There is no Y<X requirement when Y's author did not
  // know the in-flight X; immutable FugueMax structure decides that order.
  assert.equal(checkReferencedTombstone(
    PublishedFugueMax,
    trace,
    `${seed}/referenced-tombstone/0`,
    0
  ), null);
  assert.equal(checkReferencedTombstone(
    CurrentFugueMax,
    generateTrace(CurrentFugueMax, seed, options),
    `${seed}/referenced-tombstone/0`,
    0
  ), null);

  // The second primary law was previously generated but never asserted. Raw
  // insert-then-delete and delete-then-insert at the same adjacent gap must
  // remain equivalent against the same concurrent witnesses. Published
  // FugueMax preserves the old B bucket; the current next-live projection does
  // not, so this is also a mutation test for the proposed simple repair.
  assert.equal(checkInsertDeleteCommutation(
    PublishedFugueMax,
    trace,
    `${seed}/commutation/0`,
    0
  ), null);
  assert.equal(checkInsertDeleteCommutation(
    CurrentFugueMax,
    generateTrace(CurrentFugueMax, seed, options),
    `${seed}/commutation/0`,
    0
  )?.sensor, "insert-delete-commutation");

  // The outer-bucket clause is the opposite kind of check: published
  // FugueMax must preserve descending RO buckets over the same arbitrary base.
  assert.equal(checkReverseROBuckets(
    PublishedFugueMax,
    trace,
    `${seed}/bucket/0`,
    0
  ), null);
  assert.equal(checkReverseROBuckets(
    FugueSimple,
    generateTrace(FugueSimple, seed, options),
    `${seed}/bucket/0`,
    0
  )?.sensor, "reverse-ro-buckets");
}

// Snapshot checking must consume arbitrary histories too. This independently
// generated history exposes next-live's new same-sender sibling ties; the
// published implementation passes this particular history (not every snapshot
// history: the wider search also found separate baseline restoration failures).
{
  const seed = "next-live-independent-review/trace/0";
  const options = { clients: 4, steps: 70 };
  assert.equal(checkSnapshotRoundTrip(
    PublishedFugueMax, generateTrace(PublishedFugueMax, seed, options)
  ), null);
  assert.equal(checkSnapshotRoundTrip(
    CurrentFugueMax, generateTrace(CurrentFugueMax, seed, options)
  )?.sensor, "snapshot-roundtrip");
}

{
  const seed = "next-live-ro-review/trace/3";
  const options = { clients: 4, steps: 70 };
  assert.equal(checkOriginForestOrder(generateTrace(PublishedFugueMax, seed, options)), null);
  assert.equal(checkOriginForestOrder(generateTrace(CurrentFugueMax, seed, options))?.sensor,
    "origin-forest-order");
}

console.log("generalized tombstone fuzzer: checker tests passed");
