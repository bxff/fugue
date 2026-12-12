import Std

namespace NewFugue

/-- Stable event labels, independent of payloads and per-actor counters.
An insert's event label also names its element. Deletes have fresh labels. -/
abbrev Key := Char
abbrev Trace := List Key
abbrev Gap := Option Key × Option Key

inductive Edit where
  | ins (index : Nat)
  | del (index : Nat)
  deriving Repr, BEq, DecidableEq

structure Request where
  key : Key
  actor : Nat
  past : Trace  -- the author's entire delivery sequence before this edit
  edit : Edit
  deriving Repr, BEq, DecidableEq

/-- Semantic facts recorded at issuance. No algorithm-specific parent or side. -/
structure Birth where
  lo : Option Key
  liveRO : Option Key
  paperRO : Option Key
  counter : Nat
  deriving Repr, BEq, DecidableEq

inductive Effect where
  | add (birth : Birth)
  | hide (target : Key)
  deriving Repr, BEq, DecidableEq

structure Event extends Request where
  effect : Effect
  deriving Repr, BEq, DecidableEq

abbrev History := List Event
/-- Implementations return the retained order, with tombstones. -/
abbrev Order := History → Trace

def Event.birth? (e : Event) : Option Birth :=
  match e.effect with
  | .add b => some b
  | .hide _ => none

def born (h : History) : Trace := (h.filter fun e => e.birth?.isSome).map (·.key)

def dead (h : History) : Trace := h.filterMap fun e =>
  match e.effect with
  | .hide x => some x
  | _ => none

def visible (order : Order) (h : History) : Trace :=
  (order h).filter fun x => !(dead h).contains x

def gap (xs : Trace) (i : Nat) : Gap := ((xs.take i).getLast?, xs[i]?)

def receive? (h acc : History) (k : Key) : Option History := do
  let e ← h.find? (·.key == k)
  let seen := acc.map (·.key)
  guard (!seen.contains k && e.past.all seen.contains)
  return acc ++ [e]

/-- Select an arbitrary causally closed delivery prefix. Every listed
dependency must already have arrived, in any legal order. -/
def deliver? (h : History) (ids : Trace) : Option History :=
  ids.foldlM (receive? h) []

def issue? (order : Order) (h : History) (r : Request) : Option History := do
  guard (!h.any (·.key == r.key))
  let context ← deliver? h r.past
  let own := h.filter (·.actor == r.actor)
  -- At a single writer, past deliveries (including its own edit) persist in order.
  if let some last := own.getLast? then
    guard ((last.past ++ [last.key]).isPrefixOf r.past)
  let xs := visible order context
  let effect ← match r.edit with
    | .ins i => do
      guard (i ≤ xs.length)
      let (l, rgt) := gap xs i
      let all := order context
      let j := l.elim 0 (fun k => all.idxOf k + 1)
      pure (Effect.add ⟨l, rgt, all[j]?, (born own).length⟩)
    | .del i => do pure (Effect.hide (← xs[i]?))
  return h ++ [⟨r, effect⟩]

/-- One topological enumeration of generation. It does not imply delivery
between writers. An invalid trace can never certify a counterexample. -/
def build (order : Order) (script : List Request) : Option History :=
  script.foldlM (issue? order) []

def Issued (order : Order) (h : History) : Prop :=
  ∃ script, build order script = some h

def Cut (h s : History) : Prop := deliver? h (s.map (·.key)) = some s

end NewFugue
