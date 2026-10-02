# FugueMax tombstone semantic tests

The executable suite is [`test_tombstone_invariance.js`](./test_tombstone_invariance.js).
Its eleven cases are visualized in
[`generated/tombstone-tests/index.html`](./generated/tombstone-tests/index.html).
The independent arbitrary-trace fuzzer, its metamorphic rewrites, deterministic
replay commands, and conservative structural predicates are documented in
[`TOMBSTONE_FUZZING.md`](./TOMBSTONE_FUZZING.md).
Regenerate the page with:

```sh
npm run diagrams:tombstones
```

The complete 134-row corpus audit, historical source graphs, disputed Era
examples, randomized checker, and excluded N6 composition remain available in
git history at commit `1a4f60b`. They add provenance or stress coverage, but no
distinct semantic requirement beyond the cases below.

## Target contract

The original defect is hidden-history variance, not ordinary convergence.
Define `H` and `H+G` at the abstract editing level, before CRDT origins are
generated. `H+G` additionally inserts and deletes G. After erasing G from every
compared view, retained edits have the same authors and select the same retained
token or gap between the same retained visible neighbours. No retained edit
explicitly targets G or an incident gap while G is live. A bad lowering that
later makes an edit structurally depend on G is the failure, not a premise that
excludes the trace. The first required property is:

```text
visible(final(H)) = visible(final(H+G))
```

The second required property is conditional adjacent edit-order neutrality.
For a target range `T` and inserted run `Y`, when no synchronization exposes
the intermediate local state:

```text
insert Y immediately before T; delete T
≡
delete T; insert Y at T's former visible gap
```

This is not arbitrary command commutation. Both histories remove the same
target identities and place the same run at the same edit boundary.

These are subject to four preservation rules:

1. Reverse-right-origin clumping must still hold.
2. A forward continuation `LO(q)=p` must not be split.
3. Deletion alone must not reorder surviving content.
4. A tombstone referenced by surviving content must remain physically
   addressable. This must remain true when the reference is in flight and the
   delete was already published; it need not remain a barrier for future
   ordinary insertion generation.

The suite separates these semantic comparisons from delivery-order
convergence. Published FugueMax already converges for one fixed operation set;
that does not prevent an invisible insert/delete pair from creating an extra
visible ordering variant.

## Ghost-history counterexamples

### N1 — invisible pair at document start

```text
H:    R:(LO=root, RO=end)  S:(LO=root, RO=end)  -> RS
H+G:  g:(root,end), delete(g)
      R generated after receiving g+delete; S generated without g -> SR
```

This is the smallest remote-ghost witness. In `H+G`, `R` becomes a left child
of `g†`; the invisible subtree changes the order of the surviving `R,S` pair.

### N2 — minimal interior reverse-RO barrier

```text
X:  LO=A, RO=C
Y0: LO=A, RO=end   (B never existed)
Y1: LO=A, RO=B†    (B arrived already deleted)

without B†: AYXC
with B†:    AXYC
```

This isolates the reverse-RO mechanism with the smallest useful interior
context. The same visible insertion of `Y` joins a different clump solely
because hidden `B†` exists.

### N3 — original ABCD figure, including edit order

```text
A,B,C,D concurrent; B is invisible
X:(LO=A, RO=C)
Z:(LO=A, RO=D)
Y0: B absent, then insert Y                -> RO=end
Y1: B delivered already dead, then Y       -> projected RO=end
Y2: insert Y before live B, then delete B  -> RO=B
Y3: delete live B, then insert Y            -> projected RO=end

current next-live projection:
Y0/Y1/Y3: AYZXCD
Y2:       AZXYCD
```

N3 is larger than N2 but remains because it exactly reproduces the motivating
diagram and prevents the minimal reduction from drifting away from the original
reported defect. The earlier active test accidentally omitted Y2, so it tested
only ghost delivery and allowed next-live projection to pass.

### N4 — left-child/right-child routing asymmetry

```text
visible slot: (A,C)

without B†: Y is encoded as a right child of A, logical LO=A, RO=C
with B†:    Y is encoded as a left child of B†, logical LO=A, RO=B†
```

This is distinct from N2/N3: changing only an insert's explicit right origin
cannot repair the left-child branch because that payload stores its parent/RO
and does not execute a right-child-only “next live RO” rule.

### N5 — consecutive invisible tombstones

```text
hidden chain: B† -> C† between A and live D,E
X:(LO=A, RO=D)
Z:(LO=A, RO=E)
Y without chain:(LO=A, RO=D)
Y with chain:   (LO=A, RO=B†)

without chain: AZYXDE
with chain:    AZXYDE
```

N5 prevents a single-hop repair from passing the one-tombstone examples while
still failing when several invisible boundaries must be neutralized.

## Regressions for proposed simple fixes

### N7 — minimal adjacent insert/delete commutation

```text
shared visible state: A Y B
M inserted in (Y,B): LO(M)=Y, RO(M)=B

history 1: insert C in (Y,B), then delete B
           LO(C)=Y, RO(C)=B
history 2: delete B, then insert C at B's former gap
           next-live LO(C)=Y, RO(C)=end
```

For each fixed sender assignment, both raw histories must agree. With `M<C`,
the current projection produces `AYMC` versus `AYCM`; reversing the IDs ensures
the test is not accidentally pinned to one tie-break direction.

The generalized checker varies the arbitrary settled prefix, selected target
range, inserted run, one to three concurrent witnesses, and both relative ID
directions. It compares the two raw local edit orders directly. No splice or
transport metadata participates in the oracle.

### S1 — deletion cannot re-sort surviving siblings

Before deletion, `X:(A,C)` and `Y:(A,B)` produce `AXYBC`. Deleting `B` must
project that order to `AXYC`. Rewriting `Y.RO` from `B` to `C` and re-sorting
instead produces `AYXC`.

### S2 — chained deletion cannot move anchors repeatedly

`P,Q,R` use right origins `B,C,D`. Deleting `B`, then `C`, then `D` must only
remove those characters; it must not rewrite `P` through `B→C→D→end`. This
guards the separate failure mode of the old replacement-origin chain hopper.

## Structural controls

### C1 — preserve FugueMax reverse-RO clumping

```text
A < B < C concurrent
X:(LO=A, RO=C)
Y:(LO=A, RO=B)
required: AXYBC
```

This is the paper's Figure 7 and the reason a fix cannot flatten all siblings
to sender-ID order.

### C2 — preserve forward non-interleaving

```text
shared AB
author: P in (A,B), delete B, then Q with LO(Q)=P
concurrent: Y in (A,B)
```

Valid results keep `PQ` adjacent: `APQY` or `AYPQ`. `APYQ` is forbidden. This
rejects global Era separation.

### C3 — preserve a referenced tombstone

```text
shared AB
Z typed after live B: LO(Z)=B
another peer deletes B without seeing Z and types ordinary Y after A
deliver Z before or after that edit; insert irrelevant transport handoffs
run Y IDs on both sides of B's ID
required: Z survives; delete/insert steps do not reorder established survivors
```

`B†` is meaningful because surviving `Z` depends on it. Treating every deleted
node as physically disposable would lose Z or break convergence. B† therefore
remains physically present and resolvable, although ordinary insertion
generation still projects through it.

Either `AYZ` or `AZY` can be valid under different immutable ID/tree
relationships. Y's author does not know in-flight Z and cannot use Z as an
origin. C3 requires survival, convergence, and stepwise stability; it does not
invent a universal Y-before-Z rule. Transport handoff is not part of the
semantic premise.

## Current results

| Case | Published FugueMax | Current next-live projection |
|---|:---:|:---:|
| N1 document-start ghost | fail | pass |
| N2 interior RO barrier | fail | pass |
| N3 original ABCD figure with all four histories | fail | fail |
| N4 left/right route | fail | pass |
| N5 dead chain | fail | pass |
| N7 raw adjacent edit-order neutrality | pass | fail |
| S1 deletion stability | pass | pass |
| S2 chain deletion stability | pass | pass |
| C1 reverse-RO clumping | pass | pass |
| C2 forward continuation | pass | pass |
| C3 referenced tombstone, parent and RO safety | pass | pass |

Published FugueMax fails the ghost histories but preserves raw N7. The current
next-live projection repairs the isolated ghost cases but fails both N7 and the
previously omitted insert-before-delete branch of N3. The generalized ghost,
insert/delete-commutation, reverse-RO, and referenced-tombstone sensors exercise
lifecycle and structural boundaries beyond the hand-written cases.

There is therefore no passing replacement candidate yet. The fuzzer now pins
both primary laws and explicitly uses the current next-live implementation as a
known-bad mutation for the commutation sensor.

## Additional implementation regression: Lost left-origin grouping

The standalone [counterexample note](../notes/2026-09-05-next-live-ro/NEXT_LIVE_REVIEW.md#lost-left-origin-grouping)
and `test_next_live_ro_order.js --published-next-live` preserve a separate
failure of the simple next-live correction. After deleting B, authors inserting
X into AC and Y into AD both have LO=A, but the unchanged physical attachment
rules place them under C and D. The merge is AXCYD, violating reverse-RO root
ordering over those authored LOs and live ROs. Published FugueMax passes the
same checker using its original tombstone ROs.

This is kept outside the 11-case semantic table above: it diagnoses loss of
logical-LO grouping in that concrete patch. It neither rules out a redesigned
next-live algorithm nor supplies an independent justification for N7.

## Additional semantic counterexample: Live-RO ordering cycle

[Live-RO ordering cycle](../notes/2026-09-05-next-live-ro/LIVE_RO_ORDERING_CYCLE.md) is distinct from the
representation regression above. In one history, an earlier observation
requires C<D and a later local insertion requires X<C, while unchanged
reverse-root ordering on next-live ROs requires D<X. These three relations
cannot coexist in any implementation. The test is
`node test_next_live_order_cycle.js`; the existing general origin-forest sensor
detects the patch's violation and a separate six-permutation check verifies
the semantic cycle. This is not an N7 test or a proof of N7's necessity.

## Why the rest was removed

The archived cases fell into one of these categories:

- convergence-only replays of one operation set;
- sender-ID mirrors or longer-run extensions of an existing case;
- disputed universal Era-separation expectations;
- the former C4 sender-ID swap, whose meaningful fixed-ID relation is covered
  directly by N7's two raw edit orders and both ID orientations;
- delete-free performance and benchmark workloads;
- implementation plumbing for abandoned receiver-walk/RO-shifting designs;
- randomized property families better evaluated after the semantic oracle is
  agreed; or
- unrecovered scratch descriptions without enough operations to execute.

They remain useful research provenance in `1a4f60b`, but keeping them in the
active review obscured the independent obligations above.
