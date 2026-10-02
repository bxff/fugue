# The candidate as an LO/RO list scan

2026-09-09. This is a flat-list implementation of the V2 placement candidate,
not an N7 repair, an unchanged YjsMod implementation, or a new claim of
algorithmic completeness.

For a manually stepped, from-scratch explanation of why the scan start differs from the
visible LO, open [the visual walkthrough](../../fugue-interleave/generated/scan-explained/index.html).
It keeps the receiver's character row in place while explaining each choice,
separates origin traversal from list scanning, and expands a two-level recursive
call. Case 2, Case 1, recursion, and a held-gap example are separate walkthroughs.
Nothing plays automatically; “Show every step below” provides a static view.
Regenerate it with
`node fugue-interleave/generate_scan_explanation.js` from the repository root.
The generator executes and asserts the shown histories against `LiveROScan`,
observing its actual `scanLeft` calls rather than copying placement logic;
it does not modify the algorithm or claim those examples prove general correctness.

Start with [live_ro_scan.js](../../fugue-interleave/live_ro_scan.js). It does
not import FugueMax or store a tree. The
[Collabs adapter](../../fugue-interleave/live_ro_scan_collabs.js) only supplies
message delivery and persistence for the existing harnesses.

## What an insertion contains

```js
{
  type: "insert",
  id: { sender, counter },
  value: "X",
  leftOrigin: L,  // actual live predecessor when the author inserted X
  rightOrigin: R  // actual live successor; null means end
}
```

There are no transmitted `parent`, `side`, or replacement-operation fields.
The list retains deleted items so references remain valid. Deletion marks an
item; it does not change its origins or reorder existing items.

## The one derived reference: scanLeft

**The authored LO and the scan's starting reference are different concepts.**

- If following R's authored LO chain reaches L, X belongs immediately before
  a boundary within that existing continuation. Use **R's scan-left reference**
  to scan among its predecessors.
- Otherwise the insertion competes after L using an external right boundary.
  Its scan-left reference is L itself.

This calculation uses immutable LO/RO records only. It never asks which items
are live on the receiving replica. The derived reference is cached locally,
but not transmitted or saved; loading reconstructs it from origins.

For `X=(A,C)` and `C=(B,end)`, scanLeft(X)=B. **LO(X) is still A.** B may be a
tombstone: using it as a coordinate in a retained sequence is not claiming the
author inserted after a live B. We must not silently rename this reference LO.

Why it is necessary: using raw LO=A directly with the same flat scan reproduces
Case 1's `AXCD`/`ADXC` delivery disagreement. The executable negative control
keeps that failure visible.

## How the scan chooses a position

Scan the retained sequence from scanLeft(X) toward RO(X):

- Content whose scan-left reference is earlier marks the end of this insertion's
  comparison context.
- A later scan-left reference indicates nested content; do not compare its ID
  directly with X's ID.
- Equal scan-left references are compared using right boundaries: later right
  boundaries go first; identical boundaries use deterministic IDs.

The scan can hold a candidate insertion position while examining nested
content. That allows it to pass an existing continuation as a unit rather than
inserting into its middle. See `destination` and `holding` in `integrate()`.
Same-author ties retain V2's later-counter-first rule; concurrent distinct
authors use ascending sender IDs.

## The two cases, using only origins and list positions

Both start with retained order `A B† C D` before X is integrated.

| | Case 1 | Case 2 |
|---|---|---|
| C's authored LO | B | B |
| D's authored LO | A | B |
| X's authored gap | (A,C) | (A,D) |
| X's scan-left reference | B | B |
| What the scan does | It has already reached C, so insert before C | Pass C, whose RO=end sorts before X's RO=D, then insert before D |
| Retained result | A B† X C D | A B† C X D |
| Visible result | AXCD | ACXD |

In Case 1, a D that arrives later also passes B's existing continuation,
including X and C. D does not move in front of X. The scan retains the same
result across the five tested causal delivery orders.

Neither case requires moving X's placement back before B. That was the rejected
ancestor-lifting behavior. B is the scan's left coordinate; **C or D remains
the actual right boundary**.

## Small standalone API

```js
import { LiveROScan } from "./live_ro_scan.js";

const alice = new LiveROScan("alice");
const bob = new LiveROScan("bob");

const insertion = alice.insert(0, "A"); // apply locally, return an operation
bob.integrate(insertion);              // deliver in causal order

const deletion = alice.delete(0);
bob.integrate(deletion);
console.log(alice.values, bob.values);  // [], []
```

Origins and earlier same-author insertion IDs must be present before delivery.
The plain class does not provide a network dependency queue; the Collabs
adapter provides causal delivery in the integration tests. Message and snapshot
formats differ from V2's tree representation. This is not wire compatible with
V2, native YjsMod, Yjs, or the published FugueMax package.

`save()` returns JSON-compatible data for JSON-compatible values. Load it into
a fresh instance with `load(snapshot)`. Loading restores insertion dependencies
before applying deletion marks and rebuilds the scan references. Restoring the
same writer identity requires retiring the old writer, not running two copies.

## Verification

[test_live_ro_scan.js](../../fugue-interleave/test_live_ro_scan.js) checks the
plain API without importing a Fugue implementation: all nine named-case
delivery schedules, external reverse ordering, idempotent insert delivery,
retained references, snapshot continuation, and the failing raw-LO negative
control. The existing strict Case 2 test also accepts this implementation,
without making it expose a fake tree API.

The existing depth-five live-gap suite passes on the flat implementation:
434 contexts, 33,764 run comparisons, 202,584 causal deliveries, 25,323 ghost
comparisons, 67,568 snapshot checks, and the separate external-boundary checks.
These are the existing placement controls, not insertion/deletion commutation.

The generalized history checker now has `--compare-scan`. Both implementations
receive the same editing history and causal frames. It compares:

- Visible and tombstone-inclusive order.
- Actual authored LO and live RO, normalizing only the start sentinel encoding.
- Both representations after snapshot restoration.
- Repeated same-author edits at their original causal contexts.

The scan's comparison reference is not fed to the authored-LO correctness
oracle. Matching the tree implementation is a translation check; it does not
independently establish that every semantic choice made by V2 is desirable.

Completed differential runs found no mismatches or contract failures:

| Histories | Bound | Result |
|---|---|---|
| 1,028,203 | Fresh author per operation, through six operations | Same visible/retained order, origins, and restored state |
| 2,162,898 | Two persistent authors, through six operations | Same visible/retained order, origins, and restored state |
| 71,184 | Two persistent authors, through five operations | Same results in the default test script |

The shorter two-author run is included in the longer bound; do not add it as
distinct extra coverage. Each history checks creation order and a reverse-eligible
topological order, not every possible network schedule. The fixed named-case
tests separately cover all nine schedules for those two histories.

```sh
npm run test:live-ro-scan
node check_live_boundary_histories.js --depth 6 --compare-scan
node check_live_boundary_histories.js --depth 6 --writers 2 --compare-scan
```

## Reference and differences

The integration scan was informed by Seph Gentle's
[pinned reference-crdts implementation](https://github.com/josephg/reference-crdts/blob/c539474087701c778c52b2974019f07c5bce8e23/crdts.ts).
Its identity and earlier anchor-substitution failure are recorded in
[SOURCES.md](SOURCES.md). This version independently supplies actual live-origin
generation, the derived scan-left translation, V2's total same-author tie-break,
deletion propagation, and dependency-aware persistence. It does not reuse the
reference's incomplete deletion-merge helper or claim unchanged YjsMod semantics.

The current scope is still placement and clumping. N7 and the separate
normalization experiment remain parked. Production `fugue-max-simple` was not
replaced, and bounded differential agreement is not a general equivalence proof.
