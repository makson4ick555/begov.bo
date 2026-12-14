import { EmbedBuilder, ChannelType } from 'discord.js';
import { getGuildConfig, updateGuildConfig, applyBotFooter } from './configManager.js';

const LOG_THREAD_NAMES = {
  staff_actions: '🛡️-действия-стаффа',
  events_log: '🪖-сборы',
  curator_log: '🧭-кураторы',
  afk_vac: '🏖-афк-и-отпуска',
  admin_panel: '🖥-админ-панель',
  rank_changes: '📈-ранги-и-повышения',
  rank_reports: '📈-ранги-и-повышения',
  join_leave: '👋-вход-и-выход',
  family_apps: '📩-заявки-в-семью',
  family_accept: '📩-заявки-в-семью',
  family_kick: '📩-заявки-в-семью',
  warn_give: '⚠️-выговоры',
  warn_work: '⚠️-выговоры',
  shop: '🛒-магазин-и-баллы',
  points: '🛒-магазин-и-баллы',
  payouts: '🛒-магазин-и-баллы',
  giveaway: '🛒-магазин-и-баллы',
  bot_errors: '🚨-ошибки-бота'
};

async function findThread(parent, threadId) {
  let t = await parent.threads.fetch(threadId).catch(() => null);
  if (t) return t;
  const archived = await parent.threads.fetchArchived().catch(() => null);
  return archived?.threads?.find((th) => th.id === threadId) || null;
}

async function resolveLogThread(guild, config, logKey, parent) {
  const name = LOG_THREAD_NAMES[logKey] || `📜-${logKey}`;
  const map = config?.log_thread_map || {};
  const savedId = map[logKey];

  if (savedId) {
    const t = await findThread(parent, savedId);
    if (t) {
      if (t.archived) await t.setArchived(false).catch(() => null);
      return t;
    }
  }

  const existing = [...parent.threads.cache.values()].find((th) => th.name === name);
  const thread = existing || (await parent.threads
    .create({ name, autoArchiveDuration: 1440, type: ChannelType.GuildPublicThread })
    .catch(() => null));

  if (!thread) return null;
  if (thread.archived) await thread.setArchived(false).catch(() => null);

  if (map[logKey] !== thread.id) {
    await updateGuildConfig(guild.id, 'log_thread_map', null, { ...map, [logKey]: thread.id }).catch(() => null);
  }
  return thread;
}

export async function ensureLogThreads(guild, parent) {
  const config = await getGuildConfig(guild.id);
  const map = { ...(config?.log_thread_map || {}) };
  const uniqueNames = [...new Set(Object.values(LOG_THREAD_NAMES))];

  const existing = [...parent.threads.cache.values()];
  try {
    const archived = await parent.threads.fetchArchived();
    if (archived?.threads) existing.push(...archived.threads.values());
  } catch { /* нет прав */ }

  for (const name of uniqueNames) {
    let thread = existing.find((t) => t.name === name) || null;
    if (!thread) {
      thread = await parent.threads
        .create({ name, autoArchiveDuration: 1440, type: ChannelType.GuildPublicThread })
        .catch(() => null);
    }
    if (!thread) continue;
    for (const [logKey, n] of Object.entries(LOG_THREAD_NAMES)) {
      if (n === name) map[logKey] = thread.id;
    }
  }

  await updateGuildConfig(guild.id, 'log_thread_map', null, map).catch(() => null);
  return map;
}

export async function sendLog(guild, logKey, options = {}) {
  try {
    if (!guild) return;
    const config = await getGuildConfig(guild.id);

    let channel = null;

    if (config?.log_threads === true && config?.channels?.logs) {
      const parent = await guild.channels.fetch(config.channels.logs).catch(() => null);
      if (parent && parent.isTextBased()) {
        channel = await resolveLogThread(guild, config, logKey, parent);
      }
    }

    if (!channel) {
      const channelId = config?.channels?.[logKey];
      if (!channelId) return;
      channel = await guild.channels.fetch(channelId).catch(() => null);
      if (!channel || !channel.isTextBased()) return;
    }

    const embed = new EmbedBuilder()
      .setTitle(options.title || 'Системный лог')
      .setColor(options.color || '#5865F2')
      .setTimestamp();

    if (options.description) embed.setDescription(options.description);
    if (options.fields && options.fields.length) embed.addFields(options.fields);
    if (options.user) {
      embed.setAuthor({
        name: `${options.user.tag} (${options.user.id})`,
        iconURL: options.user.displayAvatarURL()
      });
    }
    if (options.image) embed.setImage(options.image);

    applyBotFooter(embed, guild.client);

    await channel.send({ embeds: [embed] }).catch(() => null);
  } catch (err) {
    console.error(`[Logger Error - ${logKey}]:`, err);
  }
}

export async function logBotError(guild, context, error) {
  console.error(`[${context}]:`, error);
  if (!guild) return;
  await sendLog(guild, 'bot_errors', {
    title: `🚨 Ошибка модуля: ${context}`,
    color: '#ED4245',
    description: `\`\`\`js\n${String(error?.stack || error).slice(0, 3900)}\n\`\`\``
  }).catch(() => null);
}
