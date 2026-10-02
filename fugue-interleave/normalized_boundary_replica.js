// Research protocol prototype. This is NOT a drop-in FugueMaxSimple class.
// KNOWN INCOMPLETE: test_normalized_overlapping_history.js fails when an
// inert receive component overlaps surviving foreign history. Do not deploy.
// Ordinary local insert/delete calls remain provisional until the existing
// transport's outbound handoff (publish). No explicit splice/replace API.
// Incoming messages tentatively seal prior work. If a receive-only interval
// restores the exact committed visible IDs, reopen that UNSENT work, including
// intervening local edits that did not reference newly received elements.
// An inert remote pair must not manufacture a local publication boundary.
import { CRuntime } from "@collabs/collabs";
import { FugueMaxSimple as Boundary } from "./next_live_boundary_prototype.js";
import { UnpublishedEdits } from "./unpublished_edit_normal_form.js";

const idKey = id => JSON.stringify([id.sender, id.counter]);

export class NormalizedBoundaryReplica {
  constructor(replicaID) {
    this.replicaID = replicaID;
    this.runtime = new CRuntime({ debugReplicaID: replicaID });
    this.list = this.runtime.registerCollab("array", init => new Boundary(init));
    this.outbox = [];
    this.pending = null;
    this.remoteWindow = null;
    this.runtime.on("Send", ({ message }) => this.outbox.push(new Uint8Array(message)));
  }

  committedEntries() {
    return [...this.list.values()].map((value, index) => ({ value,
      id: idKey(this.list.tree.getByIndex(this.list.tree.root, index).id) }));
  }

  editInterval() {
    return this.pending ??= new UnpublishedEdits(this.committedEntries());
  }

  insert(index, value) {
    const interval = this.editInterval(); interval.check(index);
    this.observeLocalReferences([interval.sequence[index - 1], interval.sequence[index]]);
    interval.insert(index, value);
  }
  delete(index, count = 1) {
    const interval = this.editInterval(); interval.check(index, count);
    this.observeLocalReferences(interval.sequence.slice(index, index + count));
    interval.delete(index, count);
  }
  get values() { return this.pending === null ? [...this.list.values()] : this.pending.values; }

  observeLocalReferences(items) {
    const window = this.remoteWindow;
    if (window === null) return;
    // Temporary local items are local, not references to remote history.
    // For committed IDs, distinguish the checkpoint's history and our own
    // provisional creations from genuinely newly received foreign elements.
    const touchesRemote = items.some(item => {
      if (item?.id === undefined || window.knownIDs.includes(item.id)) return false;
      const [sender, counter] = JSON.parse(item.id);
      return sender !== this.replicaID || counter < window.baseCounter;
    });
    if (touchesRemote) this.remoteWindow = null;
  }

  sealLocalEdits() {
    if (this.pending === null) return;
    const normal = this.pending.seal();
    this.runtime.transact(() => {
      for (const id of normal.deletionIDs) {
        const index = this.committedEntries().findIndex(item => item.id === id);
        if (index < 0) throw new Error("Local base changed before its edit interval was sealed");
        this.list.delete(index, 1);
      }
      for (const insertion of normal.insertions) this.list.insert(insertion.index, insertion.value);
    });
    this.pending = null;
  }

  // Called by transport when messages are actually handed off. These frames
  // are immutable thereafter; delivery acknowledgement is not a prerequisite.
  publish() {
    this.remoteWindow = null;
    this.sealLocalEdits();
    return this.outbox.splice(0);
  }

  receive(frame) {
    if (this.pending !== null && this.remoteWindow === null) {
      this.remoteWindow = { checkpoint: this.save(), incoming: [],
        knownIDs: [...this.list.insertions.keys()], baseCounter: this.list.counter };
    }
    this.sealLocalEdits();
    this.runtime.receive(frame);
    if (this.remoteWindow !== null) {
      this.remoteWindow.incoming.push(new Uint8Array(frame));
      this.reopenNeutralReceiveInterval();
    }
  }

  reopenNeutralReceiveInterval() {
    const window = this.remoteWindow;
    if (window === null) return;
    // Replay incoming history WITHOUT the still-unsent local work. A remote
    // operation cannot causally depend on an insertion that was never handed
    // off. Retain the remote tombstones/dependencies; do not prune the network
    // history merely because its visible projection happens to be neutral.
    const candidate = NormalizedBoundaryReplica.restore(window.checkpoint);
    const beforeIDs = candidate.committedEntries().map(item => item.id);
    candidate.pending = null;
    for (const message of window.incoming) candidate.runtime.receive(message);
    const afterIDs = candidate.committedEntries().map(item => item.id);
    if (JSON.stringify(beforeIDs) !== JSON.stringify(afterIDs)) return;
    // Preserve ALL surviving local creations since the checkpoint in their
    // creation order, not just the originally pending commands. This allows
    // unrelated local work while the remote ghost is temporarily visible.
    const finalEntries = this.committedEntries();
    const finalIDs = finalEntries.map(item => item.id);
    const rank = new Map(finalIDs.map((id, index) => [id, index]));
    const newLocal = [...this.list.insertions.values()]
      .filter(op => op.id.sender === this.replicaID && op.id.counter >= window.baseCounter)
      .sort((a, b) => a.id.counter - b.id.counter);
    const newIDs = new Set(newLocal.map(op => idKey(op.id)));
    if (finalIDs.some(id => !beforeIDs.includes(id) && !newIDs.has(id))) return;
    const pending = new UnpublishedEdits(candidate.committedEntries());
    const working = [...beforeIDs];
    for (let index = working.length - 1; index >= 0; index--) {
      if (!rank.has(working[index])) { pending.delete(index); working.splice(index, 1); }
    }
    for (const op of newLocal) {
      const id = idKey(op.id);
      if (!rank.has(id)) continue;
      let index = working.findIndex(other => rank.get(other) > rank.get(id));
      if (index < 0) index = working.length;
      pending.insert(index, op.value); working.splice(index, 0, id);
    }
    if (JSON.stringify(working) !== JSON.stringify(finalIDs)) return;
    candidate.pending = pending;
    if (JSON.stringify(candidate.values) !== JSON.stringify(this.values)) return;
    // Only provisional local nodes/frames are regenerated. Published nodes,
    // their IDs, and the currently visible sequence do not change.
    this.runtime = candidate.runtime;
    this.list = candidate.list;
    this.outbox = candidate.outbox;
    this.pending = candidate.pending;
    this.remoteWindow = null;
  }

  // Private persistence must NOT act as a publication boundary. Retain the raw
  // pending commands as well as sealed-but-not-yet-sent frames. Restoring uses
  // the same single-writer replica identity; the old process must be retired.
  save() {
    return new TextEncoder().encode(JSON.stringify({ format: "normalized-boundary-protocol-v1",
      replicaID: this.replicaID, committed: [...this.runtime.save()],
      pending: this.pending?.commands ?? [], outbox: this.outbox.map(frame => [...frame]),
      remoteWindow: this.remoteWindow === null ? null : {
        checkpoint: [...this.remoteWindow.checkpoint],
        incoming: this.remoteWindow.incoming.map(frame => [...frame]),
        knownIDs: this.remoteWindow.knownIDs, baseCounter: this.remoteWindow.baseCounter } }));
  }

  static restore(bytes) {
    const saved = JSON.parse(new TextDecoder().decode(bytes));
    if (saved.format !== "normalized-boundary-protocol-v1") throw new Error("Unknown snapshot format");
    const result = new NormalizedBoundaryReplica(saved.replicaID);
    result.runtime.load(new Uint8Array(saved.committed));
    result.outbox = saved.outbox.map(frame => new Uint8Array(frame));
    for (const command of saved.pending) {
      if (command.kind === "insert") result.insert(command.index, command.value);
      else if (command.kind === "delete") result.delete(command.index, command.count);
      else throw new Error("Unknown saved edit");
    }
    if (saved.remoteWindow !== null && saved.remoteWindow !== undefined) {
      result.remoteWindow = { checkpoint: new Uint8Array(saved.remoteWindow.checkpoint),
        incoming: saved.remoteWindow.incoming.map(frame => new Uint8Array(frame)),
        knownIDs: saved.remoteWindow.knownIDs, baseCounter: saved.remoteWindow.baseCounter };
    }
    return result;
  }
}
