import NewFugue.History

namespace NewFugue

/-- Theorem 1. A single permutation of all births witnesses every read
and every local placement in a finite execution, including partial replicas. -/
def Realizes (order : Order) (h : History) (total : Trace) : Prop :=
    total.Perm (born h) ∧
    (∀ s, Cut h s → visible order s =
      total.filter fun x => (born s).contains x && !(dead s).contains x) ∧
    (∀ e ∈ h, ∀ i, e.edit = .ins i → ∀ s, deliver? h e.past = some s →
      let xs := visible order s
      total.filter (fun x => x == e.key || xs.contains x) =
        xs.take i ++ e.key :: xs.drop i)

def StrongList (order : Order) : Prop :=
  ∀ h, Issued order h → ∃ total, Realizes order h total

end NewFugue
