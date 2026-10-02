# Revised live-gap ordering contract

**2026-09-09 scope update:** N7 is parked while the placement rule itself is
investigated. The [new counterexample review](PLACEMENT_COUNTEREXAMPLE_REVIEW.md)
checks multi-author partial histories and receives between local edits. The
historical N3/N7 failures below are not substituted for a placement failure.

2026-09-06. This records the user's clarification: **the old reverse-RO
characterization is not a mandatory requirement for a new live-origin design.**
We retain its motivation—keep related edits together—but must not preserve a
derived comparison when doing so contradicts the actual edit and established
survivor order. This is a changed contract, not a claim to have disproved the
paper or passed its unchanged maximal-non-interleaving definition.

## The two cases have not changed

- **Case 1 — Live-RO ordering cycle:** required AXCD. X was inserted before C;
  C was already before D. The new contract does not additionally demand D<X.
- **Case 2 — Lost live-RO clumping:** required ACXD. C and D are concurrent
  continuations of B, not a typed CD run. X belongs immediately before its
  live right boundary D in this history.

The [exact histories and origins](TWO_CASES_PROBLEM_STATEMENT.md) remain the
source of truth. Changing the eligibility of a comparison does not change
either history, and Case 1 does not prove that N7 is necessary.

## Candidate: boundary-local placement

The best-supported candidate in this investigation remains
[V2](../../fugue-interleave/next_live_boundary_prototype.js), not a new V3.
This pass adds contract checks and records the rationale; it does not disguise
the same implementation as another algorithm.

1. Record the actual visible predecessor L and successor R when inserting X.
   Retain these authored origins permanently.
2. Preserve established positions. If R is within the existing position region
   attached beneath L, attach X directly before **R**, not before a deleted
   ancestor of R. Otherwise attach X after L with R as its external boundary.
   The implementation determines that relation from immutable storage ancestry.
3. Only compare reverse external right boundaries among insertions competing
   for the same after-L attachment. Do not reverse-compare every eligible pair
   from the paper's old authored-LO characterization after changing its RO
   convention. Equal attachments use a total ID tie-break.
4. Receivers reproduce the recorded attachment. Deletion hides an element;
   it does not rewrite older attachments or sort existing survivors again.

The representation adds a distinction: **an authored LO is not necessarily the
storage parent, nor an instruction to preserve the full old LO traversal.**
The before-R attachment preserves a meaningful live boundary without treating
all descendants of a deleted B as an indivisible block.

For Case 1, X attaches before C inside B's existing position. It does not
compete with D for the same after-A attachment. Thus X<C<D, without D<X.
For Case 2, X attaches before D, leaving previously ordered C before that
position. Thus C<X<D; XD stays together. Neither calculation changes C<D.

This is an explicit construction, supported by the behavioral checks below.
It is **not yet a theorem that this construction satisfies every desirable
clumping condition**, and storage traversal alone is not our correctness oracle.

## What was checked independently

The new [deterministic checker](../../fugue-interleave/test_live_gap_contract.js)
asserts behavior from the operations and surviving identities, not from the
candidate's parent/side fields:

- Local insertion must be exactly at the requested visible index.
- Deletion must remove only its target; every delivery must preserve the
  relative order of identities that survive that step.
- Two independent two-character runs, forward or backward, must each remain
  contiguous. All pairs of insertion gaps are exercised, not just one named gap.
- Every causal interleaving of their operations must agree; authors must agree
  with the replaying observers.
- A local or remotely staged inert ghost, at any gap, must leave the surviving
  result unchanged. A further ordinary edit probes the resulting state too.
- Snapshot restoration must preserve the result and support another edit
  synchronized between restored replicas.

At depth five, the context enumeration covers 434 sequential editing histories,
including deletion of ancestors with live descendants. No histories are pruned
merely because their visible strings coincide. The completed run checked
33,764 run combinations, 202,584 causal schedules, 25,323 ghost comparisons,
and 67,528 restorations. These are **bounded coverage counts**, not an exhaustive
claim about distributed histories: the generated prefixes have one author,
the runs have length two, and no receives occur during those runs.

A separate challenge extends Case 2 with two independent runs both targeting
D, after learning B's deletion but without learning concurrent C. Forty causal
schedules (both sender orders) pass. The runs remain whole, after C and before
D. They cannot both be immediately adjacent to D, so the single-X adjacency
expectation must not be promoted to an unconditional promise for every contender.
This adds forty snapshot checks to the counts above.

Another 270 schedules check the retained reverse-boundary behavior using three
independent runs and genuinely external right boundaries. The constructions
cover distinct boundaries, two runs sharing a boundary, and an end boundary.
They require reverse boundary order, same-boundary ID order, and intact runs.
Their inputs deliberately make all three runs compete after A; this does not
reintroduce the incompatible comparison from Case 1. These additional checks
also passed.

The original published algorithm is a negative control: even at depth zero,
the ghost comparison fails. V1 remains rejected by the strict ACXD regression.
Case 1's old-comparison diagnostic is retained separately; `--require-placement`
explicitly selects the revised behavioral check instead of relabeling the old
comparison as successful.

One attempted extension must be rejected as causally invalid: changing the
Case 2 C,D pair into a genuine C→D typed run while still letting X's author see
D but not live C. D depends on C. A valid counterexample must deliver C too,
or explicitly add its deletion and account for that different history.

## The concrete remaining failure, not a request for endless proof

V2 still fails **raw N7** and N3's insert/delete-order comparison. In the
retained N7 witness, one fixed sender assignment produces AYMC for inserting
C before deleting B, and AYCM for deleting B before inserting C.

The reason is still real: the former C records the then-live B as its boundary;
the latter records end. Keeping positions immutable preserves that distinction.
The new scope for reverse comparisons does not normalize these two histories.

Simply retargeting all old references when B is deleted is not an adequate
repair either: S1/S2 retain the existing counterexamples where re-sorting those
references reorders survivors. An explicit splice helper is also not a raw
insert/delete fix. No such substitution was made in these tests.

Therefore this is a supported **next-live ordering candidate**, not the complete
solution to the original problem. Raw adjacent-edit equivalence remains a
separate unresolved issue, but the user has parked it. The current task is to
challenge placement, reverse ordering, and clumping on their own terms. Passing
those checks must not be misreported as resolving the parked equivalence law.

## Reproduce

From `fugue-interleave`:

```sh
node test_live_gap_contract.js --depth 5
node test_next_live_order_cycle.js --require-placement --module ./next_live_boundary_prototype.js
node test_next_live_backward_tradeoff.js --require-clumping --module ./next_live_boundary_prototype.js
node test_next_live_snapshot.js --module ./next_live_boundary_prototype.js
node test_tombstone_invariance.js --module ./next_live_boundary_prototype.js
```

The last command must still fail with N3 and N7. Historical diagnostics and
negative controls have not been removed. Production `fugue-max-simple` has not
been replaced, and there is no claim of a perfected algorithm.

Reference: the paper distinguishes the non-interleaving motivation from its
formal definition and derives its characterization for its own origin convention
in [Sections V-B–V-E](https://arxiv.org/html/2305.00583v3#S5.SS2).
