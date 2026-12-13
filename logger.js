import { EmbedBuilder } from 'discord.js';
import { getGuildConfig, applyBotFooter } from './configManager.js';

export async function sendLog(guild, logKey, options = {}) {
  try {
    if (!guild) return;
    const config = await getGuildConfig(guild.id);
    const channelId = config?.channels?.[logKey];
    if (!channelId) return;

    const channel = await guild.channels.fetch(channelId).catch(() => null);
    if (!channel || !channel.isTextBased()) return;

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
