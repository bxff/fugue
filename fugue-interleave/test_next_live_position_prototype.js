// Deterministic design checks. Passing this file is NOT a claim to satisfy N7
// or the published reverse-RO rule applied unchanged to live boundaries.
import assert from "node:assert/strict";
import { CRuntime } from "@collabs/collabs";
import { FugueMaxSimple } from "./next_live_position_prototype.js";

const symbolByID = new Map();
const key = (id) => JSON.stringify([id.sender, id.counter]);
const symbol = (id) => id === null ? "end" : id.sender === "" ? "start" : symbolByID.get(key(id));
let restoredCounter = 0;
// Enumerate delivery schedules of these fixed, hand-written histories only.
// This is not a random history generator or a semantic counterexample search.
function schedules(events, done = new Set()) {
  if (done.size === events.length) return [[]];
  return events.flatMap((event) => {
    if (done.has(event.name) || !event.after.every((dep) => done.has(dep))) return [];
    return schedules(events, new Set([...done,event.name]))
      .map((rest) => [event.message,...rest]);
  });
}
function stable(before, after) {
  assert.deepEqual(after.filter((x) => before.includes(x)), before.filter((x) => after.includes(x)));
}
function doc(id) {
  const runtime = new CRuntime({ debugReplicaID: id });
  const list = runtime.registerCollab("array", (init) => new FugueMaxSimple(init));
  const out = [];
  runtime.on("Send", ({ message }) => out.push(message));
  return {
    runtime, list,
    get state() { return [...list.values()]; },
    get text() { return this.state.join(""); },
    receive(message) {
      const before = this.state;
      runtime.receive(message);
      stable(before, this.state);
    },
    receiveAll(messages) { for (const message of messages) this.receive(message); },
    insert(index, value) {
      const before = this.state;
      runtime.transact(() => list.insert(index, value));
      assert.deepEqual(this.state, [...before.slice(0, index), value, ...before.slice(index)]);
      const op = [...list.insertions.values()].find((op) => op.value === value);
      symbolByID.set(key(op.id), value);
      assert.equal(symbol(op.leftOrigin), before[index - 1] ?? "start");
      assert.equal(symbol(op.liveRightOrigin), before[index] ?? "end");
      return out.shift();
    },
    delete(index) {
      const before = this.state;
      runtime.transact(() => list.delete(index, 1));
      assert.deepEqual(this.state, before.filter((_, i) => i !== index));
      return out.shift();
    },
    origins(value) {
      const op = [...list.insertions.values()].find((op) => op.value === value);
      return { lo: symbol(op.leftOrigin), liveRO: symbol(op.liveRightOrigin),
        position: symbol(op.side === "L" ? op.parent : op.rightOrigin) };
    },
    snapshot() {
      const restored = doc(`restored-${restoredCounter++}`);
      restored.runtime.load(runtime.save());
      assert.deepEqual(restored.state, this.state);
      for (const op of list.insertions.values()) {
        assert.deepEqual(restored.origins(op.value), this.origins(op.value));
      }
      return restored;
    },
  };
}

// The cycle: the live RO is genuinely C, but the retained position is B.
{
  symbolByID.clear();
  const author = doc("b"), other = doc("d");
  const a = author.insert(0, "A");
  other.receive(a);
  const b = author.insert(1, "B"), c = author.insert(2, "C");
  const d = other.insert(1, "D");
  const observer = doc("observer"); observer.receiveAll([a,b,c,d]);
  assert.equal(observer.text, "ABCD");
  const editor = doc("x"); editor.receiveAll([a,b,c]);
  const deletion = editor.delete(1), x = editor.insert(1, "X");
  assert.deepEqual(editor.origins("X"), { lo: "A", liveRO: "C", position: "B" });
  observer.receiveAll([deletion,x]);
  assert.equal(observer.text, "AXCD");
  const chain = [a,b,c,deletion,x];
  for (let i = 1; i <= chain.length; i++) {
    const replay = doc(`cycle-${i}`);
    for (const message of [...chain.slice(0,i),d,...chain.slice(i)]) {
      replay.receive(message); replay.snapshot();
    }
    assert.equal(replay.text, "AXCD");
    const restored = replay.snapshot();
    restored.insert(2,"W");
    assert.equal(restored.text,"AXWCD");
  }
  // This is an explicit contract change: an unchanged live-RO comparator
  // demands D<X. The prototype deliberately does NOT claim that property.
  assert.ok(observer.text.indexOf("X") < observer.text.indexOf("D"));
}

// Live C/D share the deleted LO=B. X/Y must retain their authored LO=A,
// unlike the lookup-only encoding which silently gave them LO=B.
for (const [xID,yID,expected] of [["m","z","AXYCD"],["z","m","AYXCD"]]) {
  symbolByID.clear();
  const base = doc("a"); const a=base.insert(0,"A"), b=base.insert(1,"B");
  const fork = (id) => { const d=doc(id);d.receiveAll([a,b]);return d; };
  const c=fork("c").insert(2,"C"), d=fork("d").insert(2,"D");
  const deletion=base.delete(1);
  const xa=fork(xID);xa.receiveAll([c,deletion]);const x=xa.insert(1,"X");
  const ya=fork(yID);ya.receiveAll([d,deletion]);const y=ya.insert(1,"Y");
  assert.deepEqual(xa.origins("X"),{lo:"A",liveRO:"C",position:"B"});
  assert.deepEqual(ya.origins("Y"),{lo:"A",liveRO:"D",position:"B"});
  const orders=schedules([
    {name:"C",after:[],message:c},{name:"D",after:[],message:d},
    {name:"delete",after:[],message:deletion},
    {name:"X",after:["C","delete"],message:x},
    {name:"Y",after:["D","delete"],message:y},
  ]);
  for (const [i,order] of orders.entries()) {
    const merged=fork(`merge-${i}`);
    for (const message of order) { merged.receive(message); merged.snapshot(); }
    assert.equal(merged.text,expected);merged.snapshot();
  }
}

// Same-author equal-position insertions: explicit counter ordering and
// dependency-aware restoration must agree with live integration.
{
  symbolByID.clear();
  const p=doc("p"), q=doc("q");const a=p.insert(0,"A");q.receive(a);
  const x=q.insert(1,"X"), deletion=p.delete(0), b=p.insert(0,"B");
  p.receive(x);q.receiveAll([deletion,b]);assert.equal(p.text,"BX");assert.equal(q.text,"BX");
  p.snapshot();q.snapshot();
}
console.log("next-live position prototype: deterministic checks passed; raw N3/N7 remain separate failures");
