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
import { getGuildConfig, updateGuildConfig, getPanelConfig, updatePanelConfig, applyBotFooter } from '../utils/configManager.js';
import { sendLog } from '../utils/logger.js';
import { hasPermission } from './rolesManager.js';

export function buildScladEmbed(config, client) {
  const items = Array.isArray(config?.sclad_items) ? config.sclad_items : [];
  const lines = items.length
    ? items.map((item) => {
        const icon = item.status === 'need' ? '❌ **НЕ ХВАТАЕТ**' : '✅ В наличии';
        const note = item.amount_note ? ` — *${item.amount_note}*` : '';
        return `• **${item.name}**: ${icon}${note}`;
      })
    : ['*Список позиций склада пока пуст. Добавьте позиции через админ-панель.*'];

  const hasShortage = items.some((i) => i.status === 'need');

  const embed = new EmbedBuilder()
    .setTitle('📦 Состояние склада семьи (Sclad)')
    .setDescription(lines.join('\n').slice(0, 4000))
    .setColor(hasShortage ? '#ED4245' : '#57F287')
    .setTimestamp();

  applyBotFooter(embed, client);
  return embed;
}

export async function refreshScladMessage(guild) {
  const config = await getGuildConfig(guild.id);
  const panel = await getPanelConfig(guild.id, 'sclad_status_panel');
  if (!panel?.channel_id || !panel?.message_id) return;

  const ch = await guild.channels.fetch(panel.channel_id).catch(() => null);
  const msg = ch ? await ch.messages.fetch(panel.message_id).catch(() => null) : null;
  if (!msg) return;

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('sc_update_start')
      .setLabel('Обновить склад (Leader Staff)')
      .setEmoji('🔄')
      .setStyle(ButtonStyle.Primary)
  );

  await msg.edit({ embeds: [buildScladEmbed(config, guild.client)], components: [row] }).catch(() => null);
}

export async function handleScladNewsInteraction(interaction) {
  const { customId, guild, user, member, client } = interaction;

  // ================= 1. СКЛАД: АДМИН-РЕДАКТОР ПОЗИЦИЙ =================
  if (interaction.isButton() && customId === 'sc_admin_menu') {
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('sc_item_add').setLabel('Добавить позицию').setEmoji('➕').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId('sc_item_del').setLabel('Удалить позицию').setEmoji('🗑️').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId('sc_pub_panel').setLabel('Опубликовать панель склада').setEmoji('📤').setStyle(ButtonStyle.Primary)
    );

    return interaction.reply({
      content: '📦 **Управление складом (Sclad):** добавь или удали позиции, либо опубликуй живую панель в канал склада:',
      components: [row],
      flags: MessageFlags.Ephemeral
    });
  }

  if (interaction.isButton() && customId === 'sc_item_add') {
    const modal = new ModalBuilder().setCustomId('sc_item_add_modal').setTitle('Новая позиция склада');
    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('s_name').setLabel('Название ресурса / предмета').setStyle(TextInputStyle.Short).setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('s_note').setLabel('Примечание по количеству (необязательно)').setStyle(TextInputStyle.Short).setRequired(false)
      )
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId === 'sc_item_add_modal') {
    const name = interaction.fields.getTextInputValue('s_name').trim();
    const amount_note = interaction.fields.getTextInputValue('s_note').trim();
    const config = await getGuildConfig(guild.id);
    const items = Array.isArray(config?.sclad_items) ? [...config.sclad_items] : [];

    items.push({ name, status: 'ok', amount_note });
    await updateGuildConfig(guild.id, 'sclad_items', null, items);
    await refreshScladMessage(guild);

    return interaction.reply({ content: `✅ Позиция **«${name}»** добавлена на склад!`, flags: MessageFlags.Ephemeral });
  }

  if (interaction.isButton() && customId === 'sc_item_del') {
    const config = await getGuildConfig(guild.id);
    const items = Array.isArray(config?.sclad_items) ? config.sclad_items : [];
    if (!items.length) return interaction.reply({ content: '📭 Список позиций склада пуст.', flags: MessageFlags.Ephemeral });

    const menu = new StringSelectMenuBuilder()
      .setCustomId('sc_item_del_exec')
      .setPlaceholder('Выбери позицию для удаления...')
      .addOptions(items.slice(0, 25).map((item, idx) => ({ label: item.name, value: String(idx), emoji: '📦' })));

    return interaction.update({ content: '🗑️ Выбери позицию для удаления:', components: [new ActionRowBuilder().addComponents(menu)] });
  }

  if (interaction.isStringSelectMenu() && customId === 'sc_item_del_exec') {
    const idx = parseInt(interaction.values[0], 10);
    const config = await getGuildConfig(guild.id);
    const items = Array.isArray(config?.sclad_items) ? [...config.sclad_items] : [];
    const removed = items.splice(idx, 1);

    await updateGuildConfig(guild.id, 'sclad_items', null, items);
    await refreshScladMessage(guild);

    return interaction.update({ content: `✅ Позиция **«${removed[0]?.name || ''}»** удалена.`, components: [] });
  }

  if (interaction.isButton() && customId === 'sc_pub_panel') {
    const chPicker = new ChannelSelectMenuBuilder()
      .setCustomId('sc_pub_send')
      .setPlaceholder('Выбери канал для панели состояния склада...')
      .setChannelTypes([ChannelType.GuildText]);

    return interaction.update({ content: '📤 Выбери канал склада:', components: [new ActionRowBuilder().addComponents(chPicker)] });
  }

  if (interaction.isChannelSelectMenu() && customId === 'sc_pub_send') {
    const chId = interaction.values[0];
    const targetCh = await guild.channels.fetch(chId).catch(() => null);
    if (!targetCh) return interaction.update({ content: '❌ Канал не найден.', components: [] });

    const config = await getGuildConfig(guild.id);
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('sc_update_start')
        .setLabel('Обновить склад (Leader Staff)')
        .setEmoji('🔄')
        .setStyle(ButtonStyle.Primary)
    );

    const sentMsg = await targetCh.send({ embeds: [buildScladEmbed(config, client)], components: [row] });
    await updatePanelConfig(guild.id, 'sclad_status_panel', {
      title: '📦 Состояние склада',
      channel_id: targetCh.id,
      message_id: sentMsg.id
    });

    return interaction.update({ content: `✅ Панель состояния склада опубликована в ${targetCh}!`, components: [] });
  }

  // ================= 2. КНОПКА "ОБНОВИТЬ СКЛАД" НА САМОЙ ПАНЕЛИ =================
  if (interaction.isButton() && customId === 'sc_update_start') {
    const canEdit =
      member.permissions.has('Administrator') || (await hasPermission(member, 'perm_leader_staff'));

    if (!canEdit) {
      return interaction.reply({
        content: '⛔ Обновлять состояние склада может только **Leader Staff** или Администратор.',
        flags: MessageFlags.Ephemeral
      });
    }

    const config = await getGuildConfig(guild.id);
    const items = Array.isArray(config?.sclad_items) ? config.sclad_items : [];
    if (!items.length) {
      return interaction.reply({ content: '📭 На складе пока нет позиций.', flags: MessageFlags.Ephemeral });
    }

    const menu = new StringSelectMenuBuilder()
      .setCustomId('sc_pick_pos')
      .setPlaceholder('Выбери позицию для изменения статуса...')
      .addOptions(
        items.slice(0, 25).map((item, idx) => ({
          label: `${item.name} (${item.status === 'need' ? 'Не хватает' : 'В наличии'})`,
          value: String(idx),
          emoji: item.status === 'need' ? '❌' : '✅'
        }))
      );

    return interaction.reply({
      content: '🔄 **Обновление склада:** выбери позицию:',
      components: [new ActionRowBuilder().addComponents(menu)],
      flags: MessageFlags.Ephemeral
    });
  }

  if (interaction.isStringSelectMenu() && customId === 'sc_pick_pos') {
    const idx = interaction.values[0];
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`sc_set_st:${idx}:need`).setLabel('Отметить: НЕ ХВАТАЕТ').setEmoji('❌').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId(`sc_set_st:${idx}:ok`).setLabel('Отметить: В НАЛИЧИИ').setEmoji('✅').setStyle(ButtonStyle.Success)
    );

    return interaction.update({
      content: 'Выбери новый статус для этой позиции:',
      components: [row]
    });
  }

  if (interaction.isButton() && customId.startsWith('sc_set_st:')) {
    const [, idx, newStatus] = customId.split(':');
    const modal = new ModalBuilder()
      .setCustomId(`sc_note_modal:${idx}:${newStatus}`)
      .setTitle('Примечание по складу');

    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('sc_note')
          .setLabel(newStatus === 'need' ? 'Сколько нужно? (например: 5000 пт / 200к)' : 'Примечание (необязательно)')
          .setStyle(TextInputStyle.Short)
          .setRequired(false)
      )
    );

    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId.startsWith('sc_note_modal:')) {
    const [, idxStr, newStatus] = customId.split(':');
    const idx = parseInt(idxStr, 10);
    const note = interaction.fields.getTextInputValue('sc_note').trim();

    const config = await getGuildConfig(guild.id);
    const items = Array.isArray(config?.sclad_items) ? [...config.sclad_items] : [];
        const targetItem = items[idx];

    if (!targetItem) {
      return interaction.reply({ content: '❌ Позиция не найдена.', flags: MessageFlags.Ephemeral });
    }

    const wasNeeded = targetItem.status === 'need';
    targetItem.status = newStatus;
    targetItem.amount_note = note;

    await updateGuildConfig(guild.id, 'sclad_items', null, items);
    await refreshScladMessage(guild);

    // Если позиция переведена из "не хватает" в "в наличии" — уведомляем ответственных в канале склада
    if (wasNeeded && newStatus === 'ok') {
      const panel = await getPanelConfig(guild.id, 'sclad_status_panel');
      const scladRoleId = config?.roles?.dept_sclad;
      if (panel?.channel_id) {
        const ch = await guild.channels.fetch(panel.channel_id).catch(() => null);
        if (ch && ch.isTextBased()) {
          await ch.send(
            `✅ ${scladRoleId ? `<@&${scladRoleId}>` : ''} Позиция склада **«${targetItem.name}»** пополнена и снова **в наличии**!`
          ).catch(() => null);
        }
      }
    }

    await sendLog(guild, 'staff_actions', {
      title: '📦 Обновлено состояние склада',
      color: newStatus === 'need' ? '#ED4245' : '#57F287',
      user,
      fields: [
        { name: 'Позиция', value: targetItem.name, inline: true },
        { name: 'Статус', value: newStatus === 'need' ? '❌ Не хватает' : '✅ В наличии', inline: true },
        { name: 'Примечание', value: note || '—', inline: true }
      ]
    });

    return interaction.reply({
      content: `✅ Статус позиции **«${targetItem.name}»** обновлён!`,
      flags: MessageFlags.Ephemeral
    });
  }

  // ================= 3. НОВОСТНОЙ МОДУЛЬ (СТИЛЬ AIR FAMQ) =================
  if (interaction.isButton() && customId === 'news_master_start') {
    const chPicker = new ChannelSelectMenuBuilder()
      .setCustomId('news_pick_ch')
      .setPlaceholder('Выбери канал для публикации новости...')
      .setChannelTypes([ChannelType.GuildText]);

    return interaction.reply({
      content: '📰 **Мастер новостей (Стиль Air Famq):** выбери канал для публикации:',
      components: [new ActionRowBuilder().addComponents(chPicker)],
      flags: MessageFlags.Ephemeral
    });
  }

  if (interaction.isChannelSelectMenu() && customId === 'news_pick_ch') {
    const chId = interaction.values[0];
    const modal = new ModalBuilder().setCustomId(`news_modal:${chId}`).setTitle('Публикация новости семьи');

    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('n_title').setLabel('Заголовок новости').setStyle(TextInputStyle.Short).setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('n_bullets')
          .setLabel('Пункты новости (каждый пункт с новой строки)')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('n_image')
          .setLabel('Ссылка на баннер/картинку сверху (URL)')
          .setStyle(TextInputStyle.Short)
          .setRequired(false)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('n_btn')
          .setLabel('Кнопка-ссылка: Название | https://... (необяз.)')
          .setStyle(TextInputStyle.Short)
          .setRequired(false)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('n_color')
          .setLabel('Цвет HEX (например #5865F2)')
          .setStyle(TextInputStyle.Short)
          .setValue('#5865F2')
          .setRequired(false)
      )
    );

    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId.startsWith('news_modal:')) {
    const chId = customId.split(':')[1];
    const targetCh = await guild.channels.fetch(chId).catch(() => null);
    if (!targetCh || !targetCh.isTextBased()) {
      return interaction.reply({ content: '❌ Канал не найден.', flags: MessageFlags.Ephemeral });
    }

    const title = interaction.fields.getTextInputValue('n_title').trim();
    const rawBullets = interaction.fields.getTextInputValue('n_bullets').trim();
    const imageUrl = interaction.fields.getTextInputValue('n_image').trim();
    const btnRaw = interaction.fields.getTextInputValue('n_btn').trim();
    const colorRaw = interaction.fields.getTextInputValue('n_color').trim();
    const validColor = /^#[0-9A-F]{6}$/i.test(colorRaw) ? colorRaw : '#5865F2';

    const bulletLines = rawBullets
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    const embed = new EmbedBuilder()
      .setTitle(`⚔️ ${title}`)
      .setDescription('▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬')
      .setColor(validColor)
      .setTimestamp();

    if (imageUrl.startsWith('http')) {
      embed.setImage(imageUrl);
    }

    bulletLines.slice(0, 20).forEach((line, idx) => {
      embed.addFields({
        name: `▸ Пункт #${idx + 1}`,
        value: line.slice(0, 1024),
        inline: false
      });
    });

    embed.addFields({
      name: '━━━━━━━━━━━━━━━━━━━━',
      value: '🔥 **Заявки открыты, набор идёт на сервер Orlando (18)**',
      inline: false
    });

    applyBotFooter(embed, client);

    const components = [];
    if (btnRaw.includes('|')) {
      const [bLabel, bUrl] = btnRaw.split('|').map((s) => s.trim());
      if (bLabel && bUrl?.startsWith('http')) {
        components.push(
          new ActionRowBuilder().addComponents(
            new ButtonBuilder().setLabel(bLabel.slice(0, 80)).setURL(bUrl).setStyle(ButtonStyle.Link)
          )
        );
      }
    }

    await targetCh.send({ content: '@everyone', embeds: [embed], components });
    return interaction.reply({ content: `✅ Новость успешно опубликована в ${targetCh}!`, flags: MessageFlags.Ephemeral });
  }
}
