// Independent of insert/delete commutation: one history must survive save/load.
// Run with --module fugue-max-canonical for the published control.
// The current next-live implementation is expected to fail until repaired.
import assert from "node:assert/strict";
import { CRuntime } from "@collabs/collabs";

const moduleIndex = process.argv.indexOf("--module");
const moduleName = moduleIndex === -1 ? "fugue-max-simple" : process.argv[moduleIndex + 1];
const { FugueMaxSimple: ListClass } = await import(moduleName);

function makeDoc(id) {
  const runtime = new CRuntime({ debugReplicaID: id });
  const updates = [];
  runtime.on("Send", ({ message }) => updates.push(message));
  const list = runtime.registerCollab("array", (init) => new ListClass(init));
  return {
    runtime,
    insert(index, value) {
      runtime.transact(() => list.insert(index, value));
      return updates.shift();
    },
    delete(index) {
      runtime.transact(() => list.delete(index, 1));
      return updates.shift();
    },
    get text() { return [...list.values()].join(""); },
  };
}

const author = makeDoc("p");
const concurrent = makeDoc("q");
const insertedA = author.insert(0, "A");
concurrent.runtime.receive(insertedA);

// q still sees A and appends X: LO(X)=A, RO(X)=end.
const insertedX = concurrent.insert(1, "X");
// p has not seen X. A and B come from the SAME author.
const deletedA = author.delete(0);
const insertedB = author.insert(0, "B");
author.runtime.receive(insertedX);
concurrent.runtime.receive(deletedA);
concurrent.runtime.receive(insertedB);
assert.equal(author.text, concurrent.text, "live replicas must converge");

const restored = makeDoc("restored");
restored.runtime.load(author.runtime.save());
console.log(`${moduleName}: live=${author.text}, peer=${concurrent.text}, restored=${restored.text}`);
assert.equal(restored.text, author.text, "save/load must preserve the visible sequence");
