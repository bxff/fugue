# Does published FugueMax have a similar ordering conflict?

Investigation continued 2026-09-06. This is not a new algorithm or a claim of
exhaustive verification.

## Two different questions

1. Can published FugueMax violate its own insertion placement, stable survivor
   ordering, and applicable reverse-RO comparisons within one history?
2. Can it preserve those rules and also satisfy our additional requirement that
   invisible insert-delete history must not change the surviving order?

We did not find a counterexample to the first question in this investigation.
The answer to the second is already no for the existing N2 witness. These are
different claims: N2 is not evidence of an inconsistency in the published
algorithm's own rules, and is not a newly discovered case.

Read [the direct-comparison condition](REVERSE_RO_CONDITION.md) first. Same LO
alone does not permit directly reverse-comparing two elements' individual ROs.

## Why the next-live cycle does not transfer unchanged

In the cycle history, B has LO=A and C has LO=B. After deleting B, an editor
inserts X between the visible A and C.

- Next-live X has LO=A, RO=C. Since LO(C)=B differs from A, X qualifies for the
  direct comparison with D, which has LO=A, RO=end. That gives D<X.
- Published X has LO=A, RO=B-deleted. Since LO(B)=A, X does not qualify for
  that direct comparison. Comparing end against B to demand D<X is invalid.

The published generator therefore does not create the origins that caused the
cycle. Its tested result is AXCD, without reversing existing survivors. See
[the complete witness](LIVE_RO_ORDERING_CYCLE.md).

## The related forced choice: existing N2, the invisible RO boundary

Create A, B, and C independently in empty documents, with IDs giving A<B<C.
Their LOs are all the start boundary; **B was not typed after A, and C was not
typed after B**. This difference from the cycle history matters.

B is deleted immediately, without its live insertion being synchronized.

- One editor knows A and C, sees AC, and inserts X between them: LO(X)=A,
  RO(X)=C.
- Another editor knows only A and inserts Y after A. Compare two executions:
  B never existed, versus that editor receiving insert(B) and delete(B)
  back-to-back before typing Y. The editor sees A in both executions.

| Element | LO | RO without B history | RO after invisible B history |
|---|---|---|---|
| A | start | end | end |
| B, deleted | start | absent | end |
| C | start | end | end |
| X | A | C | C |
| Y | A | end | B-deleted |

Both X and Y qualify for the direct comparison in both executions:
LO(C)=start and LO(B)=start, each different from their shared LO=A; end also
qualifies.

**Without B:** end lies after C, so reverse-RO ordering requires Y<X.
Published result: **AYXC**.

**With invisible B:** C lies after B, so reverse-RO ordering requires X<Y.
Published visible result: **AXYC**.

Thus the unchanged published origin choices and ordering rule force opposite
X/Y orders. Our ghost-neutrality requirement asks these two executions to
have the same surviving order. All three requirements cannot hold together:

1. Keep these published origin choices.
2. Keep the applicable published reverse-RO comparison.
3. Make invisible B history neutral.

This is a conflict across equivalent histories under our additional semantic
requirement, not a cycle within either execution. No insertion/deletion swap
(N7), splice API, snapshot restoration, or survivor jump is needed. It does
not show that N7 is necessary, nor rule out a redesigned origin/ordering rule.

The executable source remains **N2** in
[the main semantic suite](../../fugue-interleave/test_tombstone_invariance.js).
We have not added a duplicate main-suite case. Reproduce its published result
with this command from the repository directory (JSON mode reports all cases
and does not use a nonzero exit status for semantic failures):

```sh
node fugue-interleave/test_tombstone_invariance.js --module fugue-max-canonical --json
```

## Search for a conflict within published histories

[check-published-ordering.mjs](check-published-ordering.mjs) observes the
unchanged published implementation. It checks actual authored LO and encoded
RO relationships, including an extra pass retaining deleted elements in the
comparison order. It does not substitute next-live origins into the baseline.

Recorded run: seed `published-origin-choice-2026-09-06`, 2,000 traces, 70 random
commands per trace, four replicas. Zero reported failures for:

- Applicable RO comparisons among visible elements.
- Applicable RO comparisons including retained deleted elements.
- Step-by-step survivor-order preservation.
- Convergence after synchronization.
- The existing conservative forward-non-interleaving sensor.

```sh
node notes/2026-09-05-next-live-ro/check-published-ordering.mjs
```

This is a finite search using specific sensors, not a proof of all published
properties. The forward sensor is conservative. Snapshot issues are outside
this search. Ghost neutrality and N7 are deliberately not premises here;
their separate failures must not be relabeled as violations of the published
algorithm's original contract. The paper gives its own ordering characterization
and proof in [section V-E](https://arxiv.org/html/2305.00583v3#S5.SS5); that proof
does not automatically apply after changing how origins are chosen.
