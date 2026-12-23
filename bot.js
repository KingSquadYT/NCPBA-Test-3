function table(teams, games) {
  const season = [...new Set(games.map(g => g.season))].sort().reverse()[0] || 'Season 1';
  const rows = teams.map(t => {
    const r = { name: t.name.replace(/`/g, "'"), w: 0, l: 0, diff: 0 };
    for (const g of games) {
      if (g.season !== season || g.status !== 'final' || !['conference','nonconference'].includes(g.type) || g.home_score == null || g.away_score == null || g.home_score === g.away_score || (g.home_id !== t.id && g.away_id !== t.id)) continue;
      const d = (g.home_score - g.away_score) * (g.home_id === t.id ? 1 : -1);
      d > 0 ? r.w++ : r.l++; r.diff += d;
    }
    r.pct = r.w / (r.w + r.l) || 0;
    return r;
  }).sort((a, b) => b.pct - a.pct || b.diff - a.diff);
  const lines = rows.map((r, i) => `${String(i + 1).padStart(2)}. ${r.name.slice(0, 18).padEnd(18)} ${String(r.w).padStart(2)}-${String(r.l).padEnd(2)} ${r.pct.toFixed(3)}`);
  while (lines.join('\n').length > 3900) lines.pop();
  return { season, text: lines.join('\n') || 'No teams yet.' };
}

function commands() {
  const { SlashCommandBuilder, PermissionFlagsBits, ChannelType, InteractionContextType } = require('discord.js');
  const base = (name, text) => new SlashCommandBuilder().setName(name).setDescription(text).setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild).setContexts(InteractionContextType.Guild);
  const withChannel = c => c.addChannelOption(o => o.setName('channel').setDescription('Where to post').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(true));
  return [withChannel(base('standings', 'Post standings that stay up to date')), withChannel(base('schedule-channel', 'Announce newly scheduled games')), base('stop-posts', 'Stop automatic league posts')];
}

async function start(pool) {
  const { Client, Events, GatewayIntentBits, PermissionFlagsBits: P, MessageFlags, EmbedBuilder } = require('discord.js');
  const client = new Client({ intents: [GatewayIntentBits.Guilds] });
  const q = (sql, v) => pool.query(sql, v).then(r => r.rows);
  const embed = () => new EmbedBuilder().setColor(0x0197e5);
  const standings = async () => {
    const { season, text } = table(await q('select id,name from teams'), await q('select season,status,type,home_id,away_id,home_score,away_score from games'));
    return embed().setTitle(`NCPBA standings · ${season}`).setDescription('```\n' + text + '\n```');
  };
  const setChannel = (guild, kind, channel, message) => q('insert into bot_channels values($1,$2,$3,$4) on conflict(guild_id,kind) do update set channel_id=$3, message_id=$4', [guild, kind, channel, message]);
  const last = new Map();

  async function refresh(c, card) {
    const key = c.message_id + JSON.stringify(card.data);
    if (last.get(c.guild_id) === key) return;
    const channel = await client.channels.fetch(c.channel_id);
    let msg = c.message_id && await channel.messages.edit(c.message_id, { embeds: [card] }).catch(e => { if (e.code !== 10008) throw e; });
    if (!msg) msg = await channel.send({ embeds: [card] });
    await setChannel(c.guild_id, 'standings', c.channel_id, msg.id);
    last.set(c.guild_id, msg.id + JSON.stringify(card.data));
  }
  async function announce(c) {
    const games = await q(`select g.id, g.starts_at, h.name home, a.name away, s.starts_at sent from games g join teams h on h.id=g.home_id join teams a on a.id=g.away_id left join bot_sent s on s.game_id=g.id and s.guild_id=$1 where g.status='scheduled' and g.starts_at>now() and s.starts_at is distinct from g.starts_at order by g.starts_at`, [c.guild_id]);
    if (!games.length) return;
    const channel = await client.channels.fetch(c.channel_id);
    for (const g of games) {
      const at = Math.floor(g.starts_at.getTime() / 1000);
      await channel.send({ embeds: [embed().setTitle(g.sent ? 'Game rescheduled' : 'New game scheduled').setDescription(`**${g.away}** at **${g.home}**\n<t:${at}:F> (<t:${at}:R>)`)] });
      await q('insert into bot_sent select $1,id,starts_at from games where id=$2 on conflict(guild_id,game_id) do update set starts_at=excluded.starts_at', [c.guild_id, g.id]);
    }
  }
  let busy = false;
  async function tick() {
    if (busy) return;
    busy = true;
    try {
      const configs = await q('select * from bot_channels');
      const card = configs.length && await standings();
      for (const c of configs) await (c.kind === 'standings' ? refresh(c, card) : announce(c)).catch(e => console.error('Discord', c.guild_id, e.message));
    } catch (e) { console.error('Discord', e.message); }
    finally { busy = false; }
  }

  client.on(Events.InteractionCreate, async i => {
    if (!i.isChatInputCommand()) return;
    try {
      await i.deferReply({ flags: MessageFlags.Ephemeral });
      if (i.commandName === 'stop-posts') { await q('delete from bot_channels where guild_id=$1', [i.guildId]); return await i.editReply('Automatic posts stopped.'); }
      const channel = await client.channels.fetch(i.options.getChannel('channel', true).id);
      if (!channel.permissionsFor(channel.guild.members.me)?.has([P.ViewChannel, P.SendMessages, P.EmbedLinks, P.ReadMessageHistory])) return await i.editReply(`I need View Channel, Send Messages, Embed Links and Read Message History in ${channel}.`);
      if (i.commandName === 'standings') {
        const msg = await channel.send({ embeds: [await standings()] });
        await setChannel(i.guildId, 'standings', channel.id, msg.id);
        await i.editReply(`Standings posted in ${channel}. I’ll keep that message updated.`);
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
  client.once(Events.ClientReady, async () => {
    try { await client.application.commands.set(commands()); console.log('Discord bot online'); }
    catch (e) { console.error('Discord commands', e.message); }
    tick(); setInterval(tick, 30000);
  });
  await client.login(process.env.DISCORD_TOKEN);
}
module.exports = { start, table, commands };
