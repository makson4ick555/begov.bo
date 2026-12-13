import { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } from 'discord.js';
import { hasPermission } from '../modules/rolesManager.js';
import { startEmbedCreator, showEmbedListAction } from '../modules/embedBuilderHandler.js';

export default {
  data: new SlashCommandBuilder()
    .setName('embed')
    .setDescription('Универсальный конструктор эмбедов и панелей')
    .addSubcommand((sub) =>
      sub.setName('create').setDescription('Создать и опубликовать новый эмбед с предпросмотром')
    )
    .addSubcommand((sub) =>
      sub.setName('edit').setDescription('Отредактировать ранее опубликованный эмбед')
    )
    .addSubcommand((sub) =>
      sub.setName('delete').setDescription('Удалить ранее опубликованный эмбед')
    ),

  async execute(interaction) {
    const canUse =
      interaction.member.permissions.has(PermissionFlagsBits.Administrator) ||
      (await hasPermission(interaction.member, 'perm_admin_access'));

    if (!canUse) {
      return interaction.reply({
        content: '⛔ У вас нет прав использовать конструктор `/embed`.',
        flags: MessageFlags.Ephemeral
      });
    }

    const sub = interaction.options.getSubcommand();
    if (sub === 'create') {
      return startEmbedCreator(interaction);
    }
    if (sub === 'edit' || sub === 'delete') {
      return showEmbedListAction(interaction, sub);
    }
  }
};

