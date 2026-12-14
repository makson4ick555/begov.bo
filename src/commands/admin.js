import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle
} from 'discord.js';
import { getGuildConfig, applyBotFooter } from '../utils/configManager.js';

export default {
  data: new SlashCommandBuilder()
    .setName('admin')
    .setDescription('Опубликовать и закрепить главную панель управления семьёй')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(interaction) {
    const config = await getGuildConfig(interaction.guild.id);
    const captOpen = config?.roles?.status_capt_open !== 'closed';
    const rpOpen = config?.roles?.status_rp_open !== 'closed';

    const embed = new EmbedBuilder()
      .setTitle('⚔️ Главная панель управления семьёй')
      .setDescription(
        'Полное управление составом, ролями, каналами, набором, кураторами, складом и конструктором всех панелей.\n\n' +
        `• 📋 **Набор в семью:** Capt (${captOpen ? '🟢' : '🔴'}) | RP (${rpOpen ? '🟢' : '🔴'})\n` +
        '• 🎖 **Матрица повышений и форм** — роли при принятии, повышения, требования и проверяющие.\n' +
        '• 📑 **Кураторы, Склад и Новости** — нормы отделов, позиции склада, тикеты и новости.\n' +
        '• 🎨 **Конструктор и Мастер панелей** — тексты, фото, привязка к каналам и обновление.'
      )
      .setColor('#5865F2')
      .setThumbnail(interaction.guild.iconURL());

    applyBotFooter(embed, interaction.client);

    // Ряд 1: Набор, Управление игроком, Актив, Портфели, Стафф
    const row1 = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('adm_recruit_control').setLabel('Управление набором').setEmoji('📋').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId('adm_player_manage').setLabel('Управление игроком').setEmoji('👤').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('adm_activity').setLabel('Актив и дайджест').setEmoji('📊').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('adm_portfolios').setLabel('Портфели').setEmoji('📁').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('adm_staff_list').setLabel('Состав стаффа').setEmoji('👑').setStyle(ButtonStyle.Secondary)
    );

    // Ряд 2: Наказания, ЧС, Откаты, Модерация, Аудит
    const row2 = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('adm_blacklist').setLabel('Чёрный список').setEmoji('⛔').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId('adm_warn_panel').setLabel('Выговор').setEmoji('⚠️').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId('adm_vod_req').setLabel('Запрос откатов').setEmoji('🎥').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('adm_moderation').setLabel('Модерация').setEmoji('🛡️').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('adm_audit').setLabel('Аудит ролей и ников').setEmoji('🔍').setStyle(ButtonStyle.Secondary)
    );

    // Ряд 3: Экономика, Баллы, Отпуск, АФК, Рекруты
    const row3 = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('adm_points_add').setLabel('Добавить баллы').setEmoji('➕').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId('adm_points_sub').setLabel('Снять баллы').setEmoji('➖').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId('adm_vacations').setLabel('Отпуск / АФК').setEmoji('🏖️').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('adm_shop_tasks').setLabel('Магазин и баллы').setEmoji('🛒').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('adm_recruit_active').setLabel('Актив рекрутов').setEmoji('📈').setStyle(ButtonStyle.Secondary)
    );

    // Ряд 4: Новые системы (Матрица повышений/требований, Кураторы/Нормы, Склад/Новости/Тикеты, Карты, Бэкап)
    const row4 = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('adm_promo_matrix').setLabel('Повышения и Формы').setEmoji('🎖').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('adm_curator_cfg').setLabel('Кураторы и Нормы').setEmoji('📑').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('adm_sclad_news').setLabel('Склад, Новости, Тикеты').setEmoji('📦').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('adm_maps').setLabel('Карты каптов').setEmoji('🗺️').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('adm_backup').setLabel('Скачать бэкап').setEmoji('💾').setStyle(ButtonStyle.Secondary)
    );

       // Ряд 5: Базовая настройка и Мастер панелей
    const row5 = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('adm_constructor').setLabel('Конструктор панелей').setEmoji('🎨').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('adm_roles').setLabel('Ранги и права').setEmoji('🎭').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('rm_service_roles').setLabel('Служебные роли').setEmoji('🏷').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('adm_channels').setLabel('Служебные каналы').setEmoji('🔌').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('adm_master').setLabel('Мастер панелей').setEmoji('📟').setStyle(ButtonStyle.Success)
    );

    // Ряд 6: Проверка настроек, редактор сообщений, публикация всех панелей
    const row6 = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('adm_check').setLabel('Проверка настроек').setEmoji('🔍').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId('med_open_link').setLabel('Редактор сообщения').setEmoji('✏️').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('med_open_recent').setLabel('Изменить в этом канале').setEmoji('📋').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('adm_publish_all').setLabel('Опубликовать все панели').setEmoji('📢').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId('ct_menu').setLabel('Инструменты куратора').setEmoji('🧭').setStyle(ButtonStyle.Primary)
    );


    await interaction.deferReply({ ephemeral: true });
    await interaction.deleteReply().catch(() => null);

    const msg = await interaction.channel.send({
      embeds: [embed],
      components: [row1, row2, row3, row4, row5, row6]
    });
    await msg.pin().catch(() => null);
  }
};
