// A hand-built indistinguishability diagnostic, NOT another candidate pass.
// N3's requested hidden-history equality + delete-free reverse clumping +
// no survivor jumps cannot all be implemented by a publication-blind function
// of the existing individual operation messages. This does NOT rule out a
// protocol that normalizes/seals an unpublished edit batch before sending it.
import assert from "node:assert/strict";
import { CRuntime } from "@collabs/collabs";
import { FugueMaxSimple as Published } from "fugue-max-canonical";
import { FugueMaxSimple as Boundary } from "./next_live_boundary_prototype.js";

function reproduce(List) {
  function doc(id, initial = []) {
    const runtime = new CRuntime({ debugReplicaID: id });
    const list = runtime.registerCollab("array", init => new List(init));
    const pending = [];
    runtime.on("Send", ({ message }) => pending.push(message));
    const d = {
      get state() { return [...list.values()].join(""); },
      receive(messages) { for (const m of messages) runtime.receive(m); },
      insert(index, value) {
        runtime.transact(() => list.insert(index, value));
        return pending.shift();
      },
      delete(index) {
        runtime.transact(() => list.delete(index, 1));
        return pending.shift();
      },
    };
    d.receive(initial);
    return d;
  }

  function world(exposeIntermediate) {
    // A,B,C are independent positions, not the forward-typed string ABC.
    const A = doc("0").insert(0, "A");
    const B = doc("1").insert(0, "B");
    const C = doc("2").insert(0, "C");
    const X = doc("4", [A, C]).insert(1, "X"); // LO=A, RO=C
    const author = doc("6", [A, B]);
    const observer = doc("observer", [A, B, C, X]);
    const Y = author.insert(1, "Y"); // LO=A, RO=B while B is live
    let observedBeforeDeletion = null;
    if (exposeIntermediate) {
      observer.receive([Y]);
      observedBeforeDeletion = observer.state;
      assert.equal(observedBeforeDeletion, "AXYBC");
      // No acknowledgement or other message goes back to Y's author.
    }
    const deletion = author.delete(2);
    assert.equal(author.state, "AY");
    // In the hidden world no remote observation occurs between local edits.
    observer.receive(exposeIntermediate ? [deletion] : [Y, deletion]);
    const all = [A, B, C, X, Y, deletion];
    const replay = doc("replay", all);
    assert.equal(replay.state, observer.state);
    return { all, observedBeforeDeletion, final: observer.state };
  }

  const hidden = world(false), exposed = world(true);
  // The implementation is unaware of outgoing handoff/observation timing.
  // Verify the complete byte representation, not just visible LO/RO fields.
  assert.deepEqual(hidden.all, exposed.all,
    "This witness requires identical publication-blind operation messages");
  assert.equal(hidden.final, exposed.final);
  assert.equal(exposed.final, exposed.observedBeforeDeletion.replace("B", ""));

  const A = doc("0").insert(0, "A"), C = doc("2").insert(0, "C");
  const X = doc("4", [A, C]).insert(1, "X");
  const Y = doc("6", [A]).insert(1, "Y"); // LO=A, RO=end
  const absent = doc("absent", [A, C, X, Y]).state;
  assert.equal(absent, "AYXC");
  assert.notEqual(hidden.final, absent);
  return { beforeExposedDeletion: exposed.observedBeforeDeletion,
    exposedFinal: exposed.final, hiddenFinal: hidden.final, absentFinal: absent,
    identicalMessageBytes: true, hiddenN3EqualityPass: false };
}

const result = { published: reproduce(Published), boundaryV2: reproduce(Boundary) };

// This logical check is independent of either implementation's tree:
// exposed delete-free clumping fixes X<Y; deletion stability retains X<Y;
// same individual op-set gives the hidden world the same order; N3 instead
// asks for the absent-B order Y<X. Only two relative orders exist.
const orders = ["XY", "YX"];
assert.deepEqual(orders.filter(order => order === "XY" && order === "YX"), []);
console.log(JSON.stringify(result, null, 2));
console.log("DIAGNOSTIC: the existing per-operation representation cannot distinguish the two publication histories. This is not a universal impossibility or a completed N7 fix.");
