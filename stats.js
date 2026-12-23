const crypto = require('crypto');
const F = { ThreesAttempted:'tpa', ThreesMade:'tpm', TwosAttempted:'twa', TwosMade:'twm', FreeThrowsAttempted:'fta', FreeThrowsMade:'ftm', OffensiveRebounds:'oreb', DefensiveRebounds:'dreb', Assists:'ast', Steals:'stl', Blocks:'blk', Turnovers:'tov', Fouls:'fouls', PlusMinus:'pm' };
const pts = r => 2 * r.twm + 3 * r.tpm + r.ftm;
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
function parseExport(input) {
  const data = typeof input === 'string' ? JSON.parse(input) : input;
  if (!isObj(data) || !isObj(data.Home) || !isObj(data.Away)) throw Error('JSON must contain Home and Away objects');
  const rows = [], warnings = [], seen = new Set();
  for (const side of ['Home', 'Away']) for (const [username, s] of Object.entries(data[side])) {
    const key = username.toLowerCase();
    if (seen.has(key)) throw Error(`${username} appears twice`);
    seen.add(key);
    if (!isObj(s)) throw Error(`${username}: statistics must be an object`);
    const row = { side, username };
    for (const [from, to] of Object.entries(F)) {
      if (s[from] === undefined) warnings.push(`${username}: ${from} missing, using 0`);
      const n = s[from] === undefined ? 0 : s[from];
      if (!Number.isInteger(n)) throw Error(`${username}: ${from} must be a whole number`);
      if (n < 0 && to !== 'pm') throw Error(`${username}: ${from} cannot be negative`);
      row[to] = n;
    }
    for (const [m, a] of [['twm','twa'],['tpm','tpa'],['ftm','fta']]) if (row[m] > row[a]) warnings.push(`${username}: more makes than attempts (${m}/${a})`);
    row.pts = pts(row);
    rows.push(row);
  }
  if (!rows.some(r => r.side === 'Home') || !rows.some(r => r.side === 'Away')) throw Error('Each side needs at least one player');
  const canon = rows.map(r => [r.side, r.username.toLowerCase(), ...Object.values(F).map(k => r[k])]).sort();
  return { data, rows, warnings, hash: crypto.createHash('sha256').update(JSON.stringify(canon)).digest('hex') };
}
module.exports = { F, pts, parseExport };
