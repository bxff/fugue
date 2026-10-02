// Build the guided explanation from runs of the actual candidate. No placement
// code is copied into this generator: instrumentation observes scanLeft calls.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { LiveROScan } from './live_ro_scan.js';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
class ObservedScan extends LiveROScan {
  scanLeft(item) {
    if (!this.recording) return super.scanLeft(item);
    const depth = this.depth++;
    const chain = [];
    for (let id = item.rightOrigin; id !== null; id = this.item(id).leftOrigin) {
      chain.push(this.item(id).value);
      if (same(id, item.leftOrigin)) break;
    }
    const call = { character: item.value, depth, chain, borrow: this.rightContinuesLeft(item) };
    this.calls.push(call);
    const result = super.scanLeft(item);
    call.answer = result === null ? 'start' : this.item(result).value;
    this.depth--;
    return result;
  }
  explain(op) {
    this.calls = []; this.depth = 0; this.scanLeftCache.clear();
    const before = this.items.map(({ value, deleted }) => ({ value, deleted }));
    this.recording = true;
    this.integrate(op);
    this.recording = false;
    const names = id => id === null ? null : this.item(id).value;
    const records = Object.fromEntries(this.items.map(item => [item.value, {
      lo: names(item.leftOrigin) ?? 'start', ro: names(item.rightOrigin) ?? 'end',
      start: names(this.scanLeft(item)) ?? 'start', deleted: item.deleted,
    }]));
    return {
      before, records, calls: this.calls,
      inspected: this.calls.filter(c => c.depth === 0 && c.character !== op.value).map(c => c.character),
      result: this.values.join(''), retained: this.items.map(i => i.value),
      destination: this.items.findIndex(i => same(i.id, op.id)),
    };
  }
}
const doc = (id, ops = []) => {
  const d = new ObservedScan(id);
  ops.forEach(op => d.integrate(structuredClone(op)));
  return d;
};

export function buildFixtures() {
  const result = {};
  for (const number of [1, 2]) {
    const base = doc('a'), A = base.insert(0, 'A'), B = base.insert(1, 'B');
    const C = number === 1 ? base.insert(2, 'C') : doc('c', [A, B]).insert(2, 'C');
    const D = doc('d', number === 1 ? [A] : [A, B]).insert(number === 1 ? 1 : 2, 'D');
    const author = doc('x', [A, B, number === 1 ? C : D]);
    const authorBefore = author.values.join(''), deletion = author.delete(1), authorDeleted = author.values.join('');
    const X = author.insert(1, 'X');
    const observer = doc('observer', [A, B, C, D, deletion]);
    result[`case${number}`] = { ...observer.explain(X), authorBefore, authorDeleted, authorAfter: author.values.join('') };
    assert.equal(result[`case${number}`].result, number === 1 ? 'AXCD' : 'ACXD');
    assert.equal(result[`case${number}`].records.X.start, 'B');
    assert.deepEqual(result[`case${number}`].inspected, number === 1 ? [] : ['C']);
    assert.deepEqual(result[`case${number}`].calls[0].chain, [number === 1 ? 'C' : 'D', 'B', 'A']);
  }
  {
    const a = doc('a'), A = a.insert(0, 'A'), B = a.insert(1, 'B'), D = a.insert(2, 'D');
    const e = doc('e', [A, B, D]), deletion = e.delete(1), E = e.insert(1, 'E');
    const author = doc('x', [A, B, D, deletion, E]), X = author.insert(1, 'X');
    result.recursion = doc('observer', [A, B, D, deletion, E]).explain(X);
    assert.equal(result.recursion.result, 'AXED');
    assert.deepEqual(result.recursion.calls.map(c => [c.character, c.depth, c.answer]), [['X', 0, 'B'], ['E', 1, 'B'], ['D', 2, 'B']]);
  }
  {
    const A = doc('a').insert(0, 'A'), B = doc('b').insert(0, 'B'), C = doc('c').insert(0, 'C');
    const y = doc('y', [A, B]), Y = y.insert(1, 'Y'), Z = y.insert(2, 'Z');
    const author = doc('x', [A, C]), X = author.insert(1, 'X');
    result.hold = doc('observer', [A, B, C, Y, Z]).explain(X);
    assert.equal(result.hold.result, 'AXYZBC');
    assert.deepEqual(result.hold.inspected, ['Y', 'Z', 'B']);
    assert.equal(result.hold.destination, 1);
    assert.equal(result.hold.records.Z.start, 'Y');
  }
  for (const f of Object.values(result)) {
    for (const c of f.calls) assert.equal(c.answer, f.records[c.character].start);
    assert.equal(f.retained.filter(v => !f.records[v].deleted).join(''), f.result);
  }
  return result;
}

export function generate() {
  const fixtures = buildFixtures();
  const template = readFileSync(new URL('./scan_explanation_template.html', import.meta.url), 'utf8');
  const html = template.replace('__TRACE_DATA__', JSON.stringify(fixtures).replaceAll('<', '\\u003c'));
  const destination = new URL('./generated/scan-explained/index.html', import.meta.url);
  mkdirSync(new URL('.', destination), { recursive: true });
  writeFileSync(destination, html);
  console.log(`Wrote ${fileURLToPath(destination)}`);
  console.log('Verified real runs: Case 1 AXCD; Case 2 ACXD; recursion AXED; held gap AXYZBC.');
}
if (process.argv[1] === fileURLToPath(import.meta.url)) generate();
