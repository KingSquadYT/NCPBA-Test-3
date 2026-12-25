const CATS = [['PPG', t => pts(t)], ['RPG', t => t.oreb + t.dreb], ['APG', t => t.ast], ['SPG', t => t.stl], ['BPG', t => t.blk]];
let sortBy = 'PPG';
const per = (t, v) => t.gp ? (v / t.gp).toFixed(1) : '–';
const nums = list => list.map(([k, v]) => `<span class="num ${k === sortBy ? 'hot' : ''}"><b>${v}</b><small>${k}</small></span>`).join('');
const nameOf = p => e(p.display_name || p.username);
const playerRow = (p, extra = '', rankNo = '') => {
  const club = by('teams', p.team_id);
  return `<a class="brow" href="#player/${p.id}" style="--a:${e(club.primary_color || '#8aa0c2')}"><b class="rk">${rankNo}</b>${face(p.username)}<div class="who"><b>${nameOf(p)}</b><small>${logo(club)}${e(club.name || 'Free agent')}</small><span>${stars(p.id)}</span></div>${extra}</a>`;
};
function board(rows, cut) {
  const top = rows[0];
  return `<div class="board">${rows.map((r, i) => {
    const s = r.streak; let n = 0; while (n < s.length && s.at(-1 - n) === s.at(-1)) n++;
    const gb = (top.w - r.w + r.l - top.l) / 2, diff = r.pf - r.pa;
    return `<a class="brow" href="#team/${r.t.id}" style="--a:${e(r.t.primary_color)}"><b class="rk">${i + 1}</b>${logo(r.t)}<div class="who"><b>${e(r.t.name)}</b><span>${s.slice(-5).map(x => `<i class="${x}">${x}</i>`).join('')}</span></div>${nums([['W–L', `${r.w}–${r.l}`], ['PCT', r.pct.toFixed(3)], ['GB', gb || '–'], ['STRK', n ? s.at(-1) + n : '–'], ['DIFF', (diff > 0 ? '+' : '') + diff]])}</a>${cut && i === 7 && rows.length > 8 ? '<p class="cutline">Playoff line: top 8</p>' : ''}`;
  }).join('') || '<p>No teams yet.</p>'}</div>`;
}
standings = conf => board(rank(conf), !conf);
const oldStats = pages.stats;
pages.stats = () => {
  const all = D.players.map(p => ({ p, t: totals(seasonStats().filter(s => s.player_id === p.id)) })).filter(x => x.t.gp || x.p.linked);
  const value = t => { const c = CATS.find(x => x[0] === sortBy); return !t.gp ? -1 : c ? c[1](t) / t.gp : (t.twm + t.tpm) / (t.twa + t.tpa || 1); };
  const leaders = CATS.slice(0, 3).map(([k, f]) => {
    const top = all.filter(x => x.t.gp).sort((a, b) => f(b.t) / b.t.gp - f(a.t) / a.t.gp)[0];
    return top ? `<a class="card lead" href="#player/${top.p.id}">${face(top.p.username)}<small>${k} leader</small><strong>${per(top.t, f(top.t))}</strong>${nameOf(top.p)}</a>` : '';
  }).join('');
  const rows = all.sort((a, b) => value(b.t) - value(a.t)).map(({ p, t }, i) => playerRow(p, nums([...CATS.map(([k, f]) => [k, per(t, f(t))]), ['FG%', t.gp ? pct(t.twm + t.tpm, t.twa + t.tpa) : '–']]), i + 1)).join('');
  return `<p class="eyebrow">NCPBA · ${e(season)}</p><h1>Stats</h1><div class="grid">${leaders}</div><div class="tabs">${[...CATS.map(c => c[0]), 'FG%'].map(k => `<button class="${k === sortBy ? 'on' : ''}" data-sort="${k}">${k}</button>`).join('')}</div><div class="board">${rows || '<p>No players yet.</p>'}</div><h2>Single-game records</h2>${oldStats().split('<h2>Single-game records</h2>')[1] || ''}`;
};
const teamPage = pages.team;
pages.team = id => {
  const list = D.players.filter(p => p.team_id == id).map(p => playerRow(p)).join('');
  return teamPage(id).replace('<h2>Statistics</h2>', () => `<h2>Roster</h2><div class="board">${list || '<p>No players yet.</p>'}</div><h2>Statistics</h2>`);
};
document.addEventListener('click', ev => { const k = ev.target.dataset.sort; if (k) { sortBy = k; render(); } });
if (D) render();
