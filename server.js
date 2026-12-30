const express = require('express'), crypto = require('crypto'), { Pool } = require('pg');
const { F, pts, parseExport } = require('./stats');
const { DATABASE_URL, ADMIN_CODE, SESSION_SECRET, PGSSL, PORT = 3000 } = process.env;
if (!DATABASE_URL || !ADMIN_CODE || !SESSION_SECRET) throw Error('Set DATABASE_URL, ADMIN_CODE and SESSION_SECRET');
const pool = new Pool({ connectionString: DATABASE_URL, ssl: PGSSL ? { rejectUnauthorized: false } : undefined });
// Keep the site running if the database drops a connection or a background task fails
pool.on('error', e => console.error('Database connection lost:', e.message));
process.on('unhandledRejection', e => console.error('Unhandled error:', e?.message || e));
const counting = Object.values(F);
const hex = c => `${c} text not null default '#14213d' check (${c} ~ '^#[0-9a-fA-F]{6}$')`;
const SCHEMA = `
create table if not exists conferences(id serial primary key, name text unique not null, ${hex('color')});
create table if not exists teams(id serial primary key, name text unique not null, abbr text not null, college text not null, conference_id int references conferences on delete set null, division text, coach text, logo_url text, ${hex('primary_color')}, ${hex('secondary_color')});
create table if not exists players(id serial primary key, username text not null, display_name text, team_id int references teams on delete set null, position text, number int, rating int check(rating between 0 and 100), avatar_url text);
create unique index if not exists players_name on players(lower(username));
create table if not exists games(id serial primary key, season text not null, home_id int not null references teams, away_id int not null references teams check(home_id<>away_id), starts_at timestamptz not null, location text, type text not null default 'conference' check(type in ('conference','nonconference','playoff','championship')), status text not null default 'scheduled' check(status in ('scheduled','live','final','postponed','canceled')), home_score int check(home_score>=0), away_score int check(away_score>=0), recap text, import_hash text unique, raw_json jsonb);
create table if not exists stats(id serial primary key, game_id int not null references games on delete cascade, player_id int not null references players, team_id int not null references teams, ${counting.map(c => `${c} int not null default 0${c === 'pm' ? '' : ` check(${c}>=0)`}`).join(', ')}, unique(game_id,player_id));
create table if not exists news(id serial primary key, title text not null, category text, author text, image_url text, body text not null, published_at timestamptz not null default now());
create table if not exists log(id serial primary key, at timestamptz default now(), action text, detail jsonb);
create table if not exists bot_channels(guild_id text, kind text, channel_id text not null, message_id text, primary key(guild_id,kind));
create table if not exists bot_sent(guild_id text, game_id int references games on delete cascade, starts_at timestamptz, primary key(guild_id,game_id));
create table if not exists bot_results(guild_id text, game_id int references games on delete cascade, message_id text, body text, primary key(guild_id,game_id));
create table if not exists profiles(discord_id text primary key, name text, avatar text, player_id int references players on delete set null, approved boolean not null default false, bio text, color text);
create unique index if not exists profiles_player on profiles(player_id) where approved;
create table if not exists jerseys(id serial primary key, name text not null check(length(name)<=100), code text not null check(length(code)<=1000));
create table if not exists courts(id serial primary key, name text not null check(length(name)<=100), code text not null check(length(code)<=1000));
create table if not exists settings(key text primary key, value text not null);
alter table bot_sent add column if not exists message_id text;
alter table bot_sent add column if not exists streamer text;
alter table bot_sent add column if not exists referee text;
alter table players add column if not exists linked boolean not null default false;
alter table players add column if not exists role_team int references teams on delete set null;
create table if not exists links(discord_id text primary key, roblox text not null, guild_id text, name text);
create unique index if not exists links_roblox on links(lower(roblox));
insert into links(discord_id,roblox,name) select f.discord_id,p.username,f.name from profiles f join players p on p.id=f.player_id where f.approved on conflict do nothing;
create table if not exists moves(id serial primary key, guild_id text, discord_id text, kind text, season text, from_role text, to_role text, from_name text, to_name text, test boolean not null default false, status text not null default 'pending', from_ok boolean not null default false, to_ok boolean not null default false, created_at timestamptz not null default now());
create unique index if not exists moves_decommit on moves(guild_id,discord_id,season) where kind='decommit' and status='done';
alter table bot_sent add column if not exists resend boolean not null default false;
alter table games drop constraint if exists games_type_check;
alter table games add constraint games_type_check check(type in ('conference','nonconference','playoff','championship','test'));
alter table games alter column starts_at drop not null;
alter table games add column if not exists week int;
alter table games add column if not exists forfeit boolean not null default false;
update games set season='Season 1' where season='2027';`;
const COLS = {
  conferences: ['name','color'],
  teams: ['name','abbr','college','conference_id','division','coach','logo_url','primary_color','secondary_color'],
  players: ['linked','role_team','username','display_name','team_id','position','number','rating','avatar_url'],
  games: ['season','home_id','away_id','starts_at','week','forfeit','location','type','status','home_score','away_score','recap'],
  stats: ['game_id','player_id','team_id',...counting],
  jerseys: ['name','code'],
  courts: ['name','code'],
  news: ['title','category','author','image_url','body','published_at'],
};
const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }), express.static('public'));
const sign = v => crypto.createHmac('sha256', SESSION_SECRET + ADMIN_CODE).update(v).digest('hex');
const same = (a, b) => crypto.timingSafeEqual(crypto.createHash('sha256').update(a).digest(), crypto.createHash('sha256').update(b).digest());
const authed = req => { const [exp, mac] = (/(?:^|; )s=([^;]+)/.exec(req.headers.cookie || '')?.[1] || '').split('.'); return !!mac && +exp > Date.now() && same(mac, sign(exp)); };
const cookie = (req, v, age) => `s=${v}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${req.secure ? '; Secure' : ''}`;
const tries = new Map();
function checkCode(req) {
  const t = tries.get(req.ip);
  const n = t && t.until > Date.now() ? t : { count: 0, until: Date.now() + 900000 };
  if (n.count >= 8) fail('Too many attempts. Try again in 15 minutes.', 429);
  if (!same(String(req.body?.code || ''), ADMIN_CODE)) { n.count++; tries.set(req.ip, n); fail('Incorrect admin code', 401); }
}
app.post('/api/login', (req, res) => {
  checkCode(req);
  const exp = String(Date.now() + 8 * 3600000);
  res.set('Set-Cookie', cookie(req, `${exp}.${sign(exp)}`, 28800)).json({ ok: true });
});
app.post('/api/logout', (req, res) => res.set('Set-Cookie', cookie(req, '', 0)).json({ ok: true }));
// Discord sign-in for player profiles
const { DISCORD_CLIENT_ID: CID, DISCORD_CLIENT_SECRET: CSEC } = process.env;
const SITE = (process.env.SITE_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/$/, '');
const jar = (req, name) => new RegExp(`(?:^|; )${name}=([^;]+)`).exec(req.headers.cookie || '')?.[1] || '';
const lax = (req, name, v, age) => `${name}=${v}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${age}${req.secure ? '; Secure' : ''}`;
const userId = req => { const [id, exp, mac] = jar(req, 'u').split('.'); return mac && +exp > Date.now() && same(mac, sign(`u:${id}:${exp}`)) ? id : null; };
const profile = async id => (id && (await pool.query('select * from profiles where discord_id=$1', [id])).rows[0]) || {};
app.get('/auth/discord', (req, res) => {
  if (!CID || !CSEC || !SITE) return res.status(503).send('Discord sign-in is not set up yet.');
  const state = crypto.randomBytes(16).toString('hex');
  res.set('Set-Cookie', lax(req, 'st', state, 600)).redirect('https://discord.com/oauth2/authorize?' + new URLSearchParams({ client_id: CID, response_type: 'code', redirect_uri: SITE + '/auth/callback', scope: 'identify', state }));
});
app.get('/auth/callback', async (req, res) => {
  const { code, state } = req.query;
  if (!code || !state || state !== jar(req, 'st')) return res.redirect('/#profile');
  const token = await (await fetch('https://discord.com/api/oauth2/token', { method: 'POST', body: new URLSearchParams({ client_id: CID, client_secret: CSEC, grant_type: 'authorization_code', code, redirect_uri: SITE + '/auth/callback' }) })).json();
  const user = token.access_token && await (await fetch('https://discord.com/api/users/@me', { headers: { authorization: `Bearer ${token.access_token}` } })).json();
  if (!user?.id) return res.status(502).send('Discord sign-in failed. Go back and try again.');
  await pool.query('insert into profiles(discord_id,name,avatar) values($1,$2,$3) on conflict(discord_id) do update set name=$2, avatar=$3', [user.id, user.global_name || user.username, user.avatar]);
  const exp = Date.now() + 30 * 86400000;
  res.set('Set-Cookie', lax(req, 'u', `${user.id}.${exp}.${sign(`u:${user.id}:${exp}`)}`, 2592000)).redirect('/#profile');
});
app.get('/api/me', async (req, res) => res.json(await profile(userId(req))));
app.put('/api/me', async (req, res) => {
  const id = userId(req), { player_id, bio, color } = req.body || {};
  if (!id) fail('Sign in with Discord first', 401);
  if (!/^#[0-9a-f]{6}$/i.test(color)) fail('Pick a color');
  // Linking a different player needs a fresh admin approval
  await pool.query('update profiles set approved = approved and player_id is not distinct from $2::int, player_id=$2::int, bio=$3, color=$4 where discord_id=$1', [id, player_id || null, String(bio || '').slice(0, 160), color]);
  res.json(await profile(id));
});
app.post('/api/signout', (req, res) => res.set('Set-Cookie', lax(req, 'u', '', 0)).json({ ok: true }));
// Roblox headshots, only for names already in the league
const faces = new Map();
app.get('/api/avatar/:name', async (req, res) => {
  const name = req.params.name.toLowerCase();
  let url = faces.get(name);
  if (!url) {
    if (!(await pool.query('select 1 from players where lower(username)=$1 union all select 1 from teams where lower(coach)=$1', [name])).rowCount) return res.sendStatus(404);
    const found = await (await fetch('https://users.roblox.com/v1/usernames/users', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ usernames: [name] }) })).json();
    const id = found.data?.[0]?.id;
    url = id && (await (await fetch(`https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${id}&size=150x150&format=Png`)).json()).data?.[0]?.imageUrl;
    if (!url) return res.sendStatus(404);
    faces.set(name, url);
  }
  res.set('Cache-Control', 'public, max-age=3600').redirect(url);
});
app.get('/api/data', async (req, res) => {
  const out = { admin: authed(req) };
  for (const [t, c] of Object.entries(COLS)) out[t] = (await pool.query(`select id,${c}${t === 'games' ? ',import_hash is not null as imported' : ''} from ${t} order by id`)).rows;
  if (out.admin) out.log = (await pool.query('select * from log order by id desc limit 100')).rows;
  out.cards = (await pool.query("select player_id, bio, color, case when avatar is not null then 'https://cdn.discordapp.com/avatars/'||discord_id||'/'||avatar||'.png' end as photo from profiles where approved")).rows;
  if (out.admin) out.profiles = (await pool.query('select discord_id, name, player_id, approved from profiles')).rows;
  if (!out.admin) out.jerseys = out.courts = []; // codes are shared through Discord only
  out.settings = Object.fromEntries((await pool.query('select key,value from settings')).rows.map(r => [r.key, r.value]));
  res.json(out);
});
app.use('/api/admin', (req, res, next) => authed(req) ? next() : res.status(401).json({ error: 'Admin session required' }));
async function tx(fn) {
  const db = await pool.connect();
  try { await db.query('begin'); const r = await fn(db); await db.query('commit'); return r; }
  catch (e) { await db.query('rollback'); throw e; }
  finally { db.release(); }
}
const fail = (m, status = 400) => { throw Object.assign(Error(m), { status }); };
const logIt = (db, action, detail) => db.query('insert into log(action,detail) values($1,$2)', [action, JSON.stringify(detail)]);
const insert = async (db, t, o) => { const k = Object.keys(o); return (await db.query(`insert into ${t}(${k}) values(${k.map((_, i) => '$' + (i + 1))}) returning *`, Object.values(o))).rows[0]; };
const shift = (db, gameId, teamId, d) => d && db.query('update games set home_score=case when home_id=$2 then coalesce(home_score,0)+$3::int else home_score end, away_score=case when away_id=$2 then coalesce(away_score,0)+$3::int else away_score end where id=$1', [gameId, teamId, d]);

async function save(req, res) {
  const { table, id } = req.params;
  if (!Object.hasOwn(COLS, table)) fail('Unknown section', 404);
  const o = {};
  for (const c of COLS[table]) if (req.body && c in req.body) o[c] = req.body[c] === '' ? null : req.body[c];
  if (req.method !== 'DELETE' && !Object.keys(o).length) fail('Nothing to save');
  await tx(async db => {
    const old = id ? (await db.query(`select * from ${table} where id=$1 for update`, [id])).rows[0] : null;
    if (id && !old) fail('Record not found', 404);
    let now = null;
    if (req.method === 'DELETE') {
      const temp = table === 'games' && old.type === 'test' ? (await db.query('select player_id from stats where game_id=$1', [id])).rows.map(r => r.player_id) : [];
      await db.query(`delete from ${table} where id=$1`, [id]);
      // Profiles that only existed because of a test import go too
      if (temp.length) await db.query('delete from players p where id=any($1) and display_name is null and avatar_url is null and not exists(select 1 from stats where player_id=p.id)', [temp]);
    }
    else if (id) now = (await db.query(`update ${table} set ${Object.keys(o).map((k, i) => `${k}=$${i + 2}`)} where id=$1 returning *`, [id, ...Object.values(o)])).rows[0];
    else now = await insert(db, table, o);
    if (table === 'stats') {
      if (now && !(await db.query('select 1 from games where id=$1 and $2 in (home_id,away_id)', [now.game_id, now.team_id])).rowCount) fail('That team did not play in this game');
      if (old) await shift(db, old.game_id, old.team_id, -pts(old));
      if (now) await shift(db, now.game_id, now.team_id, pts(now));
    }
    if (table === 'games' && old && now && (old.home_id !== now.home_id || old.away_id !== now.away_id) && (await db.query('select 1 from stats where game_id=$1 limit 1', [id])).rowCount) fail('Delete this game’s stats before changing its teams');
    if (old) delete old.raw_json;
    if (now) delete now.raw_json;
    await logIt(db, `${req.method} ${table}`, { old, now });
  });
  res.json({ ok: true });
}
app.post('/api/admin/import', async (req, res) => {
  const { game_id, json, map = {}, commit, replace, export_home } = req.body || {};
  let parsed;
  try { parsed = parseExport(json); } catch (e) { fail(e.message); }
  const result = await tx(async db => {
    const game = (await db.query('select * from games where id=$1 for update', [game_id])).rows[0];
    if (!game) fail('Select a game');
    if (['canceled','postponed'].includes(game.status)) fail('Change the game status before importing');
    const dup = (await db.query('select id from games where import_hash=$1 and id<>$2', [parsed.hash, game.id])).rows[0];
    if (dup && game.type !== 'test') fail(`Duplicate: this export is already on game #${dup.id}. Review it on the Schedule page.`, 409);
    const existing = (await db.query('select * from stats where game_id=$1', [game.id])).rows;
    const players = (await db.query('select * from players')).rows;
    // The team that hosted in Roblox is “Home” in the export, which may be the scheduled away team
    const exportHome = Number(export_home) || game.home_id;
    if (exportHome !== game.home_id && exportHome !== game.away_id) fail('Pick one of this game’s teams as the export’s Home team');
    const exportAway = exportHome === game.home_id ? game.away_id : game.home_id;
    const used = new Set();
    const rows = parsed.rows.map(r => {
      const team_id = r.side === 'Home' ? exportHome : exportAway;
      const found = players.find(p => p.username.toLowerCase() === r.username.toLowerCase());
      // Exact username match, on any team
      const choice = String(map[r.username] ?? found?.id ?? 'new');
      const picked = players.find(p => String(p.id) === choice);
      const ok = choice === 'skip' || (choice === 'new' && !found) || !!picked;
      if (picked && used.has(picked.id)) fail(`${picked.username} is matched twice`);
      if (picked) used.add(picked.id);
      return { ...r, team_id, choice: ok ? choice : '', exists: !!found, note: '' };
    });
    const score = team => rows.filter(r => r.team_id === team).reduce((n, r) => n + r.pts, 0);
    const preview = { rows, warnings: parsed.warnings, home: score(game.home_id), away: score(game.away_id), hasStats: existing.length > 0 || game.status === 'final', game };
    delete game.raw_json;
    if (!commit) return preview;
    if (rows.some(r => !r.choice)) fail('Resolve every unmatched player first');
    if (preview.hasStats && !replace) fail('This game already has results. Tick “Replace existing results”.', 409);
    await db.query('delete from stats where game_id=$1', [game.id]);
    for (const r of rows) {
      if (r.choice === 'skip') continue;
      const player_id = r.choice === 'new' ? (await insert(db, 'players', { username: r.username })).id : +r.choice;
      await insert(db, 'stats', { game_id: game.id, player_id, team_id: r.team_id, ...Object.fromEntries(counting.map(c => [c, r[c]])) });
    }
    await db.query("update games set status='final',forfeit=false,home_score=$2,away_score=$3,import_hash=$4,raw_json=$5 where id=$1", [game.id, preview.home, preview.away, game.type === 'test' ? null : parsed.hash, JSON.stringify(parsed.data)]);
    await logIt(db, 'IMPORT game', { game_id: game.id, export_home: exportHome, home: preview.home, away: preview.away, replaced: existing, json: parsed.data });
    return { ...preview, saved: true };
  });
  res.json(result);
});
app.post('/api/admin/reset', async (req, res) => {
  checkCode(req);
  await tx(async db => { await db.query('truncate moves,profiles,bot_results,bot_sent,stats,games,players,teams,conferences,news,log restart identity'); await logIt(db, 'LEAGUE RESET', {}); });
  res.json({ ok: true });
});
const SETTINGS = { snow: ['on', 'off'] }; // add new site settings here
// The bot can run inside this app or on another host, which reports in through the database
async function botStatus() {
  const bot = require('./bot').status();
  if (bot.online) return bot;
  const seen = (await pool.query("select value from settings where key='bot_seen'")).rows[0];
  return seen && Date.now() - Number(seen.value) < 15000 ? { online: true, text: 'Connected to Discord from another host' } : bot;
}
// Public light: online or not, never the error. Shared for a second so many visitors cost one check
let light = { at: 0 };
app.get('/api/bot', async (req, res) => {
  if (Date.now() - light.at >= 1000) light = { at: Date.now(), online: botStatus().then(s => s.online) };
  res.set('Cache-Control', 'no-store').json({ online: await light.online });
});
app.get('/api/admin/bot', async (req, res) => res.json({ ...await botStatus(), channels: (await pool.query('select distinct kind from bot_channels')).rows.map(r => r.kind) }));
app.post('/api/admin/resend', async (req, res) => {
  const { game_id, kind } = req.body || {};
  if (kind !== 'result' && kind !== 'time') fail('Unknown message type');
  const game = (await pool.query('select status, starts_at from games where id=$1', [game_id])).rows[0];
  if (!game) fail('Choose a game');
  const [channel, command] = kind === 'result' ? ['results', '/results-channel'] : ['schedule', '/schedule-channel'];
  if (!(await pool.query('select 1 from bot_channels where kind=$1', [channel])).rowCount) fail(`Set a channel with ${command} first`);
  if (kind === 'result') {
    if (game.status !== 'final') fail('That game is not final');
    await pool.query('delete from bot_results where game_id=$1', [game_id]);
  } else {
    if (game.status !== 'scheduled' || !game.starts_at) fail('That game has no confirmed time');
    // Also covers a game that was never posted, even if its start time has passed
    await pool.query("insert into bot_sent(guild_id,game_id,resend) select guild_id,$1::int,true from bot_channels where kind='schedule' on conflict(guild_id,game_id) do update set resend=true", [game_id]);
  }
  await logIt(pool, 'RESEND', { game_id, kind });
  res.json({ ok: true, online: (await botStatus()).online });
});
app.post('/api/admin/settings', async (req, res) => {
  const { key, value } = req.body || {};
  if (!Object.hasOwn(SETTINGS, key) || !SETTINGS[key].includes(value)) fail('Unknown setting');
  await pool.query('insert into settings values($1,$2) on conflict(key) do update set value=$2', [key, value]);
  await logIt(pool, 'SETTING', { key, value });
  res.json({ ok: true });
});
app.post('/api/admin/profile', async (req, res) => {
  const { id, approve } = req.body || {};
  await pool.query(approve ? 'update profiles set approved=true where discord_id=$1' : 'update profiles set player_id=null, approved=false where discord_id=$1', [id]);
  await pool.query(approve ? 'insert into links(discord_id,roblox,name) select f.discord_id,p.username,f.name from profiles f join players p on p.id=f.player_id where f.discord_id=$1 on conflict do nothing' : 'delete from links where discord_id=$1', [id]);
  res.json({ ok: true });
});
app.post('/api/admin/:table', save);
app.route('/api/admin/:table/:id').put(save).delete(save);
app.use((err, req, res, next) => {
  const status = err.status || (err.code?.startsWith?.('23') || err.code?.startsWith?.('22') ? 400 : 500);
  if (status === 500) console.error(err);
  const msg = err.code === '23503' ? 'This record is linked to other records, or a linked record is missing.' : status === 500 ? 'Server error' : err.message;
  res.status(status).json({ error: msg });
});
pool.query(SCHEMA).then(() => app.listen(PORT, () => {
  console.log('NCPBA on ' + PORT);
  if (!process.env.DISCORD_TOKEN) return console.log('Discord: DISCORD_TOKEN is not set on this service, so the bot is off');
  console.log('Discord: token found, starting the bot');
  require('./bot').start(pool).catch(e => console.error('Discord bot failed to start:', e.message));
}));
