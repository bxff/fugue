# Next-live RO investigation — 2026-09-05

This folder collects the findings and corrections from this session. It is a
review record, **not a claim that a complete FugueMax correction exists**.
Old design documents, email drafts, Era experiments, and passing historical
suites are not substitutes for the evidence and limits recorded here.

## Read these first

- **[The LO/RO list-scan implementation](LIVE_RO_SCAN.md)**: V2 expressed as
  a flat scan with actual LO/RO records and a separately derived scan reference;
  no stored parent/side fields, no N7 normalization. Includes both case walkthroughs.
- **[Placement counterexample review (2026-09-09)](PLACEMENT_COUNTEREXAMPLE_REVIEW.md)**:
  current task, with N7 parked. Direct V2 ordering/clumping checks over partial
  multi-author histories, repeated local edits and incoming messages; no new
  failure found within the recorded bounds. V1 is rejected as a negative control.
- **[Publication-aware normalization (2026-09-06)](PUBLICATION_AWARE_NORMALIZATION.md)**:
  a conditional exposed/hidden-message limitation, a general normal form for
  raw unsent insert/delete edits, and a separate protocol prototype that passes
  N3/N7 and staged-ghost checks but **fails composed incoming history**. No
  explicit splice API; the required aggregate suite reports the failure.
- **[Revised live-gap contract](LIVE_GAP_CONTRACT.md)**: the old D<X comparison
  is not mandatory for the new design; current placement rule, deterministic
  adversarial checks, and the still-failing raw N3/N7 requirement.
- **[The two ordering cases](TWO_CASES_PROBLEM_STATEMENT.md)**: authoritative
  Case 1 / Case 2 definitions, required outputs, and unresolved candidate status.
- [Live-boundary v2](NEXT_LIVE_BOUNDARY_V2.md): preserves XD clumping in the
  new regression; candidate only, with raw N3/N7 still failing.
- [Live boundary loses backward clumping](LIVE_RO_BACKWARD_TRADEOFF.md): a
  required ACXD regression that rejects v1's AXCD; CD is ordered, not a typed run.
- [Next-live position prototype](NEXT_LIVE_POSITION_PROTOTYPE.md): preserved
  failed ancestor-lifting experiment, rejected for required XD clumping.
- [When direct reverse-RO comparison applies](REVERSE_RO_CONDITION.md): the
  missing condition, explained using only LO and RO rather than tree terminology.
- [Published-ordering review](PUBLISHED_ORDERING_REVIEW.md): why the cycle does
  not transfer unchanged, N2's separate conflict with ghost neutrality, and the
  bounded search including deleted elements.
- [Next-live review](NEXT_LIVE_REVIEW.md): representation regression, snapshot
  regression, earlier fuzzing gaps, search results, and recovered correspondence.
- [Live-RO ordering cycle](LIVE_RO_ORDERING_CYCLE.md): exact origins, logical
  contradiction, why published FugueMax does not jump, and the YjsMod comparison.
- [Sources and verification](SOURCES.md): the paper's actual repository links,
  pinned versions, hashes, baseline provenance, and reproduction commands.

## Findings and their status

| Finding | What was established | What was not established |
|---|---|---|
| Original goals | Ghost neutrality and N7 raw adjacent edit commutation are separate requirements | Neither follows just from convergence; an explicit splice API is not raw N7 |
| Snapshot regression | The current candidate gives BX then reloads XB; the published baseline preserves BX for this witness | This witness does not show a published baseline bug or require N7 |
| Lost left-origin grouping | Changing only published insertion-time RO lookups yields AXCYD and loses the logical grouping expected by the original origin-forest characterization | Not a general impossibility for live ROs |
| Live-RO ordering cycle | Local placement X<C, established survivor order C<D, and unchanged reverse-root ordering D<X cannot all hold for the new origins | Not a proof that every live-RO design fails, or that N7 is necessary or sufficient |
| Published baseline on the cycle history | AXCD in all five causal deliveries, with no survivor reordering at any step | No newly discovered published jump/convergence failure in this history |
| Direct reverse-RO comparison | Same LO=P is necessary; each compared element must also have RO=end or LO(RO) different from P | Same LO alone does not justify reverse-sorting individual ROs; see the condition note |
| Published ordering search | No sensor failures in 2,000 histories, including comparisons against retained deleted elements | Not exhaustive verification; existing N2 still conflicts with added ghost neutrality |
| Native reference YjsMod anchors | In visible AC with stored AB-deleted-C, its generator stores X's anchors as (B-deleted,C), unlike published FugueMax's (A,B-deleted) | Stored `originLeft` cannot be assumed identical to the paper's visible-predecessor LO |
| YjsMod anchor substitution | Giving its unchanged integration X=(A,C) produces AXCD or ADXC for the same payload set, depending on delivery order | Native YjsMod does not fail this particular comparison; a tombstone anchor alone is not a semantic violation |
| Repository identity | YjsMod was checked in the repository cited as paper reference [26]; local baseline source exactly matches pinned upstream FugueMax | The paper does not pin the YjsMod commit; same repository does not mean the exact October 2021 snapshot |
| Recovered Matthew correspondence | Defends delete-free reverse ordering and invites better tombstone placement | No recovered reply supplies the remembered independent rejection of insertion-time next-live RO |

## Terms that must not be conflated again

- **Visible/authored LO:** the live predecessor of the requested insertion index.
- **Stored left anchor:** a particular implementation's positioning field; it
  may name a tombstone and need not equal the authored LO.
- **Next-live lookup-only patch:** the two RO-selection expressions changed in
  the published baseline; physical attachment and integration stay unchanged.
- **Current candidate:** `fugue-max-simple`, which contains other changes. Results
  for it must not be attributed to the literal lookup-only patch automatically.
- **Published baseline:** local alias `fugue-max-canonical`, verified against
  pinned upstream source and normalized independently transpiled JavaScript.
- **Jump/reordering:** inversion of the relative order of existing survivors,
  not a numeric index shift caused by inserting/deleting text before them.

## Corrections to earlier claims

1. "Next-live is impossible" is too broad. The cycle rules out a stated
   combination of origin and ordering rules, not every possible live-RO design.
2. "This proves N7 is required" has not been established. N7 is still an
   independent semantic goal, not a conclusion of these counterexamples.
3. "Published FugueMax jumps in this cycle" is false for the tested history.
   Its X has RO=B and LO(B)=LO(X)=A, so the direct comparison demanding D<X does not apply.
4. "Any stored deleted LO is wrong" is not a demonstrated behavioral result.
   It is a mismatch with the visible-LO definition that must be accounted for.
5. "YjsMod = FugueMax" is conjectured in the paper. The reference code's shared
   integration routine/validation comment is not a proof for every deletion history.
6. "The existing fuzzer covered this" was too strong. The old bucket generator
   used fresh sibling boundaries and missed surviving descendants of deleted
   ancestors; the old checker also did not exercise snapshot restoration.

## Tests and supporting documents

Executable witnesses remain beside the existing harness, not duplicated here:

- [Cycle and causal-delivery check](../../fugue-interleave/test_next_live_order_cycle.js)
- [Lost-grouping check](../../fugue-interleave/test_next_live_ro_order.js)
- [Snapshot check](../../fugue-interleave/test_next_live_snapshot.js)
- [Exact lookup-only mutation](../../fugue-interleave/published_next_live_probe.js)
- [Generalized sensors](../../fugue-interleave/fuzz_tombstone_properties.js)
- [Sensor unit tests](../../fugue-interleave/test_tombstone_fuzzer.js)
- [Main semantic suite](../../fugue-interleave/test_tombstone_invariance.js)
- [Fuzzer documentation](../../fugue-interleave/TOMBSTONE_FUZZING.md)
- [Filtered-case matrix](../../fugue-interleave/TOMBSTONE_TEST_MATRIX.md)

The search counts in the detailed review are finite runs recorded earlier in
the session. They are not proof bounds, and not every discovered random
snapshot failure has been minimized or diagnosed. No new algorithm was
implemented by the original documentation pass; subsequent isolated v1/v2
experiments are indexed above. No general claim of perfection is made.

## Still open

The new [publication-aware prototype](PUBLICATION_AWARE_NORMALIZATION.md)
addresses raw N3/N7 without changing their assertions, in an explicitly different
message model, but fails neutrality when a ghost overlaps a surviving remote
arrival. The bare V2 kernel still fails N3/N7. The outstanding question is
not answered by the passing component checks:
can a redesigned algorithm using live right boundaries satisfy the intended
ghost behavior, stable/non-interleaved editing, and the separately requested
N7 equivalence? What origin summaries and ordering exceptions, if any, are
needed? These notes preserve evidence for investigating those questions; they
do not silently weaken or resolve them.
