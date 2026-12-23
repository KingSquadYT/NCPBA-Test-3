const teamOpts = v => '<option value="">Choose team</option>' + D.teams.map(t => `<option value="${t.id}" ${t.id == v ? 'selected' : ''}>${e(t.name)}</option>`).join('');
const upcoming = () => games().filter(g => ['scheduled','live','postponed'].includes(g.status));
const byDay = list => { const days = {}; list.forEach(g => (days[new Date(g.starts_at).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })] ||= []).push(g)); return Object.entries(days).map(([d, l]) => `<h3>${d}</h3>${gameCards(l)}`).join('') || '<p>No games yet.</p>'; };

pages.home = () => {
  const next = upcoming().find(g => g.status !== 'postponed');
  const top = [['Points', pts], ['Rebounds', s => s.oreb + s.dreb], ['Assists', s => s.ast]].map(([name, f]) => {
    const best = D.players.map(p => { const l = seasonStats().filter(s => s.player_id === p.id); return { p, avg: l.reduce((n, s) => n + f(s), 0) / l.length }; }).filter(x => x.avg >= 0).sort((a, b) => b.avg - a.avg)[0];
    return best ? `<a class="card tile" href="#player/${best.p.id}">${name} per game<strong>${best.avg.toFixed(1)}</strong>${e(best.p.display_name || best.p.username)}</a>` : '';
  }).join('');
  return `<section class="hero"><h1>NCPBA</h1><p>College basketball, played in Practical Basketball.</p>${next ? `<p>Next up: <b>${e(by('teams', next.away_id).name)} at ${e(by('teams', next.home_id).name)}</b><br>${when(next.starts_at)}</p>` : ''}<a class="btn" href="#schedule">View schedule</a></section>
  <h2>Latest results</h2>${gameCards(games().filter(done).slice(-4).reverse())}<h2>League leaders</h2><div class="grid">${top || '<p>Leaders appear after the first imported game.</p>'}</div><h2>Standings</h2>${standings()}<h2>News</h2>${newsCards(news().slice(0, 3))}`;
};
pages.schedule = () => `<h1>Schedule</h1>${byDay(upcoming())}<h1>Results</h1>${byDay(games().filter(g => done(g)).reverse())}`;
pages.playoffs = () => {
  const series = {};
  games().filter(g => ['playoff','championship'].includes(g.type)).forEach(g => (series[g.type + [g.home_id, g.away_id].sort()] ||= []).push(g));
  return '<h1>Playoffs</h1>' + (Object.values(series).map(l => {
    const ids = [l[0].home_id, l[0].away_id];
    const wins = id => l.filter(g => done(g) && (g.home_score > g.away_score ? g.home_id : g.away_id) === id).length;
    return `<h2>${l[0].type === 'championship' ? 'Championship' : 'Playoff series'}</h2><div class="panel">${ids.map(id => `<p>${team(id)} <b>${wins(id)}</b></p>`).join('')}</div>${gameCards(l)}`;
  }).join('') || '<p>No playoff games scheduled yet.</p>');
};

const matchRow = () => `<div class="match"><label>Away<select class="away">${teamOpts()}</select></label><label>Home<select class="home">${teamOpts()}</select></label><label>Date and time<input class="at" type="datetime-local"></label></div>`;
const seasonBox = () => `<label>Season<input id="sn" value="${e(season || '2027')}"></label>`;
const views = {
  '': () => `<h1>League office</h1><div class="grid">${[['schedule','Schedule games','Add a whole week at once'],['import','Enter a result','Import the game export'],['team','Create a team','With its roster'],['roster','Manage rosters','Sign, trade or release'],['news','Post news','Write an announcement'],['games','Edit games','Fix times, scores and status'],['stats','Edit stat lines','Correct any number'],['teams','Edit teams','Names, logos and colors'],['players','Edit players','Profiles and positions'],['conferences','Conferences','Add or rename'],['log','Activity log','Recent changes']].map(([h, t, d]) => `<a class="card tile" href="#admin/${h}"><strong>${t}</strong>${d}</a>`).join('')}</div><p><button data-act="logout">Exit Admin Mode</button></p>`,
  schedule: () => `<h1>Schedule games</h1><div class="panel">${seasonBox()}<label>Game type<select id="gt"><option>conference</option><option>nonconference</option><option>playoff</option><option>championship</option></select></label><div id="rows">${matchRow()}</div><button data-ui="row">Add another matchup</button> <button data-ui="games">Save schedule</button></div>`,
  team: () => `<h1>Create a team</h1><div class="panel"><div class="card" id="prev"><h2>Team name</h2></div><label>Team name<input id="tn"></label><label>Abbreviation<input id="ta" maxlength="5"></label><label>College<input id="tc"></label><label>Coach<input id="th"></label><label>Logo image link<input id="tl"></label><label>Conference<select id="tf">${options('conferences')}</select></label><label>Primary color<input id="p1" type="color" value="#0b1f44"></label><label>Secondary color<input id="p2" type="color" value="#ff6a13"></label><label>Roster, one Roblox username per line<textarea id="names"></textarea></label><button data-ui="team">Create team</button></div>`,
  roster: id => `<h1>Manage rosters</h1><label>Team<select id="rt">${teamOpts(id)}</select></label>${id ? `<div class="panel"><label>Sign players, one Roblox username per line<textarea id="names"></textarea></label><button data-ui="sign">Sign players</button></div><h2>Roster</h2>${table(['Player','Trade to','Release'], D.players.filter(p => p.team_id == id).map(p => [player(p), `<select data-move="${p.id}">${teamOpts(id)}</select>`, `<button data-ui="release" data-id="${p.id}">Release</button>`]))}` : ''}`
};
const baseAdmin = pages.admin;
pages.admin = (a, id) => D.admin && views[a] ? (a ? '<p><a href="#admin">Back to league office</a></p>' : '') + views[a](id) : `<div class="adm">${baseAdmin(a, id)}</div>`;

async function sign(teamId) {
  const skipped = [];
  for (const username of new Set($('#names').value.split('\n').map(x => x.trim()).filter(Boolean))) {
    const p = D.players.find(x => x.username.toLowerCase() === username.toLowerCase());
    if (p?.team_id && p.team_id != teamId) skipped.push(p.username);
    else await api('admin/players' + (p ? '/' + p.id : ''), p ? 'PUT' : 'POST', p ? { team_id: teamId } : { username, team_id: teamId });
  }
  return skipped.length ? `Already on another team, trade instead: ${skipped.join(', ')}` : 'Roster saved';
}
document.addEventListener('click', async ev => {
  const b = ev.target.closest('[data-ui]');
  if (!b) return;
  const act = b.dataset.ui;
  if (act === 'row') return $('#rows').insertAdjacentHTML('beforeend', matchRow());
  b.disabled = true;
  try {
    let msg = 'Saved';
    if (act === 'games') {
      const rows = [...document.querySelectorAll('.match')].map(el => ({ el, away_id: el.querySelector('.away').value, home_id: el.querySelector('.home').value, at: el.querySelector('.at').value }));
      if (!$('#sn').value || rows.some(r => !r.away_id || !r.home_id || !r.at || r.away_id === r.home_id)) return toast('Give each matchup two different teams and a time');
      for (const { el, at, ...g } of rows) { await api('admin/games', 'POST', { ...g, season: $('#sn').value, type: $('#gt').value, starts_at: new Date(at).toISOString() }); el.remove(); }
      msg = 'Schedule saved'; await load(); location.hash = 'schedule';
    }
    if (act === 'team') {
      const o = { name: $('#tn').value.trim(), abbr: $('#ta').value.trim(), college: $('#tc').value.trim(), coach: $('#th').value, logo_url: $('#tl').value, conference_id: $('#tf').value, primary_color: $('#p1').value, secondary_color: $('#p2').value };
      if (!o.name || !o.abbr || !o.college) return toast('Add a team name, abbreviation and college');
      await api('admin/teams', 'POST', o);
      const names = $('#names').value;
      await load();
      const t = D.teams.find(x => x.name === o.name);
      location.hash = 'admin/roster/' + t.id; render(); $('#names').value = names;
      msg = await sign(t.id); await load();
    }
    if (act === 'sign') { msg = await sign($('#rt').value); await load(); }
    if (act === 'release') { if (!confirm('Release this player?')) return; await api('admin/players/' + b.dataset.id, 'PUT', { team_id: '' }); await load(); }
    toast(msg);
  } finally { b.disabled = false; }
});
document.addEventListener('change', async ev => {
  const x = ev.target;
  if (x.id === 'rt') location.hash = 'admin/roster/' + x.value;
  if (x.dataset.move && x.value && x.value !== $('#rt').value) { await api('admin/players/' + x.dataset.move, 'PUT', { team_id: x.value }); await load(); toast('Player traded'); }
});
document.addEventListener('input', () => { const p = $('#prev'); if (p) { p.style.setProperty('--c', $('#p1').value); p.style.background = $('#p2').value + '22'; p.firstChild.textContent = $('#tn').value || 'Team name'; } });
removeEventListener('hashchange', render);
render = function () {
  const [page = 'home', a, b] = location.hash.slice(1).split('/');
  $('#nav').innerHTML = ['home','schedule','standings','teams','players','stats','playoffs','news','admin'].map(p => `<a class="${p === (page || 'home') ? 'on' : ''}" href="#${p}">${p === 'admin' ? 'Admin Mode' : p[0].toUpperCase() + p.slice(1)}</a>`).join('');
  $('#main').innerHTML = (pages[page] || pages.home)(a || '', b);
};
addEventListener('hashchange', render);
if (D) render();
