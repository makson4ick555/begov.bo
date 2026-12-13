import {
  EmbedBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ChannelSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ChannelType,
  MessageFlags
} from 'discord.js';
import { supabase } from '../config/supabase.js';
import { applyBotFooter, updatePanelConfig } from '../utils/configManager.js';

const draftSessions = new Map();

const ACTION_BUTTONS_REGISTRY = [
  { label: '⚔️ Подать заявку (Capt)', value: 'apply_open:capt' },
  { label: '🎭 Подать заявку (RP)', value: 'apply_open:rp' },
  { label: '🎖 Заявка на ранг / отдел', value: 'roleapp_start' },
  { label: '📈 Отчёт на повышение', value: 'rankup_report_start' },
  { label: '⭐ Отчёт на баллы', value: 'points_report_start' },
  { label: '🛒 Магазин семьи', value: 'shop_open_menu' },
  { label: '📦 Отчёт на скупку', value: 'buyout_report_start' },
  { label: '📁 Портфель Test', value: 'port_create:test' },
  { label: '📁 Портфель Begov / Main', value: 'port_create:main' },
  { label: '🛡 Запрос проверки (Cheat Hunter)', value: 'ch_request_start' },
  { label: '📑 Отчёт куратора отдела', value: 'cur_report_start' },
  { label: '💡 Предложение по улучшению', value: 'suggest_modal:idea' }
];

function getDraft(userId) {
  if (!draftSessions.has(userId)) {
    draftSessions.set(userId, {
      editRecordId: null,
      channelId: null,
      title: 'Заголовок эмбеда',
      description: 'Текст описания...',
      color: '#5865F2',
      image: null,
      thumbnail: null,
      fields: [],
      buttons: []
    });
  }
  return draftSessions.get(userId);
}

function renderDraftEmbed(draft, client) {
  const validColor = /^#[0-9A-F]{6}$/i.test(draft.color || '') ? draft.color : '#5865F2';
  const embed = new EmbedBuilder()
    .setTitle((draft.title || 'Без заголовка').slice(0, 256))
    .setDescription((draft.description || ' ').slice(0, 4096))
    .setColor(validColor);

  if (draft.image && draft.image.startsWith('http')) embed.setImage(draft.image);
  if (draft.thumbnail && draft.thumbnail.startsWith('http')) embed.setThumbnail(draft.thumbnail);
  if (Array.isArray(draft.fields) && draft.fields.length) {
    embed.addFields(
      draft.fields.slice(0, 25).map((f) => ({
        name: String(f.name || 'Поле').slice(0, 256),
        value: String(f.value || '—').slice(0, 1024),
        inline: Boolean(f.inline)
      }))
    );
  }
  applyBotFooter(embed, client);
  return embed;
}

function renderDraftButtons(draft) {
  if (!Array.isArray(draft.buttons) || !draft.buttons.length) return [];
  const row = new ActionRowBuilder();
  for (const b of draft.buttons.slice(0, 5)) {
    if (b.type === 'link' && b.url?.startsWith('http')) {
      row.addComponents(new ButtonBuilder().setLabel(b.label.slice(0, 80)).setURL(b.url).setStyle(ButtonStyle.Link));
    } else if (b.type === 'action' && b.customId) {
      row.addComponents(new ButtonBuilder().setCustomId(b.customId).setLabel(b.label.slice(0, 80)).setStyle(ButtonStyle.Primary));
    }
  }
  return row.components.length ? [row] : [];
}

function buildEditorControls(draft) {
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('emb_pick_ch').setLabel(draft.channelId ? 'Канал выбран ✅' : 'Выбрать канал').setEmoji('📌').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('emb_edit_main').setLabel('Текст и Цвет').setEmoji('✏️').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('emb_edit_media').setLabel('Картинки').setEmoji('🖼️').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('emb_fields_menu').setLabel(`Поля (${draft.fields.length}/25)`).setEmoji('📋').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('emb_buttons_menu').setLabel(`Кнопки (${draft.buttons.length}/5)`).setEmoji('🔘').setStyle(ButtonStyle.Secondary)
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('emb_publish').setLabel(draft.editRecordId ? 'Сохранить изменения' : 'Опубликовать в канал').setEmoji('🚀').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('emb_save_panel').setLabel('Сохранить в панель бота').setEmoji('💾').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('emb_reset').setLabel('Сбросить').setEmoji('🗑️').setStyle(ButtonStyle.Danger)
  );

  return [row1, row2];
}

export async function startEmbedCreator(interaction) {
  const draft = {
    editRecordId: null,
    channelId: interaction.channel.id,
    title: 'Новый пост Begov Family',
    description: 'Настрой заголовок, текст, картинки, поля и кнопки ниже — ты сразу видишь живой предпросмотр.',
    color: '#5865F2',
    image: null,
    thumbnail: null,
    fields: [],
    buttons: []
  };
  draftSessions.set(interaction.user.id, draft);

  return interaction.reply({
    content: `🎨 **Конструктор эмбедов** | Канал публикации: <#${draft.channelId}>`,
    embeds: [renderDraftEmbed(draft, interaction.client)],
    components: buildEditorControls(draft),
    flags: MessageFlags.Ephemeral
  });
}

export async function showEmbedListAction(interaction, mode) {
  const { data: rows } = await supabase
    .from('custom_embeds')
    .select('*')
    .eq('guild_id', interaction.guild.id)
    .order('id', { ascending: false })
    .limit(25);

  if (!rows?.length) {
    return interaction.reply({ content: '📭 Опубликованных через `/embed` постов пока нет.', flags: MessageFlags.Ephemeral });
  }

  const menu = new StringSelectMenuBuilder()
    .setCustomId(`emb_list_pick:${mode}`)
    .setPlaceholder(mode === 'edit' ? 'Выбери пост для редактирования...' : 'Выбери пост для удаления...')
    .addOptions(
      rows.map((r) => ({
        label: `#${r.id} — ${(r.embed_data?.title || 'Без заголовка').slice(0, 70)}`,
        description: `Канал ID: ${r.channel_id}`,
        value: String(r.id),
        emoji: mode === 'edit' ? '✏️' : '🗑️'
      }))
    );

  return interaction.reply({
    content: mode === 'edit' ? '✏️ **Выбери эмбед для редактирования:**' : '🗑️ **Выбери эмбед для удаления:**',
    components: [new ActionRowBuilder().addComponents(menu)],
    flags: MessageFlags.Ephemeral
  });
}

export async function handleEmbedBuilderInteraction(interaction) {
  const { customId, guild, user, client } = interaction;
  const draft = getDraft(user.id);

  // Выбор поста для edit / delete
  if (interaction.isStringSelectMenu() && customId.startsWith('emb_list_pick:')) {
    const mode = customId.split(':')[1];
    const recId = parseInt(interaction.values[0], 10);
    const { data: rec } = await supabase.from('custom_embeds').select('*').eq('id', recId).single();

    if (!rec) return interaction.update({ content: '❌ Запись не найдена.', components: [] });

    if (mode === 'delete') {
      const ch = await guild.channels.fetch(rec.channel_id).catch(() => null);
      const msg = ch ? await ch.messages.fetch(rec.message_id).catch(() => null) : null;
      if (msg) await msg.delete().catch(() => null);
      await supabase.from('custom_embeds').delete().eq('id', recId);
      return interaction.update({ content: `✅ Эмбед **#${recId}** удалён с сервера.`, components: [] });
    }

    const loadedDraft = {
      editRecordId: rec.id,
      channelId: rec.channel_id,
      messageId: rec.message_id,
      ...(rec.embed_data || {})
    };
    draftSessions.set(user.id, loadedDraft);

    return interaction.update({
      content: `✏️ **Редактирование эмбеда #${rec.id}** | Канал: <#${loadedDraft.channelId}>`,
      embeds: [renderDraftEmbed(loadedDraft, client)],
      components: buildEditorControls(loadedDraft)
    });
  }

  // Выбор канала
  if (interaction.isButton() && customId === 'emb_pick_ch') {
    const picker = new ChannelSelectMenuBuilder()
      .setCustomId('emb_set_ch')
      .setPlaceholder('Выбери канал для публикации...')
      .setChannelTypes([ChannelType.GuildText]);

    return interaction.update({
      content: '📌 Выбери текстовый канал:',
      components: [new ActionRowBuilder().addComponents(picker)]
    });
  }

  if (interaction.isChannelSelectMenu() && customId === 'emb_set_ch') {
    draft.channelId = interaction.values[0];
    return interaction.update({
      content: `🎨 **Конструктор эмбедов** | Канал публикации: <#${draft.channelId}>`,
      embeds: [renderDraftEmbed(draft, client)],
      components: buildEditorControls(draft)
    });
  }

  // Модалка текста и цвета
  if (interaction.isButton() && customId === 'emb_edit_main') {
    const modal = new ModalBuilder().setCustomId('emb_modal_main').setTitle('Текст и цвет эмбеда');
    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('e_title').setLabel('Заголовок (до 256 символов)').setStyle(TextInputStyle.Short).setValue(draft.title || '').setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('e_desc').setLabel('Описание (до 4000 символов)').setStyle(TextInputStyle.Paragraph).setValue(draft.description || '').setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('e_color').setLabel('Цвет HEX (например #5865F2 или #ED4245)').setStyle(TextInputStyle.Short).setValue(draft.color || '#5865F2').setRequired(false)
      )
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId === 'emb_modal_main') {
    draft.title = interaction.fields.getTextInputValue('e_title').slice(0, 256);
    draft.description = interaction.fields.getTextInputValue('e_desc').slice(0, 4096);
    const col = interaction.fields.getTextInputValue('e_color').trim();
    draft.color = /^#[0-9A-F]{6}$/i.test(col) ? col : '#5865F2';

    return interaction.update({
      content: `🎨 **Конструктор эмбедов** | Канал: <#${draft.channelId}>`,
      embeds: [renderDraftEmbed(draft, client)],
      components: buildEditorControls(draft)
    });
  }

    // Модалка картинок
  if (interaction.isButton() && customId === 'emb_edit_media') {
    const modal = new ModalBuilder().setCustomId('emb_modal_media').setTitle('Изображения эмбеда');
    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('e_img').setLabel('Большая картинка снизу (URL https://...)').setStyle(TextInputStyle.Short).setValue(draft.image || '').setRequired(false)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('e_thumb').setLabel('Миниатюра справа сверху (URL https://...)').setStyle(TextInputStyle.Short).setValue(draft.thumbnail || '').setRequired(false)
      )
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId === 'emb_modal_media') {
    const img = interaction.fields.getTextInputValue('e_img').trim();
    const thumb = interaction.fields.getTextInputValue('e_thumb').trim();
    draft.image = img.startsWith('http') ? img : null;
    draft.thumbnail = thumb.startsWith('http') ? thumb : null;

    return interaction.update({
      content: `🎨 **Конструктор эмбедов** | Канал: <#${draft.channelId}>`,
      embeds: [renderDraftEmbed(draft, client)],
      components: buildEditorControls(draft)
    });
  }

  // Управление полями (Fields)
  if (interaction.isButton() && customId === 'emb_fields_menu') {
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('emb_field_add').setLabel('Добавить поле').setEmoji('➕').setStyle(ButtonStyle.Success).setDisabled(draft.fields.length >= 25),
      new ButtonBuilder().setCustomId('emb_field_del').setLabel('Удалить последнее').setEmoji('➖').setStyle(ButtonStyle.Danger).setDisabled(draft.fields.length === 0),
      new ButtonBuilder().setCustomId('emb_field_swap').setLabel('Переместить 1↔2').setEmoji('⇅').setStyle(ButtonStyle.Secondary).setDisabled(draft.fields.length < 2),
      new ButtonBuilder().setCustomId('emb_back').setLabel('Назад').setStyle(ButtonStyle.Secondary)
    );
    return interaction.update({ content: '📋 **Редактор полей (Fields):**', components: [row] });
  }

  if (interaction.isButton() && customId === 'emb_field_add') {
    const modal = new ModalBuilder().setCustomId('emb_modal_field').setTitle('Новое поле');
    modal.addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('f_name').setLabel('Название поля (≤ 256)').setStyle(TextInputStyle.Short).setRequired(true)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('f_val').setLabel('Значение поля (≤ 1024)').setStyle(TextInputStyle.Paragraph).setRequired(true)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('f_inl').setLabel('В одну строку с соседним? (да / нет)').setStyle(TextInputStyle.Short).setValue('нет').setRequired(true))
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId === 'emb_modal_field') {
    draft.fields.push({
      name: interaction.fields.getTextInputValue('f_name').slice(0, 256),
      value: interaction.fields.getTextInputValue('f_val').slice(0, 1024),
      inline: ['да', 'yes', '1'].includes(interaction.fields.getTextInputValue('f_inl').toLowerCase().trim())
    });
    return interaction.update({
      content: `🎨 **Конструктор эмбедов** | Канал: <#${draft.channelId}>`,
      embeds: [renderDraftEmbed(draft, client)],
      components: buildEditorControls(draft)
    });
  }

  if (interaction.isButton() && customId === 'emb_field_del') {
    draft.fields.pop();
    return interaction.update({
      content: `🎨 **Конструктор эмбедов** | Канал: <#${draft.channelId}>`,
      embeds: [renderDraftEmbed(draft, client)],
      components: buildEditorControls(draft)
    });
  }

  if (interaction.isButton() && customId === 'emb_field_swap') {
    [draft.fields[0], draft.fields[1]] = [draft.fields[1], draft.fields[0]];
    return interaction.update({
      content: `🎨 **Конструктор эмбедов** | Канал: <#${draft.channelId}>`,
      embeds: [renderDraftEmbed(draft, client)],
      components: buildEditorControls(draft)
    });
  }

  // Управление кнопками
  if (interaction.isButton() && customId === 'emb_buttons_menu') {
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('emb_btn_add_act').setLabel('Кнопка-действие').setEmoji('⚡').setStyle(ButtonStyle.Primary).setDisabled(draft.buttons.length >= 5),
      new ButtonBuilder().setCustomId('emb_btn_add_url').setLabel('Кнопка-ссылка').setEmoji('🔗').setStyle(ButtonStyle.Primary).setDisabled(draft.buttons.length >= 5),
      new ButtonBuilder().setCustomId('emb_btn_clear').setLabel('Очистить кнопки').setEmoji('🗑️').setStyle(ButtonStyle.Danger).setDisabled(draft.buttons.length === 0),
      new ButtonBuilder().setCustomId('emb_back').setLabel('Назад').setStyle(ButtonStyle.Secondary)
    );
    return interaction.update({ content: '🔘 **Редактор кнопок под эмбедом:**', components: [row] });
  }

  if (interaction.isButton() && customId === 'emb_btn_add_act') {
    const menu = new StringSelectMenuBuilder()
      .setCustomId('emb_btn_pick_act')
      .setPlaceholder('Выбери действие из реестра...')
      .addOptions(ACTION_BUTTONS_REGISTRY);
    return interaction.update({ content: '⚡ Выбери действие для кнопки:', components: [new ActionRowBuilder().addComponents(menu)] });
  }

  if (interaction.isStringSelectMenu() && customId === 'emb_btn_pick_act') {
    const val = interaction.values[0];
    const obj = ACTION_BUTTONS_REGISTRY.find((a) => a.value === val);
    draft.buttons.push({ type: 'action', customId: val, label: obj?.label || 'Кнопка' });
    return interaction.update({
      content: `🎨 **Конструктор эмбедов** | Канал: <#${draft.channelId}>`,
      embeds: [renderDraftEmbed(draft, client)],
      components: buildEditorControls(draft)
    });
  }

  if (interaction.isButton() && customId === 'emb_btn_add_url') {
    const modal = new ModalBuilder().setCustomId('emb_modal_url_btn').setTitle('Кнопка-ссылка');
    modal.addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('b_lbl').setLabel('Текст на кнопке').setStyle(TextInputStyle.Short).setRequired(true)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('b_url').setLabel('Ссылка (https://...)').setStyle(TextInputStyle.Short).setRequired(true))
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId === 'emb_modal_url_btn') {
    const label = interaction.fields.getTextInputValue('b_lbl');
    const url = interaction.fields.getTextInputValue('b_url').trim();
    if (url.startsWith('http')) {
      draft.buttons.push({ type: 'link', label, url });
    }
    return interaction.update({
      content: `🎨 **Конструктор эмбедов** | Канал: <#${draft.channelId}>`,
      embeds: [renderDraftEmbed(draft, client)],
      components: buildEditorControls(draft)
    });
  }

  if (interaction.isButton() && customId === 'emb_btn_clear') {
    draft.buttons = [];
    return interaction.update({
      content: `🎨 **Конструктор эмбедов** | Канал: <#${draft.channelId}>`,
      embeds: [renderDraftEmbed(draft, client)],
      components: buildEditorControls(draft)
    });
  }

  if (interaction.isButton() && customId === 'emb_back') {
    return interaction.update({
      content: `🎨 **Конструктор эмбедов** | Канал: <#${draft.channelId}>`,
      embeds: [renderDraftEmbed(draft, client)],
      components: buildEditorControls(draft)
    });
  }

  // Публикация / сохранение изменений
  if (interaction.isButton() && customId === 'emb_publish') {
    const targetCh = await guild.channels.fetch(draft.channelId).catch(() => null);
    if (!targetCh || !targetCh.isTextBased()) {
      return interaction.reply({ content: '❌ Канал для публикации не найден.', flags: MessageFlags.Ephemeral });
    }

    const finalEmbed = renderDraftEmbed(draft, client);
    const finalComponents = renderDraftButtons(draft);

    if (draft.editRecordId && draft.messageId) {
      const existingMsg = await targetCh.messages.fetch(draft.messageId).catch(() => null);
      if (existingMsg) {
        await existingMsg.edit({ embeds: [finalEmbed], components: finalComponents });
        await supabase.from('custom_embeds').update({ embed_data: draft }).eq('id', draft.editRecordId);
        return interaction.update({ content: `✅ Эмбед **#${draft.editRecordId}** успешно обновлён в <#${targetCh.id}>!`, embeds: [], components: [] });
      }
    }

    const sentMsg = await targetCh.send({ embeds: [finalEmbed], components: finalComponents });
    const { data: inserted } = await supabase
      .from('custom_embeds')
      .insert([{ guild_id: guild.id, channel_id: targetCh.id, message_id: sentMsg.id, embed_data: draft, created_by: user.id }])
      .select()
      .single();

    return interaction.update({
      content: `🚀 Эмбед опубликован в <#${targetCh.id}> (ID для редактирования: **#${inserted?.id || '—'}**)!`,
      embeds: [],
      components: []
    });
  }

  // Сохранить как системную панель бота
  if (interaction.isButton() && customId === 'emb_save_panel') {
    const modal = new ModalBuilder().setCustomId('emb_save_panel_modal').setTitle('Сохранить в панель бота');
    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('sp_key')
          .setLabel('Ключ панели (например: rules_panel или req_panel)')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
      )
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId === 'emb_save_panel_modal') {
    const panelKey = interaction.fields.getTextInputValue('sp_key').trim();
    await updatePanelConfig(guild.id, panelKey, {
      title: draft.title,
            description: draft.description,
      color: draft.color,
      image_url: draft.image,
      extra_data: { thumbnail: draft.thumbnail, fields: draft.fields, buttons: draft.buttons }
    });
    return interaction.reply({
      content: `💾 Настройки сохранены в панель \`${panelKey}\`! Нажми **Мастер панелей -> 🔄 Обновить все панели**.`,
      flags: MessageFlags.Ephemeral
    });
  }

  if (interaction.isButton() && customId === 'emb_reset') {
    draftSessions.delete(user.id);
    return interaction.update({ content: '🗑️ Черновик очищен.', embeds: [], components: [] });
  }
}
