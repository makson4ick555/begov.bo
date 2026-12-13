import {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ChannelType,
  PermissionFlagsBits,
  MessageFlags
} from 'discord.js';
import { supabase } from '../config/supabase.js';
import { getGuildConfig, applyBotFooter } from '../utils/configManager.js';
import { sendLog } from '../utils/logger.js';
import { hasPermission } from './rolesManager.js';

export async function handleTicketsCheatInteraction(interaction) {
  const { customId, guild, user, member, client } = interaction;

  // =========================================================================
  // 1. МОДУЛЬ CHEAT HUNTER (ПРОВЕРКА НА ЧИТЫ)
  // =========================================================================
  if (interaction.isButton() && customId === 'ch_request_start') {
    // Проверка 1: нет ли активной заявки (status='pending')
    const { data: activeCheck } = await supabase
      .from('tickets_and_reports')
      .select('id')
      .eq('guild_id', guild.id)
      .eq('user_id', user.id)
      .eq('report_type', 'cheat_check')
      .eq('status', 'pending')
      .maybeSingle();

    if (activeCheck) {
      return interaction.reply({
        content: `⚠️ У вас уже есть активная заявка на проверку (**#${activeCheck.id}**). Можно подать только одну заявку за раз.`,
        flags: MessageFlags.Ephemeral
      });
    }

    // Проверка 2: открыты ли личные сообщения у участника
    try {
      const dmChannel = await user.createDM();
      await dmChannel.sendTyping();
    } catch {
      return interaction.reply({
        content: '❌ У вас закрыты личные сообщения! Откройте ЛС в настройках конфиденциальности сервера и нажмите кнопку снова.',
        flags: MessageFlags.Ephemeral
      });
    }

    const modal = new ModalBuilder()
      .setCustomId('ch_submit_modal')
      .setTitle('Запрос на проверку (Cheat Hunter)');

    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('ch_time')
          .setLabel('Удобное время по МСК')
          .setPlaceholder('Например: 20:30, 20–22 или завтра после 18:00')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('ch_comment')
          .setLabel('Комментарий (необязательно)')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(false)
      )
    );

    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId === 'ch_submit_modal') {
    const timeStr = interaction.fields.getTextInputValue('ch_time').trim();
    const comment = interaction.fields.getTextInputValue('ch_comment').trim() || 'Без комментария';

    const config = await getGuildConfig(guild.id);
    const reviewChId = config?.channels?.cheat_review;
    if (!reviewChId) {
      return interaction.reply({
        content: '❌ Канал проверяющих Cheat Hunter ещё не привязан в админ-панели.',
        flags: MessageFlags.Ephemeral
      });
    }

    // Повторная проверка ЛС при отправке
    try {
      await user.send(`🛡️ Ваша заявка на проверку в семье **${guild.name}** принята в обработку! Ожидайте приглашения от проверяющего.`);
    } catch {
      return interaction.reply({
        content: '❌ Бот не смог отправить вам сообщение в ЛС. Откройте ЛС и попробуйте снова.',
        flags: MessageFlags.Ephemeral
      });
    }

    const { data: ticket, error } = await supabase
      .from('tickets_and_reports')
      .insert([{
        guild_id: guild.id,
        user_id: user.id,
        report_type: 'cheat_check',
        status: 'pending',
        payload: { timeStr, comment, claimedBy: null }
      }])
      .select()
      .single();

    if (error || !ticket) {
      return interaction.reply({ content: '❌ Ошибка сохранения заявки в БД.', flags: MessageFlags.Ephemeral });
    }

    const reviewCh = await guild.channels.fetch(reviewChId).catch(() => null);
    if (reviewCh && reviewCh.isTextBased()) {
      const embed = new EmbedBuilder()
        .setTitle(`🛡️ Запрос на проверку #${ticket.id} (Cheat Hunter)`)
        .setColor('#FEE75C')
        .setThumbnail(user.displayAvatarURL())
        .addFields(
          { name: '👤 Участник', value: `${user} (\`${member.displayName}\`)`, inline: true },
          { name: '⏰ Удобное время (МСК)', value: `**${timeStr}**`, inline: true },
          { name: '👮 Проверяющий', value: '*Ожидает назначения*', inline: true },
          { name: '💬 Комментарий', value: comment.slice(0, 1024), inline: false }
        )
        .setTimestamp();

      applyBotFooter(embed, client);

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`ch_claim:${ticket.id}`).setLabel('Взять в работу').setEmoji('🛠').setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId(`ch_verdict:clean:${ticket.id}`).setLabel('Проверено: чист').setEmoji('✅').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`ch_verdict:cheats:${ticket.id}`).setLabel('Проверено: читы').setEmoji('🚫').setStyle(ButtonStyle.Danger)
      );

      const chRoleId = config?.roles?.cheat_hunter;
      const sentMsg = await reviewCh.send({
        content: chRoleId ? `<@&${chRoleId}>` : '',
        embeds: [embed],
        components: [row]
      });

      await supabase
        .from('tickets_and_reports')
        .update({ message_id: sentMsg.id, channel_id: reviewCh.id })
        .eq('id', ticket.id);
    }

    return interaction.reply({
      content: '✅ Ваша заявка на проверку отправлена! Проверяющий свяжется с вами в личных сообщениях.',
      flags: MessageFlags.Ephemeral
    });
  }

  // Действия проверяющего Cheat Hunter
  if (interaction.isButton() && (customId.startsWith('ch_claim:') || customId.startsWith('ch_verdict:'))) {
    const config = await getGuildConfig(guild.id);
    const chRoleId = config?.roles?.cheat_hunter;
    const isHunter =
      member.permissions.has('Administrator') ||
      (chRoleId && member.roles.cache.has(chRoleId)) ||
      (await hasPermission(member, 'perm_leader_staff'));

    if (!isHunter) {
      return interaction.reply({ content: '⛔ Эта кнопка доступна только составу **Cheat Hunter**.', flags: MessageFlags.Ephemeral });
    }

    if (customId.startsWith('ch_claim:')) {
      const ticketId = customId.split(':')[1];
      const { data: ticket } = await supabase.from('tickets_and_reports').select('*').eq('id', ticketId).single();

      if (!ticket || ticket.status !== 'pending') {
        return interaction.reply({ content: '⚠️ Заявка уже закрыта.', flags: MessageFlags.Ephemeral });
      }
      if (ticket.payload?.claimedBy) {
        return interaction.reply({
          content: `⚠️ Эту проверку уже взял в работу <@${ticket.payload.claimedBy}>.`,
          flags: MessageFlags.Ephemeral
        });
      }

      const newPayload = { ...ticket.payload, claimedBy: user.id };
      await supabase.from('tickets_and_reports').update({ payload: newPayload, reviewer_id: user.id }).eq('id', ticket.id);

      const oldEmbed = interaction.message.embeds[0];
      const updatedEmbed = EmbedBuilder.from(oldEmbed).setFields(
        oldEmbed.fields[0],
        oldEmbed.fields[1],
        { name: '👮 Проверяющий', value: `${user}`, inline: true },
        oldEmbed.fields[3]
      );
      applyBotFooter(updatedEmbed, client);

      await interaction.update({ embeds: [updatedEmbed] });

      const targetMember = await guild.members.fetch(ticket.user_id).catch(() => null);
      if (targetMember) {
        await targetMember
          .send(
            `🛠 **Вашу заявку на проверку #${ticket.id} взял проверяющий ${user.tag}!**\n` +
            `Пожалуйста, свяжитесь с ним в ЛС или зайдите в голосовой канал для прохождения проверки.`
          )
          .catch(() => null);
      }
      return;
    }

    if (customId.startsWith('ch_verdict:')) {
      const [, verdict, ticketId] = customId.split(':');
      const modal = new ModalBuilder()
        .setCustomId(`ch_verdict_modal:${verdict}:${ticketId}`)
        .setTitle(verdict === 'clean' ? 'Вердикт: Чист' : 'Вердикт: Обнаружены читы');

      modal.addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('v_comm')
            .setLabel('Комментарий проверяющего')
            .setStyle(TextInputStyle.Paragraph)
            .setValue(verdict === 'clean' ? 'Проверка пройдена успешно, запрещённого ПО не обнаружено.' : '')
            .setRequired(true)
        )
      );
      return interaction.showModal(modal);
    }
  }

  if (interaction.isModalSubmit() && customId.startsWith('ch_verdict_modal:')) {
    const [, verdict, ticketId] = customId.split(':');
    const comment = interaction.fields.getTextInputValue('v_comm').trim();

    const { data: ticket } = await supabase.from('tickets_and_reports').select('*').eq('id', ticketId).single();
    if (!ticket || ticket.status !== 'pending') {
      return interaction.reply({ content: '⚠️ Заявка уже закрыта.', flags: MessageFlags.Ephemeral });
    }

    const isClean = verdict === 'clean';
    await supabase
      .from('tickets_and_reports')
      .update({ status: isClean ? 'approved' : 'rejected', reviewer_id: user.id })
      .eq('id', ticket.id);

    const config = await getGuildConfig(guild.id);
    const targetMember = await guild.members.fetch(ticket.user_id).catch(() => null);

        // Если обнаружены читы — применяем настроенную санкцию (выговор или роль)
    if (!isClean && targetMember) {
      if (config?.roles?.cheat_punish_role) {
        await targetMember.roles.add(config.roles.cheat_punish_role).catch(() => null);
      }
      if (config?.roles?.cheat_give_warn === 'yes') {
        const { data: uRow } = await supabase.from('users').select('warns').eq('discord_id', ticket.user_id).single();
        const newWarns = Math.min(3, (uRow?.warns || 0) + 1);
        await supabase.from('users').update({ warns: newWarns }).eq('discord_id', ticket.user_id);
      }
    }

    if (targetMember) {
      await targetMember
        .send(
          isClean
            ? `✅ **Результат проверки #${ticket.id} (${guild.name}): ЧИСТ**\n**Проверяющий:** ${user.tag}\n**Комментарий:** ${comment}`
            : `🚫 **Результат проверки #${ticket.id} (${guild.name}): ОБНАРУЖЕНЫ ЧИТЫ**\n**Проверяющий:** ${user.tag}\n**Комментарий:** ${comment}`
        )
        .catch(() => null);
    }

    const updatedEmbed = EmbedBuilder.from(interaction.message.embeds[0])
      .setColor(isClean ? '#57F287' : '#ED4245')
      .addFields({
        name: isClean ? `✅ Итог: ЧИСТ (${user.tag})` : `🚫 Итог: ЧИТЫ (${user.tag})`,
        value: comment.slice(0, 1024),
        inline: false
      });

    applyBotFooter(updatedEmbed, client);
    await interaction.update({ embeds: [updatedEmbed], components: [] });

    await sendLog(guild, 'staff_actions', {
      title: isClean ? `✅ Проверка #${ticket.id}: Чист` : `🚫 Проверка #${ticket.id}: Обнаружены читы`,
      color: isClean ? '#57F287' : '#ED4245',
      user,
      fields: [
        { name: 'Участник', value: `<@${ticket.user_id}>`, inline: true },
        { name: 'Проверяющий', value: `${user}`, inline: true },
        { name: 'Комментарий', value: comment, inline: false }
      ]
    });
  }

  // =========================================================================
  // 2. СПОРНЫЕ ТИКЕТЫ (ОБЖАЛОВАНИЕ ВЫГОВОРА ИЛИ СПОР ПО ОТКЛОНЁННОЙ ЗАЯВКЕ)
  // =========================================================================
  if (interaction.isButton() && customId.startsWith('tk_open:')) {
    const [, disputeType, refId] = customId.split(':');
    const config = await getGuildConfig(guild.id);
    const tSettings = config?.ticket_settings || { enabled: true };

    if (tSettings.enabled === false) {
      return interaction.reply({ content: '🔴 Система спорных тикетов сейчас отключена администрацией.', flags: MessageFlags.Ephemeral });
    }

    const { data: openTicket } = await supabase
      .from('tickets_and_reports')
      .select('*')
      .eq('guild_id', guild.id)
      .eq('user_id', user.id)
      .eq('report_type', 'dispute_ticket')
      .eq('status', 'pending')
      .maybeSingle();

    if (openTicket && openTicket.channel_id) {
      const exCh = await guild.channels.fetch(openTicket.channel_id).catch(() => null);
      if (exCh) {
        return interaction.reply({
          content: `⚠️ У вас уже есть открытый тикет: ${exCh}. Закройте его перед созданием нового.`,
          flags: MessageFlags.Ephemeral
        });
      }
    }

    const modal = new ModalBuilder()
      .setCustomId(`tk_create_modal:${disputeType}:${refId || '0'}`)
      .setTitle(disputeType === 'warn' ? 'Обжалование выговора' : 'Обжалование решения');

    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('tk_nick')
          .setLabel('Ваш игровой Ник и Статик')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('tk_reason')
          .setLabel('Суть обращения и доказательства (ссылки)')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
      )
    );

    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId.startsWith('tk_create_modal:')) {
    const [, disputeType, refId] = customId.split(':');
    const nickStatic = interaction.fields.getTextInputValue('tk_nick').trim();
    const reasonText = interaction.fields.getTextInputValue('tk_reason').trim();

    const config = await getGuildConfig(guild.id);
    const catId = config?.ticket_settings?.category_id || config?.categories?.interview_cat || null;

    const staffRoles = [
      ...(Array.isArray(config?.roles?.perm_warn_manage) ? config.roles.perm_warn_manage : []),
      ...(Array.isArray(config?.roles?.perm_leader_staff) ? config.roles.perm_leader_staff : [])
    ];

    const overwrites = [
      { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
      {
        id: user.id,
        allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles]
      }
    ];

    for (const rId of [...new Set(staffRoles)]) {
      overwrites.push({
        id: rId,
        allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageMessages]
      });
    }

    const cleanSlug = nickStatic.toLowerCase().replace(/[^a-z0-9а-яё-]+/gi, '-').replace(/^-|-$/g, '').slice(0, 22) || user.username;
    const ticketChannel = await guild.channels.create({
      name: `ticket-${cleanSlug}`,
      type: ChannelType.GuildText,
      parent: catId,
      permissionOverwrites: overwrites
    });

    const { data: ticketRow } = await supabase
      .from('tickets_and_reports')
      .insert([{
        guild_id: guild.id,
        user_id: user.id,
        report_type: 'dispute_ticket',
        status: 'pending',
        channel_id: ticketChannel.id,
        payload: { disputeType, refId, nickStatic, reasonText }
      }])
      .select()
      .single();

    const embed = new EmbedBuilder()
      .setTitle(disputeType === 'warn' ? `⚖️ Тикет: Обжалование выговора #${ticketRow?.id || ''}` : `⚖️ Тикет: Спор по решению #${ticketRow?.id || ''}`)
      .setColor('#F1C40F')
      .addFields(
        { name: '👤 Автор тикета', value: `${user} (\`${nickStatic}\`)`, inline: true },
        { name: '🔗 Исходная заявка / отчёт', value: refId !== '0' ? `Запись **#${refId}**` : 'Выговор', inline: true },
        { name: '📝 Аргументы и доказательства', value: reasonText.slice(0, 1024), inline: false }
      )
      .setTimestamp();

    applyBotFooter(embed, client);

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`tk_resolve:approve:${ticketRow?.id || 0}`)
        .setLabel(disputeType === 'warn' ? 'Снять выговор' : 'Удовлетворить спор')
        .setEmoji('✅')
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId(`tk_resolve:reject:${ticketRow?.id || 0}`)
        .setLabel('Отказать')
        .setEmoji('❌')
        .setStyle(ButtonStyle.Danger),
      new ButtonBuilder()
        .setCustomId(`tk_close:${ticketRow?.id || 0}`)
        .setLabel('Закрыть тикет')
        .setEmoji('🔒')
        .setStyle(ButtonStyle.Secondary)
    );

    await ticketChannel.send({ content: `${user}`, embeds: [embed], components: [row] });

    await sendLog(guild, 'staff_actions', {
      title: `📩 Открыт спорный тикет #${ticketRow?.id || ''}`,
      color: '#F1C40F',
      user,
      fields: [
        { name: 'Автор', value: `${user} (\`${nickStatic}\`)`, inline: true },
        { name: 'Канал', value: `${ticketChannel}`, inline: true }
      ]
    });

    return interaction.reply({
      content: `✅ Приватный тикет создан: ${ticketChannel}`,
      flags: MessageFlags.Ephemeral
    });
  }

  // Решение проверяющего в тикете
  if (interaction.isButton() && customId.startsWith('tk_resolve:')) {
    const [, decision, ticketId] = customId.split(':');
    const canResolve =
      member.permissions.has('Administrator') ||
      (await hasPermission(member, 'perm_warn_manage')) ||
      (await hasPermission(member, 'perm_leader_staff'));

    if (!canResolve) {
      return interaction.reply({ content: '⛔ Принимать решение по тикету может только проверяющий состав.', flags: MessageFlags.Ephemeral });
    }

    const { data: ticket } = await supabase.from('tickets_and_reports').select('*').eq('id', ticketId).single();
    if (!ticket) return interaction.reply({ content: '❌ Тикет не найден в БД.', flags: MessageFlags.Ephemeral });

    const isApprove = decision === 'approve';
    await supabase
      .from('tickets_and_reports')
      .update({ status: isApprove ? 'approved' : 'rejected', reviewer_id: user.id })
      .eq('id', ticket.id);

    if (isApprove && ticket.payload?.disputeType === 'warn') {
      const config = await getGuildConfig(guild.id);
      const { data: uRow } = await supabase.from('users').select('warns').eq('discord_id', ticket.user_id).single();
      const newWarns = Math.max(0, (uRow?.warns || 1) - 1);
      await supabase.from('users').update({ warns: newWarns }).eq('discord_id', ticket.user_id);

      const targetMember = await guild.members.fetch(ticket.user_id).catch(() => null);
      if (targetMember) {
        const r = config?.roles || {};
        const warnRoles = [r.warn_1, r.warn_2, r.warn_3].filter(Boolean);
        if (warnRoles.length) await targetMember.roles.remove(warnRoles).catch(() => null);
        if (newWarns === 1 && r.warn_1) await targetMember.roles.add(r.warn_1).catch(() => null);
        if (newWarns === 2 && r.warn_2) await targetMember.roles.add(r.warn_2).catch(() => null);
      }
    }

    await sendLog(guild, 'warn_work', {
      title: isApprove ? `✅ Тикет #${ticket.id}: Удовлетворено` : `❌ Тикет #${ticket.id}: Отказано`,
      color: isApprove ? '#57F287' : '#ED4245',
      user,
      fields: [
               { name: 'Автор тикета', value: `<@${ticket.user_id}>`, inline: true },
        { name: 'Рассмотрел', value: `${user}`, inline: true }
      ]
    });

    return interaction.reply({
      content: isApprove
        ? `✅ ${user} удовлетворил обращение! Теперь тикет можно закрыть кнопкой ниже.`
        : `❌ ${user} отказал в обжаловании. Теперь тикет можно закрыть кнопкой ниже.`
    });
  }

  // Закрытие тикета (удаление или архивирование по настройке)
  if (interaction.isButton() && customId.startsWith('tk_close:')) {
    const ticketId = customId.split(':')[1];
    const config = await getGuildConfig(guild.id);
    const closeMode = config?.ticket_settings?.mode || 'delete';

    await supabase.from('tickets_and_reports').update({ status: 'closed' }).eq('id', ticketId);

    await sendLog(guild, 'staff_actions', {
      title: `🔒 Тикет #${ticketId} закрыт`,
      color: '#95A5A6',
      user,
      fields: [
        { name: 'Канал', value: `\`${interaction.channel.name}\``, inline: true },
        { name: 'Закрыл', value: `${user}`, inline: true }
      ]
    });

    if (closeMode === 'archive') {
      const { data: ticket } = await supabase.from('tickets_and_reports').select('user_id').eq('id', ticketId).single();
      if (ticket?.user_id) {
        await interaction.channel.permissionOverwrites.edit(ticket.user_id, { ViewChannel: false }).catch(() => null);
      }
      await interaction.channel.setName(`closed-${interaction.channel.name}`.slice(0, 95)).catch(() => null);
      return interaction.reply({ content: '📁 Тикет заархивирован (доступ автора закрыт).' });
    } else {
      await interaction.reply({ content: '🔒 Тикет будет удалён через 5 секунд...' });
      setTimeout(() => interaction.channel.delete().catch(() => null), 5000);
    }
  }
}
