# Placement and clumping counterexample review — 2026-09-09

## Scope and result

This review is about **V2 alone**, not unpublished-edit normalization. N7 is
parked: no insertion/deletion swap, replacement equivalence, or publication
protocol is an assertion in the new checker. Ordinary histories can still
contain deletions, as Cases 1 and 2 themselves do.

**No new Case-1/Case-2-style placement or clumping failure was found in the
completed checks below.** This is a bounded negative search result, not a
claim that every desirable ordering property has been perfected. V2 was not
changed to make these checks pass. The previous normalization failures remain
real but are not evidence of a bare-V2 placement failure.

## What ordering choice is being investigated?

Let L and R be the actual live predecessor and successor of a new insertion X.
The useful distinction can be stated using LO chains:

- If following R's LO, then that element's LO, and so on reaches L, keep X
  directly at **R's** position. Do not move its placement back to an earlier
  deleted element on that chain.
- Otherwise R is an external boundary for this after-L insertion. Competing
  after-L insertions with external boundaries use reverse boundary order;
  identical boundaries use a deterministic ID order.

The implementation tests immutable storage ancestry. The checker independently
compares that decision with the authored-LO-chain condition above. No mismatch
was found in the recorded two-author runs. This comparison is recorded
separately from the behavioral correctness assertions.

The reason to expect that equivalence is local to insertion: an element is
placed within its LO's position region. To enter the part after L while
bypassing L in its authored LO chain, an edit would have to skip deleted L.
An author receiving that causally dependent edit would also know L's deletion
and could not then choose L as its **live** predecessor. Before-L attachments
are not counterexamples: R here is after L in the author's visible sequence.
This is reasoning about the eligibility test, not a proof of all clumping laws.

Importantly, this differs from the old immediate test `LO(R) != L`:
`C -> B -> A` does reach A even though `LO(C)=B`, not A. Treating that C as an
external boundary after A recreated Case 1's cycle.

| History | LO chain of the live boundary | Placement being retained |
|---|---|---|
| Case 1: X in (A,C) | C -> B -> A | Before C: AXCD |
| Case 2: X in (A,D) | D -> B -> A | Before D: ACXD |
| Independent A,B,C; X in (A,B), Y in (A,C) | B and C both lead to start, not A | Reverse external boundaries: AYXBC |

V1 made a different decision: after recognizing `D -> B -> A`, it placed X
before **B**. That loses XD clumping. Recognizing the chain is not permission
to replace the actual right boundary with an ancestor.

For Case 1, X and D do not both compete as external-boundary insertions after
A. We do not claim that the old additional D<X comparison passes.

## Adversarial checks

[check_live_boundary_histories.js](../../fugue-interleave/check_live_boundary_histories.js)
builds histories directly from legal edits and causal visibility:

1. For the next operation, enumerate every causally closed subset of earlier
   operations that its author may have received.
2. Enumerate every visible insertion gap and every live deletion target.
3. In fixed-writer mode, retain all of that author's earlier operations and
   replay their own edits at the original causal contexts. Incoming messages
   can therefore occur between local edits. Own messages must reproduce
   byte-for-byte; receiving one's own frames into a fresh replica is not used
   as a shortcut.
4. Compare each history's order with its earlier prefix and replay it in
   creation order and reverse-eligible topological order.
5. Restore a snapshot and compare both visible and tombstone-inclusive order.

The checker records authored LO/RO directly from the author's visible gap,
independently of the candidate's parent/side metadata. It does not generate
only alphabet variations of Case 1 or Case 2, collapse histories with equal
visible text, or use random sampling.

### Behavioral assertions

- An insert is at the requested local index; a deletion removes only its target.
- Existing relative order is preserved, including retained identities. Incoming
  insertions can shift numeric indexes; that is not reordering.
- Recorded LO<X<RO bounds hold whenever the respective boundary exists.
- A live element and its earliest retained direct LO continuation are adjacent.
- A live element and its live RO are adjacent when it is the last retained
  direct reference to that RO and no authored-LO obstruction permits a split.
- Concurrent identical-LO/RO insertions respect sender-ID order.
- For shared-LO insertions whose ROs are both external under the LO-chain
  condition, their order reverses their boundaries' order.

For the adjacency checks, **retained** matters. A deleted node with existing
references is not silently erased from the antecedents. Nor does "LO(Q)=P"
alone demand PQ adjacency when P has other earlier continuations. These checks
adapt the adjacency motivation from the paper's
[Section V-B](https://arxiv.org/html/2305.00583v3#S5.SS2); they do not assert the
paper's complete unchanged characterization after changing origin selection.

### Recorded completed runs

| Run | Histories examined | Outcome |
|---|---:|---|
| Fresh author for every operation, through 6 operations | 1,028,203 | No placement, bound, adjacency, replay, or snapshot failure |
| Two persistent authors, through 5 operations | 71,184 | No failures; 288,318 ancestry comparisons, no mismatch |
| Two persistent authors, through 6 operations | 2,162,898 | No failures; 10,482,782 ancestry comparisons, no mismatch |
| Three persistent authors, through 5 operations | 1,104,909 | No failures; 10,201 external reverse-order checks and 4,478,055 ancestry comparisons, no mismatch |

The fresh-author six-operation run preceded the addition of the explicit
concurrent-tie and ancestry diagnostics. The two-author six-operation run
included those additions but preceded the separate external-reverse sensor.
The three-author run included all the listed sensors.
Do not attribute checks added later to an earlier completed run.

Each history had two deterministic replay checks (not necessarily two distinct
orders), and one snapshot check. These counts are not counts of all possible
network delivery permutations. Bounds are short even when counts are large.

### Negative control: the checker actually detects lost clumping

Running the same exploration against rejected V1 stopped at a backward-clumping
failure after 175,368 histories. Reduce its incidental extra initial element:

- B is inserted; C and D are concurrent continuations after B, ordered C<D.
- Delete B. X's author knows D, not C, and inserts X before D.
- V1 produces XCD instead of CXD, splitting XD unnecessarily.

This is the same failure mechanism as Case 2 without the leading A. It was
found by the general history/adjacency checker, not by matching the named case.
The strict original Case 2 regression remains a separate negative control.

## Why a new arrival should not create a reverse-order cycle

The construction does not re-sort existing positions on deletion. For
after-L competitors, reverse-order keys are outside that after-L position
region. Their comparison therefore does not depend on how the competitors
themselves are arranged. Before-R placement retains R itself rather than
retargeting a whole earlier branch. These are structural reasons for the
stable-order design, not merely observations that two strings matched.

The tests separately check visible order, retained order, and replay/snapshot
agreement so an implementation defect cannot be excused by that rationale.
They do not constitute a formal proof of arbitrary-history convergence or of
every intended clumping condition.

## Reproduction and remaining limits

From `fugue-interleave`:

```sh
node check_live_boundary_histories.js --depth 6
node check_live_boundary_histories.js --depth 6 --writers 2
node check_live_boundary_histories.js --depth 5 --writers 3
node check_live_boundary_histories.js --depth 6 --module ./next_live_position_prototype.js --max-failures 1
```

The last command is a negative control and must fail. The other commands test
V2, not the production package or the normalization facade.

Unbounded histories, longer chains, more persistent writers, all network
delivery schedules, and other possible notions of ideal clumping are not
exhausted. No new counterexample was invented to fill that gap. Conversely,
N7 was not reintroduced as a substitute for a missing placement counterexample.

The result is **stronger evidence for the current placement rule**, not a
completed claim about the entire original tombstone-correction problem.
