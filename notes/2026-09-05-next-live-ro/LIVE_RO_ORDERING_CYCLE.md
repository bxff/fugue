# Live-RO ordering cycle

**This is Case 1.** See the [authoritative two-case problem statement](TWO_CASES_PROBLEM_STATEMENT.md).
Returning AXCD is not a pass of the unchanged live-RO comparison; V2 still
fails that comparison. The diagnostic's zero exit reproduces the conflict.

Part of the [session record](README.md). See [SOURCES.md](SOURCES.md) for verified
repository identities, pinned revisions, and a repeatable YjsMod check.

This is a semantic counterexample to combining **next-live right origins with
FugueMax's unchanged reverse-RO root ordering**, while preserving requested
insertion positions and the established order of surviving characters.

It does not assume N7, compare insert/delete permutations, use save/load, or
compare ghost histories. Unlike **Lost left-origin grouping**, the argument
does not depend on a physical tree encoding losing the authored left origin.
Even an implementation storing every logical LO explicitly faces this cycle
if it applies the same reverse-root ordering rule to the live ROs.

## One history

1. Share A.
2. One author types B then C after A, producing ABC. Another author, who knows
   only A, types D after A, producing AD. B and D have the same LO=A and RO=end.
   Choose their IDs so B precedes D.
3. An observer merges these branches while B is still alive: **ABCD**. This is
   ordinary delete-free FugueMax behavior: the forward-typed BC run stays
   together ahead of D. Thus **C precedes D**, an observed relation between
   two survivors that later operations must not reverse.
4. A different editor knows ABC, but has not received D. That editor deletes B,
   sees AC, and inserts X between A and C, obtaining **AXC**. Thus **X precedes
   C** by the requested insertion position.
5. Deliver all remaining operations. C, D, and X all survive.

There is no alternate execution swapping the deletion and insertion.

## Origins if X selects its next live right boundary

| Element | Authored LO | Insertion-time RO | Status |
|---|---|---|---|
| B | A | end | Deleted only after the observer saw ABCD |
| C | B | end | Survives |
| D | A | end | Survives |
| X | A | C | Survives |

Within the logical LO=A group, D and X are both roots of the RO forest:
D points to end; X points to C, which belongs to the LO=B group, not LO=A.
The reverse-root clause in [FugueMax section V-E](https://arxiv.org/html/2305.00583v3#S5.SS5),
if retained for these new origins, orders D before X because end is to the
right of C. This comparison concerns **two live roots** and a **live boundary**;
it is not merely a demand to sort an invisible tombstone.

## The contradiction

| Required relation | Reason |
|---|---|
| X < C | The editor inserted X into AC, before C |
| C < D | The observer already displayed ABCD; neither C nor D is deleted |
| D < X | Reverse-RO ordering of the LO=A roots: RO(D)=end > RO(X)=C |

Together these require **X < C < D < X**. No linear order can satisfy them.

In particular, fixing the implementation to move D before X cannot solve the
problem: D-X-C reverses the previously observed C-D order; C-D-X puts X after
the C that the editor explicitly inserted it before. Preserving the two
observed relations requires X-C-D, which violates the proposed reverse-root
comparison. Moving or hiding B does not break this cycle among live survivors.

## What the implementations do

| Implementation | Observer before deletion | Editor after insertion | Final visible order | RO(X) |
|---|---|---|---|---|
| Published FugueMax | ABCD | AXC | AXCD | B tombstone |
| Published + next-live lookup only | ABCD | AXC | AXCD | C |

The matching visible results are intentional: the patched result respects
local insertion and survivor stability, but contradicts reverse-root ordering
over its changed origins. The original does not have that contradiction:
RO(X)=B puts X *inside* B's RO tree in the LO=A group, rather than making X
a separate root to reverse-sort against D. X precedes B, B's continuation C
follows B, and D follows that group. Hiding B gives AXCD.

## Does published FugueMax also force D before X or make survivors jump?

**No, not in this history.** Sharing LO=A is not sufficient to compare X's
own RO directly with D's RO. The root rule applies to the roots of their
respective RO trees, not to every pair in the LO=A group.

| Question | Published FugueMax | Next-live origins |
|---|---|---|
| RO(X) | B | C |
| Does RO(X) also have LO=A? | Yes: LO(B)=A | No: LO(C)=B |
| Root of X's RO tree in the LO=A group | B | X |
| Roots compared against each other | B and D | X and D |
| ROs used for that root comparison | end and end | C and end |
| Result of the root rule | B's group before D, by IDs | D before X, by reverse RO |

In published FugueMax, the forest visits X before its parent B (post-order).
The roots B and D tie on RO=end, and their chosen IDs order B before D. C is
a forward continuation of B in the LO tree. The resulting tombstone-inclusive
order is **A X B-deleted C D**, and the visible order is **AXCD**. Deleting B
does not erase it from the forest or turn X into a new forest root.

The observer's actual timeline is **ABCD → ACD → AXCD**: remove B, then add X.
Existing survivors do not reverse order. A character's numeric index changing
when text is inserted or deleted before it is not a survivor-order violation.

The test additionally enumerates all five causally legal deliveries of this
fixed operation set: A,B,C,delete(B),X form a dependency chain, and D can be
delivered anywhere after A. For both implementations, every schedule finishes
at AXCD and every intermediate delivery preserves the relative order of
existing survivors. These checks do not include snapshot restoration.

Thus this is **not a newly discovered published-FugueMax jump or convergence
failure**. Nor does the lookup-only patch actually jump on this trace: it
violates the proposed root-order comparison instead. The cycle says that
enforcing D<X as an additional requirement would necessitate violating some
other requirement; it does not say that the implementations actually do so.

## YjsMod comparison: stored-anchor substitution failure

Checked Seph Gentle's reference source at revision
[`c539474087701c778c52b2974019f07c5bce8e23`](https://github.com/josephg/reference-crdts/blob/c539474087701c778c52b2974019f07c5bce8e23/crdts.ts).
The source SHA256 was
`5321bdbcc211ccdf2408a63f220c6b0a262a0354a3b5897d6ca2685ff0a709fd`.
This source aliases `fugueMax.integrate` to `integrateYjsMod`, but the complete
procedure is a bounded scan with nested-insertion handling, not a flat global
sort of (LO, reverse RO, ID). Its basic merge helper also explicitly does not
propagate deletions; that helper was not used in this comparison.

After deleting B from ABC, the visible insertion gap is (A,C). Native
`yjsMod.localInsert` nevertheless stores X's anchors as **(B-deleted,C)**:
it finds C's raw index and takes the preceding raw item as `originLeft`.
The authored visible LO is still A. Do not equate this stored field with the
paper's visible-predecessor definition of LO.

Using the same integration routine for both schedules gives:

| X's supplied stored anchors | A,B,C,D,delete(B),X | A,B,C,delete(B),X,D |
|---|---|---|
| (A,B-deleted), matching published FugueMax's logical origins | AXCD | AXCD |
| (B-deleted,C), native reference generation | AXCD | AXCD |
| (A,C), substitute visible LO and next-live RO | AXCD | ADXC |

For each row, both receivers integrate the same insertion payloads. Deletion
is applied by identity (locating B's visible index at the scheduled deletion).
The source's own local generator creates A,B,C,D and the native X; the other
two rows substitute only X's stored origins. No ordering code is modified.
The source was transpiled in memory; its unused debug-print colour dependency
was stubbed. These results were rechecked against the pinned revision above.

Classification: **stored-anchor substitution breaks this integration
procedure's convergence**. This is neither an unmodified-YjsMod failure nor
a proof against every algorithm using live boundaries. The native reference
and published FugueMax agree on this example, which is not a proof of their
equivalence for all deletion histories.

In particular, do not record "any deleted left anchor is incorrect" as an
established conclusion. A semantic LO defined as the visible predecessor must
be A here; a separate internal tombstone anchor can still carry meaningful
history. B has a surviving continuation C in this case, so it is not an inert
ghost. An actual semantic failure would require a violated property, such as
ghost-history variance, rather than merely observing that a stored anchor is
deleted. We have not shown such a native-YjsMod violation with this example.

## Exact scope

This refutes "choose next live RO, retain actual LOs and the original
reverse-root ordering, and all other list semantics remain unchanged."
It is not merely a comparator bug in the physical implementation.

It does **not** prove that live right boundaries can never be used by a correct
CRDT. A design may change the ordering rule, introduce additional structural
context, or distinguish a visible editing boundary from a structural ordering
anchor. Any such design needs its own argument; changing the RO lookup alone
does not supply it. Applying the paper's ordering rule here is an explicit
preservation requirement, not a claim that its theorem automatically covers
the changed RO definition.

Nor does this prove N7 is mandatory or sufficient. N7 remains a separate
edit-equivalence requirement. The implication established here is narrower:
**next-live selection needs more than the unchanged origin-ordering rules.**

## Executable check

From the repository root:

```sh
node fugue-interleave/test_next_live_order_cycle.js
```

The test replays the same history on the published baseline and an in-memory
lookup-only mutation. It records actual encoded origins, verifies both local
observations, and checks the final state using the existing general
`origin-forest-order` sensor. Separately, it enumerates all six orders of X,C,D
and verifies that none satisfies the three constraints. Removing any one
constraint admits an order. The command exits successfully when this
counterexample is reproduced and the incompatibility check succeeds; it is
not a pass claiming the patch is correct.

It also checks the different RO-forest roots of X in the two variants, the
observer's deletion/insertion timeline, and survivor stability across all five
legal delivery schedules of these operations.

The mutation imports no candidate implementation and changes no attachment,
comparison, deletion, or traversal code. Its shared diagnostic loader is
`published_next_live_probe.js`. The production algorithm is not changed.
