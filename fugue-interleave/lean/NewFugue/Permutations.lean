import NewFugue.History

namespace NewFugue.Search

/-- Independent, factorial search for candidate retained orders. Use only
on tiny histories. No tree, placement algorithm or scan enters this test. -/
def arrangements (xs : Trace) : List Trace :=
  match xs with
  | [] => [[]]
  | a :: rest => (arrangements rest).flatMap fun ys =>
    (List.range (ys.length + 1)).map fun i => ys.take i ++ a :: ys.drop i

theorem exhaustive {xs ys : Trace} (perm : xs.Perm ys) : ys ∈ arrangements xs := by
  induction xs generalizing ys with
  | nil =>
    have hy : ys = [] := List.eq_nil_of_length_eq_zero perm.length_eq.symm
    simp [hy, arrangements]
  | cons x xs ih =>
    obtain ⟨l, r, rfl⟩ := List.append_of_mem (perm.mem_iff.mp List.mem_cons_self)
    rw [arrangements]
    refine List.mem_flatMap.mpr ⟨l ++ r, ih (perm.trans List.perm_middle).cons_inv,
      List.mem_map.mpr ⟨l.length, ?_, ?_⟩⟩
    · simp; omega
    · simp

end NewFugue.Search
