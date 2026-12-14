import {
  EmbedBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ChannelSelectMenuBuilder,
  UserSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ChannelType,
  MessageFlags
} from 'discord.js';
import { supabase } from '../config/supabase.js';
import { getGuildConfig, applyBotFooter } from '../utils/configManager.js';
import { sendLog } from '../utils/logger.js';
import { hasPermission } from './rolesManager.js';

const activeEvents = new Map();

export async function handleEventsMapsInteraction(interaction) {
  const { customId, guild, user, member } = interaction;

  // ================= 1. СОЗДАНИЕ СБОРОВ (ОТДЕЛЬНО CAPT И RP / МП) =================
  if (interaction.isButton() && customId === 'event_create_start') {
    const canCreate = await hasPermission(member, 'perm_create_events');
    if (!canCreate) {
      return interaction.reply({ content: '⛔ У вас нет прав создавать сборы.', flags: MessageFlags.Ephemeral });
    }

    const menu = new StringSelectMenuBuilder()
      .setCustomId('ev_pick_type')
      .setPlaceholder('Выбери направление и тип мероприятия...')
      .addOptions(
        { label: '⚔️ CAPT-сбор: Капт / Бизвар (лимит мест + резерв)', value: 'adv:capt:Капт / Бизвар', emoji: '⚔️' },
        { label: '📦 CAPT-сбор: ВЗХ (лимит мест + резерв)', value: 'adv:capt:ВЗХ', emoji: '📦' },
        { label: '🎯 RP-сбор: Семейное МП (лимит мест + резерв)', value: 'adv:rp:Семейное МП', emoji: '🎯' },
        { label: '🪖 RP-сбор: ФЗ (лимит мест + резерв)', value: 'adv:rp:ФЗ', emoji: '🪖' },
        { label: '🪖 MCL-сбор (лимит мест + резерв)', value: 'adv:mcl:MCL-сбор', emoji: '🪖' },
        { label: '📢 Общий регрупп (без лимита мест)', value: 'common:Общий регрупп', emoji: '📢' }
      );

    return interaction.reply({
      content: '📣 **Создание сбора:** выбери направление и тип мероприятия:',
      components: [new ActionRowBuilder().addComponents(menu)],
      flags: MessageFlags.Ephemeral
    });
  }

  if (interaction.isStringSelectMenu() && customId === 'ev_pick_type') {
    const [categoryKey, eventType] = interaction.values[0].split(':');

    if (categoryKey === 'adv') {
      const [typeKey, evName] = eventType.split(':').length > 1
        ? [eventType.split(':')[0], eventType.split(':').slice(1).join(':')]
        : ['capt', eventType];
      const advModal = new ModalBuilder()
        .setCustomId(`ev2_modal:${typeKey}:${evName}`)
        .setTitle(`${evName.slice(0, 20)} — лимит мест`);
      advModal.addComponents(
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('ev_time').setLabel('Время сбора (например: 20:00 МСК)').setStyle(TextInputStyle.Short).setRequired(true)),
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('ev_place').setLabel('Место сбора и голосовой канал').setStyle(TextInputStyle.Short).setRequired(true)),
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('ev_info').setLabel('Доп. информация (дресс-код, ганы, задачи)').setStyle(TextInputStyle.Paragraph).setRequired(false)),
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('ev_slots').setLabel('Лимит мест (по умолчанию 25)').setStyle(TextInputStyle.Short).setValue('25').setRequired(false)),
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('ev_reserve').setLabel('Мест в резерве (по умолчанию 1)').setStyle(TextInputStyle.Short).setValue('1').setRequired(false))
      );
      return interaction.update({ content: null, components: [] }).then(() => interaction.followUp({ content: '⬇️ Заполни параметры сбора:', components: [], flags: MessageFlags.Ephemeral })).then(() => interaction.showModal(advModal)).catch(() => null);
    }

    const modal = new ModalBuilder()
      .setCustomId(`ev_modal:${categoryKey}:${eventType}`)
      .setTitle(`Сбор: ${eventType.slice(0, 30)}`);

    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('ev_time')
          .setLabel('Время сбора (например: 20:00 МСК)')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('ev_place')
          .setLabel('Место сбора и голосовой канал')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('ev_info')
          .setLabel('Доп. информация (дресс-код, ганы, задачи)')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(false)
      )
    );

    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId.startsWith('ev_modal:')) {
    const [, categoryKey, eventType] = customId.split(':');
    const time = interaction.fields.getTextInputValue('ev_time');
    const place = interaction.fields.getTextInputValue('ev_place');
    const info = interaction.fields.getTextInputValue('ev_info') || 'Быть в строю вовремя с полным закупом.';

    const config = await getGuildConfig(guild.id);
    const pubChId =
      categoryKey === 'capt'
        ? (config?.channels?.events_capt || config?.channels?.events_pub)
        : (config?.channels?.events_rp || config?.channels?.events_pub);

    if (!pubChId) {
      return interaction.reply({
        content: `❌ Канал для сборов **${categoryKey === 'capt' ? 'Capt' : 'RP / МП'}** не привязан в админ-панели (Служебные каналы -> 2. Сборы Capt/МП).`,
        flags: MessageFlags.Ephemeral
      });
    }

    const pubCh = await guild.channels.fetch(pubChId).catch(() => null);
    if (!pubCh || !pubCh.isTextBased()) {
      return interaction.reply({ content: '❌ Канал сборов не найден.', flags: MessageFlags.Ephemeral });
    }

    const allowedRoles = Array.isArray(config?.event_roles?.[categoryKey]) ? config.event_roles[categoryKey] : [];
    const rolePingText = allowedRoles.length ? allowedRoles.map((rId) => `<@&${rId}>`).join(' ') : '@everyone';
    const accessNote = allowedRoles.length
      ? allowedRoles.map((rId) => `<@&${rId}>`).join(', ')
      : 'Весь состав семьи';

    const embed = new EmbedBuilder()
      .setTitle(`📣 ОБЪЯВЛЕН СБОР: ${eventType.toUpperCase()}`)
      .setDescription(`${info}\n\n🔐 **Доступ к записи:** ${accessNote}`)
      .setColor(categoryKey === 'capt' ? '#ED4245' : '#5865F2')
      .addFields(
        { name: '⏰ Время сбора', value: `**${time}**`, inline: true },
        { name: '📍 Место / Войс', value: `**${place}**`, inline: true },
        { name: '👑 Собрал', value: `${user}`, inline: true },
        { name: '✅ Будут (0)', value: 'Пока никого', inline: true },
        { name: '⏳ Опоздают (0)', value: '—', inline: true },
        { name: '❌ Не смогут (0)', value: '—', inline: true }
      )
      .setTimestamp();

    applyBotFooter(embed);

    const row1 = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`ev_rsvp:${categoryKey}:yes`).setLabel('Я буду').setEmoji('✅').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`ev_rsvp:${categoryKey}:late`).setLabel('Опоздаю').setEmoji('⏳').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`ev_rsvp:${categoryKey}:no`).setLabel('Не смогу').setEmoji('❌').setStyle(ButtonStyle.Danger)
    );

    const row2 = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`ev_result:win:${user.id}`).setLabel('Выиграли').setEmoji('🏆').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`ev_result:loss:${user.id}`).setLabel('Проиграли').setEmoji('💀').setStyle(ButtonStyle.Danger)
    );

    const sentMsg = await pubCh.send({ content: rolePingText, embeds: [embed], components: [row1, row2] });
    activeEvents.set(sentMsg.id, { yes: new Set(), late: new Set(), no: new Set() });

    await sendLog(guild, 'events_log', {
      title: `📣 Создан сбор: ${eventType}`,
      color: '#5865F2',
      user,
      fields: [
        { name: 'Канал публикации', value: `${pubCh}`, inline: true },
        { name: 'Время', value: time, inline: true },
        { name: 'Место', value: place, inline: true }
      ]
    });

    return interaction.reply({
      content: `✅ Сбор успешно опубликован в канале ${pubCh}!`,
      flags: MessageFlags.Ephemeral
    });
  }

  // Живая отметка участников на сбор с проверкой ролей Capt / RP
  if (interaction.isButton() && customId.startsWith('ev_rsvp:')) {
    const parts = customId.split(':');
    const categoryKey = parts.length === 3 ? parts[1] : 'common';
    const choice = parts.length === 3 ? parts[2] : parts[1];

    const config = await getGuildConfig(guild.id);
    const allowedRoles = Array.isArray(config?.event_roles?.[categoryKey]) ? config.event_roles[categoryKey] : [];

    if (allowedRoles.length > 0 && !member.permissions.has('Administrator')) {
      const hasEventRole = member.roles.cache.some((r) => allowedRoles.includes(r.id));
      if (!hasEventRole) {
        return interaction.reply({
          content: `⛔ Запись на этот сбор доступна только участникам с ролями: ${allowedRoles.map((id) => `<@&${id}>`).join(', ')}.`,
          flags: MessageFlags.Ephemeral
        });
      }
    }

    let state = activeEvents.get(interaction.message.id);
    if (!state) {
      state = { yes: new Set(), late: new Set(), no: new Set() };
      activeEvents.set(interaction.message.id, state);
    }

    state.yes.delete(user.id);
    state.late.delete(user.id);
    state.no.delete(user.id);
    state[choice].add(user.id);

    const formatList = (set) => (set.size ? [...set].map((id) => `<@${id}>`).join('\n').slice(0, 1000) : '—');

    const oldEmbed = interaction.message.embeds[0];
    const updatedEmbed = EmbedBuilder.from(oldEmbed).setFields(
      oldEmbed.fields[0],
      oldEmbed.fields[1],
      oldEmbed.fields[2],
      { name: `✅ Будут (${state.yes.size})`, value: formatList(state.yes), inline: true },
      { name: `⏳ Опоздают (${state.late.size})`, value: formatList(state.late), inline: true },
      { name: `❌ Не смогут (${state.no.size})`, value: formatList(state.no), inline: true }
    );
    applyBotFooter(updatedEmbed);

    return interaction.update({ embeds: [updatedEmbed] });
  }

  // Подведение итогов сбора: Выиграли / Проиграли
  if (interaction.isButton() && customId.startsWith('ev_result:')) {
    const [, outcome, hostId] = customId.split(':');
    const canFinish =
      user.id === hostId ||
      member.permissions.has('Administrator') ||
      (await hasPermission(member, 'perm_create_events'));

    if (!canFinish) {
      return interaction.reply({
        content: '⛔ Отметить итог сбора может только организатор сбора или сотрудник с правом создания сборов.',
        flags: MessageFlags.Ephemeral
      });
    }

    const isWin = outcome === 'win';
    const oldEmbed = interaction.message.embeds[0];
    const state = activeEvents.get(interaction.message.id);
    const participantsCount = state ? state.yes.size : 0;

    const updatedEmbed = EmbedBuilder.from(oldEmbed)
      .setTitle(`${isWin ? '🏆 [ПОБЕДА]' : '💀 [ПОРАЖЕНИЕ]'} ${oldEmbed.title.replace(/^📣 ОБЪЯВЛЕН СБОР:\s*/i, '')}`)
      .setColor(isWin ? '#57F287' : '#992D22')
      .addFields({
        name: '🏁 Итог мероприятия',
        value: `${isWin ? '🏆 **ВЫИГРАЛИ**' : '💀 **ПРОИГРАЛИ**'} (Отметил: ${user})`,
        inline: false
      });

    applyBotFooter(updatedEmbed);
    activeEvents.delete(interaction.message.id);

    await interaction.update({ embeds: [updatedEmbed], components: [] });

        await sendLog(guild, 'events_log', {
      title: isWin ? '🏆 Итог сбора: ПОБЕДА' : '💀 Итог сбора: ПОРАЖЕНИЕ',
      color: isWin ? '#57F287' : '#ED4245',
      user,
      fields: [
        { name: 'Мероприятие', value: oldEmbed.title || 'Сбор', inline: true },
        { name: 'Отметил', value: `${user}`, inline: true },
        { name: 'Явка по плюсам', value: `${participantsCount} чел.`, inline: true }
      ]
    });
    return;
  }

  // ================= 1.5 ПРОДВИНУТЫЕ СБОРЫ MCL/CAPT (ЛИМИТ МЕСТ, РЕЗЕРВ) =================
  if (interaction.isModalSubmit() && customId.startsWith('ev2_modal:')) {
    const [, typeKey, eventType] = customId.split(':');
    const time = interaction.fields.getTextInputValue('ev_time').trim().slice(0, 60);
    const place = interaction.fields.getTextInputValue('ev_place').trim().slice(0, 100);
    const info = (interaction.fields.getTextInputValue('ev_info') || 'Быть в строю вовремя с полным закупом.').trim().slice(0, 1024);
    const slots = Math.min(50, Math.max(1, parseInt(interaction.fields.getTextInputValue('ev_slots') || '25', 10) || 25));
    const reserveSlots = Math.min(25, Math.max(0, parseInt(interaction.fields.getTextInputValue('ev_reserve') || '1', 10) || 1));

    const config = await getGuildConfig(guild.id);
    const pubChId = typeKey === 'rp'
      ? (config?.channels?.events_rp || config?.channels?.events_pub)
      : (config?.channels?.events_capt || config?.channels?.events_pub);
    if (!pubChId) {
      return interaction.reply({ content: `❌ Канал сборов ${typeKey === 'rp' ? 'RP / МП' : 'Capt'} не привязан в админ-панели.`, flags: MessageFlags.Ephemeral });
    }
    const pubCh = await guild.channels.fetch(pubChId).catch(() => null);
    if (!pubCh || !pubCh.isTextBased()) {
      return interaction.reply({ content: '❌ Канал сборов не найден.', flags: MessageFlags.Ephemeral });
    }

    const { count: prevCount } = await supabase
      .from('events')
      .select('id', { count: 'exact', head: true })
      .eq('guild_id', guild.id);

    const { data: evRow, error } = await supabase
      .from('events')
      .insert([{
        guild_id: guild.id,
        type: typeKey,
        title: eventType,
        time_text: time,
        place,
        info,
        slots,
        reserve_slots: reserveSlots,
        number: (prevCount || 0) + 1,
        status: 'open',
        list: [],
        reserve_list: [],
        history: [],
        host_id: user.id
      }])
      .select()
      .single();

    if (error || !evRow) {
      return interaction.reply({ content: '❌ Ошибка создания сбора (проверьте, что таблица events создана — см. sql/migrations.sql).', flags: MessageFlags.Ephemeral });
    }

    const allowedRoles = Array.isArray(typeKey === 'rp' ? (config?.event_roles?.rp || config?.event_roles?.capt) : config?.event_roles?.capt)
      ? (typeKey === 'rp' ? (config?.event_roles?.rp || config?.event_roles?.capt) : config?.event_roles?.capt)
      : [];
    const rolePingText = allowedRoles.length ? allowedRoles.map((rId) => `<@&${rId}>`).join(' ') : '';

    const embed = buildAdvancedEventEmbed(guild, evRow);
    const components = buildAdvancedEventComponents(evRow);

    const sentMsg = await pubCh.send({ content: rolePingText || null, embeds: [embed], components });
    await supabase.from('events').update({ message_id: sentMsg.id, channel_id: pubCh.id }).eq('id', evRow.id);

    await sendLog(guild, 'events_log', {
      title: `🪖 Создан сбор No${evRow.number}: ${eventType}`,
      color: '#5865F2',
      user,
      fields: [
        { name: 'Время', value: time, inline: true },
        { name: 'Место', value: place, inline: true },
        { name: 'Лимит', value: `${slots} + ${reserveSlots} резерв`, inline: true }
      ]
    });

    return interaction.reply({ content: `✅ Сбор No${evRow.number} «${eventType}» опубликован в ${pubCh} (лимит ${slots} + ${reserveSlots} резерв).`, flags: MessageFlags.Ephemeral });
  }

  async function loadEv2(interaction) {
    const { data: evRow } = await supabase
      .from('events')
      .select('*')
      .eq('message_id', interaction.message.id)
      .eq('guild_id', interaction.guild.id)
      .maybeSingle();
    return evRow || null;
  }

  if (interaction.isButton() && (customId === 'e2_join' || customId === 'e2_leave')) {
    const evRow = await loadEv2(interaction);
    if (!evRow) return interaction.reply({ content: '❌ Сбор не найден в базе.', flags: MessageFlags.Ephemeral });
    if (evRow.status !== 'open') return interaction.reply({ content: '🔒 Запись на этот сбор закрыта.', flags: MessageFlags.Ephemeral });

    const config = await getGuildConfig(guild.id);
    const allowedRoles = Array.isArray(config?.event_roles?.capt) ? config.event_roles.capt : [];
    if (allowedRoles.length && !member.permissions.has('Administrator')) {
      const ok = member.roles.cache.some((r) => allowedRoles.includes(r.id));
      if (!ok) return interaction.reply({ content: `⛔ Запись доступна только: ${allowedRoles.map((id) => `<@&${id}>`).join(', ')}`, flags: MessageFlags.Ephemeral });
    }

    const list = Array.isArray(evRow.list) ? [...evRow.list] : [];
    const reserveList = Array.isArray(evRow.reserve_list) ? [...evRow.reserve_list] : [];
    const history = Array.isArray(evRow.history) ? [...evRow.history] : [];

    if (customId === 'e2_join') {
      if (list.some((e) => e.id === user.id) || reserveList.some((e) => e.id === user.id)) {
        return interaction.reply({ content: '⚠️ Вы уже записаны на этот сбор.', flags: MessageFlags.Ephemeral });
      }
      const entry = { id: user.id, name: member.displayName, role: member.roles.highest?.name || '—' };
      let where = 'list';
      if (list.length >= evRow.slots) {
        if (reserveList.length >= (evRow.reserve_slots || 0)) {
          return interaction.reply({ content: `❌ Места и резерв заполнены (${evRow.slots}+${evRow.reserve_slots}).`, flags: MessageFlags.Ephemeral });
        }
        reserveList.push(entry);
        where = 'reserve';
      } else {
        list.push(entry);
      }
      history.push({ t: 'join', id: user.id, where });
      await supabase.from('events').update({ list, reserve_list: reserveList, history }).eq('id', evRow.id);
      const fresh = { ...evRow, list, reserve_list: reserveList, history };
      return interaction.update({ embeds: [buildAdvancedEventEmbed(guild, fresh)], components: buildAdvancedEventComponents(fresh) });
    }

    const before = list.length + reserveList.length;
    const newList = list.filter((e) => e.id !== user.id);
    const newReserve = reserveList.filter((e) => e.id !== user.id);
    if (list.length + reserveList.length === before && newList.length === list.length && newReserve.length === reserveList.length) {
      return interaction.reply({ content: '⚠️ Вы не записаны на этот сбор.', flags: MessageFlags.Ephemeral });
    }
    history.push({ t: 'leave', id: user.id });
    await supabase.from('events').update({ list: newList, reserve_list: newReserve, history }).eq('id', evRow.id);
    const fresh = { ...evRow, list: newList, reserve_list: newReserve, history };
    return interaction.update({ embeds: [buildAdvancedEventEmbed(guild, fresh)], components: buildAdvancedEventComponents(fresh) });
  }

  const isEv2Control = (id) => ['e2_close', 'e2_remind', 'e2_voice', 'e2_ping_online', 'e2_move', 'e2_undolast', 'e2_editlist', 'e2_gift', 'e2_finish'].includes(id);
  if (interaction.isButton() && isEv2Control(customId)) {
    const evRow = await loadEv2(interaction);
    if (!evRow) return interaction.reply({ content: '❌ Сбор не найден в базе.', flags: MessageFlags.Ephemeral });

    const isHost = user.id === evRow.host_id;
    const isStaff = member.permissions.has('Administrator') || (await hasPermission(member, 'perm_create_events'));
    if (!isHost && !isStaff) {
      return interaction.reply({ content: '⛔ Управление сбором доступно только его создателю и Leader Staff.', flags: MessageFlags.Ephemeral });
    }

    const list = Array.isArray(evRow.list) ? [...evRow.list] : [];
    const reserveList = Array.isArray(evRow.reserve_list) ? [...evRow.reserve_list] : [];
    const history = Array.isArray(evRow.history) ? [...evRow.history] : [];
    const allSigned = [...list, ...reserveList];

    if (customId === 'e2_close') {
      const newStatus = evRow.status === 'open' ? 'closed' : 'open';
      await supabase.from('events').update({ status: newStatus }).eq('id', evRow.id);
      const fresh = { ...evRow, status: newStatus };
      return interaction.update({ embeds: [buildAdvancedEventEmbed(guild, fresh)], components: buildAdvancedEventComponents(fresh) });
    }

    if (customId === 'e2_remind') {
      let sent = 0;
      for (const e of allSigned) {
        const m = await guild.members.fetch(e.id).catch(() => null);
        if (m) {
          await m.send(`⏰ **Напоминание о сборе No${evRow.number} (${evRow.title})!**\n⏰ Время: **${evRow.time_text}**\n📍 Место: **${evRow.place}**`).catch(() => null);
          sent++;
        }
      }
      return interaction.reply({ content: `📨 Напоминание отправлено: ${sent} чел.`, flags: MessageFlags.Ephemeral });
    }

    if (customId === 'e2_voice') {
      const inVoice = [];
      for (const e of allSigned) {
        const m = await guild.members.fetch(e.id).catch(() => null);
        if (m?.voice.channelId) inVoice.push(`• <@${e.id}> — <#${m.voice.channelId}>`);
      }
      const embed = new EmbedBuilder()
        .setTitle('🎙 Кто в войсе (из записанных)')
        .setDescription(inVoice.length ? inVoice.join('\n').slice(0, 4000) : 'Никто из записанных сейчас не в голосовом канале.')
        .setColor('#5865F2');
      applyBotFooter(embed, guild.client);
      return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }

    if (customId === 'e2_ping_online') {
      const online = [];
      for (const e of allSigned) {
        const m = await guild.members.fetch(e.id).catch(() => null);
        if (m?.presence?.status === 'online' || m?.presence?.status === 'idle') online.push(`<@${e.id}>`);
      }
      if (!online.length) {
        return interaction.reply({ content: '❌ Среди записанных нет никого в сети.', flags: MessageFlags.Ephemeral });
      }
      await interaction.channel.send({ content: `🔔 **Оповещение по сбору No${evRow.number} (${evRow.time_text}):** ${online.join(' ').slice(0, 1900)}` });
      return interaction.reply({ content: `✅ Оповещено (online/idle): ${online.length} чел.`, flags: MessageFlags.Ephemeral });
    }

    if (customId === 'e2_move') {
      const picker = new ChannelSelectMenuBuilder()
        .setCustomId(`e2_move_ch:${evRow.id}`)
        .setPlaceholder('Куда перенести записанных из войса...')
        .setChannelTypes([ChannelType.GuildVoice]);
      return interaction.reply({ content: '🔀 Выбери голосовой канал для переноса:', components: [new ActionRowBuilder().addComponents(picker)], flags: MessageFlags.Ephemeral });
    }

    if (customId === 'e2_undolast') {
      const last = history.pop();
      if (!last) return interaction.reply({ content: '❌ Нечего откатывать — действий не было.', flags: MessageFlags.Ephemeral });

      if (last.t === 'join') {
        if (last.where === 'reserve') {
          const idx = reserveList.findIndex((e) => e.id === last.id);
          if (idx !== -1) reserveList.splice(idx, 1);
        } else {
          const idx = list.findIndex((e) => e.id === last.id);
          if (idx !== -1) list.splice(idx, 1);
        }
      } else {
        const target = list.length < evRow.slots ? list : reserveList;
        const m = await guild.members.fetch(last.id).catch(() => null);
        target.push({ id: last.id, name: m?.displayName || last.id, role: m?.roles?.highest?.name || '—' });
      }

      await supabase.from('events').update({ list, reserve_list: reserveList, history }).eq('id', evRow.id);
      const fresh = { ...evRow, list, reserve_list: reserveList, history };
      await interaction.update({ embeds: [buildAdvancedEventEmbed(guild, fresh)], components: buildAdvancedEventComponents(fresh) });
      return interaction.followUp({ content: `↩️ Откатено последнее действие (${last.t}).`, flags: MessageFlags.Ephemeral });
    }

    if (customId === 'e2_editlist') {
      if (!allSigned.length) return interaction.reply({ content: '📋 Список пуст.', flags: MessageFlags.Ephemeral });
      const menu = new StringSelectMenuBuilder()
        .setCustomId(`e2_del_pick:${evRow.id}`)
        .setPlaceholder('Удалить участника из списка...')
        .addOptions(allSigned.slice(0, 25).map((e, i) => ({
          label: `${i + 1}. ${e.name || e.id}`.slice(0, 100),
          value: String(e.id)
        })));
      const addUser = new UserSelectMenuBuilder()
        .setCustomId(`e2_add_pick:${evRow.id}`)
        .setPlaceholder('...или добавить участника вручную')
        .setMaxValues(5);
      return interaction.reply({
        content: '✏️ **Изменение списка:** удаляйте через меню или добавляйте вручную (добавленные идут в конец списка/резерва):',
        components: [new ActionRowBuilder().addComponents(menu), new ActionRowBuilder().addComponents(addUser)],
        flags: MessageFlags.Ephemeral
      });
    }

    if (customId === 'e2_gift') {
      if (evRow.gift_given) return interaction.reply({ content: '🎁 Подарок за этот сбор уже выдан.', flags: MessageFlags.Ephemeral });
      if (!list.length) return interaction.reply({ content: '📋 В основном составе никого нет.', flags: MessageFlags.Ephemeral });
      const modal = new ModalBuilder().setCustomId(`e2_gift_modal:${evRow.id}`).setTitle('Выдача подарка составу');
      modal.addComponents(
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('g_points').setLabel('Баллы каждому участнику (число, 0 = нет)').setStyle(TextInputStyle.Short).setValue('0').setRequired(true)),
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('g_role').setLabel('Роль (упоминание @роль или ID, пусто = нет)').setStyle(TextInputStyle.Short).setRequired(false)),
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('g_note').setLabel('Подпись к награде (необязательно)').setStyle(TextInputStyle.Short).setRequired(false))
      );
      return interaction.showModal(modal);
    }

    if (customId === 'e2_finish') {
      const menu = new StringSelectMenuBuilder()
        .setCustomId(`e2_result:${evRow.id}`)
        .setPlaceholder('Итог сбора...')
        .addOptions([
          { label: '🏆 Победа', value: 'win' },
          { label: '💀 Поражение', value: 'loss' }
        ]);
      return interaction.reply({ content: '🏁 Подведите итог сбора:', components: [new ActionRowBuilder().addComponents(menu)], flags: MessageFlags.Ephemeral });
    }
  }

  if (interaction.isChannelSelectMenu() && customId.startsWith('e2_move_ch:')) {
    const evId = customId.split(':')[1];
    const chId = interaction.values[0];
    const { data: evRow } = await supabase.from('events').select('*').eq('id', evId).single();
    if (!evRow) return interaction.update({ content: '❌ Сбор не найден.', components: [] });

    const allSigned = [...(evRow.list || []), ...(evRow.reserve_list || [])];
    let moved = 0;
    const notInVoice = [];
    for (const e of allSigned) {
      const m = await guild.members.fetch(e.id).catch(() => null);
      if (m?.voice.channelId) {
        try {
          await m.voice.setChannel(chId);
          moved++;
          await new Promise((r) => setTimeout(r, 400));
        } catch { /* нет прав */ }
      } else {
        notInVoice.push(`<@${e.id}>`);
      }
    }

    await interaction.channel.send({
      content: `🔀 **Перенос на сбор No${evRow.number}:** в <#${chId}> перемещено **${moved}** чел.` +
        (notInVoice.length ? `\n⚠️ Не в войсе (передите сами): ${notInVoice.join(' ').slice(0, 1500)}` : '')
    }).catch(() => null);
    return interaction.update({ content: `✅ Перенесено: ${moved}.`, components: [] });
  }

  if (interaction.isStringSelectMenu() && (customId.startsWith('e2_del_pick:') || customId.startsWith('e2_add_pick:') || customId.startsWith('e2_result:'))) {
    const evId = customId.split(':')[1];

    if (customId.startsWith('e2_result:')) {
      const outcome = interaction.values[0];
      const { data: evRow } = await supabase.from('events').select('*').eq('id', evId).single();
      if (!evRow) return interaction.update({ content: '❌ Сбор не найден.', components: [] });
      await supabase.from('events').update({ status: 'finished', result: outcome }).eq('id', evId);

      const ch = evRow.channel_id ? await guild.channels.fetch(evRow.channel_id).catch(() => null) : null;
      const msg = ch && evRow.message_id ? await ch.messages.fetch(evRow.message_id).catch(() => null) : null;
      if (msg) {
        const updated = EmbedBuilder.from(msg.embeds[0])
          .setTitle(`${outcome === 'win' ? '🏆 [ПОБЕДА]' : '💀 [ПОРАЖЕНИЕ]'} Сбор No${evRow.number}: ${evRow.title}`)
          .setColor(outcome === 'win' ? '#57F287' : '#992D22')
          .addFields({ name: '🏁 Итог', value: `Отметил: ${user} • Явка: ${(evRow.list || []).length + (evRow.reserve_list || []).length} чел.`, inline: false });
        applyBotFooter(updated, guild.client);
        await msg.edit({ embeds: [updated], components: [] }).catch(() => null);
      }

      await sendLog(guild, 'events_log', {
        title: outcome === 'win' ? `🏆 Сбор No${evRow.number}: ПОБЕДА` : `💀 Сбор No${evRow.number}: ПОРАЖЕНИЕ`,
        color: outcome === 'win' ? '#57F287' : '#ED4245',
        user,
        fields: [
          { name: 'Мероприятие', value: evRow.title, inline: true },
          { name: 'Явка', value: `${(evRow.list || []).length + (evRow.reserve_list || []).length} чел.`, inline: true }
        ]
      });
      return interaction.update({ content: '✅ Итог записан, сбор завершён.', components: [] });
    }

    const { data: evRow } = await supabase.from('events').select('*').eq('id', evId).single();
    if (!evRow) return interaction.update({ content: '❌ Сбор не найден.', components: [] });
    const list = Array.isArray(evRow.list) ? [...evRow.list] : [];
    const reserveList = Array.isArray(evRow.reserve_list) ? [...evRow.reserve_list] : [];
    const history = Array.isArray(evRow.history) ? [...evRow.history] : [];

    if (customId.startsWith('e2_del_pick:')) {
      const targetId = interaction.values[0];
      const before = list.length + reserveList.length;
      const newList = list.filter((e) => e.id !== targetId);
      const newReserve = reserveList.filter((e) => e.id !== targetId);
      if (list.length + reserveList.length === before && newList.length === list.length && newReserve.length === reserveList.length) {
        return interaction.update({ content: '⚠️ Участник не найден в списке.', components: [] });
      }
      history.push({ t: 'leave', id: targetId });
      await supabase.from('events').update({ list: newList, reserve_list: newReserve, history }).eq('id', evId);
      const fresh = { ...evRow, list: newList, reserve_list: newReserve, history };
      await interaction.update({ content: `✅ Участник <@${targetId}> удалён.`, components: [] });
      const ch = evRow.channel_id ? await guild.channels.fetch(evRow.channel_id).catch(() => null) : null;
      const msg = ch && evRow.message_id ? await ch.messages.fetch(evRow.message_id).catch(() => null) : null;
      if (msg) await msg.edit({ embeds: [buildAdvancedEventEmbed(guild, fresh)], components: buildAdvancedEventComponents(fresh) }).catch(() => null);
      return;
    }

    const m = await guild.members.fetch(interaction.values[0]).catch(() => null);
    if (!m) return interaction.update({ content: '❌ Участник не найден на сервере.', components: [] });
    const entry = { id: m.id, name: m.displayName, role: m.roles.highest?.name || '—' };
    if (list.some((e) => e.id === m.id) || reserveList.some((e) => e.id === m.id)) {
      return interaction.update({ content: '⚠️ Уже в списке.', components: [] });
    }
    if (list.length < evRow.slots) list.push(entry);
    else reserveList.push(entry);
    history.push({ t: 'join', id: m.id, where: list.length <= evRow.slots && !reserveList.includes(entry) ? 'list' : 'reserve' });
    await supabase.from('events').update({ list, reserve_list: reserveList, history }).eq('id', evId);
    const fresh = { ...evRow, list, reserve_list: reserveList, history };
    await interaction.update({ content: `✅ <@${m.id}> добавлен.`, components: [] });
    const ch = evRow.channel_id ? await guild.channels.fetch(evRow.channel_id).catch(() => null) : null;
    const msg = ch && evRow.message_id ? await ch.messages.fetch(evRow.message_id).catch(() => null) : null;
    if (msg) await msg.edit({ embeds: [buildAdvancedEventEmbed(guild, fresh)], components: buildAdvancedEventComponents(fresh) }).catch(() => null);
    return;
  }

  if (interaction.isModalSubmit() && customId.startsWith('e2_gift_modal:')) {
    const evId = customId.split(':')[1];
    const points = Math.max(0, parseInt(interaction.fields.getTextInputValue('g_points') || '0', 10) || 0);
    const roleRaw = interaction.fields.getTextInputValue('g_role').trim();
    const note = interaction.fields.getTextInputValue('g_note').trim().slice(0, 200);
    const roleId = roleRaw.match(/\d{17,20}/)?.[0] || null;

    const { data: evRow } = await supabase.from('events').select('*').eq('id', evId).single();
    if (!evRow) return interaction.reply({ content: '❌ Сбор не найден.', flags: MessageFlags.Ephemeral });

    for (const e of evRow.list || []) {
      if (points > 0) {
        const { data: uRow } = await supabase.from('users').select('points').eq('guild_id', guild.id).eq('discord_id', e.id).maybeSingle();
        if (uRow) {
          await supabase.from('users').update({ points: (uRow.points || 0) + points }).eq('guild_id', guild.id).eq('discord_id', e.id);
        } else {
          await supabase.from('users').insert([{ guild_id: guild.id, discord_id: e.id, points }]);
        }
      }
      if (roleId) {
        const m = await guild.members.fetch(e.id).catch(() => null);
        if (m) await m.roles.add(roleId).catch(() => null);
      }
    }

    await supabase.from('events').update({ gift_given: true, gift_note: `${points} б.` + (roleId ? ` + <@&${roleId}>` : '') + (note ? ` — ${note}` : '') }).eq('id', evId);

    await interaction.channel.send({
      content: `🎁 **Награда за сбор No${evRow.number} выдана составу (${(evRow.list || []).length} чел.):** ` +
        `${points > 0 ? `+${points} баллов каждому` : ''}${roleId ? ` + роль <@&${roleId}>` : ''}${note ? ` — _${note}_` : ''}\n` +
        (evRow.list || []).map((e) => `<@${e.id}>`).join(' ').slice(0, 1800)
    }).catch(() => null);

    await sendLog(guild, 'events_log', {
      title: `🎁 Подарок за сбор No${evRow.number}`,
      color: '#FEE75C',
      user,
      fields: [
        { name: 'Награда', value: `${points} б.${roleId ? ` + <@&${roleId}>` : ''}`, inline: true },
        { name: 'Получателей', value: `${(evRow.list || []).length}`, inline: true }
      ]
    });
    return interaction.reply({ content: '✅ Подарок выдан составу!', flags: MessageFlags.Ephemeral });
  }

  // ================= 2. КАРТЫ КАПТОВ (АДМИНКА И КАТАЛОГ) =================
  if (interaction.isButton() && customId === 'adm_maps') {
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('mp_add_modal').setLabel('Добавить карту').setEmoji('➕').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId('mp_del_menu').setLabel('Удалить карту').setEmoji('🗑️').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId('mp_pub_channel').setLabel('Опубликовать каталог карт').setEmoji('📤').setStyle(ButtonStyle.Primary)
    );

    return interaction.reply({
      content: '🗺️ **Управление картами каптов:** выбери действие:',
      components: [row],
      flags: MessageFlags.Ephemeral
    });
  }

  if (interaction.isButton() && customId === 'mp_add_modal') {
    const modal = new ModalBuilder().setCustomId('mp_add_submit').setTitle('Добавление карты каптов');
    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('m_name').setLabel('Название карты (например: Стройка / Порт)').setStyle(TextInputStyle.Short).setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('m_img').setLabel('Прямая ссылка на фото карты (https://...)').setStyle(TextInputStyle.Short).setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('m_desc').setLabel('Позиции / Колл-ауты / Тактика').setStyle(TextInputStyle.Paragraph).setRequired(false)
      )
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId === 'mp_add_submit') {
    const map_name = interaction.fields.getTextInputValue('m_name');
    const image_url = interaction.fields.getTextInputValue('m_img').trim();
    const description = interaction.fields.getTextInputValue('m_desc') || 'Стандартная тактика и позиции.';

    if (!image_url.startsWith('http')) {
      return interaction.reply({ content: '❌ Укажи корректную ссылку на изображение (http/https).', flags: MessageFlags.Ephemeral });
    }

    await supabase.from('capt_maps').insert([{ guild_id: guild.id, map_name, image_url, description }]);
    return interaction.reply({ content: `✅ Карта **«${map_name}»** добавлена в базу!`, flags: MessageFlags.Ephemeral });
  }

  if (interaction.isButton() && customId === 'mp_del_menu') {
    const { data: maps } = await supabase.from('capt_maps').select('*').eq('guild_id', guild.id);
    if (!maps?.length) return interaction.reply({ content: '📭 Список карт пуст.', flags: MessageFlags.Ephemeral });

    const menu = new StringSelectMenuBuilder()
      .setCustomId('mp_del_confirm')
      .setPlaceholder('Выбери карту для удаления...')
      .addOptions(maps.slice(0, 25).map((m) => ({ label: m.map_name, value: String(m.id), emoji: '🗺️' })));

    return interaction.update({ content: '🗑️ Выбери карту для удаления:', components: [new ActionRowBuilder().addComponents(menu)] });
  }

  if (interaction.isStringSelectMenu() && customId === 'mp_del_confirm') {
    const id = parseInt(interaction.values[0], 10);
    await supabase.from('capt_maps').delete().eq('id', id);
    return interaction.update({ content: '✅ Карта удалена.', components: [] });
  }

  if (interaction.isButton() && customId === 'mp_pub_channel') {
    const chPicker = new ChannelSelectMenuBuilder()
      .setCustomId('mp_pub_send')
      .setPlaceholder('Выбери канал для каталога карт каптов...')
      .setChannelTypes([ChannelType.GuildText]);

    return interaction.update({ content: '📤 Выбери канал для публикации карт:', components: [new ActionRowBuilder().addComponents(chPicker)] });
  }

  if (interaction.isChannelSelectMenu() && customId === 'mp_pub_send') {
    const chId = interaction.values[0];
    const targetCh = await guild.channels.fetch(chId).catch(() => null);
    const { data: maps } = await supabase.from('capt_maps').select('*').eq('guild_id', guild.id);

    if (!maps?.length) {
      return interaction.update({ content: '❌ Сначала добавь хотя бы одну карту через «Добавить карту».', components: [] });
    }

    const menu = new StringSelectMenuBuilder()
      .setCustomId('mp_view_select')
      .setPlaceholder('🗺️ Выбери карту капта для просмотра...')
      .addOptions(maps.slice(0, 25).map((m) => ({ label: m.map_name, value: String(m.id), emoji: '🗺️' })));

    const embed = new EmbedBuilder()
      .setTitle('🗺️ Карты и тактики Capt состава')
      .setDescription('Выбери нужную локацию из меню ниже, чтобы открыть схему позиций и обозначений.')
      .setColor('#ED4245');

    applyBotFooter(embed);

    await targetCh.send({ embeds: [embed], components: [new ActionRowBuilder().addComponents(menu)] });
    return interaction.update({ content: `✅ Каталог карт опубликован в ${targetCh}!`, components: [] });
  }

  if (interaction.isStringSelectMenu() && customId === 'mp_view_select') {
    const mapId = interaction.values[0];
    const { data: map } = await supabase.from('capt_maps').select('*').eq('id', mapId).single();
    if (!map) return interaction.reply({ content: '❌ Карта не найдена.', flags: MessageFlags.Ephemeral });

    const embed = new EmbedBuilder()
      .setTitle(`🗺️ Карта: ${map.map_name}`)
      .setDescription(map.description || '')
      .setImage(map.image_url)
      .setColor('#ED4245');

    applyBotFooter(embed);

    return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  }
}


// ================= ХЕЛПЕРЫ ПРОДВИНУТЫХ СБОРОВ =================
function buildAdvancedEventEmbed(guild, evRow) {
  const list = Array.isArray(evRow.list) ? evRow.list : [];
  const reserveList = Array.isArray(evRow.reserve_list) ? evRow.reserve_list : [];
  const total = evRow.slots + (evRow.reserve_slots || 0);
  const filled = list.length + reserveList.length;

  const statusMap = {
    open: '🟢 Запись открыта',
    closed: '🔒 Запись закрыта',
    finished: evRow.result === 'win' ? '🏁 Завершён — победа' : '🏁 Завершён'
  };

  const composeLines = list.length
    ? list.map((e, i) => `${String(i + 1).padStart(2, '0')}. <@${e.id}> — ${e.name || '—'}${e.role ? ` — ${e.role}` : ''}`).join('\n').slice(0, 1024)
    : '_Пока никто не записался._';

  const reserveLines = reserveList.length
    ? reserveList.map((e, i) => `R${i + 1}. <@${e.id}> — ${e.name || '—'}`).join('\n').slice(0, 1024)
    : '_Резерв пуст._';

  const embed = new EmbedBuilder()
    .setTitle(`🪖 Сбор No${evRow.number}: ${evRow.title}`)
    .setColor(evRow.status === 'open' ? '#5865F2' : evRow.status === 'closed' ? '#F1C40F' : (evRow.result === 'win' ? '#57F287' : '#992D22'))
    .addFields(
      { name: '⏰ Время', value: evRow.time_text || '—', inline: true },
      { name: '📍 Место', value: evRow.place || '—', inline: true },
      { name: '👑 Собрал', value: `<@${evRow.host_id}>`, inline: true },
      { name: `🎫 Места (${list.length}/${evRow.slots})`, value: composeLines, inline: false },
      { name: `🪑 Резерв (${reserveList.length}/${evRow.reserve_slots || 0})`, value: reserveLines, inline: false },
      { name: '📋 Информация', value: evRow.info || '—', inline: false },
      { name: 'Заполненность', value: `👥 ${filled}/${total} • ${statusMap[evRow.status] || statusMap.open}`, inline: false }
    );

  if (evRow.gift_note) {
    embed.addFields({ name: '🎁 Награда', value: evRow.gift_note, inline: false });
  }

  applyBotFooter(embed);
  return embed;
}

function buildAdvancedEventComponents(evRow) {
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('e2_join').setLabel('Записаться').setStyle(ButtonStyle.Success).setEmoji('✅'),
    new ButtonBuilder().setCustomId('e2_leave').setLabel('Выйти').setStyle(ButtonStyle.Danger).setEmoji('🚪')
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('e2_close').setLabel(evRow.status === 'open' ? 'Закрыть запись' : 'Открыть запись').setStyle(ButtonStyle.Secondary).setEmoji('🔒'),
    new ButtonBuilder().setCustomId('e2_remind').setLabel('Напомнить').setStyle(ButtonStyle.Secondary).setEmoji('📨'),
    new ButtonBuilder().setCustomId('e2_voice').setLabel('Кто в войсе').setStyle(ButtonStyle.Secondary).setEmoji('🎙'),
    new ButtonBuilder().setCustomId('e2_ping_online').setLabel('Оповестить online').setStyle(ButtonStyle.Secondary).setEmoji('🔔')
  );

  const row3 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('e2_move').setLabel('Перенос').setStyle(ButtonStyle.Primary).setEmoji('🔀'),
    new ButtonBuilder().setCustomId('e2_undolast').setLabel('Откат').setStyle(ButtonStyle.Secondary).setEmoji('↩️'),
    new ButtonBuilder().setCustomId('e2_editlist').setLabel('Изменить список').setStyle(ButtonStyle.Secondary).setEmoji('✏️'),
    new ButtonBuilder().setCustomId('e2_gift').setLabel('Подарок').setStyle(ButtonStyle.Success).setEmoji('🎁'),
    new ButtonBuilder().setCustomId('e2_finish').setLabel('Итог').setStyle(ButtonStyle.Danger).setEmoji('🏁')
  );

  return evRow.status === 'finished' ? [row1] : [row1, row2, row3];
}
