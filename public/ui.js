const teamOpts = v => '<option value="">Choose team</option>' + D.teams.map(t => `<option value="${t.id}" ${t.id == v ? 'selected' : ''}>${e(t.name)}</option>`).join('');
const upcoming = () => games().filter(g => ['scheduled','live','postponed'].includes(g.status));
const byDay = list => { const days = {}; list.forEach(g => (days[g.week ? `Week ${g.week}` : !g.starts_at ? 'Date to be announced' : new Date(g.starts_at).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })] ||= []).push(g)); return Object.entries(days).map(([d, l]) => `<h3>${d}</h3>${gameCards(l)}`).join('') || '<p>No games yet.</p>'; };

pages.home = () => {
  const next = upcoming().find(g => g.status !== 'postponed' && g.starts_at);
  const top = [['Points', pts], ['Rebounds', s => s.oreb + s.dreb], ['Assists', s => s.ast]].map(([name, f]) => {
    const best = D.players.map(p => { const l = seasonStats().filter(s => s.player_id === p.id); return { p, avg: l.reduce((n, s) => n + f(s), 0) / l.length }; }).filter(x => x.avg >= 0).sort((a, b) => b.avg - a.avg)[0];
    return best ? `<a class="card tile" href="#player/${best.p.id}">${name} per game<strong>${best.avg.toFixed(1)}</strong>${e(best.p.display_name || best.p.username)}</a>` : '';
  }).join('');
  return `<section class="hero"><h1><img src="logo.png" alt="">NCPBA</h1><p>College basketball, played in Practical Basketball.</p>${next ? `<p>Next up: <b>${logo(by('teams', next.away_id))}${e(by('teams', next.away_id).name)} at ${logo(by('teams', next.home_id))}${e(by('teams', next.home_id).name)}</b><br>${when(next.starts_at)}</p>` : ''}<a class="btn" href="#schedule">View schedule</a></section>
  <h2>Latest results</h2>${gameCards(games().filter(done).slice(-4).reverse())}<h2>League leaders</h2><div class="grid">${top || '<p>Leaders appear after the first imported game.</p>'}</div><h2>Standings</h2>${standings()}<h2>News</h2>${newsCards(news().slice(0, 3))}`;
};
pages.schedule = () => `<h1>Schedule</h1>${byDay(upcoming().sort((a, b) => (a.week || 999) - (b.week || 999)))}<h1>Results</h1>${byDay(games().filter(g => done(g)).reverse())}`;
pages.playoffs = () => {
  const seeds = rank().slice(0, 8).map((r, i) => ({ id: r.t.id, n: i + 1 }));
  const po = games().filter(g => done(g) && ['playoff','championship'].includes(g.type));
  const match = ([a, b]) => {
    const g = a && b && po.find(g => [g.home_id, g.away_id].includes(a.id) && [g.home_id, g.away_id].includes(b.id));
    const score = s => g ? (g.home_id === s.id ? g.home_score : g.away_score) : '';
    const win = g && g.home_score !== g.away_score ? (score(a) > score(b) ? a : b) : null;
    const row = s => `<div class="${s && s === win ? 'won' : ''}"><span>${s ? `${s.n}. ${team(s.id)}` : 'To be decided'}</span><b>${s ? score(s) : ''}</b></div>`;
    return { html: `<div class="panel">${row(a)}${row(b)}</div>`, win };
  };
  let pairs = [[0,7],[3,4],[1,6],[2,5]].map(([i, j]) => [seeds[i], seeds[j]]), champ;
  const cols = ['Quarterfinals','Semifinals','Championship'].map(name => {
    const m = pairs.map(match);
    champ = m[0].win;
    pairs = [0, 2].slice(0, m.length / 2).map(i => [m[i].win, m[i + 1].win]);
    return `<section><h3>${name}</h3>${m.map(x => x.html).join('')}</section>`;
  }).join('');
  return `<h1>Playoff bracket</h1><p>${po.length ? 'Seeds come from the regular-season standings.' : 'If the season ended today.'}</p>${champ ? `<h2>Champion: ${team(champ.id)}</h2>` : ''}<div class="bracket">${cols}</div>`;
};
const latest = () => {
  const at = id => new Date(by('games', id).starts_at), t = {};
  D.stats.filter(real).sort((a, b) => at(a.game_id) - at(b.game_id)).forEach(s => t[s.player_id] = s.team_id);
  D.players.forEach(p => p.team_id = p.linked ? p.role_team : t[p.id] ?? null);
};
const matchRow = () => `<div class="match"><label>Away<select class="away">${teamOpts()}</select></label><label>Home<select class="home">${teamOpts()}</select></label><label>Date and time (optional)<input class="at" type="datetime-local"></label></div>`;
const seasonBox = () => `<label>Season<input id="sn" value="${e(season || 'Season 1')}"></label>`;
const views = {
  '': () => `<h1>League office</h1><div class="grid">${[['schedule','Schedule games','Add a whole week at once'],['times','Set game times','Fill in TBD games'],['score','Set final score','No export needed'],['test','Test game','Try the bot safely'],['remove','Remove results','Delete a game and its stats'],['import','Enter a result','Import the game export'],['team','Create a team','Logo added for major colleges'],['news','Post news','Write an announcement'],['games','Edit games','Fix times, scores and status'],['stats','Edit stat lines','Correct any number'],['teams','Edit teams','Names, logos and colors'],['players','Edit players','Profiles and positions'],['conferences','Conferences','Add or rename'],['log','Activity log','Recent changes'],['reset','League reset','Erase and start over']].map(([h, t, d]) => `<a class="card tile" href="#admin/${h}"><strong>${t}</strong>${d}</a>`).join('')}</div><p><button data-act="logout">Exit Admin Mode</button></p>`,
  schedule: () => `<h1>Schedule games</h1><div class="panel">${seasonBox()}<label>Game type<select id="gt"><option>conference</option><option>nonconference</option><option>playoff</option><option>championship</option></select></label><label>Week (optional)<input id="wk" type="number" min="1"></label><label>Paste the season, for example “Week 1” then one “Duke at Michigan” per line<textarea id="bulk"></textarea></label><div id="rows">${matchRow()}</div><button data-ui="row">Add another matchup</button> <button data-ui="games">Save schedule</button></div>`,
  team: () => `<h1>Create a team</h1><div class="panel"><div class="card" id="prev"><h2>Team name</h2></div><label>Team name<input id="tn"></label><label>Abbreviation<input id="ta" maxlength="5"></label><label>College<input id="tc" list="cl"></label><datalist id="cl">${Object.keys(COLLEGES).map(c => `<option value="${e(c)}">`).join('')}</datalist><label>Coach<input id="th"></label><label>Logo image link<input id="tl"></label><label>Conference<select id="tf">${options('conferences')}</select></label><label>Primary color<input id="p1" type="color" value="#0197e5"></label><label>Secondary color<input id="p2" type="color" value="#10233f"></label><button data-ui="team">Create team</button></div>`,
  reset: () => `<h1>League reset</h1><div class="panel"><p>This permanently erases every conference, team, player, game, stat, news post and log entry.</p><label>Admin code<input id="code" type="password"></label><button data-ui="reset">Reset the league</button></div>`
};
Object.assign(views, {
  times: () => `<h1>Set game times</h1>${table(['Game','Week','Date and time',''], games().filter(g => ['scheduled','postponed'].includes(g.status)).map(g => [e(label('games', g)), e(g.week), `<input type="datetime-local" data-time="${g.id}" value="${local(g.starts_at)}">`, `<button data-ui="time" data-id="${g.id}">Save</button>`]))}`,
  score: () => `<h1>Set final score</h1><div class="panel"><label>Game<select id="sg">${options('games')}</select></label><label>Away score<input id="as" type="number" min="0" inputmode="numeric"></label><label>Home score<input id="hs" type="number" min="0" inputmode="numeric"></label><label>Forfeit (no scores needed)<select id="ff"><option value="">No forfeit</option><option value="away">Away team takes the loss</option><option value="home">Home team takes the loss</option></select></label><button data-ui="score">Save result</button></div>`,
  test: () => `<h1>Test game</h1><p>Hidden from the public pages, stats and standings. The bot still posts it. Pick a time a few minutes from now.</p><div class="panel">${matchRow()}<button data-ui="test">Schedule test game</button></div>`,
  remove: () => `<h1>Remove results</h1>${table(['Game','Date','Score',''], D.games.filter(g => done(g) || g.type === 'test').map(g => [e(label('games', g)), when(g.starts_at), done(g) ? `${g.away_score} - ${g.home_score}` : '', `<button data-ui="remove" data-id="${g.id}">Remove</button>`]))}`
});
const baseAdmin = pages.admin;
pages.admin = (a, id) => D.admin && views[a] ? (a ? '<p><a href="#admin">Back to league office</a></p>' : '') + views[a](id) : `<div class="adm">${baseAdmin(a, id)}</div>`;

document.addEventListener('click', async ev => {
  const b = ev.target.closest('[data-ui]');
  if (!b) return;
  const act = b.dataset.ui;
  if (act === 'row') return $('#rows').insertAdjacentHTML('beforeend', matchRow());
  b.disabled = true;
  try {
    let msg = 'Saved';
    if (act === 'games') {
      const sn = $('#sn').value.trim(), type = $('#gt').value, list = [];
      const find = n => D.teams.find(t => [t.name, t.college].some(x => x.toLowerCase() === n.trim().toLowerCase()))?.id;
      let week = $('#wk').value;
      for (const line of $('#bulk').value.split('\n').map(x => x.trim()).filter(Boolean)) {
        const w = /^week\s+(\d+):?$/i.exec(line);
        if (w) { week = w[1]; continue; }
        const names = line.split(/\s+(?:at|@)\s+/i), away_id = find(names[0]), home_id = names[1] && find(names[1]);
        if (names.length !== 2 || !away_id || !home_id || away_id === home_id) return toast('Check this line: ' + line);
        list.push({ away_id, home_id, week });
      }
      for (const el of document.querySelectorAll('.match')) {
        const away_id = +el.querySelector('.away').value, home_id = +el.querySelector('.home').value, at = el.querySelector('.at').value;
        if (!away_id && !home_id && !at) continue;
        if (!away_id || !home_id || away_id === home_id) return toast('Each matchup needs two different teams');
        list.push({ away_id, home_id, week: $('#wk').value, at });
      }
      if (!sn || !list.length) return toast('Add a season and at least one matchup');
      const used = new Set();
      for (const { at, week, ...g } of list) {
        // A dated matchup fills in the matching TBD game instead of adding another
        const tbd = at && D.games.find(x => !x.starts_at && x.status === 'scheduled' && !used.has(x.id) && x.season === sn && x.type === type && x.away_id === g.away_id && x.home_id === g.home_id && (!week || x.week == week));
        if (tbd) used.add(tbd.id);
        await api('admin/games' + (tbd ? '/' + tbd.id : ''), tbd ? 'PUT' : 'POST', { ...g, season: sn, type, ...(week && { week }), ...(at && { starts_at: new Date(at).toISOString() }) });
      }
      msg = 'Schedule saved'; await load(); location.hash = 'schedule';
    }
    if (act === 'time') {
      const at = document.querySelector(`[data-time="${b.dataset.id}"]`).value;
      if (!at) return toast('Choose a date and time');
      await api('admin/games/' + b.dataset.id, 'PUT', { starts_at: new Date(at).toISOString(), status: 'scheduled' });
      await load(); msg = 'Game time saved';
    }
    if (act === 'team') {
      const o = { name: $('#tn').value.trim(), abbr: $('#ta').value.trim(), college: $('#tc').value.trim(), coach: $('#th').value, logo_url: $('#tl').value, conference_id: $('#tf').value, primary_color: $('#p1').value, secondary_color: $('#p2').value };
      if (!o.name || !o.abbr || !o.college) return toast('Add a team name, abbreviation and college');
      await api('admin/teams', 'POST', o);
      msg = 'Team created'; await load(); location.hash = 'teams';
    }
    if (act === 'reset') {
      if (!$('#code').value) return toast('Enter the admin code');
      if (!confirm('Erase the whole league? This cannot be undone.')) return;
      await api('admin/reset', 'POST', { code: $('#code').value });
      season = ''; await load(); location.hash = 'admin'; msg = 'League reset';
    }
    if (act === 'score') {
      const id = $('#sg').value, ff = $('#ff').value;
      let away = $('#as').value, home = $('#hs').value;
      if (!id) return toast('Choose a game');
      if (ff) {
        if (!confirm(`Give the ${ff} team a forfeit loss? Any imported stats for this game stay counted.`)) return;
        [away, home] = ff === 'away' ? ['0', '2'] : ['2', '0'];
      } else if (!/^\d+$/.test(away) || !/^\d+$/.test(home) || +away === +home) return toast('Enter two different whole-number scores');
      await api('admin/games/' + id, 'PUT', { status: 'final', away_score: +away, home_score: +home, forfeit: !!ff });
      await load(); msg = ff ? 'Forfeit saved' : 'Final score saved';
    }
    if (act === 'test') {
      const m = $('.match'), away_id = m.querySelector('.away').value, home_id = m.querySelector('.home').value, at = m.querySelector('.at').value;
      if (!away_id || !home_id || away_id === home_id || !at) return toast('Choose two different teams and a time');
      await api('admin/games', 'POST', { away_id, home_id, type: 'test', season: season || 'Season 1', starts_at: new Date(at).toISOString() });
      await load(); msg = 'Test game scheduled';
    }
    if (act === 'remove') {
      if (!confirm('Delete this game, its score and its stats? This cannot be undone.')) return;
      await api('admin/games/' + b.dataset.id, 'DELETE');
      await load(); msg = 'Game removed';
    }
    toast(msg);
  } finally { b.disabled = false; }
});
document.addEventListener('input', () => { const p = $('#prev'); if (p) { p.style.setProperty('--c', $('#p1').value); p.style.background = $('#p2').value + '22'; p.firstChild.innerHTML = logo({ college: $('#tc').value, name: $('#tn').value, logo_url: $('#tl').value }) + e($('#tn').value || 'Team name'); } });
removeEventListener('hashchange', render);
render = function () {
  latest();
  const [page = 'home', a, b] = location.hash.slice(1).split('/');
  $('#nav').innerHTML = ['home','schedule','standings','teams','players','stats','playoffs','news','admin'].map(p => `<a class="${p === (page || 'home') ? 'on' : ''}" href="#${p}">${p === 'admin' ? 'Admin Mode' : p[0].toUpperCase() + p.slice(1)}</a>`).join('');
  $('#main').innerHTML = (pages[page] || pages.home)(a || '', b);
};
addEventListener('hashchange', render);
if (D) render();
