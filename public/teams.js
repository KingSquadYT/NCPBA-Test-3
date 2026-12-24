const face = name => `<span class="av">${e(name[0].toUpperCase())}<img class="face" src="/api/avatar/${encodeURIComponent(name)}" alt="" loading="lazy"></span>`;
document.addEventListener('error', ev => { if (ev.target.classList?.contains('face')) ev.target.remove(); }, true);
const record = (t, list) => {
  let w = 0, l = 0;
  for (const g of list) {
    if (!done(g) || !['conference', 'nonconference'].includes(g.type) || (g.home_id !== t.id && g.away_id !== t.id) || g.home_score === g.away_score) continue;
    (g.home_score > g.away_score) === (g.home_id === t.id) ? w++ : l++;
  }
  return [w, l];
};
function teamCard({ t, w, l, pf, pa, streak }, place, group) {
  let k = 0; while (k < streak.length && streak.at(-1 - k) === streak.at(-1)) k++;
  const avg = v => (v / (w + l || 1)).toFixed(1), diff = pf - pa, all = record(t, D.games);
  const best = D.players.filter(p => p.team_id === t.id).map(p => { const s = seasonStats().filter(x => x.player_id === p.id); return { p, ppg: s.reduce((n, x) => n + pts(x), 0) / s.length }; }).filter(x => x.ppg >= 0).sort((a, b) => b.ppg - a.ppg)[0];
  const seasons = [...new Set(D.games.map(g => g.season))].map(sn => [sn, ...record(t, D.games.filter(g => g.season === sn))]).filter(x => x[1] + x[2]);
  return `<a class="team" href="#team/${t.id}" style="--a:${e(t.primary_color)};--b:${e(t.secondary_color)}">
<div class="th">${logo(t)}<div><small>${e(t.college)}</small><h2>${e(t.name)}</h2></div><span class="seed">#${place}<small>${e(group)}</small></span></div>
<div class="tstats">${[[`${w}–${l}`, 'Record'], [avg(pf), 'PPG'], [avg(pa), 'Allowed'], [(diff > 0 ? '+' : '') + diff, 'Diff']].map(([v, name]) => `<div><b>${v}</b><small>${name}</small></div>`).join('')}</div>
<div class="row"><span>Streak <b>${k ? streak.at(-1) + k : '–'}</b></span><span>${streak.slice(-5).map(x => `<i class="${x}">${x}</i>`).join('')}</span></div>
${t.coach ? `<div class="row">${face(t.coach)}<div class="who"><small>Head coach</small><b>${e(t.coach)}</b></div></div>` : ''}
${best ? `<div class="row">${face(best.p.username)}<div class="who"><small>Top scorer</small><b>${e(best.p.display_name || best.p.username)}</b></div><div class="big"><b>${best.ppg.toFixed(1)}</b><small>PPG</small></div></div>` : ''}
<div class="row"><span><small>All-time</small> <b>${all[0]}–${all[1]}</b></span><span>${seasons.length} season${seasons.length === 1 ? '' : 's'}</span></div>
<div class="chips">${seasons.map(([sn, sw, sl]) => `<span>${e(sn.replace(/season\s*/i, 'S'))} <b>${sw}–${sl}</b></span>`).join('')}</div></a>`;
}
pages.teams = () => {
  const ranked = rank();
  const groups = [...D.conferences, { id: null, name: 'Independent' }].map(c => {
    const rows = ranked.filter(r => r.t.conference_id === c.id);
    return rows.length ? `<h2>${e(c.name)}</h2><div class="teamgrid">${rows.map((r, i) => teamCard(r, i + 1, c.name)).join('')}</div>` : '';
  }).join('');
  return `<p class="eyebrow">NCPBA · ${e(season)}</p><h1>Teams</h1>${groups || '<p>No teams yet.</p>'}`;
};
const oldTeam = pages.team;
pages.team = id => {
  const ranked = rank(), i = ranked.findIndex(r => r.t.id == id);
  return i < 0 ? '<p>Team not found.</p>' : teamCard(ranked[i], i + 1, 'Overall') + oldTeam(id).replace(/<section[\s\S]*?<\/section>/, '');
};
const oldPlayer = pages.player;
pages.player = id => { const p = by('players', id); return (p.username ? face(p.username) : '') + oldPlayer(id); };
if (new Date().getMonth() === 11) for (let n = 0; n < 24; n++) {
  const f = document.createElement('i');
  f.className = 'flake'; f.textContent = '❄'; f.setAttribute('aria-hidden', 'true');
  f.style.cssText = `left:${Math.random() * 100}%;font-size:${8 + Math.random() * 14}px;animation-duration:${8 + Math.random() * 10}s;animation-delay:-${Math.random() * 18}s`;
  document.body.append(f);
}
if (D) render();
