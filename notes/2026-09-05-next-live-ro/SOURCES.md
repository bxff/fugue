# Source identities and verification

Checked on 2026-09-05. The two relevant repositories are different projects.

## Are these the repositories cited by the paper?

Yes:

| Paper link | Repository | What we checked |
|---|---|---|
| [Reference 26](https://arxiv.org/html/2305.00583v3#bib.bib26), Seph Gentle's Reference CRDTs | [josephg/reference-crdts](https://github.com/josephg/reference-crdts) | `crdts.ts`, including origin generation and `integrateYjsMod` |
| [Section VI-A, footnote 1](https://arxiv.org/html/2305.00583v3#S6.SS1), paper implementation/benchmarks | [mweidner037/fugue](https://github.com/mweidner037/fugue) | `fugue-max-simple/src/index.ts` |

The paper used here is [arXiv 2305.00583v3](https://arxiv.org/html/2305.00583v3),
dated 2025-10-21. Reference 26 dates the repository citation to October 2021
but does not specify a commit. We verified the same repository, **not the
unidentified historical 2021 source snapshot**. Behavior claims below refer
to explicit checked revisions, not every version of an algorithm name.

## Pinned YjsMod reference

- Revision: `c539474087701c778c52b2974019f07c5bce8e23`.
- [Source](https://github.com/josephg/reference-crdts/blob/c539474087701c778c52b2974019f07c5bce8e23/crdts.ts).
- SHA256: `5321bdbcc211ccdf2408a63f220c6b0a262a0354a3b5897d6ca2685ff0a709fd`.
- Lines 144–171 select a visible right item and its preceding **raw** item;
  hence X=(B-deleted,C) in the session example, not visible-gap (A,C).
- Lines 274–324 implement the bounded integration scan, including stopping
  at RO and maintaining a candidate insertion position across nested items.
- Lines 544–560 use `integrateYjsMod` for both named algorithm objects.
- Lines 204–210 describe the simple local deletion; lines 246–247 explicitly
  say the merge helper does not support propagating deletes. The probe applies
  the deletion in each receiver's specified causal schedule instead.

The [paper's related-work section](https://arxiv.org/html/2305.00583v3#S3.SS1)
conjectures semantic equivalence. That is not a proof that stored origins are
identical, or that all deletion behaviors match.

## Pinned published FugueMax baseline

- Upstream revision: `31e74fea67f23add13a5d10f781c0d78edcd14da`.
- [Source](https://github.com/mweidner037/fugue/blob/31e74fea67f23add13a5d10f781c0d78edcd14da/fugue-max-simple/src/index.ts).
- Source SHA256: `b64e37994bc38d2224fbd1151691f0097a6076131c891b602ba664454bcd6d17`.
- Local `node_modules/fugue-max-canonical/src/index.ts` matches those upstream
  source bytes exactly. This alias is local packaging, not an upstream npm name.
- The local compiled `dist/index.js` also matches independently transpiling
  that source after normalizing JavaScript printing and removing comments.
- Compiled bytes SHA256 at verification:
  `56db9ae171387becc4f6c82c6054ff783f33edef3214406899e517a6ef4a88c3`.

The literal next-live probe mutates this verified baseline in memory; it is
not a comparison against the Era candidate or a fresh hand-written algorithm.

## Repeat the checks

From the repository root:

```sh
node notes/2026-09-05-next-live-ro/verify-references.mjs
node fugue-interleave/test_next_live_order_cycle.js
node fugue-interleave/test_next_live_ro_order.js --module fugue-max-canonical
node fugue-interleave/test_next_live_ro_order.js --published-next-live
node fugue-interleave/test_next_live_snapshot.js --module fugue-max-canonical
node fugue-interleave/test_next_live_snapshot.js
npm run test:tombstone-fuzzer --prefix fugue-interleave
```

The source-verification command needs network access, the installed baseline,
and TypeScript. It fetches pinned source, checks hashes before execution,
compares the baseline, and replays the three YjsMod anchor variants. Only the
unused colour-printing import is stubbed. It does not use the reference's
incomplete delete-propagation helper and does not write or replace algorithms.

Expected failures: the `--published-next-live` lost-grouping check and the
default snapshot check exit nonzero to expose regressions. The cycle and source
verification commands instead exit zero when their diagnostic assertions are
verified; this is not a declaration that the modified algorithms pass semantics.

## Other evidence, not confused with upstream source

- The local `collaborative-text-editing-algorithms` repository is a separate
  test framework/reference supplied by the user. It is not the repository
  cited as reference 26. The YjsMod results here were rerun on Seph's pinned source.
- Recovered email screenshots and their session/timestamp provenance are
  described in [the correspondence review](NEXT_LIVE_REVIEW.md#recovered-correspondence).
  The private screenshot contents were not copied into this folder.
- `EMAIL_REPLY.md`, `PROBLEM.md`, and `slides.md` contain earlier proposals and
  shifting-origin discussions. They must not override this session's explicit
  separation of lookup-only changes, delete-time rewrites, and N7 semantics.
