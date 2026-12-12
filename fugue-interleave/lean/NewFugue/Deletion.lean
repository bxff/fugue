import NewFugue.StrongList
import NewFugue.Erasure
import NewFugue.Permutations

/-!
# Why a deleted character can still constrain order

Compare two executions. Without g, concurrent R and S in an empty document
are ordered RS by the chosen ID tie. With g, their authors independently see
gR and Sg. The strong list must order all births SgR, so hiding g leaves SR
even for a reader whose first observation is after deletion.

This proof uses no particular placement algorithm or adjacency requirement.
See ../DELETION_COUNTEREXAMPLE.md for the scope of the two erasure laws.
-/

namespace NewFugue.Deletion
open Erasure Search

private def ins (k : Key) (actor : Nat) (past : String := "") (i : Nat := 0) : Request :=
  ⟨k, actor, past.toList, .ins i⟩

-- S was placed before g, R after it. Charlie can
-- delete g without knowing either insert. The receiving peer can see both
-- inserts before the delete, while a late observer only sees the final read.
def g : Event := ⟨ins 'g' 2, .add ⟨none, none, none, 0⟩⟩
def r : Event := ⟨ins 'R' 0 "g" 1, .add ⟨some 'g', none, none, 0⟩⟩
def s : Event := ⟨ins 'S' 1 "g", .add ⟨none, some 'g', some 'g', 0⟩⟩
def d : Event := ⟨⟨'-', 2, ['g'], .del 0⟩, .hide 'g'⟩
def big : History := [g,r,s,d]
def small : History :=
  [⟨ins 'R' 0, .add ⟨none, none, none, 0⟩⟩, ⟨ins 'S' 1, .add ⟨none, none, none, 0⟩⟩]

private theorem issue_eq {f : Order} {pool ctx : History} {req : Request}
    (hit : deliver? pool req.past = some ctx) (same : f ctx = born ctx) :
    issue? f pool req = issue? born pool req := by
  unfold issue?
  simp only [hit, visible, Option.bind_eq_bind, Option.bind_some, same]
  rfl

private theorem generated {f : Order} (empty : f [] = []) (one : f [g] = ['g']) :
    Issued f big ∧ Issued f small := by
  have step (pool : History) (req : Request) (ctx : History)
      (h : deliver? pool req.past = some ctx) (eq : f ctx = born ctx) :=
    issue_eq h eq
  have a : issue? f [] g.toRequest = some [g] :=
    (step [] g.toRequest [] rfl empty).trans (by decide +kernel)
  have b : issue? f [g] r.toRequest = some [g,r] :=
    (step [g] r.toRequest [g] rfl one).trans (by decide +kernel)
  have c : issue? f [g,r] s.toRequest = some [g,r,s] :=
    (step [g,r] s.toRequest [g] rfl one).trans (by decide +kernel)
  have e : issue? f [g,r,s] d.toRequest = some big :=
    (step [g,r,s] d.toRequest [g] rfl one).trans (by decide +kernel)
  refine ⟨⟨[g.toRequest,r.toRequest,s.toRequest,d.toRequest], ?_⟩, ⟨[ins 'R' 0, ins 'S' 1], ?_⟩⟩
  · simp only [build, List.foldlM_cons, a, b, c, e, Option.bind_eq_bind, Option.bind_some,
      List.foldlM_nil, Option.pure_def]
  · have a' : issue? f [] (ins 'R' 0) = some (small.take 1) :=
      (step [] _ [] rfl empty).trans (by decide +kernel)
    have b' : issue? f (small.take 1) (ins 'S' 1) = some small :=
      (step _ _ [] rfl empty).trans (by decide +kernel)
    simp only [build, List.foldlM_cons, a', b', Option.bind_eq_bind, Option.bind_some,
      List.foldlM_nil, Option.pure_def]

private theorem projection {f : Order} (one : f [g] = ['g']) :
    aligned f .projectedGap 'g' big small = true := by
  have R : intent f big 'g' .projectedGap r = some (Intent.insert (none, none)) := by
    change some (Intent.insert ((((visible f [g]).take 1).erase 'g').getLast?,
      (((visible f [g]).drop 1).erase 'g').head?)) = _
    rw [visible, one]
    rfl
  have S : intent f big 'g' .projectedGap s = some (Intent.insert (none, none)) := by
    change some (Intent.insert ((((visible f [g]).take 0).erase 'g').getLast?,
      (((visible f [g]).drop 0).erase 'g').head?)) = _
    rw [visible, one]
    rfl
  change (intent f big 'g' .projectedGap r == some (Intent.insert (none, none)) &&
    (intent f big 'g' .projectedGap s == some (Intent.insert (none, none)) && true)) = true
  rw [R, S]
  decide

/-- No adjacency assumptions. A single total order explaining both author
views has S before g before R. Filtering g cannot give RS. -/
private theorem forced {f : Order} (one : f [g] = ['g']) {xs : Trace}
    (valid : Realizes f big xs) : visible f big = ['S','R'] := by
  have R := valid.2.2 r (by simp [big]) 1 rfl [g] rfl
  have S := valid.2.2 s (by simp [big]) 0 rfl [g] rfl
  have single : visible f [g] = ['g'] := by rw [visible, one]; rfl
  simp only [single] at R S
  have allowed : xs ∈ (arrangements (born big)).filter (fun ys =>
      ys.filter (fun x => x == r.key || ['g'].contains x) == ['g','R'] &&
      ys.filter (fun x => x == s.key || ['g'].contains x) == ['S','g']) :=
    List.mem_filter.mpr ⟨exhaustive valid.1.symm,
      by rw [Bool.and_eq_true]; exact ⟨beq_iff_eq.mpr R, beq_iff_eq.mpr S⟩⟩
  change xs ∈ [['S','g','R']] at allowed
  rw [valid.2.1 big rfl, List.mem_singleton.mp allowed]
  rfl

/-- Any strong list with the indicated empty-gap tie violates universal
projected erasure. Both worlds are generated from ordinary indexed edits. -/
theorem projected_impossible {f : Order} (strong : StrongList f)
    (tie : visible f small = ['R','S']) : ¬ Neutral f .projectedGap := by
  have empty : f [] = [] := by
    obtain ⟨xs, valid⟩ := strong [] ⟨[], rfl⟩
    have read := valid.2.1 [] rfl
    have nil : xs = [] := List.eq_nil_of_length_eq_zero valid.1.length_eq
    rw [nil, visible, List.filter_eq_self.mpr (by simp [dead])] at read
    exact read
  have one : f [g] = ['g'] := by
    have start : issue? f [] g.toRequest = some [g] :=
      (issue_eq (ctx := []) rfl empty).trans (by decide +kernel)
    have issued : Issued f [g] := ⟨[g.toRequest], by simp [build, start]⟩
    obtain ⟨xs, valid⟩ := strong [g] issued
    have only : xs ∈ [['g']] := exhaustive valid.1.symm
    have read := valid.2.1 [g] rfl
    rw [List.mem_singleton.mp only] at read
    rw [visible, List.filter_eq_self.mpr (by simp [dead, g])] at read
    exact read
  obtain ⟨large, tiny⟩ := generated empty one
  obtain ⟨xs, valid⟩ := strong big large
  intro law
  have eq := law 'g' big small large tiny (projection one) big small rfl rfl rfl
  rw [forced one valid, tie] at eq
  contradiction

end NewFugue.Deletion
