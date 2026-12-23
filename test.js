const assert = require('assert'), { F, parseExport } = require('./stats');
const zero = Object.fromEntries(Object.keys(F).map(k => [k, 0]));
const sample = { Home: { A: { ...zero, TwosMade: 7, TwosAttempted: 10, ThreesMade: 3, ThreesAttempted: 6, FreeThrowsMade: 2, FreeThrowsAttempted: 2 } }, Away: { B: { ...zero, PlusMinus: -12 } } };
const r = parseExport(JSON.stringify(sample));
assert.equal(r.rows[0].pts, 25); assert.equal(r.rows[1].pm, -12); assert.equal(r.hash, parseExport(sample).hash);
assert.throws(() => parseExport({ Home: {} })); assert.throws(() => parseExport({ ...sample, Away: { B: { ...zero, Fouls: -1 } } }));
console.log('Importer tests passed');
