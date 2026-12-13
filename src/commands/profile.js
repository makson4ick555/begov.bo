import { SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import { supabase } from '../config/supabase.js';

export default {
  data: new SlashCommandBuilder()
    .setName('profile')
    .setDescription('Посмотреть карточку участника семьи')
    .addUserOption((opt) =>
      opt.setName('игрок').setDescription('Чей профиль открыть (по умолчанию ваш)').setRequired(false)
    ),

  async execute(interaction) {
    const targetUser = interaction.options.getUser('игрок') || interaction.user;
    const targetMember = await interaction.guild.members.fetch(targetUser.id).catch(() => null);

    const { data: uRow } = await supabase
      .from('users')
      .select('*')
      .eq('guild_id', interaction.guild.id)
      .eq('discord_id', targetUser.id)
      .maybeSingle();

    const totalSec = Number(uRow?.voice_seconds || 0);
    const hours = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);

    const joinedTs = uRow?.joined_family_at
      ? `<t:${Math.floor(new Date(uRow.joined_family_at).getTime() / 1000)}:D>`
      : 'Не указано';

    const topRole = targetMember?.roles.highest && targetMember.roles.highest.id !== interaction.guild.id
      ? `${targetMember.roles.highest}`
      : 'Нет ролей';

    const portfolioText = uRow?.portfolio_channel_id ? `<#${uRow.portfolio_channel_id}>` : 'Не создан';
    const acceptedByText = uRow?.accepted_by ? `<@${uRow.accepted_by}>` : '—';

    const embed = new EmbedBuilder()
      .setTitle(`🪪 Карточка участника: ${uRow?.nickname || targetMember?.displayName || targetUser.username}`)
      .setThumbnail(targetUser.displayAvatarURL({ size: 256 }))
      .setColor(targetMember?.displayHexColor && targetMember.displayHexColor !== '#000000' ? targetMember.displayHexColor : '#5865F2')
      .addFields(
        { name: '👤 Discord', value: `${targetUser}`, inline: true },
        { name: '🎖 Высшая роль / Ранг', value: `${topRole} (\`${uRow?.rank_name || 'Гость'}\`)`, inline: true },
        { name: '⚔️ Направление', value: `**${uRow?.direction || 'Не указано'}**`, inline: true },
        { name: '⭐ Баланс баллов', value: `**${uRow?.points || 0}** б.`, inline: true },
        { name: '🎯 Посещено МП', value: `**${uRow?.mp_count || 0}**`, inline: true },
        { name: '⚠️ Выговоры', value: `**${uRow?.warns || 0}/3**`, inline: true },
        { name: '🎙 Время в войсе', value: `**${hours} ч. ${mins} мин.**`, inline: true },
        { name: '📁 Личный портфель', value: portfolioText, inline: true },
        { name: '📅 В семье с / Принял', value: `${joinedTs} (${acceptedByText})`, inline: true }
      )
      .setFooter({ text: `ID: ${targetUser.id} • Begov Family System` })
      .setTimestamp();

    await interaction.reply({ embeds: [embed] });
  }
};
