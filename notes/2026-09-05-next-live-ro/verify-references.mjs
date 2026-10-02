// Read-only verification of pinned sources and the session's YjsMod comparison.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import ts from "typescript";

const root = new URL("../../", import.meta.url);
const sources = {
  fugue: {
    repository: "mweidner037/fugue",
    revision: "31e74fea67f23add13a5d10f781c0d78edcd14da",
    path: "fugue-max-simple/src/index.ts",
    sha256: "b64e37994bc38d2224fbd1151691f0097a6076131c891b602ba664454bcd6d17",
  },
  yjsmod: {
    repository: "josephg/reference-crdts",
    revision: "c539474087701c778c52b2974019f07c5bce8e23",
    path: "crdts.ts",
    sha256: "5321bdbcc211ccdf2408a63f220c6b0a262a0354a3b5897d6ca2685ff0a709fd",
  },
};

async function fetchSource(entry) {
  const url = `https://raw.githubusercontent.com/${entry.repository}/${entry.revision}/${entry.path}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  assert.ok(response.ok, `Source fetch failed: ${response.status} ${url}`);
  const source = await response.text();
  assert.equal(createHash("sha256").update(source).digest("hex"), entry.sha256,
    "Pinned source hash mismatch; stop and review provenance");
  return source;
}

async function main() {
  const [upstream, yjsmod] = await Promise.all([
    fetchSource(sources.fugue), fetchSource(sources.yjsmod),
  ]);
  const localSource = await readFile(new URL("node_modules/fugue-max-canonical/src/index.ts", root), "utf8");
  assert.equal(localSource, upstream, "Local canonical source is not the pinned upstream baseline");
  const localCompiled = await readFile(new URL("node_modules/fugue-max-canonical/dist/index.js", root), "utf8");
  const transpiled = ts.transpileModule(upstream, {
    compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ES2015 },
  }).outputText;
  const normalize = (source) => ts.createPrinter({ removeComments: true }).printFile(
    ts.createSourceFile("probe.js", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS));
  assert.equal(normalize(localCompiled), normalize(transpiled),
    "Compiled baseline differs from independently transpiled source");

  let executable = ts.transpileModule(yjsmod, {
    compilerOptions: { target: ts.ScriptTarget.ES2015, module: ts.ModuleKind.ES2015 },
  }).outputText;
  const debugImport = "import chalk from 'chalk';";
  assert.equal(executable.split(debugImport).length, 2);
  // Printing is unused; avoid installing a colour-only dependency. The CRDT
  // generator, integration and deletion routines remain unmodified.
  executable = executable.replace(debugImport,
    "const chalk = new Proxy({}, { get: () => String });");
  const { yjsMod, newDoc, localDelete, getArray } = await import(
    `data:text/javascript;base64,${Buffer.from(executable).toString("base64")}`);

  const abc = newDoc();
  yjsMod.localInsert(abc, "a", 0, "A");
  yjsMod.localInsert(abc, "b", 1, "B");
  yjsMod.localInsert(abc, "b", 2, "C");
  const ops = Object.fromEntries(abc.content.map((op) => [op.content, structuredClone(op)]));
  const ad = newDoc();
  yjsMod.integrate(ad, structuredClone(ops.A));
  yjsMod.localInsert(ad, "d", 1, "D");
  ops.D = structuredClone(ad.content.find((op) => op.content === "D"));

  const native = structuredClone(abc);
  localDelete(native, "x", 1);
  assert.equal(getArray(native).join(""), "AC");
  yjsMod.localInsert(native, "x", 1, "X");
  assert.equal(getArray(native).join(""), "AXC");
  const nativeX = native.content.find((op) => op.content === "X");
  assert.deepEqual(nativeX.originLeft, ops.B.id);
  assert.deepEqual(nativeX.originRight, ops.C.id);

  const schedules = [
    ["A", "B", "C", "D", "delete B", "X"],
    ["A", "B", "C", "delete B", "X", "D"],
  ];
  const results = [];
  for (const [label, left, right, expected] of [
    ["published-origin payload", ops.A.id, ops.B.id, ["AXCD", "AXCD"]],
    ["native YjsMod payload", ops.B.id, ops.C.id, ["AXCD", "AXCD"]],
    ["visible LO + next-live RO payload", ops.A.id, ops.C.id, ["AXCD", "ADXC"]],
  ]) {
    const x = { ...structuredClone(nativeX), originLeft: left, originRight: right };
    const outputs = schedules.map((schedule) => {
      const doc = newDoc();
      for (const token of schedule) {
        if (token === "delete B") {
          const index = getArray(doc).indexOf("B");
          assert.ok(index >= 0);
          localDelete(doc, "x", index);
        } else yjsMod.integrate(doc, structuredClone(token === "X" ? x : ops[token]));
      }
      return getArray(doc).join("");
    });
    assert.deepEqual(outputs, expected);
    results.push({ label, originLeft: left, originRight: right, outputs });
  }
  console.log(JSON.stringify({ sources, compiler: ts.version,
    localBaselineSourceMatches: true, localBaselineCompiledMatches: true,
    schedules, results }, null, 2));
}

main().catch((error) => {
  // Avoid dumping an entire data-URL source into a failed import's stack.
  console.error(error.message);
  process.exitCode = 1;
});
