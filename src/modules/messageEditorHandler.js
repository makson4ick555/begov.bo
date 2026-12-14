import {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags
} from 'discord.js';
import { applyBotFooter } from '../utils/configManager.js';

const sessions = new Map();

function parseEmoji(input) {
  if (!input) return null;
  const t = input.trim();
  if (!t) return null;
  const custom = t.match(/^<a?:(\w+):(\d+)>$/);
  if (custom) return { name: custom[1], id: custom[2] };
  return { name: t };
}

function getRows(session) {
  return session.components;
}

function allButtons(session) {
  const out = [];
  getRows(session).forEach((row, r) => {
    (row.components || []).forEach((c, b) => {
      if (c.type === 2) out.push({ r, b, c });
    });
  });
  return out;
}

function allSelectMenus(session) {
  const out = [];
  getRows(session).forEach((row, r) => {
    (row.components || []).forEach((c, s) => {
      if (c.type === 3) out.push({ r, s, c });
    });
  });
  return out;
}

function respond(interaction, payload) {
  if (interaction.isModalSubmit()) {
    return interaction.reply({ ...payload, flags: MessageFlags.Ephemeral });
  }
  return interaction.update(payload);
}

function buildEditorComponents(session) {
  const rowA = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('med_text').setLabel('Текст').setEmoji('✏️').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('med_media').setLabel('Картинки').setEmoji('🖼').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('med_field_add').setLabel('Добавить поле').setEmoji('➕').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('med_field_menu').setLabel('Поля').setEmoji('📋').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('med_btn_menu').setLabel('Кнопки').setEmoji('🔘').setStyle(ButtonStyle.Secondary)
  );
  const rowB = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('med_sel_menu').setLabel('Меню-списки').setEmoji('📜').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('med_btn_add').setLabel('Добавить кнопку').setEmoji('🔘').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('med_sel_add').setLabel('Добавить меню').setEmoji('📜').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('med_save').setLabel('Сохранить').setEmoji('💾').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('med_cancel').setLabel('Отмена').setEmoji('❌').setStyle(ButtonStyle.Danger)
  );
  return [rowA, rowB];
}

async function renderEditor(interaction) {
  const session = sessions.get(interaction.user.id);
  if (!session) {
    return respond(interaction, { content: '⌛ Сессия редактора истекла. Введите `/edit` заново.', embeds: [], components: [] });
  }

  const preview = new EmbedBuilder(session.embedData);
  const stats = [
    `📋 Полей: **${(session.embedData.fields || []).length}**`,
    `🔘 Кнопок: **${allButtons(session).length}**`,
    `📜 Меню-списков: **${allSelectMenus(session).length}**`
  ].join(' • ');

  const menu = new EmbedBuilder()
    .setTitle('🛠 Редактор сообщения')
    .setDescription(
      `${stats}\n\n` +
      'Сверху — живой предпросмотр сообщения. Меняйте что угодно, затем нажмите **💾 Сохранить** — изменения появятся в исходном сообщении.'
    )
    .setColor('#FEE75C');
  applyBotFooter(menu, interaction.client);

  return respond(interaction, {
    content: null,
    embeds: [preview, menu],
    components: buildEditorComponents(session)
  });
}

function fieldMenuRows(session, pickedIdx = null) {
  const fields = session.embedData.fields || [];
  const rows = [];
  if (pickedIdx === null) {
    if (fields.length) {
      const menu = new StringSelectMenuBuilder()
        .setCustomId('med_field_pick')
        .setPlaceholder('Выбери поле для изменения...')
        .addOptions(fields.slice(0, 25).map((f, i) => ({
          label: `${i + 1}. ${f.name}`.slice(0, 100),
          value: String(i)
        })));
      rows.push(new ActionRowBuilder().addComponents(menu));
    }
  } else {
    rows.push(new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`med_field_edit:${pickedIdx}`).setLabel('Изменить').setEmoji('✏️').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`med_field_up:${pickedIdx}`).setLabel('Выше').setEmoji('⬆️').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`med_field_down:${pickedIdx}`).setLabel('Ниже').setEmoji('⬇️').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`med_field_del:${pickedIdx}`).setLabel('Удалить').setEmoji('🗑').setStyle(ButtonStyle.Danger)
    ));
  }
  rows.push(new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('med_back').setLabel('Назад к редактору').setEmoji('↩️').setStyle(ButtonStyle.Secondary)
  ));
  return rows;
}

function buttonMenuRows(session, picked = null) {
  const buttons = allButtons(session);
  const rows = [];
  if (picked === null) {
    if (buttons.length) {
      const menu = new StringSelectMenuBuilder()
        .setCustomId('med_btn_pick')
        .setPlaceholder('Выбери кнопку для изменения...')
        .addOptions(buttons.slice(0, 25).map((x) => ({
          label: `Ряд ${x.r + 1}: ${x.c.label || x.c.custom_id || 'кнопка'}`.slice(0, 100),
          value: `${x.r}:${x.b}`
        })));
      rows.push(new ActionRowBuilder().addComponents(menu));
    }
  } else {
    const [r, b] = picked.split(':').map(Number);
    rows.push(new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`med_btn_edit:${r}:${b}`).setLabel('Изменить').setEmoji('✏️').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`med_btn_del:${r}:${b}`).setLabel('Удалить').setEmoji('🗑').setStyle(ButtonStyle.Danger)
    ));
  }
  rows.push(new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('med_back').setLabel('Назад к редактору').setEmoji('↩️').setStyle(ButtonStyle.Secondary)
  ));
  return rows;
}

function selectMenuRows(session, picked = null) {
  const menus = allSelectMenus(session);
  const rows = [];
  if (picked === null) {
    if (menus.length) {
      const menu = new StringSelectMenuBuilder()
        .setCustomId('med_sel_pick')
        .setPlaceholder('Выбери меню-список для изменения...')
        .addOptions(menus.slice(0, 25).map((x) => ({
          label: `Ряд ${x.r + 1}: ${x.c.placeholder || `${(x.c.options || []).length} пунктов`}`.slice(0, 100),
          value: `${x.r}:${x.s}`
        })));
      rows.push(new ActionRowBuilder().addComponents(menu));
    }
  } else {
    const [r, s] = picked.split(':').map(Number);
    rows.push(new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`med_sel_ph:${r}:${s}`).setLabel('Подсказка меню').setEmoji('✏️').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`med_sel_opt_add:${r}:${s}`).setLabel('Добавить пункт').setEmoji('➕').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`med_sel_opt_edit:${r}:${s}`).setLabel('Изменить пункт').setEmoji('📋').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`med_sel_opt_del:${r}:${s}`).setLabel('Удалить пункт').setEmoji('🗑').setStyle(ButtonStyle.Danger)
    ));
  }
  rows.push(new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('med_back').setLabel('Назад к редактору').setEmoji('↩️').setStyle(ButtonStyle.Secondary)
  ));
  return rows;
}

async function ensureSession(interaction) {
  const session = sessions.get(interaction.user.id);
  if (!session) {
    await respond(interaction, { content: '⌛ Сессия редактора истекла. Введите `/edit` заново.', embeds: [], components: [] });
    return null;
  }
  return session;
}

async function errReply(interaction, content) {
  if (interaction.isModalSubmit() || interaction.isRepliableButton?.()) {
    return interaction.reply({ content, flags: MessageFlags.Ephemeral });
  }
  return interaction.update({ content, embeds: [], components: [] });
}

export async function openEditorForMessage(interaction, channelId, messageId) {
  const channel = await interaction.guild.channels.fetch(channelId).catch(() => null);
  if (!channel || !channel.isTextBased()) {
    return errReply(interaction, '❌ Канал не найден.');
  }

  const message = await channel.messages.fetch(messageId).catch(() => null);
  if (!message) {
    return errReply(interaction, '❌ Сообщение не найдено (возможно, удалено).');
  }
  if (message.author.id !== interaction.client.user.id) {
    return errReply(interaction, '❌ Бот умеет редактировать только **свои** сообщения.');
  }

  sessions.set(interaction.user.id, {
    channelId,
    messageId,
    embedData: message.embeds[0]?.data ? JSON.parse(JSON.stringify(message.embeds[0].data)) : {},
    components: message.components.map((row) => row.toJSON())
  });

  return renderEditor(interaction);
}

export async function startMessageEditor(interaction) {
  const link = interaction.options.getString('ссылка', true).trim();
  const match = link.match(/discord(?:\.com|app\.com)\/channels\/(\d+)\/(\d+)\/(\d+)/);
  if (!match) {
    return interaction.reply({
      content: '❌ Это не похоже на ссылку на сообщение. Скопируйте ссылку так: ПКМ по сообщению → «Копировать ссылку на сообщение».',
      flags: MessageFlags.Ephemeral
    });
  }

  const [, guildId, channelId, messageId] = match;
  if (guildId !== interaction.guild.id) {
    return interaction.reply({ content: '❌ Это сообщение с другого сервера.', flags: MessageFlags.Ephemeral });
  }

  return openEditorForMessage(interaction, channelId, messageId);
}

// ---------- Запуск редактора из админ-панели ----------
export async function handleAdminEditorEntry(interaction) {
  const { customId } = interaction;

  if (customId === 'med_open_link') {
    const modal = new ModalBuilder().setCustomId('med_modal_link').setTitle('Редактор сообщения по ссылке');
    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('e_link')
          .setLabel('Ссылка на сообщение бота')
          .setPlaceholder('ПКМ по сообщению → Копировать ссылку')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
      )
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId === 'med_modal_link') {
    const link = interaction.fields.getTextInputValue('e_link').trim();
    const match = link.match(/discord(?:\.com|app\.com)\/channels\/(\d+)\/(\d+)\/(\d+)/);
    if (!match || match[1] !== interaction.guild.id) {
      return interaction.reply({
        content: '❌ Некорректная ссылка или сообщение с другого сервера. Скопируйте ссылку так: ПКМ по сообщению → «Копировать ссылку на сообщение».',
        flags: MessageFlags.Ephemeral
      });
    }
    return openEditorForMessage(interaction, match[2], match[3]);
  }

  if (customId === 'med_open_recent') {
    const messages = await interaction.channel.messages.fetch({ limit: 50 }).catch(() => null);
    if (!messages) {
      return interaction.reply({ content: '❌ Не удалось прочитать сообщения канала.', flags: MessageFlags.Ephemeral });
    }

    const candidates = [...messages.values()]
      .filter((m) => m.author.id === interaction.client.user.id && (m.embeds.length || m.components.length))
      .slice(0, 25);

    if (!candidates.length) {
      return interaction.reply({ content: '❌ В этом канале нет сообщений бота. Используйте вариант «По ссылке».', flags: MessageFlags.Ephemeral });
    }

    const menu = new StringSelectMenuBuilder()
      .setCustomId('med_recent_pick')
      .setPlaceholder('Выбери сообщение бота для редактирования...')
      .addOptions(candidates.map((m) => {
        const e = m.embeds[0];
        const label = (e?.title || e?.description || `Сообщение ${m.id}`).replace(/\n/g, ' ').slice(0, 100);
        return { label: label || `Сообщение ${m.id}`, value: `${m.channelId}:${m.id}` };
      }));

    return interaction.reply({
      content: '📋 **Выбери сообщение из последних в этом канале:**',
      components: [new ActionRowBuilder().addComponents(menu)],
      flags: MessageFlags.Ephemeral
    });
  }

  if (interaction.isStringSelectMenu() && customId === 'med_recent_pick') {
    const [channelId, messageId] = interaction.values[0].split(':');
    return openEditorForMessage(interaction, channelId, messageId);
  }

  return interaction.reply({ content: '❓ Неизвестное действие.', flags: MessageFlags.Ephemeral });
}

export async function handleMessageEditorInteraction(interaction) {
  const { customId } = interaction;

  // Запуск редактора из админ-панели (сессии ещё нет)
  if (customId === 'med_open_link' || customId === 'med_open_recent' || customId === 'med_modal_link' || customId === 'med_recent_pick') {
    return handleAdminEditorEntry(interaction);
  }

  const session = await ensureSession(interaction);
  if (!session) return;

  // ---------- Меню и навигация ----------
  if (customId === 'med_back') return renderEditor(interaction);

  if (customId === 'med_cancel') {
    sessions.delete(interaction.user.id);
    return interaction.update({ content: '❌ Редактирование отменено, исходное сообщение не изменено.', embeds: [], components: [] });
  }

  // ---------- Текст и медиа ----------
  if (customId === 'med_text') {
    const e = session.embedData;
    const modal = new ModalBuilder().setCustomId('med_modal_text').setTitle('Текст сообщения');
    modal.addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('t_title').setLabel('Заголовок').setStyle(TextInputStyle.Short).setValue(e.title || '').setRequired(false)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('t_desc').setLabel('Описание (основной текст)').setStyle(TextInputStyle.Paragraph).setValue(e.description || '').setRequired(false)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('t_color').setLabel('Цвет HEX (#5865F2)').setStyle(TextInputStyle.Short).setValue(e.color ? `#${e.color.toString(16).padStart(6, '0')}` : '#5865F2').setRequired(false))
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId === 'med_modal_text') {
    const title = interaction.fields.getTextInputValue('t_title').trim().slice(0, 256);
    const desc = interaction.fields.getTextInputValue('t_desc').trim().slice(0, 4096);
    const colRaw = interaction.fields.getTextInputValue('t_color').trim();
    if (title) session.embedData.title = title;
    else delete session.embedData.title;
    if (desc) session.embedData.description = desc;
    else delete session.embedData.description;
    if (/^#[0-9A-Fa-f]{6}$/.test(colRaw)) session.embedData.color = parseInt(colRaw.slice(1), 16);
    return renderEditor(interaction);
  }

  if (customId === 'med_media') {
    const e = session.embedData;
    const modal = new ModalBuilder().setCustomId('med_modal_media').setTitle('Картинки сообщения');
    modal.addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('m_img').setLabel('Большая картинка (URL или пусто = убрать)').setStyle(TextInputStyle.Short).setValue(e.image?.url || '').setRequired(false)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('m_thumb').setLabel('Мини-картинка справа (URL или пусто = убрать)').setStyle(TextInputStyle.Short).setValue(e.thumbnail?.url || '').setRequired(false))
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId === 'med_modal_media') {
    const img = interaction.fields.getTextInputValue('m_img').trim();
    const thumb = interaction.fields.getTextInputValue('m_thumb').trim();
    if (img.startsWith('http')) session.embedData.image = { url: img };
    else delete session.embedData.image;
    if (thumb.startsWith('http')) session.embedData.thumbnail = { url: thumb };
    else delete session.embedData.thumbnail;
    return renderEditor(interaction);
  }

  // ---------- Поля эмбеда ----------
  if (customId === 'med_field_add') {
    const modal = new ModalBuilder().setCustomId('med_modal_field_add').setTitle('Новое поле');
    modal.addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('f_name').setLabel('Название поля').setStyle(TextInputStyle.Short).setRequired(true)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('f_value').setLabel('Значение поля').setStyle(TextInputStyle.Paragraph).setRequired(true)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('f_inline').setLabel('В строку с другими? (да / нет)').setStyle(TextInputStyle.Short).setValue('нет').setRequired(false))
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId === 'med_modal_field_add') {
    const fields = session.embedData.fields || [];
    if (fields.length >= 25) {
      return interaction.reply({ content: '❌ Максимум 25 полей (ограничение Discord).', flags: MessageFlags.Ephemeral });
    }
    fields.push({
      name: interaction.fields.getTextInputValue('f_name').slice(0, 256),
      value: interaction.fields.getTextInputValue('f_value').slice(0, 1024),
      inline: ['да', 'yes', '1'].includes(interaction.fields.getTextInputValue('f_inline')?.toLowerCase().trim() || 'нет')
    });
    session.embedData.fields = fields;
    return renderEditor(interaction);
  }

  if (customId === 'med_field_menu') {
    return interaction.update({ embeds: (await editorEmbeds(interaction)), components: fieldMenuRows(session) });
  }

  if (interaction.isStringSelectMenu() && customId === 'med_field_pick') {
    const idx = interaction.values[0];
    return interaction.update({ embeds: (await editorEmbeds(interaction)), components: fieldMenuRows(session, idx) });
  }

  if (interaction.isButton() && customId.startsWith('med_field_edit:')) {
    const idx = parseInt(customId.split(':')[1], 10);
    const f = (session.embedData.fields || [])[idx];
    if (!f) return interaction.update({ content: '❌ Поле не найдено.', embeds: [], components: [] });
    const modal = new ModalBuilder().setCustomId(`med_modal_field_edit:${idx}`).setTitle('Изменение поля');
    modal.addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('f_name').setLabel('Название поля').setStyle(TextInputStyle.Short).setValue(f.name).setRequired(true)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('f_value').setLabel('Значение поля').setStyle(TextInputStyle.Paragraph).setValue(f.value).setRequired(true)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('f_inline').setLabel('В строку с другими? (да / нет)').setStyle(TextInputStyle.Short).setValue(f.inline ? 'да' : 'нет').setRequired(false))
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId.startsWith('med_modal_field_edit:')) {
    const idx = parseInt(customId.split(':')[1], 10);
    const f = (session.embedData.fields || [])[idx];
    if (!f) return interaction.reply({ content: '❌ Поле не найдено.', flags: MessageFlags.Ephemeral });
    f.name = interaction.fields.getTextInputValue('f_name').slice(0, 256);
    f.value = interaction.fields.getTextInputValue('f_value').slice(0, 1024);
    f.inline = ['да', 'yes', '1'].includes(interaction.fields.getTextInputValue('f_inline')?.toLowerCase().trim() || 'нет');
    return renderEditor(interaction);
  }

  if (interaction.isButton() && (customId.startsWith('med_field_up:') || customId.startsWith('med_field_down:') || customId.startsWith('med_field_del:'))) {
    const [action, idxStr] = customId.split(':');
    const idx = parseInt(idxStr, 10);
    const fields = session.embedData.fields || [];
    if (!fields[idx]) return interaction.update({ content: '❌ Поле не найдено.', embeds: [], components: [] });
    if (action === 'med_field_up' && idx > 0) [fields[idx - 1], fields[idx]] = [fields[idx], fields[idx - 1]];
    if (action === 'med_field_down' && idx < fields.length - 1) [fields[idx + 1], fields[idx]] = [fields[idx], fields[idx + 1]];
    if (action === 'med_field_del') fields.splice(idx, 1);
    session.embedData.fields = fields;
    return renderEditor(interaction);
  }

  // ---------- Кнопки ----------
  if (customId === 'med_btn_menu') {
    return interaction.update({ embeds: (await editorEmbeds(interaction)), components: buttonMenuRows(session) });
  }

  if (interaction.isStringSelectMenu() && customId === 'med_btn_pick') {
    return interaction.update({ embeds: (await editorEmbeds(interaction)), components: buttonMenuRows(session, interaction.values[0]) });
  }

  if (interaction.isButton() && customId.startsWith('med_btn_edit:')) {
    const [, rStr, bStr] = customId.split(':');
    const btn = getRows(session)[parseInt(rStr, 10)]?.components?.[parseInt(bStr, 10)];
    if (!btn) return interaction.update({ content: '❌ Кнопка не найдена.', embeds: [], components: [] });
    const modal = new ModalBuilder().setCustomId(`med_modal_btn_edit:${rStr}:${bStr}`).setTitle('Изменение кнопки');
    const emojiStr = btn.emoji ? (btn.emoji.id ? `<${btn.emoji.animated ? 'a' : ''}:${btn.emoji.name}:${btn.emoji.id}>` : btn.emoji.name) : '';
    modal.addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('b_label').setLabel('Надпись на кнопке').setStyle(TextInputStyle.Short).setValue(btn.label || '').setRequired(false)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('b_emoji').setLabel('Смайлик (например 🔥 или <:имя:id>)').setStyle(TextInputStyle.Short).setValue(emojiStr).setRequired(false)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('b_url').setLabel('Ссылка (если это кнопка-ссылка)').setStyle(TextInputStyle.Short).setValue(btn.url || '').setRequired(false)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('b_cid').setLabel('ID действия (для рабочих кнопок, не меняйте без нужды)').setStyle(TextInputStyle.Short).setValue(btn.custom_id || '').setRequired(false)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('b_dis').setLabel('Неактивна? (да / нет)').setStyle(TextInputStyle.Short).setValue(btn.disabled ? 'да' : 'нет').setRequired(false))
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId.startsWith('med_modal_btn_edit:')) {
    const [, rStr, bStr] = customId.split(':');
    const btn = getRows(session)[parseInt(rStr, 10)]?.components?.[parseInt(bStr, 10)];
    if (!btn) return interaction.reply({ content: '❌ Кнопка не найдена.', flags: MessageFlags.Ephemeral });

    const label = interaction.fields.getTextInputValue('b_label').trim().slice(0, 80);
    const emojiRaw = interaction.fields.getTextInputValue('b_emoji');
    const url = interaction.fields.getTextInputValue('b_url').trim();
    const cid = interaction.fields.getTextInputValue('b_cid').trim();
    const disabled = ['да', 'yes', '1'].includes(interaction.fields.getTextInputValue('b_dis').toLowerCase().trim());

    if (label) btn.label = label;
    else delete btn.label;
    const emoji = parseEmoji(emojiRaw);
    if (emoji) btn.emoji = emoji;
    else delete btn.emoji;
    if (url.startsWith('http')) {
      btn.url = url;
      btn.style = 5;
      delete btn.custom_id;
    } else if (cid) {
      btn.custom_id = cid;
      if (btn.style === 5) btn.style = 1;
      delete btn.url;
    }
    btn.disabled = disabled;
    return renderEditor(interaction);
  }

  if (interaction.isButton() && customId.startsWith('med_btn_del:')) {
    const [, rStr, bStr] = customId.split(':').map(String);
    const r = parseInt(rStr, 10);
    const b = parseInt(bStr, 10);
    const row = getRows(session)[r];
    if (row) {
      row.components.splice(b, 1);
      if (!row.components.length) session.components.splice(r, 1);
    }
    return renderEditor(interaction);
  }

  if (customId === 'med_btn_add') {
    const modal = new ModalBuilder().setCustomId('med_modal_btn_add').setTitle('Новая кнопка');
    modal.addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('b_label').setLabel('Надпись на кнопке').setStyle(TextInputStyle.Short).setRequired(true)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('b_emoji').setLabel('Смайлик (необязательно)').setStyle(TextInputStyle.Short).setRequired(false)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('b_url').setLabel('Ссылка (для кнопки-ссылки)').setStyle(TextInputStyle.Short).setRequired(false)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('b_cid').setLabel('ID действия (для рабочей кнопки бота)').setStyle(TextInputStyle.Short).setRequired(false))
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId === 'med_modal_btn_add') {
    const label = interaction.fields.getTextInputValue('b_label').trim().slice(0, 80);
    const emoji = parseEmoji(interaction.fields.getTextInputValue('b_emoji'));
    const url = interaction.fields.getTextInputValue('b_url').trim();
    const cid = interaction.fields.getTextInputValue('b_cid').trim();

    if (!url.startsWith('http') && !cid) {
      return interaction.reply({ content: '❌ Укажите либо ссылку (кнопка-ссылка), либо ID действия (рабочая кнопка бота).', flags: MessageFlags.Ephemeral });
    }

    const btnData = { type: 2, label };
    if (emoji) btnData.emoji = emoji;
    if (url.startsWith('http')) {
      btnData.style = 5;
      btnData.url = url;
    } else {
      btnData.style = 1;
      btnData.custom_id = cid;
    }

    let lastRow = getRows(session)[getRows(session).length - 1];
    if (lastRow && lastRow.components.filter((c) => c.type === 2).length < 5) {
      lastRow.components.push(btnData);
    } else if (getRows(session).length < 5) {
      getRows(session).push({ type: 1, components: [btnData] });
    } else {
      return interaction.reply({ content: '❌ Максимум 5 рядов и 5 кнопок в ряду (ограничение Discord).', flags: MessageFlags.Ephemeral });
    }
    return renderEditor(interaction);
  }

  // ---------- Меню-списки (select) ----------
  if (customId === 'med_sel_menu') {
    return interaction.update({ embeds: (await editorEmbeds(interaction)), components: selectMenuRows(session) });
  }

  if (interaction.isStringSelectMenu() && customId === 'med_sel_pick') {
    return interaction.update({ embeds: (await editorEmbeds(interaction)), components: selectMenuRows(session, interaction.values[0]) });
  }

  if (interaction.isButton() && customId.startsWith('med_sel_ph:')) {
    const [, rStr, sStr] = customId.split(':');
    const menu = getRows(session)[parseInt(rStr, 10)]?.components?.[parseInt(sStr, 10)];
    const modal = new ModalBuilder().setCustomId(`med_modal_sel_ph:${rStr}:${sStr}`).setTitle('Подсказка меню');
    modal.addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('s_ph').setLabel('Текст-подсказка (серый, до 150 симв.)').setStyle(TextInputStyle.Short).setValue(menu?.placeholder || '').setRequired(false))
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId.startsWith('med_modal_sel_ph:')) {
    const [, rStr, sStr] = customId.split(':');
    const menu = getRows(session)[parseInt(rStr, 10)]?.components?.[parseInt(sStr, 10)];
    if (menu) {
      const ph = interaction.fields.getTextInputValue('s_ph').trim().slice(0, 150);
      if (ph) menu.placeholder = ph;
      else delete menu.placeholder;
    }
    return renderEditor(interaction);
  }

  if (interaction.isButton() && customId.startsWith('med_sel_opt_add:')) {
    const [, rStr, sStr] = customId.split(':');
    const menu = getRows(session)[parseInt(rStr, 10)]?.components?.[parseInt(sStr, 10)];
    if (menu && (menu.options || []).length >= 25) {
      return interaction.reply({ content: '❌ Максимум 25 пунктов в меню (ограничение Discord).', flags: MessageFlags.Ephemeral });
    }
    const modal = new ModalBuilder().setCustomId(`med_modal_sel_opt_add:${rStr}:${sStr}`).setTitle('Новый пункт меню');
    modal.addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('o_label').setLabel('Название пункта').setStyle(TextInputStyle.Short).setRequired(true)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('o_desc').setLabel('Описание под названием').setStyle(TextInputStyle.Short).setRequired(false)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('o_emoji').setLabel('Смайлик (необязательно)').setStyle(TextInputStyle.Short).setRequired(false))
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId.startsWith('med_modal_sel_opt_add:')) {
    const [, rStr, sStr] = customId.split(':');
    const menu = getRows(session)[parseInt(rStr, 10)]?.components?.[parseInt(sStr, 10)];
    if (!menu) return interaction.reply({ content: '❌ Меню не найдено.', flags: MessageFlags.Ephemeral });
    const label = interaction.fields.getTextInputValue('o_label').trim().slice(0, 100);
    const desc = interaction.fields.getTextInputValue('o_desc').trim().slice(0, 100);
    const emoji = parseEmoji(interaction.fields.getTextInputValue('o_emoji'));
    const opt = { label, value: `opt_${Date.now()}` };
    if (desc) opt.description = desc;
    if (emoji) opt.emoji = emoji;
    menu.options = menu.options || [];
    menu.options.push(opt);
    return renderEditor(interaction);
  }

  if (interaction.isButton() && customId.startsWith('med_sel_opt_edit:')) {
    const [, rStr, sStr] = customId.split(':');
    const menu = getRows(session)[parseInt(rStr, 10)]?.components?.[parseInt(sStr, 10)];
    if (!menu || !(menu.options || []).length) {
      return interaction.reply({ content: '❌ В этом меню нет пунктов.', flags: MessageFlags.Ephemeral });
    }
    const optMenu = new StringSelectMenuBuilder()
      .setCustomId(`med_sel_opt_pick:${rStr}:${sStr}`)
      .setPlaceholder('Выбери пункт для изменения...')
      .addOptions(menu.options.slice(0, 25).map((o, i) => ({
        label: `${i + 1}. ${o.label}`.slice(0, 100),
        value: String(i)
      })));
    return interaction.update({ embeds: (await editorEmbeds(interaction)), components: [new ActionRowBuilder().addComponents(optMenu), ...backRow()] });
  }

  if (interaction.isStringSelectMenu() && customId.startsWith('med_sel_opt_pick:')) {
    const [, rStr, sStr, oStr] = customId.split(':');
    const idx = parseInt(interaction.values[0], 10);
    const menu = getRows(session)[parseInt(rStr, 10)]?.components?.[parseInt(sStr, 10)];
    const opt = menu?.options?.[idx];
    if (!opt) return interaction.update({ content: '❌ Пункт не найден.', embeds: [], components: [] });
    const emojiStr = opt.emoji ? (opt.emoji.id ? `<:${opt.emoji.name}:${opt.emoji.id}>` : opt.emoji.name) : '';
    const modal = new ModalBuilder().setCustomId(`med_modal_sel_opt_edit:${rStr}:${sStr}:${idx}`).setTitle('Изменение пункта');
    modal.addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('o_label').setLabel('Название пункта').setStyle(TextInputStyle.Short).setValue(opt.label).setRequired(true)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('o_desc').setLabel('Описание под названием').setStyle(TextInputStyle.Short).setValue(opt.description || '').setRequired(false)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('o_emoji').setLabel('Смайлик').setStyle(TextInputStyle.Short).setValue(emojiStr).setRequired(false))
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId.startsWith('med_modal_sel_opt_edit:')) {
    const [, rStr, sStr, oStr] = customId.split(':');
    const menu = getRows(session)[parseInt(rStr, 10)]?.components?.[parseInt(sStr, 10)];
    const opt = menu?.options?.[parseInt(oStr, 10)];
    if (!opt) return interaction.reply({ content: '❌ Пункт не найден.', flags: MessageFlags.Ephemeral });
    opt.label = interaction.fields.getTextInputValue('o_label').trim().slice(0, 100);
    const desc = interaction.fields.getTextInputValue('o_desc').trim().slice(0, 100);
    if (desc) opt.description = desc;
    else delete opt.description;
    const emoji = parseEmoji(interaction.fields.getTextInputValue('o_emoji'));
    if (emoji) opt.emoji = emoji;
    else delete opt.emoji;
    return renderEditor(interaction);
  }

  if (interaction.isButton() && customId.startsWith('med_sel_opt_del:')) {
    const [, rStr, sStr] = customId.split(':');
    const menu = getRows(session)[parseInt(rStr, 10)]?.components?.[parseInt(sStr, 10)];
    if (!menu || !(menu.options || []).length) {
      return interaction.reply({ content: '❌ В этом меню нет пунктов.', flags: MessageFlags.Ephemeral });
    }
    const optMenu = new StringSelectMenuBuilder()
      .setCustomId(`med_sel_opt_del_pick:${rStr}:${sStr}`)
      .setPlaceholder('Выбери пункт для удаления...')
      .addOptions(menu.options.slice(0, 25).map((o, i) => ({
        label: `${i + 1}. ${o.label}`.slice(0, 100),
        value: String(i)
      })));
    return interaction.update({ embeds: (await editorEmbeds(interaction)), components: [new ActionRowBuilder().addComponents(optMenu), ...backRow()] });
  }

  if (interaction.isStringSelectMenu() && customId.startsWith('med_sel_opt_del_pick:')) {
    const [, rStr, sStr, oStrRaw] = customId.split(':');
    const idx = parseInt(interaction.values[0], 10);
    const menu = getRows(session)[parseInt(rStr, 10)]?.components?.[parseInt(sStr, 10)];
    if (menu?.options?.[idx]) menu.options.splice(idx, 1);
    return renderEditor(interaction);
  }

  if (customId === 'med_sel_add') {
    const modal = new ModalBuilder().setCustomId('med_modal_sel_add').setTitle('Новое меню-список');
    modal.addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('s_ph').setLabel('Подсказка меню (серый текст)').setStyle(TextInputStyle.Short).setValue('Выбери вариант...').setRequired(true)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('o_label').setLabel('Первый пункт: название').setStyle(TextInputStyle.Short).setRequired(true)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('o_desc').setLabel('Первый пункт: описание').setStyle(TextInputStyle.Short).setRequired(false))
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId === 'med_modal_sel_add') {
    const ph = interaction.fields.getTextInputValue('s_ph').trim().slice(0, 150);
    const label = interaction.fields.getTextInputValue('o_label').trim().slice(0, 100);
    const desc = interaction.fields.getTextInputValue('o_desc').trim().slice(0, 100);

    if (getRows(session).length >= 5) {
      return interaction.reply({ content: '❌ Максимум 5 рядов компонентов (ограничение Discord).', flags: MessageFlags.Ephemeral });
    }

    const opt = { label, value: `opt_${Date.now()}` };
    if (desc) opt.description = desc;

    getRows(session).push({
      type: 1,
      components: [{ type: 3, custom_id: `med_custom_${Date.now()}`, placeholder: ph, options: [opt] }]
    });
    return renderEditor(interaction);
  }

  // ---------- Сохранение ----------
  if (customId === 'med_save') {
    const rows = getRows(session);
    if (rows.length > 5) {
      return interaction.reply({ content: '❌ Слишком много рядов компонентов (> 5). Удалите лишние кнопки/меню.', flags: MessageFlags.Ephemeral });
    }

    const channel = await interaction.guild.channels.fetch(session.channelId).catch(() => null);
    const message = channel ? await channel.messages.fetch(session.messageId).catch(() => null) : null;
    if (!message) {
      sessions.delete(interaction.user.id);
      return interaction.reply({ content: '❌ Исходное сообщение не найдено (удалено?).', flags: MessageFlags.Ephemeral });
    }

    const embedData = { ...session.embedData };
    if (!embedData.title && !embedData.description && !(embedData.fields || []).length && !embedData.image && !embedData.thumbnail) {
      return interaction.reply({ content: '❌ Сообщение не может быть пустым — заполните хотя бы заголовок или описание.', flags: MessageFlags.Ephemeral });
    }

    try {
      await message.edit({ embeds: [embedData], components: rows });
      sessions.delete(interaction.user.id);
      const done = new EmbedBuilder()
        .setTitle('✅ Сообщение обновлено!')
        .setDescription(`Изменения сохранены: [перейти к сообщению](https://discord.com/channels/${interaction.guild.id}/${session.channelId}/${session.messageId})`)
        .setColor('#57F287');
      applyBotFooter(done, interaction.client);
      return interaction.update({ content: null, embeds: [done], components: [] });
    } catch (err) {
      return interaction.reply({
        content: `❌ Не удалось сохранить: ${err?.message || 'ошибка Discord'} (проверьте права бота в канале).`,
        flags: MessageFlags.Ephemeral
      });
    }
  }

  return interaction.reply({ content: '❓ Неизвестное действие редактора.', flags: MessageFlags.Ephemeral });
}

function backRow() {
  return [new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('med_back').setLabel('Назад к редактору').setEmoji('↩️').setStyle(ButtonStyle.Secondary)
  )];
}

async function editorEmbeds(interaction) {
  const session = sessions.get(interaction.user.id);
  const preview = new EmbedBuilder(session?.embedData || {});
  return [preview];
}
