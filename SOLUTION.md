# FugueMax tombstone correction: current status

**LO/RO representation:** the [flat scan implementation](notes/2026-09-05-next-live-ro/LIVE_RO_SCAN.md)
expresses the V2 candidate without parent/side fields. Actual origins are kept
separate from a derived scan-left reference. This is a candidate translation,
not unchanged YjsMod or an N7 repair.

**2026-09-09 active scope:** N7 and normalization are parked. The
[placement counterexample review](notes/2026-09-05-next-live-ro/PLACEMENT_COUNTEREXAMPLE_REVIEW.md)
tests bare V2's ordering and clumping over partial multi-author histories.
No new failure was found within its recorded bounds; the rejected V1 is caught.
That does not certify arbitrary-history perfection or resolve the parked laws.

**2026-09-06 update:** a separate
[publication-aware normalization prototype](notes/2026-09-05-next-live-ro/PUBLICATION_AWARE_NORMALIZATION.md)
now handles ordinary unsent insert/delete edits without an explicit splice API.
It passes its N3/N7, named ordering-case, and staged-ghost checks. This changes
the outbound message model; it is not a drop-in kernel replacement. **A further
composition check fails: an inert remote ghost overlapping a surviving remote
arrival still changes the merge order.** The aggregate protocol suite now
includes that required failing check. The bare
V2 failures and earlier experiments described below remain real. No universal
non-interleaving or completeness claim is made.

**Authoritative ordering requirements:** [Case 1 — Live-RO ordering cycle;
Case 2 — Lost live-RO clumping](notes/2026-09-05-next-live-ro/TWO_CASES_PROBLEM_STATEMENT.md).
[The revised live-gap contract](notes/2026-09-05-next-live-ro/LIVE_GAP_CONTRACT.md)
records the clarified requirement: preserve AXCD in Case 1 without also demanding
the old D<X comparison. V2 has a narrower comparison scope and passes the new
bounded behavioral checks, but still fails raw N3/N7. It is not a complete fix.

The [2026-09-05 session record](notes/2026-09-05-next-live-ro/README.md) separates
verified findings from conditional claims and unresolved questions. Consult it
before relying on older design notes or claims that the correction is complete.

A subsequent [next-live position prototype](notes/2026-09-05-next-live-ro/NEXT_LIVE_POSITION_PROTOTYPE.md)
experiments with LO-aware structural placement while recording live boundaries.
It is isolated from the working algorithm, changes the ordering contract, and
still fails raw N3/N7 commutation. It is not the completed solution described by
the goals below.

That ancestor-lifting prototype is now **rejected for the XD clumping failure**:
it produces AXCD instead of ACXD when C and D are concurrent continuations of
deleted B. [V2 keeps the live boundary](notes/2026-09-05-next-live-ro/NEXT_LIVE_BOUNDARY_V2.md)
and passes that fixed regression, but remains experimental and still fails
raw N3/N7. Neither prototype is a complete correction.

> **Status (2026-09-05): no complete correction has been implemented yet.**
> Published FugueMax fails ghost neutrality. The current tombstone-transparent
> (next-live) candidate repairs those examples but fails adjacent insert/delete
> commutation, including the original ABCD figure. An independent snapshot
> regression has also been reproduced: `BX` reloads as `XB`.
> A separate counterexample, **Lost left-origin grouping**, exposes a physical
> encoding regression in the lookup-only patch: `AXCYD` despite authored
> LO(X)=LO(Y)=A and live ROs C<D. Retaining the original root-order rule would
> require Y<X. This does not rule out a correctly redesigned live-RO algorithm
> or establish that N7 is logically necessary.
> A stronger [Live-RO ordering cycle](notes/2026-09-05-next-live-ro/LIVE_RO_ORDERING_CYCLE.md)
> now shows a semantic conflict: local placement requires X<C, survivor
> stability requires C<D, and retaining reverse-root ordering with live ROs
> requires D<X. This rules out that combination, not all live-RO designs,
> and still does not derive N7.

The previous version of this document incorrectly called the candidate complete.
It replaced the second original requirement with an explicit `splice` contract.
That was a specification change, not a solution.

## The two primary semantic laws

### 1. Ghost neutrality

An insert/delete pair that no editor meaningfully observes must not create a new
visible ordering variant. This includes both back-to-back delivery and an insert
that is delivered first but becomes observationally irrelevant when its delete
arrives later.

At the abstract editing level, if `H+G` differs from `H` only by such an inert
insert/delete component, then:

```text
visible(final(H)) = visible(final(H+G))
```

This is the family exercised by N1-N5 and the generalized ghost sensors.

### 2. Adjacent insert/delete commutation

For a target element or range `T` and inserted run `Y`, when no synchronization
or remote observation exposes the intermediate local state:

```text
insert Y immediately before T; delete T
≡
delete T; insert Y at T's former visible gap
```

This is conditional edit equivalence, not arbitrary command commutation. Both
histories remove the same target identities and insert the same content at the
same boundary.

N7 is the minimal witness. N3 is the original contextual amplification:

```text
X: LO=A, RO=C
Z: LO=A, RO=D

insert Y before live B; delete B  -> Y has RO=B   -> AZXYCD
delete B; insert Y                -> Y has RO=end -> AYZXCD
```

The earlier N3 test checked only `B absent` against `B delivered already dead`.
It omitted `insert Y while B is live; delete B`, allowing the next-live candidate
to pass an incomplete reproduction of the motivating figure.

## Controls that both laws must preserve

A repair must also retain:

- reverse-right-origin bucket ordering and same-RO clumping;
- forward non-interleaving for causal continuations;
- deletion stability: deleting one item cannot reorder other survivors;
- immutable support for live or in-flight operations that reference a deleted
  node as parent, left origin, or right origin; and
- convergence for a fixed operation set under causally legal delivery orders.

These controls prevent apparent fixes that flatten FugueMax ordering, rewrite
old origins, cascade anchors through deletion chains, or discard meaningful
tombstones.

## Why next-live projection is insufficient

The current implementation walks through tombstones when generating a new
insertion and chooses the next live structural boundary. It does not reparent
existing nodes or mutate their stored origins. This is enough to repair the
isolated ghost cases:

```text
B absent before Y
B delivered already dead before Y
```

Both generate Y from the same live projection.

It cannot repair an insertion that happened before the later deletion:

```text
insert Y before live B  -> immutable RO(Y)=B
delete B; insert Y      -> projected RO(Y)=next-live/end
```

At the first insertion, the replica cannot know that B will later be deleted.
Rewriting `RO(Y)` when B is deleted is also not a valid simple repair: S1 shows
that it can re-sort already visible siblings, while S2 shows repeated deletion
cascading an old anchor through `B→C→D→end`. Concurrent replicas may also
disagree about which successor is currently live.

The unresolved design problem is therefore a stable logical gap identity or
equivalence relation that can make the pre-delete `(A,B)` slot equivalent to the
post-delete gap without mutating established order or erasing B when surviving
operations still depend on it.

There is also a separate implementation failure: same-author insertion after
deletion can create equal-RO siblings that the inherited sender-only comparator
does not distinguish. A three-insert history displays `BX` before saving and
`XB` after loading. The minimal regression, generalized snapshot sensor, and
recovered correspondence are documented in
[`NEXT_LIVE_REVIEW.md`](notes/2026-09-05-next-live-ro/NEXT_LIVE_REVIEW.md). This is not a
proof that all next-live designs fail or that commutation follows from ordinary
convergence; these are separate obligations.

## Explicit splice is not the correction

The prototype currently exposes a `splice` helper that captures a target's live
slot before deleting it. That can reproduce the insert-before-delete lowering
when a caller explicitly uses the API, but it does not satisfy the original law
for ordinary raw edits:

```text
insert; delete ≡ delete; insert
```

The active semantic suite and fuzzer no longer substitute splice equivalence for
raw commutation. The helper may remain useful as an experiment, but it cannot be
used to claim that FugueMax has been corrected.

## Verification

`fugue-interleave/test_tombstone_invariance.js` contains the reviewable minimal
cases. In particular:

- N3 compares B-absent, B-delivered-dead, insert-then-delete, and
  delete-then-insert histories in the original ABCD context;
- N7 directly compares the two raw local edit orders under both relative sender
  ID directions; and
- S1-S2 and C1-C3 protect the structural properties a repair must preserve.

`fugue-interleave/fuzz_tombstone_properties.js` has two primary generalized
families:

1. ghost neutrality over arbitrary settled traces, gaps, lifecycle stages, and
   concurrent witnesses; and
2. insert/delete commutation over arbitrary settled prefixes, target ranges,
   inserted runs, same-gap witnesses, and both relative sender-ID directions.

The checker unit test uses the current next-live candidate as a known-bad mutant:
the commutation sensor must reject it. Published FugueMax serves as the converse
control: it preserves N7 but fails the ghost family.

Current deterministic result:

```text
Published FugueMax: ghost failures; raw N7 passes
Current next-live candidate: ghost cases pass; N3/N7 commutation fails
```

The defensible conclusion is:

> The problem space is now represented by both primary semantic laws, but no
> current implementation satisfies them simultaneously. A new ordering or gap
> representation is still required before this can replace FugueMax.
