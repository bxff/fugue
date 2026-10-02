# Keep the live right boundary — v2 experiment

Recorded 2026-09-06. **Candidate, not a complete correction.** The prior
ancestor-lifting prototype is preserved but rejected for the required clumping
behavior. No commits or pushes are implied by this record.

**Updated contract:** the user clarified that the old comparison demanding D<X
is not a requirement of the new design. V2 passes Case 1's revised placement
requirement (AXCD), not that old comparison. [The live-gap contract](LIVE_GAP_CONTRACT.md)
records the revised comparison scope and additional deterministic verification.
Case 2's ACXD also passes; raw N3/N7 still fail. This is not a complete correction.

## What was wrong with v1

In [the full witness](LIVE_RO_BACKWARD_TRADEOFF.md), C and D are concurrent
insertions after B. LO(C)=LO(D)=B; D was not typed after C. An observer sees
ABCD. Another editor sees ABD, deletes B, and inserts X into AD with LO=A,
live RO=D. The required result is **ACXD**:

- C<D is preserved; C and D need not be adjacent.
- X remains before the D it was inserted before.
- XD stays contiguous.

V1 walked D → B → A and anchored X before B, producing AXCD. It enforced the
extra constraint that B and all its continuations stay on the same side of X.
This made the concurrent C,D pair effectively indivisible relative to X. That
is not justified by their established relative order alone. It was a mistake
to present preserving that extra constraint as an equally acceptable solution
to the user's desired clumping requirement.

The witness does not show that published FugueMax violates its own contract:
its RO(X) is B, not the newly selected live D. It also does not derive N7.

## The v2 placement rule

[next_live_boundary_prototype.js](../../fugue-interleave/next_live_boundary_prototype.js)
records the actual live LO and RO explicitly. It never lifts live D to a
deleted LO ancestor merely because of the D → B → A relationship.

To encode an insertion between live L and R:

1. If R is after L within L's existing storage subtree, insert directly before
   R using the left-side attachment.
2. Otherwise attach after L and use R (or end) as the immutable external right
   boundary for storage ordering.

The physical attachment is not the semantic LO. In the witness X is stored
before D, but **LO(X)=A remains in the operation and snapshot**. Consumers must
read that field, not reconstruct LO(X)=B from the storage tree. V2's origin
accessor uses the recorded metadata.

This placement is close to the earlier next-live candidate. It is not a new
proof or a fundamentally new integration algorithm. The differences from
that candidate are explicit origin metadata, the same-author total tie-break,
and dependency-aware snapshot replay inherited from the isolated v1 experiment.
The failed v1 placement rule is not inherited. V2 messages and snapshots have
a distinct format identifier and are not compatible with v1 or published nodes.

Both origins and the attachment are immutable. A receiver does not recompute
them using its own deletion knowledge. No older insertion moves or changes LO.
There is no inferred or explicit splice operation.

## What it deliberately no longer promises

After deletions, the storage order is not necessarily the published traversal
of the authored-LO tree. That is exactly what permits ACXD. Recording the
authored LO does not establish that the old traversal theorem still applies.

Likewise, applying the old direct reverse-RO comparison blindly to all pairs
qualifying under its original LO criterion still recreates the earlier cycle.
V2 does not claim to satisfy that unchanged comparison on live origins. The
subsequent live-gap contract specifies its narrower comparison scope and
checks behavioral properties independently. A complete characterization of
all clumping cases remains unestablished.

The fixed forward-run control C2 passes. That is not a proof that every
possible formalization of forward non-interleaving survives the deletion cases.
The new expectation distinguishes a concurrent ordered pair from a typed run;
it must not silently become permission to split genuine forward runs.

## Deterministic checks

| Check | V1 ancestor lifting | V2 live boundary |
|---|---|---|
| Concurrent C,D; X inserted before live D | AXCD — fails required XD clumping | ACXD — passes |
| Case 1; X inserted before live C | AXCD using changed structural comparisons | AXCD; unchanged live-RO rule still fails |
| Same-author BX snapshot witness | BX before/after | BX before/after |
| Retained main suite | 9 pass, N3/N7 fail | 9 pass, N3/N7 fail |

The clumping regression checks all four causal deliveries, local insertion,
existing-survivor order, actual origin metadata, snapshots of intermediate
states, and editing plus synchronization after restoration. The earlier cycle
check covers its five causal deliveries and reports the old raw-RO oracle's
failure explicitly rather than calling that oracle satisfied.

From the repository directory:

```sh
npm run test:live-ro-clumping --prefix fugue-interleave
node fugue-interleave/test_next_live_order_cycle.js --module ./next_live_boundary_prototype.js
node fugue-interleave/test_next_live_snapshot.js --module ./next_live_boundary_prototype.js
node fugue-interleave/test_tombstone_invariance.js --module "$PWD/fugue-interleave/next_live_boundary_prototype.js"
```

The last command must still exit nonzero: N3's raw edit-order comparison and
N7 remain unsatisfied. The new test is standalone because it explicitly asks
about a live-RO candidate; do not count a published node's RO=B as though it
promised the same live RO=D. The old main suite is unchanged.

No randomized search was used for this change. These checks reproduce the
desired visible outputs. Under the updated contract, Case 1 no longer also
requires D<X; the old diagnostic remains useful to show why that comparison
was dropped. These checks do not establish general completeness, arbitrary
delivery correctness, or all clumping semantics. The production/current
`fugue-max-simple` implementation remains unchanged.
