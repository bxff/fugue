# The two ordering cases — authoritative problem statement

Recorded 2026-09-06. Use these names and numbers consistently. This document
supersedes conversational claims that matching a visible output, or a successful
diagnostic exit status, established a corrected algorithm.

**No candidate has an established complete solution to the original problem.**
V1 fails Case 2. The user has clarified that the old reverse-RO comparison need
not survive unchanged: Case 1 should require AXCD, not additionally D<X.
[The revised live-gap contract](LIVE_GAP_CONTRACT.md) documents V2's replacement
comparison scope, its deterministic checks, and its remaining raw N3/N7 failures.
Passing the revised placement requirement is not passing the old comparison.

Here `<` means relative order of element identities. Preserving C<D does not
mean their numeric indexes cannot change, or that C and D must be adjacent.
B† means retained but deleted B. LO is the authored live predecessor; live RO
is the live successor. A separate storage reference is not silently substituted
for either field when evaluating a semantic requirement.

## Case 1 — Live-RO ordering cycle

### Exact history

1. Share A.
2. Author 1 types B then C after A, producing ABC.
3. Author 2 knows only A and concurrently inserts D after A, producing AD.
4. An observer merges to ABCD. Choose B/D IDs that give this order. The typed
   BC continuation precedes D; in particular, C<D is established.
5. Another editor knows ABC, not D. They delete B, see AC, then insert X between
   A and C, producing AXC.

| Element | LO | Live RO at insertion |
|---|---|---|
| B | A | end |
| C | B | end |
| D | A | end |
| X | A | C |

### Required observations and the conflicting rule

- Requested insertion fixes **X<C**.
- Previously observed order fixes **C<D**. Both survive.
- Applying the unchanged eligible reverse-RO comparison to X and D gives
  **D<X**: they share LO=A, RO(D)=end, and LO(RO(X))=LO(C)=B differs from A.

The combination is **X<C<D<X**. No order satisfies it.

The required visible result from the actual insertion and established order is
**AXCD**. A replacement must justify why its general ordering rule permits that
result instead of demanding D<X. The old reverse-RO condition cannot be retained
unchanged with these live origins. This is a semantic incompatibility, not just
a storage bug, but does not exclude every redesigned next-live algorithm.

**What is not a solution:** returning AXCD while claiming the old D<X comparison
also passes. The simple patch and V2 return AXCD and still fail that comparison.
Recording LO(X)=A explicitly does not change the inequalities.

Published FugueMax itself records RO(X)=B†, not C. Since LO(B)=A, its X does not
qualify for that direct comparison. This witness is not an internal contradiction
in published FugueMax's own origin convention.

### Evidence

- [Detailed history and scope](LIVE_RO_ORDERING_CYCLE.md)
- [Executable diagnostic](../../fugue-interleave/test_next_live_order_cycle.js)

The diagnostic enumerates the six X/C/D orders and checks five causal deliveries.
Exit zero means the conflict was reproduced, **not** that a candidate satisfies
the incompatible requirements.

## Case 2 — Lost live-RO clumping

### Exact history

1. Share AB, with LO(B)=A.
2. Author 1 independently inserts C after B, producing ABC.
3. Author 2 independently inserts D after B, producing ABD.
4. An observer merges to ABCD, establishing C<D.
5. Another editor knows ABD, not C. They delete B, see AD, then insert X between
   A and D, producing AXD.

| Element | LO | Live RO at insertion |
|---|---|---|
| B | A | end |
| C | B | end |
| D | B | end |
| X | A | D |

### Required result

- Preserve **C<D**.
- Honor **X<D**.
- Preserve **XD adjacency** in this case.

These requirements give **ACXD**. They are compatible.

C and D are concurrent alternatives after B: **LO(D)=B, not C**. They are not
a forward-typed CD run. Their established order does not by itself justify
keeping them together as an indivisible block relative to X.

X is the only insertion with live RO=D. The old backward-adjacency exception,
if evaluated on these live origins, does not excuse C between X and D: C's LO
chain C → B → A stays inside A's ancestry. B's deletion does not create an
outside-ancestry obstruction. This observation supports the required XD clump;
it does not assert that every insertion must always remain next to its RO.

### Why V1 is incorrect for this requirement

V1 follows D → B → A and moves X's placement reference back to B. It consequently
puts X before both C and D and produces **AXCD**. It preserves an extra rule:
the complete retained LO traversal must remain intact. That extra rule forbids
ACXD, but it is not one of the three required observations above.

The earlier four-constraint impossibility calculation included this extra rule.
It does **not** establish that the desired Case 2 result is impossible. It shows
why V1's additional restriction must be reconsidered, not why XD clumping may
be discarded. V1 is preserved as a failed candidate, not accepted as an equally
valid choice for the requested semantics.

### Evidence

- [Full failure record](LIVE_RO_BACKWARD_TRADEOFF.md)
- [Strict regression](../../fugue-interleave/test_next_live_backward_tradeoff.js)

Use `--require-clumping` to assert ACXD. Without that flag, the script is a
historical failure-reproduction diagnostic, not a passing clumping regression.

## Do not confuse the histories

| Distinction | Case 1: Live-RO ordering cycle | Case 2: Lost live-RO clumping |
|---|---|---|
| LO(C) | B | B |
| LO(D) | A | B |
| X's editor knows | ABC, not D | ABD, not C |
| Editor after deletion | AC | AD |
| LO(X), live RO(X) | A, C | A, D |
| Required visible result | AXCD | ACXD |
| Obstacle | Old reverse-RO comparison demands D<X | V1 lifts D to B and incorrectly puts X<C |

The separate two-insertion X/Y example is **neither Case 1 nor Case 2**. Do not
substitute it when either name is used. "Three constraints" in Case 1 refers to
three inequalities, not three examples.

## Candidate status — outputs and rule claims are separate

| Candidate | Case 1 | Case 2 | Conclusion |
|---|---|---|---|
| Simple next-live lookup patch | AXCD; unchanged live-RO comparison fails | Not used here to certify a complete solution | Not a solution of the unchanged-rule conflict |
| V1 ancestor lifting | AXCD using changed structural comparisons; old comparison on declared live RO still fails | AXCD, fails required clumping | Rejected for Case 2 |
| V2 direct live-boundary placement | AXCD; revised placement requirement passes, unchanged live-RO comparison deliberately not required | ACXD, passes this regression | Supported candidate; raw N3/N7 still fail, not a complete correction |

Do not aggregate Case 1's successful diagnostic exit with Case 2's successful
regression and call them two semantic passes. V1's structural reference B also
must not be fed to an oracle that purports to check its recorded live RO=C.

## Relation to the original goals

Ghost neutrality and raw insert/delete commutation (N7) remain separate original
requirements. Neither ordering case compares a ghost-present/absent pair or
swaps insertion with deletion. **Neither proves N7 necessary or sufficient.**
V1 and V2 also still fail N3's raw edit-order comparison and N7. This document
does not delete those requirements or rename them Case 1/Case 2.

## Requirements for the next claimed result

Before calling another candidate a fix:

1. State a general ordering rule over declared semantic inputs, including when
   reverse-RO ordering and clumping apply and when they do not. Do not define
   correctness as whatever a chosen storage traversal returns.
2. Derive AXCD for Case 1 and ACXD for Case 2 using that same rule. Name every
   changed old condition; do not claim it still passes unchanged.
3. Check how the proposed rule fails when a genuine typed continuation replaces
   the concurrent pair, when a boundary has a deleted ancestor, or when a
   concurrent insertion adds another contender for adjacency. Check actual
   causal feasibility and tombstone-inclusive metadata before claiming a cycle.
4. Keep the witnessed failure of each prior candidate executable. Assert the
   required behavior separately from reproducing a known failure.
5. Report local placement, established-order preservation, clumping, delivery
   agreement, restoration, ghost neutrality, and raw commutation separately.
   Finite passing examples do not establish a complete semantics.

The subsequent [live-gap contract review](LIVE_GAP_CONTRACT.md) retains these
two histories and records the changed comparison requirement explicitly. There
is no V3 or claim of completeness, and no randomized contradiction search.
