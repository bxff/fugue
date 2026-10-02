// Canonicalize an UNSENT local edit interval. Not a CRDT by itself.
// The transport must seal this interval before exposing any of its edits.
// Already-published operations are immutable and are never rewritten here.
// Existing element identities, not character values, determine the diff.
export class UnpublishedEdits {
  constructor(base) {
    if (new Set(base.map(item => item.id)).size !== base.length) {
      throw new Error("Base element IDs must be unique strings");
    }
    if (base.some(item => typeof item.id !== "string")) throw new Error("Expected string IDs");
    this.base = base.map(item => ({ ...item, key: `old:${JSON.stringify(item.id)}` }));
    this.sequence = [...this.base];
    this.created = [];
    this.commands = [];
    this.sealed = null;
  }

  check(index, count = 0) {
    if (this.sealed !== null) throw new Error("Cannot edit a sealed interval");
    if (!Number.isInteger(index) || !Number.isInteger(count) || index < 0 || count < 0 ||
        index + count > this.sequence.length) throw new RangeError("Edit outside the visible sequence");
  }

  insert(index, value) {
    this.check(index);
    const item = { key: `new:${this.created.length}`, value };
    this.created.push(item);
    this.sequence.splice(index, 0, item);
    this.commands.push({ kind: "insert", index, value });
  }

  delete(index, count = 1) {
    this.check(index, count);
    this.sequence.splice(index, count);
    this.commands.push({ kind: "delete", index, count });
  }

  get values() { return this.sequence.map(item => item.value); }

  seal() {
    if (this.sealed !== null) return this.sealed;
    const rank = new Map(this.sequence.map((item, index) => [item.key, index]));
    const survivingNew = this.created.filter(item => rank.has(item.key));
    // Temporary IDs of erased local inserts must not perturb committed IDs.
    // The caller allocates permanent IDs only for these surviving insertions.
    const references = new Map(this.base.map(item => [item.key, { existing: item.id }]));
    survivingNew.forEach((item, ordinal) => references.set(item.key, { inserted: ordinal }));
    const deletionIDs = this.base.filter(item => !rank.has(item.key)).map(item => item.id);
    const working = this.base.filter(item => rank.has(item.key));
    const insertions = [];
    for (const item of survivingNew) {
      let index = working.findIndex(other => rank.get(other.key) > rank.get(item.key));
      if (index < 0) index = working.length;
      insertions.push({ value: item.value, index,
        left: index === 0 ? null : references.get(working[index - 1].key),
        right: index === working.length ? null : references.get(working[index].key) });
      working.splice(index, 0, item);
    }
    this.sealed = { deletionIDs, insertions,
      final: working.map(item => ({ ref: references.get(item.key), value: item.value })) };
    return this.sealed;
  }
}
