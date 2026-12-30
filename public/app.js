let D, season = '', imp = {};
const $ = s => document.querySelector(s);
const e = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const by = (t, id) => D[t].find(x => x.id == id) || {};
const when = d => !d ? 'Time TBD' : new Date(d).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) + ' ' + Intl.DateTimeFormat().resolvedOptions().timeZone;
const toast = m => { $('#toast').textContent = m; setTimeout(() => $('#toast').textContent = '', 5000); };
async function api(url, method = 'GET', body) {
  const r = await fetch('/api/' + url, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) { toast(j.error); throw Error(j.error); }
  return j;
}
const load = async () => { D = await api('data'); const s = [...new Set(D.games.map(g => g.season))].sort().reverse(); if (!s.includes(season)) season = s[0] || 'Season 1'; $('#season').innerHTML = (s.length ? s : [season]).map(x => `<option ${x === season ? 'selected' : ''}>${e(x)}</option>`).join(''); render(); };
const COLLEGES = Object.fromEntries("Alabama:333,Arkansas:8,Auburn:2,Florida:57,Georgia:61,Kentucky:96,LSU:99,Ole Miss:145,Mississippi State:344,Missouri:142,Oklahoma:201,South Carolina:2579,Tennessee:2633,Texas:251,Texas A&M:245,Vanderbilt:238,Illinois:356,Indiana:84,Iowa:2294,Maryland:120,Michigan:130,Michigan State:127,Minnesota:135,Nebraska:158,Northwestern:77,Ohio State:194,Oregon:2483,Penn State:213,Purdue:2509,Rutgers:164,UCLA:26,USC:30,Washington:264,Wisconsin:275,Boston College:103,California:25,Clemson:228,Duke:150,Florida State:52,Georgia Tech:59,Louisville:97,Miami:2390,North Carolina:153,NC State:152,Notre Dame:87,Pittsburgh:221,SMU:2567,Stanford:24,Syracuse:183,Virginia:258,Virginia Tech:259,Wake Forest:154,Arizona:12,Arizona State:9,Baylor:239,BYU:252,Cincinnati:2132,Colorado:38,Houston:248,Iowa State:66,Kansas:2305,Kansas State:2306,Oklahoma State:197,TCU:2628,Texas Tech:2641,UCF:2116,Utah:254,West Virginia:277,Butler:2086,UConn:41,Creighton:156,DePaul:305,Georgetown:46,Marquette:269,Providence:2507,Seton Hall:2550,St. John's:2599,Villanova:222,Xavier:2752,Gonzaga:2250,Memphis:235,San Diego State:21,Dayton:2168,VCU:2670,Saint Mary's:2608".split(',').map(x => x.split(':')));
const IDS = Object.fromEntries(Object.entries(COLLEGES).map(([n, i]) => [n.toLowerCase(), i]));
const schoolId = s => IDS[String(s || '').toLowerCase().replace(/university of |university|^the /g, '').trim()];
const logo = t => { const id = schoolId(t.college) || schoolId(t.name); const src = t.logo_url || (id && `https://a.espncdn.com/i/teamlogos/ncaa/500/${id}.png`); return src ? `<img class="logo-sm" src="${e(src)}" alt="">` : ''; };
const team = id => { const t = by('teams', id); return `<a href="#team/${t.id}" style="color:inherit;border-bottom:3px solid ${e(t.primary_color)}">${logo(t)}${e(t.name)}</a>`; };
const player = p => `<a href="#player/${p.id}">${e(p.display_name || p.username)}</a>`;
const table = (head, rows) => rows.length ? `<div class="scroll"><table><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>` : '<p>Nothing here yet.</p>';
const games = () => D.games.filter(g => g.season === season && g.type !== 'test').sort((a, b) => Date.parse(a.starts_at || '9999-01-01') - Date.parse(b.starts_at || '9999-01-01') || a.week - b.week);
const done = g => g.status === 'final' && g.home_score != null && g.away_score != null;
const real = s => by('games', s.game_id).type !== 'test';
const countdown = g => { const m = Math.floor((new Date(g.starts_at) - Date.now()) / 60000); return g.forfeit ? 'Forfeit' : g.status === 'scheduled' && m > 0 ? `in ${Math.floor(m / 1440)}d ${Math.floor(m / 60) % 24}h ${m % 60}m` : e(g.status); };
const side = (g, id, score, at = '') => `<h3 class="side">${logo(by('teams', id))}<span>${at}${e(by('teams', id).name)}</span><b>${done(g) ? score : ''}</b></h3>`;
const gameCards = list => list.length ? `<div class="grid">${list.map(g => `<a class="card" href="#game/${g.id}">${side(g, g.away_id, g.away_score)}${side(g, g.home_id, g.home_score, 'at ')}<div>${when(g.starts_at)}</div><div>${countdown(g)}</div></a>`).join('')}</div>` : '<p>No games yet.</p>';
function rank(conf) {
  const rows = D.teams.filter(t => !conf || t.conference_id === conf).map(t => {
    const r = { t, w: 0, l: 0, pf: 0, pa: 0, streak: [] };
    for (const g of games().filter(g => done(g) && ['conference','nonconference'].includes(g.type) && (g.home_id === t.id || g.away_id === t.id))) {
      const [f, a] = g.home_id === t.id ? [g.home_score, g.away_score] : [g.away_score, g.home_score];
      if (f === a) continue;
      f > a ? r.w++ : r.l++; r.pf += f; r.pa += a; r.streak.push(f > a ? 'W' : 'L');
    }
    r.pct = r.w / (r.w + r.l) || 0;
    return r;
  }).sort((a, b) => b.pct - a.pct || (b.pf - b.pa) - (a.pf - a.pa));
  return rows;
}
function standings(conf) {
  const rows = rank(conf), top = rows[0];
  return table(['#','Team','W','L','Pct','GB','Streak','PF','PA','Diff'], rows.map((r, i) => {
    let n = 0; const s = r.streak; while (n < s.length && s.at(-1 - n) === s.at(-1)) n++;
    return [i + 1, team(r.t.id), r.w, r.l, r.pct.toFixed(3), ((top.w - r.w + r.l - top.l) / 2), n ? s.at(-1) + n : '–', r.pf, r.pa, r.pf - r.pa];
  }));
}
const pts = s => 2 * s.twm + 3 * s.tpm + s.ftm;
const pct = (m, a) => a ? (100 * m / a).toFixed(1) + '%' : '0%';
const seasonStats = () => { const ids = new Set(games().filter(done).map(g => g.id)); return D.stats.filter(s => ids.has(s.game_id)); };
function totals(list) {
  const t = { gp: list.length };
  for (const k of ['tpa','tpm','twa','twm','fta','ftm','oreb','dreb','ast','stl','blk','tov','fouls','pm']) t[k] = list.reduce((n, s) => n + s[k], 0);
  return t;
}
const HEAD = ['GP','PTS','PPG','REB','RPG','AST','APG','STL','SPG','BLK','BPG','FG%','3PM','3P%','FT%','TOV','PF','+/-'];
const line = t => { const per = n => (n / (t.gp || 1)).toFixed(1), reb = t.oreb + t.dreb; return [t.gp, pts(t), per(pts(t)), reb, per(reb), t.ast, per(t.ast), t.stl, per(t.stl), t.blk, per(t.blk), pct(t.twm + t.tpm, t.twa + t.tpa), t.tpm, pct(t.tpm, t.tpa), pct(t.ftm, t.fta), t.tov, t.fouls, t.pm]; };
const leaders = list => table(['Player','Stars','Team', ...HEAD], list.map(p => [p, totals(seasonStats().filter(s => s.player_id === p.id))]).filter(x => x[1].gp || x[0].linked).sort((a, b) => pts(b[1]) / (b[1].gp || 1) - pts(a[1]) / (a[1].gp || 1)).map(([p, t]) => [player(p), stars(p.id), team(p.team_id), ...line(t)]));
const eff = s => pts(s) + s.oreb + s.dreb + s.ast + s.stl + s.blk - (s.twa - s.twm) - (s.tpa - s.tpm) - (s.fta - s.ftm) - s.tov;
function stars(id) {
  const all = seasonStats(), mine = all.filter(s => s.player_id === id);
  if (!mine.length) return 'Not rated';
  const mean = l => l.reduce((n, s) => n + eff(s), 0) / l.length;
  const ratio = mean(mine) / Math.max(mean(all), 1);
  let n = 1 + [0.6, 1.1, 1.5, 2].filter(t => ratio >= t).length;
  if (mine.length < 3) n = Math.min(n, 3);
  return `<span class="stars" role="img" aria-label="${n} of 5 stars">${'★'.repeat(n)}${'☆'.repeat(5 - n)}</span>`;
}
const newsCards = list => `<div class="grid">${list.map(n => `<article class="card">${n.image_url ? `<img src="${e(n.image_url)}" alt="">` : ''}<h3>${e(n.title)}</h3><small>${e(n.category)} by ${e(n.author)}, ${new Date(n.published_at).toLocaleDateString()}</small><p style="white-space:pre-wrap">${e(n.body)}</p></article>`).join('') || '<p>No news yet.</p>'}</div>`;
const teamCards = list => `<div class="grid">${list.map(t => `<a class="card" style="--c:${e(t.primary_color)}" href="#team/${t.id}">${logo(t)}<h3>${e(t.name)}</h3>${e(t.college)}<br>${e(by('conferences', t.conference_id).name)} ${e(t.division)}</a>`).join('') || '<p>No teams yet.</p>'}</div>`;
const news = () => [...D.news].sort((a, b) => new Date(b.published_at) - new Date(a.published_at));
const pages = {
  home: () => `<section class="hero"><h1>College ball, settled on the court</h1><p>National Competitive Practical Basketball Association</p><p>${new Set(D.teams.map(t => t.college)).size} colleges, ${D.teams.length} teams, ${D.players.length} players, ${games().filter(done).length} games played</p><a href="#schedule"><button>See the schedule</button></a></section><h2>Latest news</h2>${newsCards(news().slice(0, 3))}<h2>Upcoming games</h2>${gameCards(games().filter(g => g.status === 'scheduled' && new Date(g.starts_at) > Date.now()).slice(0, 3))}<h2>Recent results</h2>${gameCards(games().filter(done).slice(-3).reverse())}<h2>Standings</h2>${standings()}`,
  news: () => `<h1>News</h1>${newsCards(news())}`,
  teams: () => `<h1>Colleges and teams</h1>${teamCards(D.teams)}`,
  players: () => `<h1>Players</h1>${table(['Player','Stars','Roblox','Team'], D.players.filter(p => { const l = D.stats.filter(s => s.player_id === p.id); return !l.length || l.some(real); }).map(p => [player(p), stars(p.id), e(p.username), p.team_id ? team(p.team_id) : '']))}`,
  standings: () => `<h1>Standings</h1>${standings()}${D.conferences.map(c => `<h2 style="color:${e(c.color)}">${e(c.name)}</h2>${standings(c.id)}`).join('')}`,
  schedule: () => `<h1>Schedule</h1>${gameCards(games())}`,
  stats: () => { const best = [['Points', pts], ['Rebounds', s => s.oreb + s.dreb], ['Assists', s => s.ast], ['Steals', s => s.stl], ['Blocks', s => s.blk]].map(([n, f]) => { const s = D.stats.filter(real).sort((a, b) => f(b) - f(a))[0]; return s && [n, f(s), player(by('players', s.player_id))]; }).filter(Boolean); return `<h1>Statistics</h1>${leaders(D.players)}<h2>Single-game records</h2>${table(['Stat','Record','Player'], best)}`; },
  team: id => { const t = by('teams', id), roster = D.players.filter(p => p.team_id === t.id); return `<section class="card" style="--c:${e(t.primary_color)};background:${e(t.secondary_color)};color:#fff">${logo(t)}<h1>${e(t.name)}</h1>${e(t.college)}. Coach: ${e(t.coach)}</section><h2>Statistics</h2>${leaders(roster)}<h2>Games</h2>${gameCards(games().filter(g => g.home_id === t.id || g.away_id === t.id))}`; },
  player: id => { const p = by('players', id), all = D.stats.filter(s => s.player_id === p.id && real(s)); return `<h1>${e(p.display_name || p.username)}</h1>${p.avatar_url ? `<img width="120" src="${e(p.avatar_url)}" alt="">` : ''}<p>${stars(p.id)}</p><p>@${e(p.username)} ${p.team_id ? team(p.team_id) : ''}</p><h2>${e(season)} season</h2>${table(HEAD, [line(totals(seasonStats().filter(s => s.player_id === p.id)))])}<h2>Career</h2>${table(HEAD, [line(totals(all.filter(s => done(by('games', s.game_id)))))])}<h2>Game log</h2>${table(['Game','PTS','REB','AST'], all.map(s => [`<a href="#game/${s.game_id}">${when(by('games', s.game_id).starts_at)}</a>`, pts(s), s.oreb + s.dreb, s.ast]))}`; },
  game: id => { const g = by('games', id); if (!g.id) return 'Game not found'; const box = tid => `<h2>${team(tid)}</h2>${table(['Player','PTS','REB','OREB','DREB','AST','STL','BLK','2P','3P','FT','TOV','PF','+/-'], D.stats.filter(s => s.game_id === g.id && s.team_id === tid).map(s => [player(by('players', s.player_id)), pts(s), s.oreb + s.dreb, s.oreb, s.dreb, s.ast, s.stl, s.blk, `${s.twm}/${s.twa}`, `${s.tpm}/${s.tpa}`, `${s.ftm}/${s.fta}`, s.tov, s.fouls, s.pm]))}`; return `${gameCards([g])}<p style="white-space:pre-wrap">${e(g.recap)}</p>${box(g.away_id)}${box(g.home_id)}`; },
  search: q => { const has = x => x.toLowerCase().includes(decodeURIComponent(q).toLowerCase()); return `<h1>Search results</h1>${teamCards(D.teams.filter(t => has(t.name + ' ' + t.college)))}<ul>${D.players.filter(p => has(p.username + ' ' + (p.display_name || ''))).map(p => `<li>${player(p)}</li>`).join('')}</ul>${newsCards(news().filter(n => has(n.title)))}`; },
  admin
};
const REF = { conference_id: 'conferences', team_id: 'teams', home_id: 'teams', away_id: 'teams', player_id: 'players', game_id: 'games' };
const OPT = { type: ['conference','nonconference','playoff','championship','test'], status: ['scheduled','live','final','postponed','canceled'] };
const FIELDS = { conferences: 'name color', teams: 'name abbr college conference_id division coach logo_url primary_color secondary_color', players: 'username display_name avatar_url', games: 'season home_id away_id week starts_at type status home_score away_score recap', stats: 'game_id player_id team_id twm twa tpm tpa ftm fta oreb dreb ast stl blk tov fouls pm', news: 'title category author image_url published_at body' };
const label = (t, x) => t === 'games' ? `#${x.id} ${by('teams', x.away_id).name} at ${by('teams', x.home_id).name}${x.type === 'test' ? ' (TEST)' : ''}` : t === 'stats' ? `${by('players', x.player_id).username}, game #${x.game_id}` : x.name || x.username || x.title;
const options = (t, v) => '<option value=""></option>' + D[t].map(x => `<option value="${x.id}" ${x.id == v ? 'selected' : ''}>${e(label(t, x))}</option>`).join('');
const local = d => d ? new Date(new Date(d) - new Date(d).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
function field(k, v) {
  let c;
  if (REF[k]) c = `<select name="${k}">${options(REF[k], v)}</select>`;
  else if (OPT[k]) c = `<select name="${k}">${OPT[k].map(o => `<option ${o === v ? 'selected' : ''}>${o}</option>`).join('')}</select>`;
  else if (k === 'body' || k === 'recap') c = `<textarea name="${k}">${e(v)}</textarea>`;
  else { const type = k.includes('color') ? 'color' : k.endsWith('_at') ? 'datetime-local' : 'text'; c = `<input name="${k}" type="${type}" value="${e(type === 'datetime-local' ? local(v) : v ?? (type === 'color' ? '#14213d' : ''))}">`; }
  return `<label>${k.replace(/_/g, ' ')} ${c}</label>`;
}
function admin(arg, id) {
  if (!D.admin) return `<h1>Admin Mode</h1><form id="login"><input name="code" type="password" placeholder="Admin code" required> <button>Enter Admin Mode</button></form>`;
  const tabs = `<h1>Admin</h1><p>${['import', ...Object.keys(FIELDS), 'log'].map(t => `<a href="#admin/${t}">${t}</a>`).join(' | ')} <button data-act="logout">Exit Admin Mode</button></p>`;
  if (FIELDS[arg]) {
    const row = id ? by(arg, id) : {};
    const def = f => row[f] ?? (!id && f === 'season' ? season : !id && /^(twm|twa|tpm|tpa|ftm|fta|oreb|dreb|ast|stl|blk|tov|fouls|pm)$/.test(f) ? 0 : undefined);
    return `${tabs}<h2>${id ? 'Edit' : 'Add to'} ${arg}</h2><form id="edit" class="card" data-t="${arg}" data-id="${id || ''}">${FIELDS[arg].split(' ').map(f => field(f, def(f))).join('')}<button>Save</button></form><h2>Existing</h2><input id="filter" placeholder="Filter list">${table(['Name',''], D[arg].map(x => [e(label(arg, x)), `<a href="#admin/${arg}/${x.id}">Edit</a> <button data-act="del" data-t="${arg}" data-id="${x.id}">Delete</button>`]))}`;
  }
  if (arg === 'log') return tabs + table(['When','Action','Detail'], D.log.map(l => [when(l.at), e(l.action), `<details><summary>View</summary><pre>${e(JSON.stringify(l.detail, null, 1))}</pre></details>`]));
  const p = imp.preview;
  return `${tabs}<h2>Import game stats</h2><p>Create the game first under “games”. If the scheduled away team hosted, change the export’s Home team below.</p><label>Game <select id="game">${options('games', imp.game_id)}</select></label><label>Team listed as “Home” in the export <select id="exhome">${by('games', imp.game_id).id ? [by('games', imp.game_id).home_id, by('games', imp.game_id).away_id].map((t, n) => `<option value="${t}" ${imp.export_home == t ? 'selected' : ''}>${e(by('teams', t).name)} (scheduled ${n ? 'away' : 'home'})</option>`).join('') : '<option value="">Choose a game first</option>'}</select></label><label>JSON file (or drop it on the box) <input id="file" type="file" accept=".json"></label><textarea id="json" placeholder="Paste JSON">${e(imp.json)}</textarea><button data-act="preview">Preview import</button>
  ${p ? `<h2>Calculated score: ${e(by('teams', p.game.home_id).name)} ${p.home}, ${e(by('teams', p.game.away_id).name)} ${p.away}</h2>${p.game.home_score != null ? `<p>Recorded score now: ${p.game.home_score} to ${p.game.away_score}</p>` : ''}<p>${p.warnings.map(e).join('<br>')}</p>${table(['Team','Username','Match','PTS','REB','AST','STL','BLK','FG%','3P%','FT%','+/-'], p.rows.map((r, i) => [e(by('teams', r.team_id).name), e(r.username), `<select data-i="${i}"><option value="">Choose…</option>${D.players.map(x => `<option value="${x.id}" ${r.choice == x.id ? 'selected' : ''}>${e(x.username)}</option>`).join('')}${r.exists ? '' : `<option value="new" ${r.choice === 'new' ? 'selected' : ''}>Create new player</option>`}<option value="skip" ${r.choice === 'skip' ? 'selected' : ''}>Skip</option></select> ${e(r.note)}`, r.pts, r.oreb + r.dreb, r.ast, r.stl, r.blk, pct(r.twm + r.tpm, r.twa + r.tpa), pct(r.tpm, r.tpa), pct(r.ftm, r.fta), r.pm]))}${p.hasStats ? '<label><input type="checkbox" id="replace"> Replace existing results</label>' : ''}<button data-act="commit">Confirm import</button>` : ''}`;
}
function render() {
  const [page = 'home', a, b] = location.hash.slice(1).split('/');
  $('#nav').innerHTML = ['home','news','teams','players','standings','schedule','stats','admin'].map(p => `<a href="#${p}">${p === 'admin' ? 'Admin Mode' : p[0].toUpperCase() + p.slice(1)}</a>`).join('');
  $('#main').innerHTML = (pages[page] || pages.home)(a || '', b);
}
document.addEventListener('submit', async ev => {
  ev.preventDefault();
  const f = ev.target, o = Object.fromEntries(new FormData(f));
  if (f.id === 'login') { await api('login', 'POST', o); await load(); return toast('Admin Mode unlocked'); }
  if (o.starts_at) o.starts_at = new Date(o.starts_at).toISOString();
  if (o.published_at) o.published_at = new Date(o.published_at).toISOString(); else delete o.published_at;
  const { t, id } = f.dataset;
  await api(`admin/${t}${id ? '/' + id : ''}`, id ? 'PUT' : 'POST', o);
  location.hash = 'admin/' + t; await load(); toast('Saved');
});
document.addEventListener('click', async ev => {
  const { act, t, id } = ev.target.dataset;
  if (act === 'logout') { await api('logout', 'POST'); await load(); }
  if (act === 'del' && confirm('Delete this record? This cannot be undone.')) { await api(`admin/${t}/${id}`, 'DELETE'); await load(); toast('Deleted'); }
  if (act === 'preview' || act === 'commit') {
    if (act === 'preview') imp = { game_id: $('#game').value, json: $('#json').value, export_home: $('#exhome').value, map: {} };
    else if (!imp.preview) return toast('Preview the import again first'); else if (!confirm('Save these statistics?')) return;
    const r = await api('admin/import', 'POST', { ...imp, commit: act === 'commit', replace: $('#replace')?.checked });
    if (r.saved) { imp = {}; await load(); toast('Imported'); } else { imp.preview = r; render(); }
  }
});
document.addEventListener('change', async ev => {
  const x = ev.target;
  if (x.id === 'season') { season = x.value; render(); }
  if (x.dataset.i) { const r = imp.preview.rows[x.dataset.i]; r.choice = imp.map[r.username] = x.value; }
  if (x.id === 'file' && x.files[0]) $('#json').value = await x.files[0].text();
  if (['json','game','file','exhome'].includes(x.id)) { imp = { game_id: $('#game').value, json: $('#json').value, export_home: x.id === 'game' ? '' : $('#exhome').value }; if (x.id !== 'json') render(); }
});
document.addEventListener('input', ev => {
  if (ev.target.id === 'q') location.hash = ev.target.value ? 'search/' + encodeURIComponent(ev.target.value) : 'home';
  if (ev.target.id === 'filter') document.querySelectorAll('tr:has(td)').forEach(r => r.hidden = !r.textContent.toLowerCase().includes(ev.target.value.toLowerCase()));
});
document.addEventListener('dragover', ev => ev.preventDefault());
document.addEventListener('drop', async ev => { ev.preventDefault(); const f = ev.dataTransfer.files[0]; if (f && $('#json')) { $('#json').value = await f.text(); imp = { game_id: $('#game').value, json: $('#json').value, export_home: $('#exhome').value }; render(); } });
addEventListener('hashchange', render);
load().catch(() => $('#main').textContent = 'Could not load the league. Refresh to try again.');
