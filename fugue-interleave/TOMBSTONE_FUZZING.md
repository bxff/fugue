# Generalized tombstone-property fuzzer

`fuzz_tombstone_properties.js` uses the architecture of
[collaborative-text-editing-algorithms PR #36](https://github.com/samiabobaker/collaborative-text-editing-algorithms/pull/36):
generate arbitrary legal executions first, record their states and causal
events, and run independent predicates or metamorphic rewrites over them.

It does not generate renamed copies of N1, N2, and the other hand-written
examples. Those examples are small reviewable witnesses; the fuzzer asks
whether their underlying laws survive arbitrary settled prefixes, gaps,
authors, ID orderings, runs, and delivery schedules.

## What is being benchmarked

The retained suite has two primary semantic laws plus preservation controls:

| Cases | Role |
|---|---|
| N1-N5 | Ghost neutrality: abstractly inert insert/delete history must not add visible variants |
| N3 and N7 | Edit-order neutrality: insert-then-delete must equal delete-then-insert at the same adjacent gap when no synchronization exposes the intermediate state |
| S1-S2, C1-C3 | Controls that a repair must preserve: stability, clumping, non-interleaving, and referenced history |

Published FugueMax is expected to fail ghost neutrality but preserve the
edit-order law. A next-live projection is expected to repair many ghost cases
but fail edit-order neutrality. A complete repair must satisfy both; neither
implementation is presently complete.

### Regression note: how the second law was lost

An earlier checker generated all three sequences—insert/delete,
delete/insert, and delete/handoff/insert—but its failure predicate compared
only the last two. The insert/delete result was retained as diagnostic output
and never participated in pass/fail. The hand-written N7 test was then changed
from raw edit-order equality to explicit `splice` lowering, while D1 declared
the two raw histories to have different intent. Together those changes made
the next-live candidate green by changing the oracle rather than satisfying
the original requirement.

The regression is now pinned in three places:

- N7 is the minimal executable witness;
- N3 includes the original ABCD history where Y is inserted before live B and
  B is deleted afterward; and
- `insert-delete-commutation` is a required generalized sensor. Its checker
  test asserts that published FugueMax passes this control while the current
  next-live candidate is rejected.

## One arbitrary trace generator

For each deterministic seed, the generator repeatedly chooses among:

- insertion at any visible gap on any replica;
- deletion of any visible token;
- handoff of any locally created update to the simulated transport; and
- delivery of any handed-off update whose causal dependencies are present.

Handoff is represented only to generate legal asynchronous delivery histories.
It is not exposed to the algorithm as semantic state and is not used to infer
whether a local edit is a replacement.

Every local insertion records its visible gap and emitted structural bucket.
Every event records the resulting visible sequence. Outstanding updates are
eventually delivered in shuffled, causally valid orders.

## Metamorphic sensors

### `ghost-neutrality`

At an arbitrary causal cut, gap, and replica, a fresh author inserts and
immediately deletes a fresh node. A selected editor receives the pair
back-to-back before its next base edit. Any transformed causal dependent is
given the pair before that dependent is applied.

The baseline and mutant retain the same base author IDs, commands, and delivery
schedule. They are compared after the injection and after every later base
event:

~~~text
visible(baseline) = visible(with an extra dead ghost)
~~~

No expected output string or N-case shape is used. This discovers the root,
interior reverse-RO, and left/right routing forms when the random prefix exposes
them.

### `staged-ghost-neutrality`

This varies the lifecycle without changing the semantic premise:

~~~text
insert G; publish/deliver G
observer makes no abstract edit targeting G or a gap incident on live G
delete G; publish/deliver delete(G)
observer performs the same later insertion as in a G-free world
~~~

The generator varies the settled prefix, gap, unrelated edits elsewhere while G
is live, one to three concurrent witnesses, and ID rank in both directions.
The oracle is final visible-order equality. Raw buckets are diagnostics.

This covers the important case where an insert was separately synchronized and
only became observationally irrelevant after its later deletion. “Still in the
outbox” is neither required nor meaningful to the algorithm.

### `local-ghost-neutrality`

A local fresh insert/delete pair is added before the author's next insertion.
The pair must not change its visible merge against fixed witnesses. Structural
buckets are recorded as diagnostics, but are not the semantic oracle: another
correct wire format could carry inert metadata while preserving visible order.
The present search has not found a visible published-FugueMax counterexample,
so this does not contribute to the published-defect score. It remains in the
required candidate gate because same-author ghosts are part of the contract.

### `insert-delete-commutation`

From an arbitrary settled prefix, the sensor chooses:

- any nonempty target range of length one to three;
- an inserted run of length one to three;
- one to three concurrent same-gap witnesses; and
- insertion IDs on either side of witness IDs.

It compares:

~~~text
history A:
  insert the run immediately before the live targets
  delete those exact target identities

history B:
  delete the same target identities
  insert the run at the resulting visible gap
~~~

There is no synchronization, delivery, handoff, or remote observation between
the two local actions in either branch. Both branches are merged against the
same witnesses. The oracle requires identical visible order and an adjacent
inserted run. Structural buckets are diagnostics, not the equality criterion.

This is deliberately a conditional commutation law, not a claim that arbitrary
inserts and deletes commute. The insertion must be at the boundary of the range
being removed, and the intermediate state must remain unobserved. It generalizes
the minimal N7 witness and the larger N3 ABCD amplification.

### `referenced-tombstone`

The sensor creates a node G that becomes deleted while a surviving reference is
in flight. It covers both direct dependency geometries and verifies the emitted
operation, not merely the intended setup:

- parent/left-origin support: the primitive parent is G; and
- right-origin support: the primitive is a right child with `rightOrigin=G`.

It then varies delivery order and both relevant ID orientations. Deleting G must
remove only G; late delivery must add only X; established survivors must not
move; and all legal delivery orders must converge.

This is the generalized C3 boundary. It does **not** require a universal
post-delete `Y<X` order. An author who has not seen in-flight X cannot use X as
an origin. The immutable tree may choose either final relative order, but it may
not lose X or retroactively reorder existing content.

### `reverse-ro-buckets`

From an arbitrary settled context, the sensor creates one common left origin,
two to five concurrent right boundaries, one to three insertions in each exact
RO bucket, and an `RO=END` bucket. It derives expected bucket order from the
implementation-observed boundary order:

~~~text
END first, then distinct RO buckets in reverse boundary order
~~~

The assertion checks bucket identities and contiguity rather than token names.
This generalizes Figure 7/C1 and detects both flattened sibling ordering and
loss of same-RO clumping.

### Stability and convergence controls

`origin-forest-order` consumes the arbitrary trace directly. It records each
insertion's visible LO and its actual encoded RO (including tombstones in the
published implementation). Within each logical-LO group it identifies roots of
the right-origin forest: an item is a root when its RO is END or its RO has a
different LO. Visible roots with different, currently visible ROs must occur in
reverse RO order; END is treated as the rightmost boundary. Deleted forest
members still participate in root classification. This is the root-order clause
of the paper's section V-E, applied to the chosen origins, not flat sorting of
all same-LO items. It checks preservation of that ordering characterization;
it is not by itself a proof of maximal-NI violation under an alternative
definition for deletions.

The earlier `reverse-ro-buckets` sensor only created fresh boundary nodes as
siblings of a fresh anchor. It never exercised surviving boundary nodes below
a deleted ancestor, where the current projection can encode a different LO
than the visible predecessor at authoring. The single-history regression is
**Lost left-origin grouping**, in `test_next_live_ro_order.js`; both new
insertions happen after the same deletion. Its `--published-next-live` mode
reproduces the failure with only the published baseline's RO lookups changed.
See [the counterexample note](../notes/2026-09-05-next-live-ro/NEXT_LIVE_REVIEW.md#lost-left-origin-grouping).
This is an encoding regression in the simple patch, not a proof that live
origins are inherently invalid or that N7 follows from the ordering rule.
On seed `next-live-ro-review`, 500 traces with 70 commands and four replicas,
the new sensor reports 164 failing candidate traces and zero published traces.

The same sensor also catches the stronger [Live-RO ordering cycle](../notes/2026-09-05-next-live-ro/LIVE_RO_ORDERING_CYCLE.md).
Its dedicated regression `test_next_live_order_cycle.js` additionally records
why the required root ordering conflicts with prior observations and enumerates
all orders of the three involved survivors. The general sensor itself only
reports a root-order violation; it does not establish an impossibility for
every trace that it rejects. No N7 premise is used in this cycle regression.

- `step-projection`: a local insertion appears at its requested visible index,
  one insert adds only its node, and one delete removes only its target; no
  operation reorders prior survivors.
- `forward-non-interleaving`: when the recorded causal observations prove an
  earliest left-origin continuation, it remains adjacent.
- `convergence`: all settled replicas agree for one fixed operation set.
- `snapshot-roundtrip`: replay the arbitrary trace and save/load the affected
  replica after each insert, delete, or delivery. Its visible sequence must
  remain identical. This checks every prefix, including unsettled histories;
  it adds no hand-written insertion/deletion pattern. It does not yet check
  subsequent edits to the restored replica.
- `backward-non-interleaving`: an experimental conservative checker available
  only in the `all` profile; it is not a validity oracle or completion gate.

The non-interleaving predicates use recorded co-visibility and transitive
observed order to report only when their premises are established. Unit tests
pin future siblings, cross-replica observations, unresolved siblings,
transitive order, and non-vacuous discovery behavior.

## Profiles

- `core`: the two primary laws—the ghost-neutrality family and raw
  insert/delete commutation.
- `controls`: preservation properties: stability, referenced history,
  reverse-RO clumping, non-interleaving, convergence, and snapshot restoration.
- `required`: both primary laws and all preservation controls.
- `all`: everything, including experimental diagnostics.

## What the fuzzer establishes—and what it does not

A reported failure is deterministic and replayable from its seed and trace
index. A zero count means no failure was found under that finite search; it is
not a proof.

The present generalizations are substantive, but they still extend a random
settled prefix with targeted metamorphic motifs. Before a completion claim they
must be broadened to:

- bounded exhaustive small histories and every causal linearization;
- longer alternating parent/right-origin dependency chains and nested left-child
  routes;
- several staged tombstones whose dependents change over time;
- restarts and save/load at arbitrary event cuts;
- concurrent overlapping replacement ranges and edits inside removed ranges;
  and
- a mutation suite proving each sensor rejects the specific broken strategy it
  is meant to detect.

Ghost equivalence is defined before CRDT lowering: after erasing G,
corresponding abstract edits select the same retained target or visible gap. A
structural dependency introduced by a broken lowering is the failure, not a
premise that excludes the trace. An unrelated edit elsewhere is allowed.
Conversely, an edit that explicitly targeted G or an incident gap while G was
live makes it meaningful.

## Running it

From `fugue-interleave`:

~~~sh
# Published-FugueMax defect search.
npm run fuzz:tombstones

# Repair-preservation controls.
npm run fuzz:tombstones:controls

# Complete candidate gate.
npm run fuzz:tombstones:check

# Checker unit tests.
npm run test:tombstone-fuzzer

# Larger/focused deterministic runs.
node fuzz_tombstone_properties.js \
  --module fugue-max-canonical --profile core \
  --seed review-1 --traces 1000 --steps 40 --clients 4

node fuzz_tombstone_properties.js \
  --module fugue-max-simple \
  --sensor insert-delete-commutation \
  --traces 500 --commutation-trials 5

node fuzz_tombstone_properties.js \
  --module fugue-max-simple \
  --sensor referenced-tombstone \
  --traces 500 --ghost-trials 5

node fuzz_tombstone_properties.js \
  --module fugue-max-simple \
  --sensor reverse-ro-buckets \
  --traces 500 --bucket-trials 5
~~~

Trace `i` has seed `<root>/trace/<i>`. Metamorphic choices use stable child
seeds, so raising the search bound does not change earlier traces.

## Current deterministic snapshot

With the repository's checked default bounds:

- the current tombstone-transparent candidate passes the ghost family but has
  reproducible insert/delete-commutation counterexamples;
- published FugueMax has reproducible atomic/staged ghost counterexamples but
  preserves the minimal commutation cases; and
- ordinary FugueSimple: rejected by the reverse-RO non-vacuity control.

Use the command output as the authoritative count for a particular seed and
bound. These results validate the test boundary and expose both known failure
modes; they do not support either incomplete implementation or elevate bounded
fuzzing to a correctness proof.
