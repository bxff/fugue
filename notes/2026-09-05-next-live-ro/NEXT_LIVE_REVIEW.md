# Next-live insertion: independent failure review, 2026-09-05

Part of the [session record](README.md). Source provenance is in [SOURCES.md](SOURCES.md).
Commands below run from `fugue-interleave/` unless otherwise stated. Historical
search counts are observations from this session, not proofs of completeness.

This review distinguishes implementation/representation regressions from
semantic conflicts. None proves that choosing live origins is fundamentally
incompatible with correctness or derives N7 (`insert; delete = delete; insert`).

## Stronger semantic result: Live-RO ordering cycle

The [Live-RO ordering cycle](LIVE_RO_ORDERING_CYCLE.md) establishes an independent
conflict with keeping the original reverse-RO root rule. An observer first sees
ABCD, so surviving C must remain before D. Another editor sees ABC, deletes B,
then inserts X into AC: X must precede C. With LO(X)=LO(D)=A, RO(X)=C, and
RO(D)=end, unchanged reverse-root ordering demands D<X. Thus X<C<D<X.

This is independent of a physical representation: no reimplementation can
satisfy all three constraints. The dedicated test replays the history and
checks every ordering of X,C,D. It does not assume N7. It rules out preserving
all these ordering requirements with next-live ROs, not every live-RO design
with revised ordering semantics. The original implementation findings below
remain separate and should not be cited as that stronger argument.

## Lost left-origin grouping

Related but separate: the [YjsMod stored-anchor substitution check](LIVE_RO_ORDERING_CYCLE.md#yjsmod-comparison-stored-anchor-substitution-failure)
finds native anchors (B-deleted,C), not the visible gap (A,C). Substituting
(A,C) into its unchanged integration produces AXCD versus ADXC across two
delivery schedules. Native generation does not fail this example. A stored
tombstone anchor is not by itself a demonstrated semantic failure, and this
finding does not establish that every live-RO algorithm is inadequate.

Classification: the lookup-only patch breaks FugueMax's physical encoding of
logical origins. It is a regression against retaining the original origin-forest
ordering, not a general impossibility result for next-live right origins.

`test_next_live_ro_order.js` records a separate, single-history ordering failure:

1. Start with A then B, so LO(B)=A.
2. Two authors concurrently append C and D after live B. Both have LO=B;
   choose their IDs so C precedes D.
3. Delete B. Two editing replicas both receive that same deletion.
4. One receives C but not D: it sees AC and inserts X between them.
5. The other receives D but not C: it sees AD and inserts Y between them.
6. Merge. Both the current candidate and the published baseline with only its
   insertion-time RO lookups changed produce AXCYD for both X/Y ID orientations.

Every surviving right boundary in this comparison is alive at insertion:

| Token | Authored LO | Candidate RO |
|---|---|---|
| B (later deleted) | A | end |
| C | B | end |
| D | B | end |
| X | A | C |
| Y | A | D |

In the logical-LO group S_A, X and Y are roots of the right-origin forest:
their right origins C and D belong to S_B, not S_A. The reverse-root-order
clause from [paper section V-E](https://arxiv.org/html/2305.00583v3#S5.SS5)
would require Y before X because C < D, if we retain that characterization
over the changed origins. The paper's theorem does not automatically extend
to this modified definition of right origin.
The candidate instead puts X before Y, and even puts C between them.

The physical implementation attaches X to the left of C and Y to the left of
D. It consequently traverses the old C subtree before the old D subtree:
A B-deleted [X C] [Y D]. The inherited tree encodes B as their effective LO,
although their actual visible predecessor at authoring was A. Thus choosing
live ROs and keeping the physical traversal has not preserved the original
ordering characterization over the actual authored LOs and chosen ROs.

Specifically, the left-child message transmits only its parent and side; it
does not additionally transmit the locally calculated LO=A. X and Y therefore
land under different physical parents, and the sibling comparator never
compares them. An implementation explicitly retaining logical LOs and correctly
ordering their groups is a different proposal, not refuted by this execution.
This observation does not establish that such a proposal satisfies every other
requirement either. Merely sorting X and Y is not a complete repaired algorithm.

Published FugueMax uses RO(X)=RO(Y)=B-deleted. X and Y are then internal members
of B's right-origin tree within S_A, sorted by ID. It gives AXYCD or AYXCD and
does not violate its own root-order rule. The test does not falsely assign
RO=C,D to those published operations.

```sh
node test_next_live_ro_order.js --module fugue-max-canonical # passes both ID orientations
node test_next_live_ro_order.js --published-next-live       # lookup-only patch fails: AXCYD
node test_next_live_ro_order.js                            # fails both: AXCYD
node fuzz_tombstone_properties.js --module fugue-max-simple \
  --sensor origin-forest-order --seed next-live-ro-review \
  --trace 3 --steps 70 --clients 4
```

The `--published-next-live` mode mutates the two RO-selection expressions in
the baseline source in memory. All attachment, integration, comparison,
deletion, and traversal code remains unchanged; no working implementation is
overwritten. It is a diagnostic mutation for this history, not a complete
adapter for end-of-document insertion with existing deleted descendants.

The general sensor compares eligible root pairs in every arbitrary recorded
state, using payload-derived ROs and API-recorded LOs. It does not generate
this specific shape. In 500 traces of 70 random commands and four replicas,
it found 164 candidate failures and zero published failures.

This is evidence against "next-live generation preserves FugueMax's original
origin-forest ordering." It does NOT prove that all next-live designs are
invalid, or that N7 logically follows from convergence or this root-order
clause. Repairing the representation or changing the ordering semantics are
separate avenues that this result does not rule out.
N7 remains a separate requirement on equivalent edit histories. No claim is
made that this new example appeared in Matthew's email.

The earlier targeted reverse-RO sensor appended a fresh anchor and fresh
concurrent boundaries after an arbitrary prefix. Those boundaries were never
surviving descendants of a deleted parent, so it missed this geometry.

## Minimal snapshot counterexample

1. Author p inserts A into an empty document and sends it to q.
2. q appends X after live A, without sending X to p yet.
3. p deletes A, then inserts B into its now-empty document.
4. Deliver all outstanding operations. Both replicas display BX.
5. Save p and load its snapshot into a fresh replica. It displays XB.

Only three insertions and one deletion are involved. A and B must be created
by the same author. X is a real surviving continuation of A, so A is not a
cancellable ghost. No assertion chooses BX over XB; the assertion is that
restoring the same operations cannot change whichever order was established.

The logical insertion origins for the next-live candidate are:

| Token | ID | LO | RO |
|---|---|---|---|
| A | p:0 | start | end |
| X | q:0 | A | end |
| B | p:1 | start | end |

In the candidate, A and B become right siblings of the root with equal ROs
and the same sender. The inherited comparator compares sender but not counter
when ROs tie. Live integration inserts B before the older A. Snapshot loading
processes its ready-node stack in reverse order and inserts A before B. X
follows A's subtree, exposing the difference even though A is deleted.

Published FugueMax instead puts B to the left of A's tombstone. It does not
create this sibling tie and preserves BX on this history.

```sh
cd fugue-interleave
node test_next_live_snapshot.js --module fugue-max-canonical  # passes: BX -> BX
node test_next_live_snapshot.js                             # fails: BX -> XB
```

This demonstrates why changing origin generation requires auditing the old
ordering assumptions. It does not establish that raw edit commutation is
necessary to fix snapshot restoration. A deterministic rule for newly possible
same-sender sibling ties addresses this mechanism; it does not fix N7.

## General search and its limits

The existing arbitrary trace generator was tested with seed
`next-live-independent-review`, 1,500 traces of 70 random commands and four
replicas. Existing control sensors reported zero failures. A separate run of
the same 1,500 traces with the conservative backward-NI sensor also reported
zero failures. Those predicates and finite runs are not a correctness proof.

The old fuzzer never saved or loaded a replica. The new `snapshot-roundtrip`
sensor replays arbitrary histories and checks restoration after every local
edit and remote delivery. In a 100-trace run using the same seed and settings,
it found failing prefixes in 79 candidate traces and 10 published-baseline
traces. Thus not every snapshot failure can be attributed to next-live; the
minimal witness above distinguishes the implementations. The other baseline
restoration failures remain unclassified.

```sh
node fuzz_tombstone_properties.js --module fugue-max-simple \
  --sensor snapshot-roundtrip --seed next-live-independent-review \
  --trace 0 --steps 70 --clients 4
```

This is a preservation control alongside the two main semantic families. It
does not replace ghost neutrality or raw insertion/deletion commutation. The
standalone minimal test is separate from the semantic diagram suite because
it diagnoses state restoration rather than asserting a new merge preference.

## Recovered correspondence

The original screenshots were recovered from the user message at
`2026-05-02T09:32:46.558Z` in Claude session
`872a205a-ff5b-4bab-9835-0c1e4d778898`, under
`~/.claude/projects/-Users-dex-Developer-Github-fugue/`. Image 3 contains
Matthew's February 19 reply and the beginning of the February 28 response;
image 4 continues that response. These are source screenshots, not a later
assistant summary. Private correspondence images were not copied into the repo.

Matthew's reply defends reverse-RO ordering for the delete-free scenario and
agrees there is room to improve tombstone handling. He suggests considering
where within a run of tombstones to insert and invites a rule for that choice.
It does not reject next-live selection or supply a counterexample to it.

The later response proposes both insertion-time skipping and deletion-time
origin shifting, then raises the insertion/deletion order issue. The May 11
notes also depict origins cascading through concurrent deletion chains. Those
notes criticize the shifting design, not insertion-time next-live alone.
No later reply rejecting complete next-live insertion was recovered here.

The earlier AYC argument was insufficient: ACY was called incorrect without a
justified independent ordering requirement. N4 rejects an incomplete RO-only
patch; S1/S2 reject mutation of existing ROs; N7 rejects next-live under the
specified edit-equivalence requirement. None of those should be mislabeled as
an independent impossibility result for all algorithms that choose live ROs.
