// CASE 2 — Lost live-RO clumping. --require-clumping asserts desired ACXD;
// default mode only reproduces the rejected V1 result.
// Fixed-history diagnostic, not a fuzzer or a passing maximal-NI regression.
// Shows incompatibility between retained LO traversal, stable placement, and
// the old backward-adjacency clause applied to the new LIVE right origins.
// The prototype explicitly weakens the old contract; this is not an internal
// contradiction of its declared structural-position rule or a proof of N7.
// Desired semantics have now been clarified: CD is concurrent ordered content,
// not an indivisible run. --require-clumping asserts ACXD and must fail v1.
import assert from "node:assert/strict";
import { CRuntime } from "@collabs/collabs";
import { FugueMaxSimple as Prototype } from "./next_live_position_prototype.js";
import { FugueMaxSimple as Published } from "fugue-max-canonical";

const sameSurvivors = (before, after) => assert.deepEqual(
  after.filter((x) => before.includes(x)), before.filter((x) => after.includes(x)));

function run(Class, expected="AXCD") {
  let snapshotCounter=0;
  function doc(id) {
    const runtime = new CRuntime({ debugReplicaID: id }), updates = [];
    const list = runtime.registerCollab("array", (init) => new Class(init));
    runtime.on("Send", ({message}) => updates.push(message));
    return {
      runtime, list,
      get state() { return [...list.values()]; },
      get text() { return this.state.join(""); },
      receive(messages) {
        for (const m of messages) {
          const before=this.state;runtime.receive(m);sameSurvivors(before,this.state);
          if(Class!==Published) {
            const restored=doc(`restore-${snapshotCounter++}`);
            restored.runtime.load(runtime.save());
            assert.deepEqual(restored.state,this.state);
            const records=list.insertions??list.scan.byID;
            const restoredRecords=restored.list.insertions??restored.list.scan.byID;
            for(const [id,op] of records) assert.deepEqual(restoredRecords.get(id),op);
          }
        }
      },
      insert(index,value) {
        const before=this.state;
        runtime.transact(()=>list.insert(index,value));
        assert.deepEqual(this.state,[...before.slice(0,index),value,...before.slice(index)]);
        return updates.shift();
      },
      delete(index) {
        const before=this.state;
        runtime.transact(()=>list.delete(index,1));
        assert.deepEqual(this.state,before.filter((_,i)=>i!==index));
        return updates.shift();
      },
    };
  }
  const base=doc("a"),a=base.insert(0,"A"),b=base.insert(1,"B");
  const fork=(id)=>{const d=doc(id);d.receive([a,b]);return d;};
  // C and D are concurrent continuations of B, not independent children of A.
  const c=fork("c").insert(2,"C"),d=fork("d").insert(2,"D");
  const observer=fork("observer");observer.receive([c,d]);
  assert.equal(observer.text,"ABCD");
  const editor=fork("x");editor.receive([d]);
  const deletion=editor.delete(1),x=editor.insert(1,"X");
  assert.equal(editor.text,"AXD");
  observer.receive([deletion,x]);editor.receive([c]);
  assert.equal(observer.text,expected,"Late C must not split the required XD clump");
  assert.equal(editor.text,expected);
  // All four causal placements of C relative to D -> delete B -> X.
  const chain=[d,deletion,x];
  for(let i=0;i<=chain.length;i++) {
    const replay=fork(`schedule-${i}`);
    replay.receive([...chain.slice(0,i),c,...chain.slice(i)]);
    assert.equal(replay.text,expected);
  }
  if(Class!==Published) {
    const records=editor.list.insertions??editor.list.scan.byID;
    const op=[...records.values()].find((op)=>op.value==="X");
    assert.deepEqual(op.leftOrigin,{sender:"a",counter:0});
    if(editor.list.scan) {
      assert.deepEqual(op.rightOrigin,{sender:"d",counter:0});
      assert.ok(!("parent" in op)&&!("side" in op),"flat scan must not pretend to store a Fugue tree");
    } else {
      assert.deepEqual(op.liveRightOrigin,{sender:"d",counter:0});
      if(Class===Prototype) assert.deepEqual(op.parent,{sender:"a",counter:1});
      assert.equal(op.side,"L");
      assert.deepEqual(editor.list.leftOriginOf(editor.list.tree.getByID(op.id)).id,op.leftOrigin);
    }
  }
  if(expected==="ACXD") {
    const saved=observer.runtime.save();
    const restored=doc("resumed"),peer=doc("resumed-peer");
    restored.runtime.load(saved);peer.runtime.load(saved);
    const q=restored.insert(3,"Q");peer.receive([q]);
    assert.equal(restored.text,"ACXQD");assert.equal(peer.text,"ACXQD");
  }
  return observer.text;
}

const moduleIndex=process.argv.indexOf("--module");
const requireClumping=process.argv.includes("--require-clumping");
if(requireClumping) {
  const Class=moduleIndex<0 ? Prototype : (await import(process.argv[moduleIndex+1])).FugueMaxSimple;
  run(Class,"ACXD");
  console.log("CASE 2 REGRESSION PASS: C<D preserved; XD contiguous (ACXD). This does not test Case 1, raw N7, or general correctness.");
} else {
const published=run(Published),prototype=run(Prototype);
// Actual LO relationships; retained B is not removed from this analysis.
const lo={A:"start",B:"A",C:"B",D:"B",X:"A"};
const liveRO={A:"end",B:"end",C:"end",D:"end",X:"D"};
function reaches(element,ancestor) {
  for(let x=element;x!=="start";x=lo[x]) if(x===ancestor)return true;
  return false;
}
assert.deepEqual(Object.keys(liveRO).filter((x)=>liveRO[x]==="D"),["X"]);
assert.notEqual(lo.X,lo.D);
// No possible witness between A and D is outside A's LO ancestry. Hence the
// old backward exception cannot excuse a nonadjacent X,D with live RO(X)=D.
assert.ok(["B","C","X"].every((x)=>reaches(x,"A")));

function permutations(xs) {
  if(xs.length===0)return [[]];
  return xs.flatMap((x,i)=>permutations(xs.filter((_,j)=>j!==i)).map((rest)=>[x,...rest]));
}
// Full LO traversal puts X entirely before or after B and its continuations.
// X<D rules out after. Thus X<C<D, whereas backward adjacency needs XD.
const choices=permutations(["X","C","D"]).map((order)=>{
  const p=(x)=>order.indexOf(x);
  return {order:order.join(""),stable:p("C")<p("D"),local:p("X")<p("D"),
    loPlacement:p("X")<p("C")&&p("X")<p("D") || p("X")>p("C")&&p("X")>p("D"),
    liveBackwardAdjacency:p("D")===p("X")+1};
});
assert.equal(choices.filter((r)=>r.stable&&r.local&&r.loPlacement&&r.liveBackwardAdjacency).length,0);
assert.equal(choices.filter((r)=>r.stable&&r.local&&r.loPlacement)[0].order,"XCD");
console.log(JSON.stringify({published,prototype,lo,liveRO,choices,
  meetsDesiredClumping:false,
  conclusion:"The extra retained-LO-placement constraint is too strong for the desired behavior. V1 fails: AXCD, required ACXD. No N7 premise."},null,2));
}
