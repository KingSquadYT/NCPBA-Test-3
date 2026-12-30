const key = s => String(s || '').toLowerCase().replace(/university( of)?/g, '').replace(/[^a-z0-9]/g, '');
// Server emoji (matched by team or college name), then the team name
function label(emojis, t) {
  const icon = [t.name, t.college].map(key).filter(Boolean).map(k => emojis.find(e => key(e.name) === k)).find(Boolean);
  return (icon ? `${icon} ` : '') + t.name.replace(/[*_`~|]/g, '\\$&');
}
const roleKey = r => key(r.name.split('|').pop()); // allows roles like “NCPBA | Michigan”
const points = s => 2 * s.twm + 3 * s.tpm + s.ftm;
const eff = s => points(s) + s.oreb + s.dreb + s.ast + s.stl + s.blk - (s.twa - s.twm) - (s.tpa - s.tpm) - (s.fta - s.ftm) - s.tov;
const statLine = s => `${points(s)} PTS · ${s.oreb + s.dreb} REB · ${s.ast} AST · ${s.stl} STL · ${s.blk} BLK\nFG ${s.twm + s.tpm}/${s.twa + s.tpa} · 3PT ${s.tpm}/${s.tpa} · FT ${s.ftm}/${s.fta} · TOV ${s.tov} · +/- ${s.pm}`;

function table(teams, games) {
  const season = [...new Set(games.filter(g => g.type !== 'test').map(g => g.season))].sort().reverse()[0] || 'Season 1';
  const rows = teams.map(t => {
    const r = { team: t, w: 0, l: 0, diff: 0 };
    for (const g of games) {
      if (g.season !== season || g.status !== 'final' || !['conference','nonconference'].includes(g.type) || g.home_score == null || g.away_score == null || g.home_score === g.away_score || (g.home_id !== t.id && g.away_id !== t.id)) continue;
      const d = (g.home_score - g.away_score) * (g.home_id === t.id ? 1 : -1);
      d > 0 ? r.w++ : r.l++; r.diff += d;
    }
    r.pct = r.w / (r.w + r.l) || 0;
    return r;
  }).sort((a, b) => b.pct - a.pct || b.diff - a.diff);
  return { season, rows };
}

function commands() {
  const { SlashCommandBuilder, PermissionFlagsBits, ChannelType, InteractionContextType } = require('discord.js');
  const base = (name, text) => new SlashCommandBuilder().setName(name).setDescription(text).setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild).setContexts(InteractionContextType.Guild);
  const withChannel = c => c.addChannelOption(o => o.setName('channel').setDescription('Where to post').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(true));
  const link = new SlashCommandBuilder().setName('link').setDescription('Link your Roblox account').setContexts(InteractionContextType.Guild).addStringOption(o => o.setName('username').setDescription('Your Roblox username').setRequired(true));
  const open = (name, text) => new SlashCommandBuilder().setName(name).setDescription(text).setContexts(InteractionContextType.Guild);
  const transfer = open('transfer', 'Ask to move to another team (2 per season)').addStringOption(o => o.setName('team').setDescription('Team you want to join').setAutocomplete(true).setRequired(true));
  return [link, open('decommit', 'Leave your team (once per season)'), transfer, withChannel(base('transactions-channel', 'Where decommits and transfers are posted')), withChannel(base('standings', 'Post standings that stay up to date')), withChannel(base('schedule-channel', 'Announce newly scheduled games')), withChannel(base('results-channel', 'Post final results')), withChannel(base('jersey-channel', 'Post the jersey codes and keep them updated')), withChannel(base('court-codes-channel', 'Post the court codes and keep them updated')), base('admin-link', 'Link a member’s Roblox account for them').addUserOption(o => o.setName('user').setDescription('Discord member').setRequired(true)).addStringOption(o => o.setName('username').setDescription('Their Roblox username').setRequired(true)), base('admin-unlink', 'Remove a member’s Roblox link').addUserOption(o => o.setName('user').setDescription('Discord member').setRequired(true)), base('set-week', 'Choose the current league week').addIntegerOption(o => o.setName('week').setDescription('Week number').setMinValue(1).setMaxValue(52).setRequired(true)), withChannel(base('unscheduled-channel', 'Show this week’s games that still need a time')), base('free-agent-role', 'Manage the Free Agent role automatically').addRoleOption(o => o.setName('role').setDescription('Your Free Agent role').setRequired(true)), base('stop-posts', 'Stop automatic posts and role updates')];
}

const state = { up: false, error: '', retryAt: 0 };
const nextTry = () => state.retryAt > Date.now() ? `. Next try in about ${Math.ceil((state.retryAt - Date.now()) / 60000)} min` : '';
const status = () => ({ online: state.up, text: state.up ? 'Connected to Discord' : !process.env.DISCORD_TOKEN ? 'Turned off: DISCORD_TOKEN is not set' : (state.error || 'Not connected yet') + nextTry() });

async function start(pool) {
  const { Client, Events, GatewayIntentBits, PermissionFlagsBits: P, MessageFlags, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
  const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers] });
  const q = (sql, v) => pool.query(sql, v).then(r => r.rows);
  const embed = () => new EmbedBuilder().setColor(0x0197e5);
  const siteUrl = (process.env.SITE_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/$/, ''), logoUrl = siteUrl ? `${siteUrl}/logo.png` : undefined;
  const icons = async guild => (await client.guilds.fetch(guild)).emojis.fetch();
  const namer = async guild => {
    const teams = new Map((await q('select id,name,college from teams')).map(t => [t.id, t])), emojis = await icons(guild);
    return id => label(emojis, teams.get(id));
  };
  const standings = async guild => {
    const { season, rows } = table(await q('select id,name,college from teams'), await q('select season,status,type,home_id,away_id,home_score,away_score from games'));
    const emojis = await icons(guild);
    const top = rows[0];
    const lines = rows.map((r, i) => `${['🥇', '🥈', '🥉'][i] || `\`${String(i + 1).padStart(2)}\``} ${label(emojis, r.team)}\n┗ **${r.w}-${r.l}** · ${r.pct.toFixed(3)} · GB ${(top.w - r.w + r.l - top.l) / 2 || '–'} · DIFF ${r.diff > 0 ? '+' : ''}${r.diff}${i === 7 && rows.length > 8 ? '\n▬▬▬ **Playoff line** ▬▬▬' : ''}`);
    while (lines.join('\n').length > 4000) lines.pop();
    const card = embed().setAuthor({ name: `NCPBA · ${season}`, iconURL: logoUrl }).setTitle('🏀 League Standings').setDescription(lines.join('\n') || 'No teams yet.').setFooter({ text: 'Updates automatically' });
    return logoUrl ? card.setThumbnail(logoUrl) : card;
  };
  const unscheduled = async guild => {
    const saved = await q("select channel_id from bot_channels where guild_id=$1 and kind='week'", [guild]);
    const week = +(saved[0]?.channel_id || 1), season = await currentSeason();
    const games = await q("select home_id, away_id, starts_at, status from games where week=$1 and season=$2 and type<>'test' and status<>'canceled' order by id", [week, season]);
    const name = await namer(guild);
    const { rows } = table(await q('select id,name,college from teams'), await q('select season,status,type,home_id,away_id,home_score,away_score from games'));
    const record = id => { const r = rows.find(x => x.team.id === id); return `\`${r.w}-${r.l}\``; };
    const waiting = games.filter(g => !g.starts_at && g.status !== 'final'), ready = games.length - waiting.length;
    const filled = games.length ? Math.round(ready / games.length * 10) : 0;
    const blocks = waiting.map(g => `> **${name(g.away_id)}**  ${record(g.away_id)}\n> **at ${name(g.home_id)}**  ${record(g.home_id)}`);
    while (blocks.join('\n\n').length > 3700) blocks.pop();
    const more = waiting.length - blocks.length;
    const body = !games.length ? '*No games are on the schedule for this week.*'
      : `${'▰'.repeat(filled)}${'▱'.repeat(10 - filled)}  **${ready}/${games.length}** games set\n\n${waiting.length ? `### ⏳ Waiting on a time\n${blocks.join('\n\n')}${more ? `\n\n*and ${more} more*` : ''}` : '### ✅ Every game is set for this week!'}`;
    const card = embed().setColor(games.length && !waiting.length ? 0x2fc476 : 0x0197e5).setAuthor({ name: `NCPBA · ${season}`, iconURL: logoUrl })
      .setTitle(`🗓️ Week ${week} Schedule`).setDescription(body).setFooter({ text: 'Updates automatically' });
    return logoUrl ? card.setThumbnail(logoUrl) : card;
  };
  const listCards = async (kind, guild) => { // kind is 'jerseys' or 'courts'
    const items = await q(`select name, code from ${kind} order by name`), emojis = [...(await icons(guild)).values()];
    const pages = [''];
    for (const item of items) {
      const k = key(item.name);
      const icon = emojis.filter(em => key(em.name).length > 2 && k.startsWith(key(em.name))).sort((x, y) => y.name.length - x.name.length)[0];
      const entry = `${icon ? `${icon} ` : ''}**${item.name.replace(/[*_`~|]/g, '\\$&')}**\n\`${item.code.replace(/`/g, "'")}\`\n\n`;
      if (pages.at(-1).length + entry.length > 3900) pages.push('');
      pages[pages.length - 1] += entry;
    }
    const title = kind === 'jerseys' ? 'Jersey codes' : 'Court codes';
    return pages.map((text, n) => embed().setTitle(n ? `${title} (continued)` : title).setDescription(text ? `On your phone, tap a code to copy it.\n\n${text}` : 'Nothing added yet.'));
  };
  const setChannel = (guild, kind, channel, message) => q('insert into bot_channels values($1,$2,$3,$4) on conflict(guild_id,kind) do update set channel_id=$3, message_id=$4', [guild, kind, channel, message]);
  const last = new Map();

  async function refresh(c, card) {
    const key = c.message_id + JSON.stringify(card.data);
    if (last.get(c.guild_id + c.kind) === key) return;
    const channel = await client.channels.fetch(c.channel_id);
    let msg = c.message_id && await channel.messages.edit(c.message_id, { embeds: [card] }).catch(e => { if (e.code !== 10008) throw e; });
    if (!msg) msg = await channel.send({ embeds: [card] });
    await setChannel(c.guild_id, c.kind, c.channel_id, msg.id);
    last.set(c.guild_id + c.kind, msg.id + JSON.stringify(card.data));
  }
  async function refreshList(c) {
    const cards = await listCards(c.kind, c.guild_id), body = JSON.stringify(cards.map(x => x.data));
    if (last.get(c.guild_id + c.kind) === c.message_id + body) return;
    const channel = await client.channels.fetch(c.channel_id), ids = c.message_id ? c.message_id.split(',') : [], kept = [];
    for (let n = 0; n < cards.length; n++) {
      let msg = ids[n] && await channel.messages.edit(ids[n], { embeds: [cards[n]] }).catch(e => { if (e.code !== 10008) throw e; });
      if (!msg) msg = await channel.send({ embeds: [cards[n]] });
      kept.push(msg.id);
    }
    for (const id of ids.slice(cards.length)) await channel.messages.delete(id).catch(() => {});
    await setChannel(c.guild_id, c.kind, c.channel_id, kept.join(','));
    last.set(c.guild_id + c.kind, kept.join(',') + body);
  }
  async function gameCard(guildId, gameId, claims = {}, moved = false) {
    const [g] = await q('select season,week,type,starts_at,home_id,away_id from games where id=$1', [gameId]);
    const teams = await q('select id,name,college from teams where id in ($1,$2)', [g.away_id, g.home_id]);
    const guild = await client.guilds.fetch(guildId), emojis = await guild.emojis.fetch(), roles = await guild.roles.fetch();
    const sides = [g.away_id, g.home_id].map(id => {
      const t = teams.find(x => x.id === id), names = [t.name, t.college].map(key).filter(Boolean);
      const role = roles.find(r => names.includes(roleKey(r))), icon = emojis.find(x => names.includes(key(x.name)));
      return { id, role: role?.id, text: `${icon ? `${icon} ` : ''}${role ? `<@&${role.id}>` : `**${t.name}**`}` };
    });
    const at = Math.floor(g.starts_at.getTime() / 1000), who = id => id ? `<@${id}>` : 'None';
    const card = embed().setAuthor({ name: `★ NCPBA ★ | ${g.season.replace(/season\s*/i, 'S')}`, iconURL: logoUrl })
      .setDescription(`## ⏰ <t:${at}:t>\n${sides[0].text} **vs**\n${sides[1].text} @\n<t:${at}:F> · <t:${at}:R>\n\n> 📷 **Streamer:** ${who(claims.streamer)}\n> 😮‍💨 **Referee:** ${who(claims.referee)}`);
    if (logoUrl) card.setThumbnail(logoUrl);
    const title = [g.type === 'test' && 'TEST GAME', moved && 'Rescheduled'].filter(Boolean).join(' · ');
    if (title) card.setTitle(title);
    const button = (kind, text, emoji) => new ButtonBuilder().setCustomId(`claim:${kind}:${gameId}`).setLabel(text).setEmoji(emoji).setStyle(ButtonStyle.Primary);
    const ids = sides.map(s => s.role).filter(Boolean);
    return { content: ids.map(id => `<@&${id}>`).join(' '), embeds: [card], components: [new ActionRowBuilder().addComponents(button('streamer', 'Streamer', '🎥'), button('referee', 'Referee', '😮‍💨'))], allowedMentions: { roles: ids } };
  }
  async function announce(c) {
    const games = await q(`select g.id, s.starts_at sent, s.message_id message, s.streamer, s.referee, s.resend, s.starts_at is distinct from g.starts_at changed from games g left join bot_sent s on s.game_id=g.id and s.guild_id=$1 where g.status='scheduled' and g.starts_at is not null and ((g.starts_at>now() and s.starts_at is distinct from g.starts_at) or s.resend) order by g.starts_at`, [c.guild_id]);
    if (!games.length) return;
    const channel = await client.channels.fetch(c.channel_id);
    for (const g of games) {
      if (g.message) await channel.messages.delete(g.message).catch(() => {});
      const keep = g.resend && !g.changed ? { streamer: g.streamer, referee: g.referee } : {};
      const msg = await channel.send(await gameCard(c.guild_id, g.id, keep, !!g.sent && g.changed));
      // A new time clears earlier claims
      await q('insert into bot_sent(guild_id,game_id,starts_at,message_id) select $1,id,starts_at,$3 from games where id=$2 on conflict(guild_id,game_id) do update set starts_at=excluded.starts_at, message_id=excluded.message_id, streamer=$4, referee=$5, resend=false', [c.guild_id, g.id, msg.id, keep.streamer || null, keep.referee || null]);
    }
  }
  async function claim(i) {
    const [, kind, gameId] = i.customId.split(':');
    if (kind !== 'streamer' && kind !== 'referee') return;
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    if (!i.member.roles.cache.some(r => r.name.trim().toLowerCase() === kind)) return i.editReply(`You need the ${kind === 'streamer' ? 'Streamer' : 'Referee'} role to claim this.`);
    if (!(await q("select 1 from games where id=$1 and status='scheduled'", [gameId])).length) return i.editReply('This game is no longer open for claims.');
    // Claims a free spot, or releases it if it is already yours
    const [row] = await q(`update bot_sent set ${kind}=case when ${kind} is null then $3 end where guild_id=$1 and game_id=$2 and message_id=$4 and (${kind} is null or ${kind}=$3) returning streamer, referee`, [i.guildId, gameId, i.user.id, i.message.id]);
    if (!row) return i.editReply('Someone else already has that spot, or this post is out of date.');
    const { embeds } = await gameCard(i.guildId, gameId, row, !!i.message.embeds[0]?.title?.includes('Rescheduled'));
    await i.message.edit({ embeds });
    return i.editReply(row[kind] ? `You claimed ${kind} for this game. Press the button again to drop it.` : 'Your claim was removed.');
  }
  async function resultCard(guildId, g, winner, best) {
    const teams = await q('select id,name,college,primary_color from teams');
    const [info] = await q('select season,week from games where id=$1', [g.id]);
    const emojis = await (await client.guilds.fetch(guildId)).emojis.fetch();
    const { rows } = table(teams, await q('select season,status,type,home_id,away_id,home_score,away_score from games'));
    const team = id => teams.find(t => t.id === id), show = id => label(emojis, team(id));
    const score = id => id === g.home_id ? g.home_score : g.away_score;
    const record = id => { const r = rows.find(x => x.team.id === id); return `${r.w}-${r.l}`; };
    const order = winner === g.home_id ? [g.home_id, g.away_id] : [g.away_id, g.home_id];
    const board = order.map(id => `${id === winner ? '## 🏆 ' : '### '}${show(id)}  \`${score(id)}\`\n└ Record **${record(id)}**`).join('\n');
    const summary = winner ? `\n\n> **${show(winner)}** wins ${g.forfeit ? 'by forfeit' : `by **${Math.abs(g.home_score - g.away_score)}**`}` : '';
    const names = winner ? [team(winner).name, team(winner).college].map(key).filter(Boolean) : [];
    const icon = emojis.find(x => names.includes(key(x.name)));
    const picture = icon?.imageURL?.() || icon?.url || logoUrl;
    const card = embed()
      .setColor(parseInt((team(winner)?.primary_color || '#0197e5').slice(1), 16))
      .setAuthor({ name: `NCPBA · ${info.season}${info.week ? ` · Week ${info.week}` : ''}`, iconURL: logoUrl })
      .setTitle(`${g.type === 'test' ? 'TEST · ' : ''}🏁 ${g.message_id ? 'FINAL (corrected)' : 'FINAL'}`)
      .setDescription(board + summary);
    if (picture) card.setThumbnail(picture);
    if (siteUrl) card.setURL(`${siteUrl}/#game/${g.id}`).setFooter({ text: 'Tap the title for the full box score' });
    if (best) {
      const cells = list => list.map(v => String(v).padStart(4)).join(' ');
      card.addFields({ name: '⭐ Player of the Game', value: `**${(best.display_name || best.username).replace(/[*_`~|]/g, '\\$&')}** · ${show(best.team_id)}\n\`\`\`\n${cells(['PTS', 'REB', 'AST', 'STL', 'BLK'])}\n${cells([points(best), best.oreb + best.dreb, best.ast, best.stl, best.blk])}\n\`\`\`FG **${best.twm + best.tpm}/${best.twa + best.tpa}** · 3PT **${best.tpm}/${best.tpa}** · FT **${best.ftm}/${best.fta}**\nTOV **${best.tov}** · +/- **${best.pm > 0 ? '+' : ''}${best.pm}**` });
    }
    return card;
  }
  async function results(c) {
    const games = await q(`select g.id, g.type, g.forfeit, g.home_id, g.away_id, g.home_score, g.away_score, r.message_id, r.body from games g left join bot_results r on r.game_id=g.id and r.guild_id=$1 where g.status='final' and g.home_score is not null and g.away_score is not null and (r.game_id is null or r.message_id is not null) order by g.starts_at`, [c.guild_id]);
    if (!games.length) return;
    const stats = await q('select s.*, p.username, p.display_name from stats s join players p on p.id=s.player_id where s.game_id=any($1)', [games.map(g => g.id)]);
    let name, channel;
    for (const g of games) {
      const winner = g.home_score === g.away_score ? null : g.home_score > g.away_score ? g.home_id : g.away_id;
      const best = g.forfeit ? undefined : stats.filter(s => s.game_id === g.id && (!winner || s.team_id === winner)).sort((x, y) => eff(y) - eff(x))[0];
      const body = JSON.stringify([g.away_id, g.away_score, g.home_id, g.home_score, best && [best.player_id, statLine(best)], ...(g.forfeit ? ['forfeit'] : [])]);
      if (body === g.body) continue;
      channel ||= await client.channels.fetch(c.channel_id);
      const card = await resultCard(c.guild_id, g, winner, best);
      let msg = g.message_id && await channel.messages.edit(g.message_id, { embeds: [card] }).catch(e => { if (e.code !== 10008) throw e; });
      if (!msg) msg = await channel.send({ embeds: [card] });
      await q('insert into bot_results values($1,$2,$3,$4) on conflict(guild_id,game_id) do update set message_id=$3, body=$4', [c.guild_id, g.id, msg.id, body]);
    }
  }
  let busy = false;
  async function tick() {
    if (busy) return;
    busy = true;
    try {
      const configs = await q("select * from bot_channels where kind not in ('freeagent','week','transactions')");
      const run = async c => c.kind === 'jerseys' || c.kind === 'courts' ? refreshList(c) : c.kind === 'standings' ? refresh(c, await standings(c.guild_id)) : c.kind === 'unscheduled' ? refresh(c, await unscheduled(c.guild_id)) : c.kind === 'schedule' ? announce(c) : results(c);
      for (const c of configs) await run(c).catch(e => console.error('Discord', c.guild_id, e.message));
    } catch (e) { console.error('Discord', e.message); }
    finally { busy = false; }
  }

  const teamRolesFor = async (guild, freeId) => {
    const names = new Set((await q('select name,college from teams')).flatMap(t => [t.name, t.college].map(key)).filter(Boolean));
    return [...(await guild.roles.fetch()).values()].filter(r => r.id !== freeId && names.has(roleKey(r)));
  };
  const loads = new Map(); // one shared member download per server
  const loadMembers = guild => loads.get(guild.id) || loads.set(guild.id, guild.members.fetch().catch(e => { loads.delete(guild.id); throw e; })).get(guild.id);
  let syncing = false;
  async function syncRoles() {
    if (syncing) return;
    syncing = true;
    try {
      for (const c of await q("select * from bot_channels where kind='freeagent'")) {
        try {
          const guild = await client.guilds.fetch(c.guild_id);
          await loadMembers(guild);
          const teamRoles = await teamRolesFor(guild, c.channel_id);
          if (!teamRoles.length) continue; // never mark everyone a free agent when no team roles match
          for (const m of guild.members.cache.values()) {
            if (m.user.bot || m.pending) continue;
            const onTeam = teamRoles.some(r => m.roles.cache.has(r.id));
            if (onTeam === m.roles.cache.has(c.channel_id)) await (onTeam ? m.roles.remove(c.channel_id) : m.roles.add(c.channel_id));
          }
        } catch (e) { console.error('Discord roles', c.guild_id, e.message); }
      }
    } catch (e) { console.error('Discord roles', e.message); }
    finally { syncing = false; }
  }

  let linking = false;
  async function syncLinks() {
    if (linking) return;
    linking = true;
    try {
      await q('update players set linked=false, role_team=null where linked and lower(username) not in (select lower(roblox) from links)');
      const links = await q('select * from links');
      if (!links.length) return;
      await q('insert into players(username) select roblox from links on conflict do nothing');
      const teams = await q('select id,name,college from teams');
      for (const l of links) {
        try {
          const guild = await client.guilds.fetch(l.guild_id || client.guilds.cache.first()?.id);
          await loadMembers(guild);
          const names = [...(guild.members.cache.get(l.discord_id)?.roles.cache.values() || [])].map(roleKey);
          const team = teams.find(t => [t.name, t.college].map(key).filter(Boolean).some(n => names.includes(n)));
          await q('update players set linked=true, role_team=$2 where lower(username)=lower($1)', [l.roblox, team?.id ?? null]);
        } catch (e) { console.error('Discord link', l.roblox, e.message); }
      }
      // Website profiles follow the Discord link
      await q('update profiles f set player_id=null, approved=false where exists(select 1 from links l join players p on lower(p.username)=lower(l.roblox) where p.id=f.player_id and l.discord_id<>f.discord_id)');
      await q('insert into profiles(discord_id,name,player_id,approved) select l.discord_id,l.name,p.id,true from links l join players p on lower(p.username)=lower(l.roblox) on conflict(discord_id) do update set player_id=excluded.player_id, approved=true');
    } catch (e) { console.error('Discord links', e.message); }
    finally { linking = false; }
  }
  let marking = false;
  async function syncMarks() {
    if (marking) return;
    marking = true;
    try {
      const linked = new Set((await q('select discord_id from links')).map(l => l.discord_id));
      for (const guild of client.guilds.cache.values()) {
        const roles = await guild.roles.fetch();
        const yes = roles.find(r => roleKey(r) === 'linked'), no = roles.find(r => roleKey(r) === 'unlinked');
        if (!yes && !no) continue;
        await loadMembers(guild);
        for (const m of guild.members.cache.values()) {
          if (m.user.bot || m.pending) continue;
          for (const [role, want] of [[yes, linked.has(m.id)], [no, !linked.has(m.id)]]) {
            if (role && m.roles.cache.has(role.id) !== want) await (want ? m.roles.add(role) : m.roles.remove(role));
          }
        }
      }
    } catch (e) { console.error('Discord link roles', e.message); }
    finally { marking = false; }
  }
  const yesNo = (step, name) => [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`link:${step}:${name}`).setLabel('Yes').setStyle(ButtonStyle.Success), new ButtonBuilder().setCustomId('link:0').setLabel('No').setStyle(ButtonStyle.Danger))];
  async function linkProblem(user, name) {
    const [mine] = await q('select roblox from links where discord_id=$1', [user]);
    if (mine) return `Your Discord is already linked to \`${mine.roblox}\`. Ask an admin to remove it first.`;
    if ((await q('select 1 from links where lower(roblox)=lower($1)', [name])).length) return 'That Roblox account is already linked to someone else. Ask an admin if that’s wrong.';
  }
  async function startLink(i) {
    let name = i.options.getString('username', true).trim();
    if (!/^\w{3,20}$/.test(name)) return i.editReply('That isn’t a valid Roblox username.');
    const problem = await linkProblem(i.user.id, name);
    if (problem) return i.editReply(problem);
    try {
      const found = await (await fetch('https://users.roblox.com/v1/usernames/users', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ usernames: [name] }) })).json();
      if (found.data && !found.data.length) return i.editReply(`Roblox has no user called \`${name}\`.`);
      name = found.data?.[0]?.name || name;
    } catch (e) { console.error('Roblox lookup', e.message); }
    return i.editReply({ content: `**Step 1 of 2:** Is \`${name}\` your Roblox username?`, components: yesNo(1, name) });
  }
  async function linkStep(i) {
    const [, step, name] = i.customId.split(':');
    if (step === '0') return i.update({ content: 'Cancelled. Nothing was linked.', components: [] });
    if (step === '1') return i.update({ content: `**Step 2 of 2:** Link \`${name}\` to your Discord? You can only link one account, and only an admin can change it.`, components: yesNo(2, name) });
    await i.deferUpdate();
    let message = await linkProblem(i.user.id, name);
    if (!message) {
      const [row] = await q('insert into links values($1,$2,$3,$4) on conflict do nothing returning roblox', [i.user.id, name, i.guildId, i.user.globalName || i.user.username]);
      message = row ? `Linked to \`${name}\`. Your team follows your Discord role.` : 'That account was just linked. Try again.';
      if (row) { syncLinks(); syncMarks(); }
    }
    return i.editReply({ content: message, components: [] });
  }

  // Decommits and transfers
  const currentSeason = async () => (await q("select max(season) m from games where type<>'test'"))[0].m || 'Season 1';
  const used = async (guild, user, kind, season) => (await q("select count(*)::int n from moves where guild_id=$1 and discord_id=$2 and kind=$3 and season=$4 and status='done' and not test", [guild, user, kind, season]))[0].n;
  const shortName = role => role.name.split('|').pop().trim();
  const button = (id, text, style) => new ButtonBuilder().setCustomId(id).setLabel(text).setStyle(style);
  async function moveCard(guild, m, headline, color) {
    const emojis = await guild.emojis.fetch();
    const show = name => { const icon = emojis.find(x => key(x.name) === key(name)); return `${icon ? `${icon} ` : ''}**${name}**`; };
    const card = embed().setColor(color).setAuthor({ name: `NCPBA Transactions · ${m.season}`, iconURL: logoUrl })
      .setTitle(`${m.test ? '🧪 TEST · ' : ''}${headline}`).setDescription(`### <@${m.discord_id}>`).setTimestamp();
    if (m.kind === 'decommit') card.addFields({ name: 'Left', value: show(m.from_name), inline: true }, { name: 'Now', value: '🆓 **Free Agent**', inline: true });
    else card.addFields({ name: `${m.from_ok ? '✅' : '⏳'} From`, value: show(m.from_name), inline: true }, { name: '\u200b', value: '➡️', inline: true }, { name: `${m.to_ok ? '✅' : '⏳'} To`, value: show(m.to_name), inline: true });
    return logoUrl ? card.setThumbnail(logoUrl) : card;
  }
  async function postMove(guild, card) {
    const [c] = await q("select channel_id from bot_channels where guild_id=$1 and kind='transactions'", [guild.id]);
    if (!c) return;
    try { await (await client.channels.fetch(c.channel_id)).send({ embeds: [card], allowedMentions: { parse: [] } }); }
    catch (e) { console.error('Discord transactions', e.message); }
  }
  // The team's coaches answer; with no coach, anyone on the team can
  async function representatives(guild, role, requester) {
    await loadMembers(guild);
    const squad = [...guild.members.cache.values()].filter(m => !m.user.bot && m.id !== requester && m.roles.cache.has(role.id));
    const teams = await q('select t.name, t.college, l.discord_id from teams t join links l on lower(l.roblox)=lower(t.coach)');
    const listed = teams.filter(t => [t.name, t.college].map(key).includes(roleKey(role))).map(t => t.discord_id);
    const coaches = squad.filter(m => listed.includes(m.id) || m.roles.cache.some(r => ['coach', 'headcoach'].includes(roleKey(r))));
    return (coaches.length ? coaches : squad).slice(0, 25);
  }
  async function startDecommit(i) {
    const guild = await client.guilds.fetch(i.guildId), season = await currentSeason();
    const mine = (await teamRolesFor(guild, null)).filter(r => i.member.roles.cache.has(r.id));
    if (!mine.length) return i.editReply('You aren’t on a team.');
    if (await used(guild.id, i.user.id, 'decommit', season)) return i.editReply(`You’ve already used your decommit for ${season}.`);
    return i.editReply({ content: `Leave **${mine.map(shortName).join(', ')}** and become a free agent? You can only do this once in ${season}.`, components: [new ActionRowBuilder().addComponents(button('move:dc', 'Yes, decommit', ButtonStyle.Danger), button('move:no', 'Cancel', ButtonStyle.Secondary))] });
  }
  async function decommit(i) {
    const guild = await client.guilds.fetch(i.guildId), season = await currentSeason();
    const member = await guild.members.fetch({ user: i.user.id, force: true });
    const mine = (await teamRolesFor(guild, null)).filter(r => member.roles.cache.has(r.id));
    const done = text => i.editReply({ content: text, components: [] });
    if (!mine.length) return done('You aren’t on a team.');
    if (mine.some(r => !r.editable)) return done('I can’t remove that role. Ask an admin to move my role above the team roles.');
    const [m] = await q("insert into moves(guild_id,discord_id,kind,season,from_role,from_name,status) values($1,$2,'decommit',$3,$4,$5,'done') on conflict do nothing returning *", [guild.id, i.user.id, season, mine[0].id, shortName(mine[0])]);
    if (!m) return done('You’ve already used your decommit this season.');
    try { await member.roles.remove(mine); }
    catch (e) { await q('delete from moves where id=$1', [m.id]); throw e; }
    await q("update moves set status='cancelled' where guild_id=$1 and discord_id=$2 and status='pending'", [guild.id, i.user.id]);
    await postMove(guild, await moveCard(guild, m, '🚪 Decommitment', 0xff5f66));
    syncLinks(); syncRoles();
    return done('You’ve decommitted.');
  }
  async function startTransfer(i) {
    const wanted = i.options.getString('team', true).trim(), test = wanted.toLowerCase() === 'test';
    const guild = await client.guilds.fetch(i.guildId), season = await currentSeason();
    let from, to;
    if (test) {
      if (!i.memberPermissions.has(P.ManageGuild)) return i.editReply('Only admins can run a test.');
    } else {
      const roles = await teamRolesFor(guild, null);
      from = roles.find(r => i.member.roles.cache.has(r.id));
      if (!from) return i.editReply('You need to be on a team to transfer.');
      const target = (await q('select name,college from teams')).find(t => [t.name, t.college].some(n => key(n) === key(wanted)));
      to = target && roles.find(r => [target.name, target.college].map(key).includes(roleKey(r)));
      if (!to || to.id === from.id) return i.editReply('Pick a different team from the list. It needs a matching Discord role.');
      if (!from.editable || !to.editable) return i.editReply('I can’t change those roles. Ask an admin to move my role above the team roles.');
      if (await used(guild.id, i.user.id, 'transfer', season) >= 2) return i.editReply(`You’ve used both transfers for ${season}.`);
      if ((await q("select 1 from moves where guild_id=$1 and discord_id=$2 and status='pending' and not test and created_at > now() - interval '48 hours'", [guild.id, i.user.id])).length) return i.editReply('You already have a transfer waiting for an answer.');
    }
    const [m] = await q("insert into moves(guild_id,discord_id,kind,season,from_role,to_role,from_name,to_name,test) values($1,$2,'transfer',$3,$4,$5,$6,$7,$8) returning *", [guild.id, i.user.id, season, from?.id || null, to?.id || null, from ? shortName(from) : 'Test Team A', to ? shortName(to) : 'Test Team B', test]);
    for (const side of ['from', 'to']) {
      const people = test ? [i.member] : await representatives(guild, side === 'from' ? from : to, i.user.id);
      const card = await moveCard(guild, m, `🔁 Approval needed: ${side === 'from' ? 'your player wants to leave' : 'a player wants to join'}`, 0xf5a623);
      const row = new ActionRowBuilder().addComponents(button(`move:ok:${m.id}:${side}`, 'Accept', ButtonStyle.Success), button(`move:deny:${m.id}:${side}`, 'Decline', ButtonStyle.Danger));
      const sent = await Promise.all(people.map(p => p.send({ embeds: [card], components: [row] }).then(() => true, () => false)));
      if (!sent.includes(true)) {
        await q("update moves set status='cancelled' where id=$1", [m.id]);
        return i.editReply(`I couldn’t DM anyone for ${side === 'from' ? m.from_name : m.to_name}. They need to allow DMs from this server.`);
      }
    }
    await postMove(guild, await moveCard(guild, m, '🔁 Transfer Request', 0xf5a623));
    return i.editReply('Request sent to both teams. It expires in 48 hours.');
  }
  async function moveStep(i) {
    const [, action, id, side] = i.customId.split(':');
    if (action === 'no') return i.update({ content: 'Cancelled.', components: [] });
    await i.deferUpdate();
    if (action === 'dc') return decommit(i);
    if (side !== 'from' && side !== 'to') return;
    const open = `id=$1 and status='pending' and not ${side}_ok and created_at > now() - interval '48 hours'`;
    let [m] = await q(`update moves set ${action === 'ok' ? `${side}_ok=true` : "status='declined'"} where ${open} returning *`, [id]);
    if (!m) return i.editReply({ content: 'This request has already been answered or has expired.', components: [] });
    await i.editReply({ content: action === 'ok' ? '✅ You accepted.' : '❌ You declined.', components: [] });
    const guild = await client.guilds.fetch(m.guild_id);
    const tell = async text => (await client.users.fetch(m.discord_id)).send(text).catch(() => {});
    if (action !== 'ok') { await postMove(guild, await moveCard(guild, m, '❌ Transfer Declined', 0xff5f66)); return tell(`Your transfer to ${m.to_name} was declined.`); }
    if (!m.from_ok || !m.to_ok) return;
    [m] = await q("update moves set status='done' where id=$1 and status='pending' returning *", [id]);
    if (!m) return;
    if (!m.test) {
      try {
        const member = await guild.members.fetch({ user: m.discord_id, force: true });
        if (!member.roles.cache.has(m.from_role)) throw Error('Player already left that team');
        if (await used(guild.id, m.discord_id, 'transfer', m.season) > 2) throw Error('No transfers left');
        await member.roles.add(m.to_role);
        await member.roles.remove(m.from_role);
      } catch (e) {
        await q("update moves set status='cancelled' where id=$1", [id]);
        console.error('Discord transfer', e.message);
        return tell(`Your transfer couldn’t be completed: ${e.message}. It doesn’t count against you.`);
      }
      syncLinks(); syncRoles();
    }
    await postMove(guild, await moveCard(guild, m, '✅ Transfer Complete', 0x2fc476));
    return tell(m.test ? 'Test transfer finished. No roles changed.' : `You’re now on ${m.to_name}.`);
  }

  client.on(Events.InteractionCreate, async i => {
    if (i.isAutocomplete()) {
      const typed = key(i.options.getFocused());
      const names = (await q('select name from teams order by name')).map(t => t.name).concat(i.memberPermissions?.has(P.ManageGuild) ? ['test'] : []);
      return i.respond(names.filter(n => key(n).includes(typed)).slice(0, 25).map(n => ({ name: n, value: n }))).catch(() => {});
    }
    if (i.isButton()) return (i.customId.startsWith('link:') ? linkStep(i) : i.customId.startsWith('move:') ? moveStep(i) : claim(i)).catch(e => console.error('Discord button', e.message));
    if (!i.isChatInputCommand()) return;
    try {
      await i.deferReply({ flags: MessageFlags.Ephemeral });
      if (i.commandName === 'stop-posts') { await q('delete from bot_channels where guild_id=$1', [i.guildId]); return await i.editReply('Automatic posts stopped.'); }
      if (i.commandName === 'link') return await startLink(i);
      if (i.commandName === 'decommit') return await startDecommit(i);
      if (i.commandName === 'transfer') return await startTransfer(i);
      if (i.commandName === 'admin-link') {
        const user = i.options.getUser('user', true), name = i.options.getString('username', true).trim();
        if (user.bot || !/^\w{3,20}$/.test(name)) return await i.editReply('Pick a member and a valid Roblox username.');
        await q('delete from links where discord_id=$1 or lower(roblox)=lower($2)', [user.id, name]);
        await q('insert into links values($1,$2,$3,$4)', [user.id, name, i.guildId, user.globalName || user.username]);
        syncLinks(); syncMarks();
        return await i.editReply(`Linked ${user} to \`${name}\`. This replaces any earlier link for either of them.`);
      }
      if (i.commandName === 'admin-unlink') {
        const user = i.options.getUser('user', true);
        const removed = await q('delete from links where discord_id=$1 returning roblox', [user.id]);
        await q('update profiles set player_id=null, approved=false where discord_id=$1', [user.id]);
        syncLinks(); syncMarks();
        return await i.editReply(removed.length ? `Unlinked ${user}.` : `${user} wasn’t linked.`);
      }
      if (i.commandName === 'set-week') {
        const week = i.options.getInteger('week', true);
        await setChannel(i.guildId, 'week', String(week), null);
        tick();
        return await i.editReply(`The current week is now Week ${week}.`);
      }
      if (i.commandName === 'free-agent-role') {
        const guild = await client.guilds.fetch(i.guildId), role = await guild.roles.fetch(i.options.getRole('role', true).id);
        if (role.id === guild.id || !role.editable || role.permissions.any([P.Administrator, P.ManageGuild, P.ManageRoles, P.ManageChannels, P.KickMembers, P.BanMembers], false)) return await i.editReply('Pick an ordinary role below mine, and give me Manage Roles.');
        await setChannel(i.guildId, 'freeagent', role.id, null);
        const found = await teamRolesFor(guild, role.id);
        syncRoles();
        return await i.editReply(`Free Agent updates are on. Team roles matched (${found.length}): ${found.map(r => r.name).join(', ').slice(0, 1500) || 'none, so nothing will change yet'}`);
      }
      const channel = await client.channels.fetch(i.options.getChannel('channel', true).id);
      if (!channel.permissionsFor(channel.guild.members.me)?.has([P.ViewChannel, P.SendMessages, P.EmbedLinks, P.ReadMessageHistory])) return await i.editReply(`I need View Channel, Send Messages, Embed Links and Read Message History in ${channel}.`);
      const list = { 'jersey-channel': 'jerseys', 'court-codes-channel': 'courts' }[i.commandName];
      if (list) {
        await setChannel(i.guildId, list, channel.id, null);
        await refreshList({ guild_id: i.guildId, kind: list, channel_id: channel.id });
        return await i.editReply(`Posted in ${channel}. Edit the codes in Admin Mode and I’ll update it.`);
      }
      if (i.commandName === 'transactions-channel') {
        await setChannel(i.guildId, 'transactions', channel.id, null);
        return await i.editReply(`Decommits and transfers will be posted in ${channel}.`);
      }
      if (i.commandName === 'standings') {
        const msg = await channel.send({ embeds: [await standings(i.guildId)] });
        await setChannel(i.guildId, 'standings', channel.id, msg.id);
        await i.editReply(`Standings posted in ${channel}. I’ll keep that message updated.`);
      } else if (i.commandName === 'unscheduled-channel') {
        const msg = await channel.send({ embeds: [await unscheduled(i.guildId)] });
        await setChannel(i.guildId, 'unscheduled', channel.id, msg.id);
        await i.editReply(`This week’s unscheduled games are in ${channel}. I’ll keep that message updated.`);
      } else if (i.commandName === 'results-channel') {
        await q('delete from bot_results where guild_id=$1', [i.guildId]);
        await q("insert into bot_results(guild_id,game_id) select $1,id from games where status='final'", [i.guildId]);
        await setChannel(i.guildId, 'results', channel.id, null);
        await i.editReply(`New final results will be posted in ${channel}.`);
      } else {
        await q('insert into bot_sent select $1,id,starts_at from games on conflict(guild_id,game_id) do update set starts_at=excluded.starts_at', [i.guildId]);
        await setChannel(i.guildId, 'schedule', channel.id, null);
        await i.editReply(`Newly scheduled games will be posted in ${channel}.`);
      }
    } catch (e) {
      console.error('Discord', e);
      await i.editReply('Something went wrong. Check the Render logs.').catch(() => {});
    }
  });
  client.on('error', e => console.error('Discord', e.message));
  for (const event of ['shardDisconnect', 'shardReconnecting']) client.on(event, () => { state.up = false; state.error = 'Lost the connection to Discord'; });
  for (const event of ['shardReady', 'shardResume']) client.on(event, () => { state.up = true; });
  client.once(Events.ClientReady, async () => {
    state.up = true;
    try { await client.application.commands.set(commands()); console.log('Discord bot online'); }
    catch (e) { console.error('Discord commands', e.message); }
    // The heartbeat is how the website sees a bot running on another host
    const beat = () => { if (state.up) q("insert into settings values('bot_seen',$1) on conflict(key) do update set value=$1", [String(Date.now())]).catch(() => {}); };
    const loop = () => { tick(); syncRoles(); syncLinks(); syncMarks(); };
    beat(); setInterval(beat, 5000);
    loop(); setInterval(loop, 30000);
  });
  const token = process.env.DISCORD_TOKEN.trim();
  // While Discord answers 429, wait without logging in: more requests can make the block last longer
  let check;
  for (;;) {
    const r = await fetch('https://discord.com/api/v10/users/@me', { headers: { authorization: `Bot ${token}` }, signal: AbortSignal.timeout(15000) }).catch(err => err);
    check = r.status || r.message;
    console.log('Discord: token check returned', check);
    if (check !== 429) break;
    const asked = Number(r.headers.get('retry-after'));
    const wait = Math.min(asked > 0 ? Math.max(asked + 5, 60) : 900, 86400); // seconds
    console.log('Discord says:', (await r.text().catch(() => '')).slice(0, 200).replace(/\s+/g, ' '));
    console.log(`Discord: ${asked > 0 ? `asked to wait ${Math.ceil(asked / 60)} min` : 'no wait time given'}. Trying again in ${Math.ceil(wait / 60)} min`);
    state.error = 'Discord is rate limiting this server (429)';
    state.retryAt = Date.now() + wait * 1000;
    await new Promise(done => setTimeout(done, wait * 1000));
  }
  state.retryAt = 0;
  state.error = check === 200 ? '' : check === 401 ? 'Discord rejected the token (401)' : `Token check failed: ${check}`;
  setTimeout(() => { if (!client.isReady()) console.error('Discord: still not connected after 60 seconds'); }, 60000).unref();
  await client.login(token).catch(e => { state.error ||= e.message; throw e; });
}
module.exports = { status, start, table, label, commands };
