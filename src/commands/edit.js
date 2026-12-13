import { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } from 'discord.js';
import { hasPermission } from '../modules/rolesManager.js';
import { startMessageEditor } from '../modules/messageEditorHandler.js';

export default {
  data: new SlashCommandBuilder()
    .setName('edit')
    .setDescription('Универсальный редактор сообщения бота: текст, картинки, поля, кнопки, меню')
    .addStringOption((opt) =>
      opt
        .setName('ссылка')
        .setDescription('Ссылка на сообщение бота (ПКМ по сообщению → Копировать ссылку)')
        .setRequired(true)
    ),

  async execute(interaction) {
    const canUse =
      interaction.member.permissions.has(PermissionFlagsBits.Administrator) ||
      (await hasPermission(interaction.member, 'perm_admin_access'));

    if (!canUse) {
      return interaction.reply({
        content: '⛔ У вас нет прав использовать редактор `/edit`.',
        flags: MessageFlags.Ephemeral
      });
    }

    return startMessageEditor(interaction);
  }
};
