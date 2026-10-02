# Next-live boundaries with LO-aware placement — experimental

**Status: rejected for required live-RO clumping.** It incorrectly returns
AXCD where the concurrent-C/D, late-X witness requires ACXD. See
[the failure record](LIVE_RO_BACKWARD_TRADEOFF.md). The code remains available
to reproduce the failure; the [v2 experiment](NEXT_LIVE_BOUNDARY_V2.md) removes
the ancestor-lifting rule rather than declaring the missing XD clump acceptable.

Recorded 2026-09-06. This is an isolated implementation experiment, **not a
complete FugueMax correction**, a proof of correctness, or permission to drop
raw insert/delete commutation from the existing suite.

Subsequent review found [Live boundary loses backward clumping](LIVE_RO_BACKWARD_TRADEOFF.md):
the prototype returns AXCD although X's live RO is D. Retained LO placement,
stable local order, and the old backward-adjacency guarantee on those live
origins cannot all hold. This documents a further observable contract limit,
not an inconsistency of the prototype's explicitly weaker rule or a proof of N7.

## What the earlier contradiction actually establishes

The live-RO cycle is a semantic incompatibility among three requirements:
requested X<C, established C<D, and D<X from applying the old reverse-RO rule
unchanged to the new live origins. It is not merely a physical encoding bug.
It is also not a proof against all next-live designs. A changed ordering rule
can avoid D<X while preserving the two observed placements.

Nothing in that cycle establishes that raw insert/delete commutation (N7) is
necessary or sufficient. It remains a separate requested property, which this
prototype **does not satisfy**. No splice API or transport boundary is used to
substitute for that property.

## The proposed ordering change

For a new insertion at a visible gap, choose the actual live predecessor L and
successor R (or the respective start/end boundary).

1. Follow R's retained LO links backwards.
2. If that chain reaches L, select the element immediately after L on that
   chain as the insertion's structural position. Place the new element before
   it, preserving LO=L.
3. Otherwise use R as the external right boundary for a new continuation of L,
   retaining reverse ordering of these external boundaries.

R is recorded as **liveRightOrigin** in every insertion. The selected structural
position is separate; it may be deleted. The structural position, not the raw
liveRightOrigin alone, determines placement. This is an explicit semantic change
to the ordering of insertions, not a renamed implementation of the old live-RO
comparison.

Both references are selected once by the sender. Receiving a deletion never
recomputes them or moves existing elements. The receiver does not reinterpret
the position based on its current visible state.

### The cycle case

| Element | Authored LO | Live RO at insertion | Structural position |
|---|---|---|---|
| B | A | end | end |
| C | B | end | end |
| D | A | end | end |
| X, after deleting B | A | C | before retained B |

C's LO chain is C → B → A. Consequently X goes before B's retained position.
The retained order is A X B-deleted C D and the visible result is **AXCD**.
The prototype does not claim that an end-versus-C comparison requires D<X.
The diagnostic test explicitly records that this old comparison would fail
if applied unchanged to the live metadata.

### Two live continuations of deleted B

If C and D both have LO=B, while X is inserted in visible AC and Y in visible
AD, their live ROs differ but both resolve to the position before B. Both retain
their authored LO=A. With C<D, the two X/Y ID assignments give **AXYCD** and
**AYXCD**, respectively. The lookup-only implementation instead gave AXCYD
and implicitly attached the new insertions to the wrong LO.

This prototype therefore gives up the demand that raw live RO(D)>RO(C) alone
requires Y<X in this situation. It is not honest to count that demand as a
passing property just because a legacy checker reads the structural reference
instead of the recorded liveRightOrigin.

### Ghosts versus meaningful retained elements

A deleted element with no surviving LO continuation is not encountered by
following the live successor's LO chain. Merely delivering such an inert ghost
does not supply the structural position selected above. A B with surviving C
is different: C still depends on B. This motivates the rule but is not a proof
of generalized ghost neutrality for every future history.

## Implementation boundaries

[next_live_position_prototype.js](../../fugue-interleave/next_live_position_prototype.js)
subclasses the pinned published baseline and deliberately accesses its private
JavaScript tree methods. It leaves the working algorithm and baseline source
unchanged. It is a research module, not a supported production package or a
wire-compatible upgrade.

- Every inserted node is checked against its recorded authored LO on receipt.
- Equal-position sibling ordering includes the operation counter, not just the
  sender: later same-author insertions sort first. This closes the known
  ambiguous comparator case exposed by next-live insertion after deletion.
- Snapshots retain operations and replay them with parent, origin, and
  same-author counter dependencies present. They preserve both live and
  structural metadata. This is intentionally unoptimized and only supports
  loading into a fresh prototype instance.
- There is no splice API, era bit, mutable origin, or publication-sensitive rule.

## Deterministic verification and remaining failures

[test_next_live_position_prototype.js](../../fugue-interleave/test_next_live_position_prototype.js)
checks actual live origins, preservation of LO and requested insertion indexes,
the cycle's five causal delivery schedules, both ID assignments and all causal
delivery schedules of the two-continuation history, survivor stability at each
step, snapshots of the intermediate states, edits after restoration, and the
same-author BX restoration regression. These are fixed histories, not fuzzing.

The unchanged main semantic suite reports **9 passed, 2 failed**:

- Pass: N1, N2, N4, N5, S1, S2, C1, C2, C3.
- N3: B absent and B delivered dead both give AYZXCD, but insert Y before
  deleting B gives AZXYCD. The full four-history equality still fails.
- N7: for one sender assignment, insert/delete gives AYMC while delete/insert
  gives AYCM. Raw commutation remains unsatisfied.

From the repository directory:

```sh
node fugue-interleave/test_next_live_position_prototype.js
node fugue-interleave/test_tombstone_invariance.js --module "$PWD/fugue-interleave/next_live_position_prototype.js"
```

The first command checks the prototype-specific diagnostics. The second is
expected to exit nonzero because N3 and N7 have not been fixed. Do not replace
that command with a claimed all-green aggregate.

There is no general correctness or performance claim. Further review needs to
test the revised position rule as its own contract, including its observable
differences, rather than quietly weakening the original reverse-RO oracle.
