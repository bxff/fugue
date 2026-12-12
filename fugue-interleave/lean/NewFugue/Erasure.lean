import NewFugue.History

namespace NewFugue.Erasure

/-- One ghost and every delete targeting it disappear. The remaining
event labels are the correspondence, even when actor counters shift. -/
def extras (h : History) (g : Key) : Trace :=
  (h.filter fun e => e.key == g || e.effect == .hide g).map (·.key)

inductive Policy where
  | sameGap       -- no paired insertion used g as a visible endpoint
  | projectedGap  -- drop g from the author's view before measuring the gap
  deriving DecidableEq, BEq

inductive Intent where
  | insert (anchors : Gap)
  | delete (target : Key)
  deriving BEq, Repr

def intent (order : Order) (h : History) (g : Key) (policy : Policy)
    (e : Event) : Option Intent := do
  match e.effect, e.edit with
  | .hide k, .del _ => return .delete k
  | .add b, .ins i =>
    if policy == .sameGap then return .insert (b.lo, b.liveRO)
    let ctx ← deliver? h e.past
    let xs := visible order ctx
    return .insert (((xs.take i).erase g).getLast?, ((xs.drop i).erase g).head?)
  | _, _ => none

/-- Re-author in the smaller world. Match projected causal contexts,
writers, labels, delete targets and insertion intents. In particular we
do not require equal stored ROs, attachments, counters, or final orders. -/
def aligned (order : Order) (p : Policy) (g : Key) (big small : History) : Bool :=
  let extra := extras big g
  let kept := big.filter fun e => !extra.contains e.key
  (born big).contains g && (dead big).contains g &&
  kept.length == small.length && kept.all fun e =>
    match small.find? (·.key == e.key) with
    | none => false
    | some f =>
      e.actor == f.actor && e.past.filter (fun k => !extra.contains k) == f.past &&
      intent order big g p e == intent order small g .sameGap f

/-- The observer can receive multiple causally ordered messages between
reads. A sampled prefix never exposes a live g if its insertion is missing
or some matching delete has already arrived. -/
def unseen (g : Key) (s : History) : Bool := !(born s).contains g || (dead s).contains g

def pairedRead (g : Key) (big s t : History) : Bool :=
  let keep := (s.map (·.key)).filter fun k => !(extras big g).contains k
  unseen g s && keep.length == t.length && t.all fun e => keep.contains e.key

/-- Pointwise at every corresponding observer read. With causal delivery
this includes a batch containing both operations, never delete before birth.
A read-only observer may have a different delivery order in each world. -/
def Neutral (order : Order) (p : Policy) : Prop :=
  ∀ g big small, Issued order big → Issued order small →
    aligned order p g big small = true →
    ∀ s t, Cut big s → Cut small t → pairedRead g big s t = true →
      visible order s = visible order t

/-- The agreed minimum: each real edit had the same entire visible
document as well as the same insertion gap or deletion target. -/
def unchangedViews (f : Order) (g : Key) (big small : History) : Bool :=
  big.all fun e =>
    (extras big g).contains e.key ||
    match small.find? (·.key == e.key) with
    | none => false
    | some other =>
      match deliver? big e.past, deliver? small other.past with
      | some u, some v => visible f u == visible f v
      | _, _ => false

def InvisibleNeutral (f : Order) : Prop :=
  ∀ g big small, Issued f big → Issued f small →
    aligned f .sameGap g big small = true → unchangedViews f g big small = true →
    ∀ s t, Cut big s → Cut small t → pairedRead g big s t = true →
      visible f s = visible f t

theorem invisible_of_sameGap {f : Order} (law : Neutral f .sameGap) : InvisibleNeutral f :=
  fun g big small hb hs paired _ => law g big small hb hs paired

end NewFugue.Erasure
