// Diagnostic mutation of the published baseline, not a production adapter.
// Keep all attachment/ordering code unchanged; change only RO selection.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

export async function loadPublishedNextLiveProbe() {
  let source = await readFile(new URL(import.meta.resolve("fugue-max-canonical")), "utf8");
  for (const expression of [
    "this.tree.nextNonDescendant(leftOrigin)",
    "this.tree.leftmostDescendant(leftOrigin.rightChildren[0])",
  ]) {
    const before = `const rightOrigin = ${expression};`;
    assert.equal(source.split(before).length, 2, "Published source changed: review the mutation");
    source = source.replace(before,
      "const rightOrigin = index === this.length ? null : this.tree.getByIndex(this.tree.root, index);");
  }
  // Data URLs need absolute dependency imports; this does not change behavior.
  for (const dependency of ["@collabs/collabs", "pako"]) {
    source = source.replace(`from "${dependency}"`, `from "${import.meta.resolve(dependency)}"`);
  }
  // The unchanged left-child branch cannot attach to a null end boundary.
  // These probes use live successors there; no additional repair is invented.
  return (await import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`)).FugueMaxSimple;
}
