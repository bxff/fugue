# When the direct reverse-RO comparison applies

Clarification recorded 2026-09-06. This note uses LO and RO directly; no
implementation-tree terminology is needed to state the condition.

## The condition we had been omitting

For two elements U and V, first require the same LO, say P. Before directly
reverse-comparing their individual ROs, require **both** of these:

1. `RO(U)=end` or `LO(RO(U)) != P`.
2. `RO(V)=end` or `LO(RO(V)) != P`.

When these conditions hold and their ROs differ, the element whose RO is
later goes first. End is the rightmost boundary. Equal ROs use the specified
ID tie-break. This is the applicable comparison from
[paper section V-E](https://arxiv.org/html/2305.00583v3#S5.SS5), expressed using
origin relationships. It is **not the whole algorithm**: when a condition
fails, other RO relationships determine placement; one cannot simply fall
back to this same comparison or to arbitrary IDs.

The incorrect shortcut was:

> Same LO is enough to reverse-sort the elements by their individual ROs.

That shortcut even fails for inserting X between A and an undeleted B: B has
LO=A, RO=end and X has LO=A, RO=B. It would put B before X, although the editor
just inserted X before B. The missing condition blocks that comparison:
`LO(RO(X)) = LO(B) = A = LO(X)`.

## The exact distinction in the deletion example

B and D have LO=A; C has LO=B. The editor deletes B and inserts X into AC.

| Check | Published X | Next-live X |
|---|---|---|
| LO(X) | A | A |
| RO(X) | B-deleted | C |
| LO of X's RO | LO(B)=A | LO(C)=B |
| Different from LO(X)=A? | No | Yes |
| Does X qualify for the direct comparison? | No | Yes |

D qualifies because RO(D)=end. Thus the published case does not acquire a
direct D<X requirement from comparing D's end against X's B. After changing
X's RO to C, retaining this comparison *does* give D<X. That is why the two
statements in the earlier discussion do not contradict one another.

The status of B as deleted is not itself the condition. What matters here is
whether the element named by RO has the same LO. Existing origin relationships
are not erased just because their element becomes invisible.

## Do not turn the clarification into another overclaim

Applying this unchanged condition to next-live origins is a requirement we
were investigating, not an automatic extension of the paper's correctness
theorem to modified origins. The [ordering cycle](LIVE_RO_ORDERING_CYCLE.md)
rules out retaining that combination of conditions and observed placements;
it does not rule out every possible live-RO design.

See [the published-ordering review](PUBLISHED_ORDERING_REVIEW.md) for the
separate question of whether the published algorithm has a comparable conflict.
