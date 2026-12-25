let me;
fetch('/api/me').then(r => r.json()).then(j => { me = j; if (D) render(); }).catch(() => {});
const root = document.documentElement;
const setTheme = t => { root.dataset.theme = t; try { localStorage.theme = t; } catch {} $('#theme').textContent = t === 'dark' ? '☀️' : '🌙'; };
$('.bar').insertAdjacentHTML('beforeend', '<button id="theme" aria-label="Toggle dark mode"></button>');
let saved; try { saved = localStorage.theme; } catch {}
setTheme(saved || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
$('#theme').onclick = () => setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark');

pages.teams = () => `<h1>Teams</h1><div class="grid">${rank().map(({ t, w, l }) => `<a class="tcard" href="#team/${t.id}" style="--a:${e(t.primary_color)};--b:${e(t.secondary_color)}">${logo(t)}<h2>${e(t.name)}</h2><div>${e(by('conferences', t.conference_id).name || t.college)}</div><b>${w}-${l}</b></a>`).join('') || '<p>No teams yet.</p>'}</div>`;
const baseHome = pages.home;
pages.home = () => baseHome().replace('</section>', `</section><div class="bubbles">${[[D.teams.length, 'Teams'], [D.players.length, 'Players'], [games().filter(done).length, 'Games played']].map(([n, l]) => `<div class="card"><strong data-n="${n}">0</strong>${l}</div>`).join('')}</div>`);
const basePlayer = pages.player;
pages.player = id => { const c = D.cards?.find(x => x.player_id == id); return `${c ? `<div class="panel bio" style="border:3px solid ${e(c.color)}">${c.photo ? `<img src="${e(c.photo)}" alt="" width="72">` : ''}<p>${e(c.bio)}</p></div>` : ''}${basePlayer(id)}<p><button data-fx="card" data-id="${+id}">Export profile card</button></p>`; };
pages.profile = () => {
  if (!me?.discord_id) return '<h1>Your profile</h1><div class="panel"><p>Sign in to claim your player, edit your profile and export your card.</p><a class="btn" href="/auth/discord">Sign in with Discord</a></div>';
  return `<h1>Hi, ${e(me.name)}</h1><div class="panel"><label>Your Roblox player<select id="mp"><option value="">Not linked</option>${D.players.map(p => `<option value="${p.id}" ${p.id == me.player_id ? 'selected' : ''}>${e(p.username)}</option>`).join('')}</select></label>${me.player_id ? `<p>${me.approved ? 'Verified ✓' : 'Waiting for an admin to approve this link.'}</p>` : ''}<label>Bio<textarea id="mb" maxlength="160">${e(me.bio)}</textarea></label><label>Card color<input id="mc" type="color" value="${e(me.color || '#0197e5')}"></label><button data-fx="save">Save profile</button> <button data-fx="out">Sign out</button></div>${me.approved && me.player_id ? pages.player(me.player_id) : ''}`;
};
views.profiles = () => `<h1>Player links</h1>${table(['Discord', 'Player', 'Status', ''], (D.profiles || []).filter(p => p.player_id).map(p => [e(p.name), e(by('players', p.player_id).username), p.approved ? 'Approved' : 'Pending', `<button data-fx="approve" data-id="${e(p.discord_id)}">Approve</button> <button data-fx="unlink" data-id="${e(p.discord_id)}">Remove</button>`]))}`;
const office = views[''];
views[''] = () => office().replace('<div class="grid">', '<div class="grid"><a class="card tile" href="#admin/profiles"><strong>Player links</strong>Approve Discord claims</a>');

const picture = src => new Promise(ok => { if (!src) return ok(); const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => ok(); i.src = src; });
async function exportCard(id) {
  const p = by('players', id), c = D.cards?.find(x => x.player_id == id) || {}, t = by('teams', p.team_id);
  const s = totals(seasonStats().filter(x => x.player_id === p.id)), per = n => (n / (s.gp || 1)).toFixed(1);
  const crestSrc = /src="([^"]+)"/.exec(logo(t))?.[1];
  const [league, crest, photo] = await Promise.all([picture('logo.png'), picture(crestSrc && crestSrc + '?card'), picture(c.photo)]);
  const cv = document.createElement('canvas'); cv.width = 720; cv.height = 1000;
  const x = cv.getContext('2d'), g = x.createLinearGradient(0, 0, 500, 1000);
  g.addColorStop(0, c.color || '#0197e5'); g.addColorStop(1, '#0a1322'); x.fillStyle = g; x.fillRect(0, 0, 720, 1000);
  if (league) x.drawImage(league, 30, 30, 110, 110);
  if (crest) x.drawImage(crest, 580, 30, 110, 110);
  if (photo) { x.save(); x.beginPath(); x.arc(360, 280, 130, 0, 7); x.clip(); x.drawImage(photo, 230, 150, 260, 260); x.restore(); }
  x.fillStyle = '#fff'; x.textAlign = 'center';
  const text = (v, px, y, at = 360, w = 660) => { x.font = `800 ${px}px "Barlow Condensed", sans-serif`; x.fillText(v, at, y, w); };
  const n = (stars(p.id).match(/★/g) || []).length;
  text(p.display_name || p.username, 86, 500); text(t.name || 'Free agent', 42, 560); text('★'.repeat(n) + '☆'.repeat(5 - n), 64, 645);
  [['PPG', per(pts(s))], ['RPG', per(s.oreb + s.dreb)], ['APG', per(s.ast)], ['SPG', per(s.stl)], ['BPG', per(s.blk)], ['FG%', pct(s.twm + s.tpm, s.twa + s.tpa)]].forEach(([l, v], i) => { const at = 140 + (i % 3) * 220, y = 750 + Math.floor(i / 3) * 135; text(v, 66, y, at, 200); text(l, 28, y + 38, at, 200); });
  text(season, 30, 975);
  $('#main').append(cv);
  cv.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `${p.username}-card.png`; a.click(); });
  toast('Card ready. You can also press and hold it to save.');
}
document.addEventListener('click', async ev => {
  const { fx, id } = ev.target.dataset;
  if (fx === 'card') await exportCard(+id);
  if (fx === 'save') { me = await api('me', 'PUT', { player_id: $('#mp').value, bio: $('#mb').value, color: $('#mc').value }); await load(); toast('Profile saved'); }
  if (fx === 'out') { await api('signout', 'POST'); me = {}; render(); }
  if (fx === 'approve' || fx === 'unlink') { await api('admin/profile', 'POST', { id, approve: fx === 'approve' }); await load(); toast('Saved'); }
});
document.addEventListener('pointermove', ev => {
  const c = ev.target.closest?.('.tcard'); if (!c) return;
  const r = c.getBoundingClientRect();
  c.style.setProperty('--ry', ((ev.clientX - r.left) / r.width - .5) * 14 + 'deg');
  c.style.setProperty('--rx', (.5 - (ev.clientY - r.top) / r.height) * 14 + 'deg');
});
function decorate() {
  const page = location.hash.slice(1).split('/')[0];
  $('#nav').insertAdjacentHTML('beforeend', `<a class="${page === 'profile' ? 'on' : ''}" href="#profile">Profile</a>`);
  document.querySelectorAll('main > *, main .grid > *, .teamgrid > *, .board > *').forEach((el, i) => { el.style.setProperty('--i', Math.min(i, 12)); el.classList.add('pop'); });
  document.querySelectorAll('[data-n]').forEach(el => {
    const start = performance.now();
    const step = now => { const k = Math.max(0, Math.min((now - start) / 900, 1)); el.textContent = Math.round(el.dataset.n * k); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });
}
const drawPage = render;
removeEventListener('hashchange', drawPage);
render = () => { drawPage(); decorate(); };
addEventListener('hashchange', render);
if (D) render();
