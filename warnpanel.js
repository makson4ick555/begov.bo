import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle
} from 'discord.js';
import { applyBotFooter } from '../utils/configManager.js';

export default {
  data: new SlashCommandBuilder()
    .setName('warnpanel')
    .setDescription('Опубликовать и закрепить панель выдачи и снятия выговоров в текущем канале')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(interaction) {
    const embed = new EmbedBuilder()
      .setTitle('⚖️ Панель управления выговорами (Discipline)')
      .setDescription(
        'Используйте кнопки ниже для выдачи или снятия дисциплинарных взысканий участникам семьи.\n\n' +
        '• ⚠️ **Выдать выговор** — выбор нарушителя и указание причины / пункта устава.\n' +
        '• 🛡️ **Снять выговор** — выбор участника и указание причины снятия выговора.\n' +
        '• 📋 **Список активных варнов** — просмотр всех участников с активными выговорами.'
      )
      .setColor('#ED4245');

    applyBotFooter(embed);

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('wn_adm_pick:give')
        .setLabel('Выдать выговор')
        .setEmoji('⚠️')
        .setStyle(ButtonStyle.Danger),
      new ButtonBuilder()
        .setCustomId('wn_adm_pick:remove')
        .setLabel('Снять выговор')
        .setEmoji('🛡️')
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId('wn_active_list')
        .setLabel('Список активных варнов')
        .setEmoji('📋')
        .setStyle(ButtonStyle.Secondary)
    );

    await interaction.deferReply({ ephemeral: true });
    await interaction.deleteReply().catch(() => null);

    const msg = await interaction.channel.send({
      embeds: [embed],
      components: [row]
    });
    await msg.pin().catch(() => null);
  }
};
