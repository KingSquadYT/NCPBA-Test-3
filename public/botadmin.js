let botState, botBusy, botMisses = 0;
const botDot = () => !botState ? '⚪' : botState.online ? '🟢' : '🔴';
function paintBot() {
  const light = $('#botlight'), el = $('#botbar'), line = `Bot Status: ${botDot()}`;
  if (light && light.textContent !== line) light.textContent = line;
  if (!el || !botState?.text) return;
  const set = kind => !botState.channels ? 'unknown' : botState.channels.includes(kind) ? 'set' : 'not set';
  const html = `${botState.online ? '🟢 <b>Bot is online</b>' : '🔴 <b>Bot is down</b>'}<br>${e(botState.text)}<br><small>Results channel: ${set('results')} · Game times channel: ${set('schedule')}</small>`;
  if (el.shown !== html) el.innerHTML = el.shown = html;
  el.style.borderColor = botState.online ? '#2fc476' : '#ff5f66';
}
// One check at a time, only while a status light is on screen
async function loadBot() {
  if (botBusy || document.hidden || !$('#botlight, #botbar')) return;
  botBusy = true;
  try {
    const r = await fetch($('#botbar') ? '/api/admin/bot' : '/api/bot', { cache: 'no-store', signal: AbortSignal.timeout(5000) });
    if (!r.ok) throw Error(r.status);
    botState = await r.json();
    botMisses = 0;
  } catch {
    if (++botMisses >= 3) botState = { online: false, text: 'Could not check the bot. Refresh the page.' };
  }
  botBusy = false;
  paintBot();
}
const botBar = '<div id="botbar" class="panel" role="status">Checking the bot…</div>';
const gameChoices = test => '<option value="">Choose a game</option>' + D.games.filter(test).sort((a, b) => b.id - a.id).map(g => `<option value="${g.id}">${e(label('games', g))}</option>`).join('');
views.resend = () => `<h1>Resend to Discord</h1>${botBar}<div class="panel"><label>Final result<select id="rsr">${gameChoices(done)}</select></label><button data-resend="result">Resend result</button><label>Game time<select id="rst">${gameChoices(g => g.status === 'scheduled' && g.starts_at)}</select></label><button data-resend="time">Resend game time</button></div>`;
const officeBeforeBot = views[''];
views[''] = () => officeBeforeBot().replace('<div class="grid">', `${botBar}<div class="grid"><a class="card tile" href="#admin/resend"><strong>Resend to Discord</strong>Results and game times</a>`);
document.addEventListener('click', async ev => {
  const kind = ev.target.dataset.resend;
  if (!kind) return;
  const game_id = $(kind === 'result' ? '#rsr' : '#rst').value;
  if (!game_id) return toast('Choose a game');
  const r = await api('admin/resend', 'POST', { game_id, kind });
  toast(r.online ? 'It will post within about 30 seconds' : 'Queued. It will post when the bot is back.');
});
const drawBeforeBot = render;
removeEventListener('hashchange', drawBeforeBot);
render = () => { drawBeforeBot(); paintBot(); loadBot(); };
addEventListener('hashchange', render);
const homeBeforeBot = pages.home;
pages.home = () => homeBeforeBot().replace('</section>', () => `<p id="botlight" role="status">Bot Status: ${botDot()}</p></section>`);
setInterval(loadBot, 1000);
document.addEventListener('visibilitychange', loadBot);
if (D) render();
