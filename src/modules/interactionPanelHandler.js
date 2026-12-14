import { EmbedBuilder, MessageFlags } from 'discord.js';
import { supabase } from '../config/supabase.js';
import { getGuildConfig, getPanelConfig, applyBotFooter } from '../utils/configManager.js';
import { RANK_APPS_CONFIG } from './rankAppHandler.js';

export async function handleInteractionPanel(interaction) {
  const { customId, guild, user } = interaction;

  if (interaction.isButton() && customId === 'int_top') {
    const { data: top } = await supabase
      .from('users')
      .select('discord_id, points, voice_seconds')
      .eq('guild_id', guild.id)
      .order('points', { ascending: false })
      .limit(10);

    const medals = ['🥇', '🥈', '🥉'];
    const lines = (top || []).map((u, i) =>
      `${medals[i] || `**${i + 1}.**`} <@${u.discord_id}> — **${u.points || 0} б.** | 🎙 ${Math.floor((u.voice_seconds || 0) / 3600)} ч.`
    );

    const embed = new EmbedBuilder()
      .setTitle('🏆 Топ-10 семьи по баллам')
      .setDescription(lines.length ? lines.join('\n') : 'Пока нет данных — активность ещё не начислялась.')
      .setColor('#FEE75C')
      .setTimestamp();
    applyBotFooter(embed, guild.client);
    return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  }

  if (interaction.isButton() && customId === 'int_req') {
    const config = await getGuildConfig(guild.id);
    const lines = RANK_APPS_CONFIG.map((r) => {
      const req = config?.requirements?.[r.key] || {};
      const parts = [];
      if (req.min_points) parts.push(`баллы ≥ ${req.min_points}`);
      if (req.min_voice_hours) parts.push(`войс ≥ ${req.min_voice_hours} ч.`);
      if (req.no_warns) parts.push('без выговоров');
      if (req.min_days) parts.push(`в семье ≥ ${req.min_days} дн.`);
      return `${r.label}: ${parts.length ? parts.join(' • ') : 'без требований'}`;
    });

    const embed = new EmbedBuilder()
      .setTitle('📋 Требования для вступления и повышения')
      .setDescription(
        '**Требования по рангам** (настраиваются руководством в админ-панели):\n\n' +
        lines.join('\n').slice(0, 3900) +
        '\n\n**Не выполнены требования?** Отчёт на повышение всё равно можно подать — его проверит стафф, но автоматическая проверка предупредит о нехватке.'
      )
      .setColor('#5865F2')
      .setTimestamp();
    applyBotFooter(embed, guild.client);
    return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  }

  if (interaction.isButton() && customId === 'int_warn_info') {
    const panel = await getPanelConfig(guild.id, 'warn_info_panel', {});
    const embed = new EmbedBuilder()
      .setTitle(panel.title || '⚠️ Система выговоров')
      .setDescription(panel.description || 'Информация о системе выговоров ещё не настроена в админ-панели.')
      .setColor('#F1C40F')
      .setTimestamp();
    if (Array.isArray(panel.extra_data?.fields) && panel.extra_data.fields.length) {
      embed.addFields(panel.extra_data.fields.slice(0, 25));
    }
    applyBotFooter(embed, guild.client);
    return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  }

  return interaction.reply({
    content: '❌ Неизвестное действие. Обновите панель через админ-меню.',
    flags: MessageFlags.Ephemeral
  });
}
