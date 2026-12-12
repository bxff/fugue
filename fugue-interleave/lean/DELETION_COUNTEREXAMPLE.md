# Why deleting g cannot always erase its effect on order

A late reader never displayed `g`. Should that reader see exactly what they
would have seen if `g` had never existed? **Only considering that reader
misses what the writers saw.**

## The counterexample

Fix the writers' IDs so that concurrent insertions of R and S in an empty
document merge as `RS`.

1. Charlie inserts `g`. Alice and Bob receive it.
2. Alice inserts R after g and sees `gR`. Independently, Bob inserts S
   before g and sees `Sg`.
3. Charlie deletes g without receiving R or S. A peer receives both
   insertions before the delete. Its only possible order is `SgR`, since
   the authors already established S before g and g before R.
4. Deleting g leaves `SR`. Switching to `RS` would reverse two surviving
   characters. A late peer receiving the whole batch must agree on `SR`.

Now remove g and its deletion from the history. Both insertion positions
become the empty gap. The same writers' IDs give `RS`. The two histories
must differ even though the late reader never displayed g.

[Deletion.projected_impossible](NewFugue/Deletion.lean) proves this for
any [strong list](NewFugue/StrongList.lean) with that empty-gap outcome.
The proof uses neither a specific CRDT nor any adjacency rule. The strong
list assumption requires one total order explaining every read and each
author's insertion position.

## Which variants should we forbid?

**Keep invisible edit neutrality.** Hold the writers, their real edits, and
the delivery histories of those edits fixed. If the visible document at
every such edit was identical with and without the temporary character,
the extra insert/delete pair must introduce no extra visible ordering.
Compare the same delivered real events by identity. For example, if both
writers edited empty views in both histories, adding a previously deleted g
must never turn `RS` into `SR`.

In the counterexample both writers used a live g. It falls outside that
requirement. [Erasure.lean](NewFugue/Erasure.lean) separates the required
`InvisibleNeutral` from the stronger `sameGap` hypothesis (g may be visible
elsewhere) and the refuted `projectedGap` hypothesis (g can be a neighbor).

## Related regression tests

The [tombstone matrix](../TOMBSTONE_TEST_MATRIX.md) checks several distinct
questions. This counterexample rules out universal erasure. It leaves the
following tests meaningful.

| Cases | What they ask |
| --- | --- |
| N1–N5 | Can hidden history add an ordering variant at the start, inside text, through either attachment route, or across a chain of deletions? N3 also varies edit order. |
| N7 and part of N3 | When no one else observes an intermediate edit, should inserting a replacement then deleting the target merge the same as deleting first then inserting? |
| S1–S2 | Can one deletion or a chain of deletions reverse existing survivors? |
| C1–C2 | Do the Figure 7 groups stay together, and does a forward continuation stay together across a backspace? |
| C3 | Can a late insertion still resolve a deleted anchor? |

The [later placement cases](../../notes/2026-09-05-next-live-ro/TWO_CASES_PROBLEM_STATEMENT.md)
also distinguish a typed continuation from two concurrent alternatives.
They require `AXCD` in Case 1 and `ACXD` in Case 2. Those examples constrain
a future general non-interleaving rule for deletions. They do not define it
for every possible history.

## Check the proof

From the repository root with the pinned Lean toolchain available through Lake, run

```sh
cd fugue-interleave/lean
lake build NewFugue.Deletion
```

The proof uses Lean's standard library. It has no JavaScript or npm dependency.
