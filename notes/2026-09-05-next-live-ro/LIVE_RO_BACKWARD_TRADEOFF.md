# Live boundary loses backward clumping

**This is Case 2 — Lost live-RO clumping.** See the
[authoritative two-case problem statement](TWO_CASES_PROBLEM_STATEMENT.md).
Required ACXD is possible; the rejected ancestor-lifting rule adds the constraint
that incorrectly excludes it.

Recorded 2026-09-06. A hand-constructed diagnostic for the next-live position
prototype; no randomized search or insert/delete-history comparison is used.

**Decision after review: v1 is rejected for the desired semantics. Required
result: ACXD. Actual v1 result: AXCD.** C and D are concurrent insertions with
the same LO, not a forward-typed CD run: LO(D)=B, not C. Their established
ordering C<D must remain, but does not by itself require CD to be adjacent.
X's live right boundary is D; XD is the clump required in this example.

The old v1 algorithm is preserved in
[next_live_position_prototype.js](../../fugue-interleave/next_live_position_prototype.js).
The strict regression below deliberately fails it. The
[live-boundary v2 candidate](NEXT_LIVE_BOUNDARY_V2.md) produces ACXD without
lifting D to B. In the historical explanation below, "prototype" means v1.

**Scope:** this exposes a conflict if the paper's backward-adjacency guarantee
and its existing exception are required for the newly recorded live ROs, while
retaining LO traversal and stable local placement. The prototype already
declares a weaker structural-position ordering contract. This is not evidence
that that weaker contract contradicts itself, nor that published FugueMax is
inconsistent, nor that N7 is necessary. It establishes a concrete visible
clumping guarantee that the prototype does not preserve.

## History

1. Share AB, with LO(B)=A.
2. Two authors independently insert C and D after B. Both have LO=B, RO=end.
   Choose IDs C<D. An observer merges them to **ABCD** while B is alive.
3. Another editor knows ABD, not C. They delete B, see AD, and insert X between
   A and D: **AXD**. The prototype records LO(X)=A and live RO(X)=D.
4. Merge everything. The prototype produces **AXCD**.

| Element | LO | Live RO at insertion |
|---|---|---|
| B | A | end |
| C | B | end |
| D | B | end |
| X | A | D |

The revised placement rule follows D → B → A and places X before retained B.
Its full order is A X B-deleted C D. The output does not jump; the question is
which adjacency requirement that stable output can satisfy.

## Why v1 failed: it added an overstrong requirement

- The observer's earlier ABCD fixes **C<D** between surviving elements.
- X's author inserted into AD, fixing **X<D**.
- Preserving the complete LO traversal keeps B and its continuations C,D on
  the same side of X: B and X have LO=A. Since X<D, X must precede all three.
  In particular, **X<C**. **This is v1's extra constraint, not a justified
  requirement that the concurrent CD pair remain an indivisible run.**
- If backward adjacency is defined using the recorded live ROs, X is the only
  element with RO=D. That condition asks for **XD consecutive** unless its
  stated exception applies.

The exception from [Definition 4 / Lemma 5](https://arxiv.org/html/2305.00583v3#S5.SS2)
does not cover this case when applied to these live origins: X and D have
different LOs, but there is no element between A and D outside A's LO ancestry.
B has LO=A; C reaches A through B; X has LO=A. Counting deleted B does not help:
B is also inside A's LO ancestry. This is not the previously rejected argument
that deletes B from the definition.

| Visible order after A | Established C<D | Requested X<D | Retained LO placement | XD consecutive |
|---|---|---|---|---|
| XCD | Yes | Yes | Yes | No |
| CXD | Yes | Yes | No | Yes |
| XDC | No | Yes | Yes | Yes |

The other three permutations violate X<D. Thus no order satisfies all these
conditions. Unlike the earlier cycle, no flat reverse-RO comparison is needed
to state this visible trade-off.

For the desired semantics, remove the extra retained-LO-placement constraint,
not XD clumping. Then **ACXD** preserves C<D, honors insertion before D, and
keeps XD together. The empty intersection of all four constraints is not a
reason to accept v1's AXCD as correct.

This use of full retained LO traversal is explicit. The argument is not a
claim that a newly redefined forward-adjacency predicate on visible elements
alone automatically entails that traversal after deletions.

## What it means for the prototype

The prototype selects XCD, preserving requested placement, survivor stability,
and retained LO structure. It cannot at the same time claim the old
backward-adjacency guarantee over live ROs with the old exception unchanged.
The user has explicitly required XD clumping here. Therefore accepting a
broader exception just to preserve v1 is not the selected solution; the retained
LO traversal requirement must be reconsidered instead.

In particular, `liveRightOrigin=D` currently records which live boundary the
editor saw; it is not a promise to preserve the complete FugueMax clumping
semantics around D. Resolving D to B does not make that distinction disappear.

Published FugueMax also returns AXCD on this history, but it records RO(X)=B,
not D. It therefore does not owe XD adjacency. Its retained X-B adjacency is
satisfied. The published result is not a counterexample to its own contract.

## N7 remains separate

There is one deletion followed by one insertion here. We neither swap them nor
compare with a ghost history. This shows a limitation of carrying the old
backward guarantee over to live ROs. It does not derive insert/delete commutation
from stability, convergence, or non-interleaving. Nor does merely adding a
commutation rule remove the incompatible demands listed above.

## Reproduction

Strict desired-behavior regression (expected to FAIL v1 with AXCD != ACXD):

```sh
node fugue-interleave/test_next_live_backward_tradeoff.js --require-clumping
```

Same assertion against v2 (passes):

```sh
node fugue-interleave/test_next_live_backward_tradeoff.js --require-clumping --module ./next_live_boundary_prototype.js
```

The strict check also validates semantic LO/live RO metadata, snapshots after
each delivery, and editing/synchronizing after restoration. The same visible
expected result applies in all four delivery orders.

Historical diagnostic only:

```sh
node fugue-interleave/test_next_live_backward_tradeoff.js
```

The fixed-history diagnostic checks prototype and published outputs, all four
causal placements of C relative to D → delete(B) → X, survivor stability at
each delivery, the prototype's actual live metadata, absence of the old
exception witness, and all six orders of X,C,D. Exit zero means the documented
trade-off was reproduced, not that backward non-interleaving passed.
