let standView = 'League', teamTab = 'Roster', teamSeen, weekTab, findText = '';
const tabBar = (names, active, kind) => `<div class="tabs">${names.map(n => `<button class="${n === active ? 'on' : ''}" data-${kind}="${e(n)}">${e(n)}</button>`).join('')}</div>`;
const eyebrow = () => `<p class="eyebrow">NCPBA · ${e(season)}</p>`;

pages.standings = () => {
  let body = board(rank(), true);
  if (standView === 'Divisions') {
    const groups = {};
    for (const r of rank()) (groups[[by('conferences', r.t.conference_id).name, r.t.division].filter(Boolean).join(' · ') || 'No division'] ||= []).push(r);
    body = Object.keys(groups).sort().map(name => `<h2>${e(name)}</h2>${board(groups[name])}`).join('') || '<p>No teams yet.</p>';
  }
  return `${eyebrow()}<h1>Standings</h1>${tabBar(['League', 'Divisions'], standView, 'stand')}${body}`;
};

pages.team = id => {
  if (teamSeen !== id) { teamSeen = id; teamTab = 'Roster'; }
  const ranked = rank(), n = ranked.findIndex(r => r.t.id == id);
  if (n < 0) return '<p>Team not found.</p>';
  const players = D.players.filter(p => p.team_id == id), mine = games().filter(g => g.home_id == id || g.away_id == id);
  const sections = {
    Roster: () => `<div class="board">${players.map(p => playerRow(p)).join('') || '<p>No players yet.</p>'}</div>`,
    Stats: () => leaders(players),
    'Game logs': () => gameCards(mine.filter(done).reverse()),
    Schedule: () => byDay(mine.filter(g => !done(g) && g.status !== 'canceled').sort((a, b) => (a.week || 999) - (b.week || 999)))
  };
  return teamCard(ranked[n], n + 1, 'Overall') + tabBar(Object.keys(sections), teamTab, 'team') + sections[teamTab]();
};

pages.schedule = () => {
  const list = games().filter(g => g.status !== 'canceled'), keyOf = g => g.week ? `Week ${g.week}` : 'Other';
  const keys = [...new Set(list.map(keyOf))].sort((a, b) => (parseInt(a.slice(5)) || 999) - (parseInt(b.slice(5)) || 999));
  if (!keys.includes(weekTab)) { const open = list.filter(g => !done(g)).map(keyOf); weekTab = keys.find(k => open.includes(k)) || keys.at(-1); }
  return `${eyebrow()}<h1>Schedule</h1>${keys.length ? tabBar(keys, weekTab, 'week') + gameCards(list.filter(g => keyOf(g) === weekTab)) : '<p>No games yet.</p>'}`;
};

const statsPage = pages.stats;
pages.stats = () => statsPage().replace('<div class="board">', () => `<input id="pfind" type="search" placeholder="Search players or teams" aria-label="Search players or teams" value="${e(findText)}"><div class="board">`);
const applyFind = () => document.querySelectorAll('#pfind ~ .board .brow').forEach(r => r.hidden = !r.textContent.toLowerCase().includes(findText.toLowerCase()));
document.addEventListener('input', ev => { if (ev.target.id === 'pfind') { findText = ev.target.value; applyFind(); } });
document.addEventListener('click', ev => {
  const { stand, team, week } = ev.target.dataset;
  if (stand) standView = stand; else if (team) teamTab = team; else if (week) weekTab = week; else return;
  render();
});
const drawTabs = render;
removeEventListener('hashchange', drawTabs);
render = () => {
  drawTabs(); applyFind();
  const row = document.querySelector('main .tabs'), on = row?.querySelector('.on');
  if (on) row.scrollLeft = on.offsetLeft - row.offsetLeft - (row.clientWidth - on.clientWidth) / 2;
};
addEventListener('hashchange', render);
if (D) render();
