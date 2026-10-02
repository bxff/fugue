# Automatic normalization of unsent edits — 2026-09-06

**Final status of this investigation: the protocol prototype is incomplete.**
The composed-history check below finds a concrete ghost-neutrality failure.
`npm run test:normalized-protocol` now includes that required check and exits
nonzero. The passing component results below must not be presented as a
completed correction. The local normal-form argument remains valid; the
distributed receive-window composition does not.

This is a separate **protocol prototype**, not a replacement already installed
in `fugue-max-simple`. It combines the V2 live-boundary placement kernel with
automatic normalization of ordinary local `insert` and `delete` calls. There is
no explicit splice or replacement declaration. The original per-operation
suite is unchanged: the bare V2 kernel still fails raw N3/N7.

## Why another right-origin exception cannot finish this job

The [two ordering cases](TWO_CASES_PROBLEM_STATEMENT.md) remain unchanged:
Case 1 requires AXCD; Case 2 requires ACXD. Passing those does not establish
the original hidden-edit equivalences.

Here is a separate, conditional representation limitation. A, B, C are
independent initial inserts ordered A<B<C. X sees AC and inserts between A,C;
Y sees AB and inserts between A,B. Both the published implementation and bare
V2 produce AXYBC while everything is live.

| History | Observation | Required final order |
|---|---|---|
| Y is sent and observed before B is deleted | Observer already sees AXYBC | AXYC, by survivor stability |
| Y and delete(B) both remain unsent until the end | No observer sees the intermediate Y/B state | AYXC, by N3's four-world equality |
| B never existed for Y's author | Y targets (A,end), X targets (A,C) | AYXC, by the delete-free reverse-RO control |

In the existing per-operation protocol, the first two histories have
**byte-identical complete message lists**. The difference is when a prefix was
handed to another observer, which those insertion/deletion messages do not
record. A deterministic function of that same operation set cannot produce
both AXYC and AYXC.

[The executable witness](../../fugue-interleave/test_hidden_edit_boundary.js)
checks this for the published baseline and V2. The assumptions matter: this
combines N3's specific four-world requirement, delete-free clumping, survivor
stability, and a publication-blind immutable per-operation representation. It
does **not** prove N7 alone impossible, every algorithm impossible, or that an
explicit user transaction is necessary. It motivates representing unsent edits
differently from edits already exposed to another replica.

## One general rule for local edits

Maintain a private draft over the last committed visible **identities**, not
just characters. Show each edit immediately. At actual outbound handoff:

1. Remove old identities absent from the final draft.
2. Discard local creations that did not survive.
3. Insert surviving local creations in their original creation order, each at
   its position relative to the identities already present.
4. Allocate permanent insertion IDs only now. Commit the result in one causal
   frame, and never rewrite that frame after handing it off.

This is an identity-aware normal form, not recognition of N3, N7, a particular
alphabet, or a particular gap. Backward typing is not flattened into forward
typing: surviving creation order is retained.

For the same base identities, final surviving identity sequence, and surviving
creation order, the normal form is identical (up to temporary-local-ID names).
The deletion set and replay order are identical. Inductively, each replay step
has the same current identities and chooses the same next-present boundary,
so its insertion index and neighbors are identical too.

Consequently, raw adjacent insert/delete commutation and cancellation of a
local inert pair produce identical committed edits in arbitrary such contexts.
This is the useful general argument; a list of passing named strings is not a
substitute. It is **not** a proof that V2 satisfies every non-interleaving law.

Implementation:
[unpublished_edit_normal_form.js](../../fugue-interleave/unpublished_edit_normal_form.js).

## Incoming ghosts must not manufacture a publication boundary

The first protocol attempt sealed local edits on every receive. That failed:

- Y is still unsent, inserted before live B.
- An unrelated remote g is received, then deleted.
- The local author deletes B and finally sends their work.
- Clean history gives AYXC; the received ghost made it AXYC by sealing Y early.

The negative control remains executable. A second attempt reopened the draft
only if **no local editing at all** happened while g was visible. That was also
too narrow: inserting U in an unrelated (A,Y) gap gave clean AUYXC but noisy
AXUYC. Neither origin of U was g.

The current rule instead retains a checkpoint before tentatively sealing
unsent local work to integrate incoming messages. It tracks whether subsequent
local edits actually use newly received identities as origins or delete targets.
If the incoming history returns to exactly the checkpoint's visible identity
sequence without such a dependency, reconstruct the private draft, including
unrelated local edits, and normalize it again at eventual outbound handoff.

Only provisional local nodes/frames are regenerated. Incoming operations and
tombstones are retained. Published local operations are never rewritten.
An in-flight Z that references an apparently inert deleted B remains valid.
A local Q genuinely authored after received B prevents this reopening.

Implementation:
[normalized_boundary_replica.js](../../fugue-interleave/normalized_boundary_replica.js).
This checkpoint/replay implementation prioritizes inspectability, not speed
or bounded memory. A long receive interval can retain substantial history.

## Exact protocol boundary

The API is ordinary `insert(index, value)` / `delete(index, count)` plus the
transport's `publish()` handoff and `receive(frame)`. No special replacement
operation is required from the editor. `publish()` is not an acknowledgement:
once frames are returned for transport, they are immutable even if delivery is
delayed. All external exposure must go through this boundary.

Private `save()` preserves pending commands, sealed-but-unsent frames, and the
receive checkpoint. It does not publish. `restore()` resumes the same
single-writer identity; the old instance must be retired. These private
snapshots must not be distributed as public CRDT snapshots behind the facade.

If each raw call is immediately published, the two edits are exposed separately
and the hidden-interval N7 premise does not hold. The implementation cannot
retroactively unpublish that prefix. This distinction is part of the protocol,
not a claim that an arbitrary timeout can infer user intent.

## Third failure: a neutral component inside a non-neutral interval

Name: **Overlapping ghost and surviving arrival**.

Use independent A, B, C with A<B<C. X sees AC and inserts between them.
Y's author knows AB; neither X nor any local Y edit has yet been received by
that author/another observer respectively. Compare these local schedules:

| Clean history | History with unrelated g |
|---|---|
| Insert Y before B | Insert Y before B |
| — | Receive g |
| Delete B | Delete B |
| Receive independently inserted H | Receive the same H |
| — | Receive delete(g) |
| Publish local edits | Publish local edits |

The local state is AYH in both worlds. No local edit references g; its insertion
and deletion are the only extra operations. But the prototype's later merge
with X gives **AYXCH** in the clean world and **AXYCH** in the noisy world.

The checkpoint logic cannot reopen the local draft: incoming H survives, so
the incoming interval never returns to the checkpoint's visible identity
sequence. Consequently g still caused a premature local seal. This is the same
core neutrality law under independent concurrent composition—not a new optional
semantic demand, nor an exposed-prefix stability exception.

The strengthened
[overlapping-history checker](../../fugue-interleave/test_normalized_overlapping_history.js)
enumerates independent base elements, partial author views, target identities,
concurrent witness gaps, and all legal interleavings of the local replacement,
the remote ghost pair, and a surviving remote insertion. It requires equality;
the known failure is not an expected-success assertion or an exclusion.

The previous staged checker covered a wholly neutral incoming interval. It
could not establish that removing a neutral **component** from a larger
non-neutral interval leaves the result unchanged. That missing closure under
composition is why its 8,498 passing comparisons were insufficient.

Exhausting those schedule placements also found a **smaller failure**, without
H at all. Start with A and an independent concurrent X from an empty document.
The local author receives independent g, inserts Y before A, receives delete(g),
deletes A, then publishes. Neither local edit references g. The final merge is
YX; omit the two g deliveries and it is XY. Here g arrived before the private
draft began, so the checkpoint already contains g and cannot recognize its
later deletion as removal of an irrelevant component. This is another boundary
of the same faulty whole-window abstraction, not a new requirement.

Final deterministic result: **9,900 comparisons, 545 failures**, including
109 without a surviving foreign arrival. The generator varies independent base
origins as well as schedule placements; the older staged check used sequential
committed contexts. Both generator restrictions had concealed relevant cases.

This rejects the whole-window recovery rule as a complete solution. A successor
needs dependency-aware treatment of individual incoming components and local
drafts, not a special case for H or a claim that H makes g meaningful. That
successor has **not** been implemented or established correct here.

## Evidence and limits

All checks below are deterministic; no randomized search was added in this pass.

| Check | Observed coverage |
|---|---|
| Normal-form checker | 768 contexts; 9,632 raw commutation pairs; 3,552 ghost pairs, including equal-valued distinct identities and multi-element replacements |
| Protocol fixed regressions | 64 N3 deliveries, 8 N7 deliveries, 7 named-case deliveries, 20 controls |
| Staged remote-neutrality checker | 73 committed contexts; 8,498 comparisons; 4,760 private snapshot trials |
| Explicit staged exclusions | 997 candidate edits actually reference the live remote ghost and therefore are not inert-ghost comparisons |
| Overlapping-history checker | 9,900 comparisons, 545 failures (109 without the surviving arrival); included in the aggregate test command |

The protocol regressions include the original full ABCD figure, its smaller
reduction, all four N3 worlds, raw N7 with both relevant sender orders, Case 1,
Case 2, S1/S2 deletion stability, forward PQ continuation, C3 with a real
delete-publication boundary, and late dependent insertions. They also retain
the failing eager-seal negative control.

Atomic causal frames change the set of legal network interleavings: e.g. the
two named cases have 4 and 3 tested frame-level schedules, not the old 5 and 4
individual-operation schedules. That is reported openly, not counted as extra
coverage of the old model.

The existing V2 deterministic live-gap checker remains a separate kernel test:
434 committed contexts, 33,764 run combinations, 202,584 causal deliveries,
25,323 ghost comparisons, 67,568 snapshots, and 270 external-RO comparisons.
Its bounds and exclusions remain in [LIVE_GAP_CONTRACT.md](LIVE_GAP_CONTRACT.md).

These results establish a general local normal form and a **known-failing**
protocol prototype, not a completed correction.
The general staged checker uses small committed contexts and one inert remote
component. The new overlapping-history checker exposes a failure beyond that
scope. More writers, crash/network models, and performance are not exhaustively
covered. The original fuzzers
still exercise the per-operation model and have not been relabeled as protocol
proofs. Production code and their expected failures were not silently changed.

Run from `fugue-interleave`:

```sh
npm run test:hidden-edit-boundary
npm run test:normalized-protocol
npm run test:live-gap-contract
```
