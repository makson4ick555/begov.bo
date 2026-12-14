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

export async function handleRecruitInteraction(interaction) {
  const { customId, guild, user, member, client } = interaction;

  // 1. Нажатие на кнопку "Подать заявку (Capt)" или "Подать заявку (RP)"
  if (interaction.isButton() && customId.startsWith('apply_open:')) {
    const dir = customId.split(':')[1]; // 'capt' или 'rp'
    const config = await getGuildConfig(guild.id);

    const isOpen = dir === 'capt'
      ? config?.roles?.status_capt_open !== 'closed'
      : config?.roles?.status_rp_open !== 'closed';

    if (!isOpen) {
      return interaction.reply({ content: '🔴 Набор в это направление сейчас закрыт.', flags: MessageFlags.Ephemeral });
    }

    const { data: uData } = await supabase.from('users').select('is_blacklisted').eq('discord_id', user.id).single();
    if (uData?.is_blacklisted) {
      return interaction.reply({ content: '⛔ Вы находитесь в чёрном списке семьи.', flags: MessageFlags.Ephemeral });
    }

    const { data: pendingApp } = await supabase
      .from('tickets_and_reports')
      .select('id')
      .eq('guild_id', guild.id)
      .eq('user_id', user.id)
      .eq('report_type', 'family_app')
      .eq('status', 'pending')
      .maybeSingle();

    if (pendingApp) {
      return interaction.reply({
        content: `⚠️ У вас уже есть активная заявка в семью (**#${pendingApp.id}**). Дождитесь её рассмотрения.`,
        flags: MessageFlags.Ephemeral
      });
    }

    const modal = new ModalBuilder()
      .setCustomId(`apply_submit:${dir}`)
      .setTitle(dir === 'capt' ? 'Заявка в Capt состав' : 'Заявка в RP состав');

    if (dir === 'capt') {
      modal.addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('f_nick').setLabel('Ваш игровой Ник и Static ID').setStyle(TextInputStyle.Short).setRequired(true)
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('f_age').setLabel('Ваш реальный возраст и часовой пояс').setStyle(TextInputStyle.Short).setRequired(true)
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('f_exp').setLabel('Опыт в семьях / фракциях (где играли)').setStyle(TextInputStyle.Paragraph).setRequired(true)
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('f_vod').setLabel('Ссылки на откаты стрельбы (YouTube / RuTube)').setStyle(TextInputStyle.Paragraph).setRequired(true)
        )
      );
    } else {
      modal.addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('f_nick').setLabel('Ваш игровой Ник и Static ID').setStyle(TextInputStyle.Short).setRequired(true)
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('f_age').setLabel('Ваш реальный возраст и прайм-тайм').setStyle(TextInputStyle.Short).setRequired(true)
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('f_exp').setLabel('Опыт игры на проекте и в семьях').setStyle(TextInputStyle.Paragraph).setRequired(true)
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('f_goal').setLabel('Чем планируете заниматься в семье (МП, фарм)').setStyle(TextInputStyle.Paragraph).setRequired(true)
        )
      );
    }

    return interaction.showModal(modal);
  }

  // 2. Отправка заполненной анкеты
  if (interaction.isModalSubmit() && customId.startsWith('apply_submit:')) {
    const dir = customId.split(':')[1];
    const config = await getGuildConfig(guild.id);
    const recruitChannelId = config?.channels?.recruit_apps;

    if (!recruitChannelId) {
      return interaction.reply({ content: '❌ Канал для заявок рекрутов ещё не привязан в админ-панели.', flags: MessageFlags.Ephemeral });
    }

    const nick = interaction.fields.getTextInputValue('f_nick');
    const age = interaction.fields.getTextInputValue('f_age');
    const exp = interaction.fields.getTextInputValue('f_exp');
    const extraField = dir === 'capt'
      ? interaction.fields.getTextInputValue('f_vod')
      : interaction.fields.getTextInputValue('f_goal');

    const payload = { dir, nick, age, exp, extraField };

    const { data: ticket, error } = await supabase
      .from('tickets_and_reports')
      .insert([{
        guild_id: guild.id,
        user_id: user.id,
        report_type: 'family_app',
        status: 'pending',
        payload
      }])
      .select()
      .single();

    if (error || !ticket) {
      return interaction.reply({ content: '❌ Ошибка сохранения заявки в базу данных.', flags: MessageFlags.Ephemeral });
    }

    const recruitChannel = await guild.channels.fetch(recruitChannelId).catch(() => null);
    if (recruitChannel && recruitChannel.isTextBased()) {
      const appEmbed = new EmbedBuilder()
        .setTitle(`📩 Новая заявка в семью #${ticket.id} [${dir.toUpperCase()}]`)
        .setColor(dir === 'capt' ? '#ED4245' : '#5865F2')
        .setThumbnail(user.displayAvatarURL())
        .addFields(
          { name: 'Кандидат', value: `${user} (\`${user.tag}\`)`, inline: true },
          { name: 'Направление', value: dir === 'capt' ? '⚔️ **Capt**' : '🎭 **RP**', inline: true },
          { name: 'Ник / Static', value: nick, inline: true },
          { name: 'Возраст / Онлайн', value: age, inline: false },
          { name: 'Опыт', value: exp.slice(0, 1024), inline: false },
          { name: dir === 'capt' ? 'Откаты стрельбы' : 'Цели в семье', value: extraField.slice(0, 1024), inline: false }
        )
        .setTimestamp();

      applyBotFooter(appEmbed, client);

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`rec_call:${ticket.id}`).setLabel('Вызвать на обзвон').setEmoji('📞').setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId(`rec_chat:${ticket.id}`).setLabel('Открыть чат').setEmoji('💬').setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`rec_accept:${ticket.id}`).setLabel('Принять').setEmoji('✅').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`rec_reject:${ticket.id}`).setLabel('Отклонить').setEmoji('❌').setStyle(ButtonStyle.Danger)
      );

      const recruitRolePing = config?.roles?.dept_recruit ? `<@&${config.roles.dept_recruit}>` : '';
      const sentMsg = await recruitChannel.send({ content: recruitRolePing, embeds: [appEmbed], components: [row] });

      await supabase
        .from('tickets_and_reports')
        .update({ message_id: sentMsg.id, channel_id: recruitChannel.id })
        .eq('id', ticket.id);

      try {
        const appThread = await sentMsg.startThread({
          name: `📩 Заявка #${ticket.id} — ${nick}`.slice(0, 100),
          autoArchiveDuration: 1440
        });
        if (appThread) {
          await appThread
            .send({ content: `🧵 **Обсуждение заявки #${ticket.id}.**\nКандидат: ${user} • Направление: **${dir.toUpperCase()}**\nЗдесь кураторы ведут обзвон и обсуждение. Итог публикуется кнопками под заявкой.` })
            .catch(() => null);
          await supabase
            .from('tickets_and_reports')
            .update({ payload: { ...payload, thread_id: appThread.id } })
            .eq('id', ticket.id);
        }
      } catch { /* нет прав на ветки */ }
    }

    await sendLog(guild, 'family_apps', {
      title: `📝 Подана заявка в семью #${ticket.id}`,
      color: '#5865F2',
      user,
      fields: [
        { name: 'Ник / Static', value: nick, inline: true },
        { name: 'Состав', value: dir.toUpperCase(), inline: true }
      ]
    });

    return interaction.reply({
      content: '✅ Ваша заявка успешно отправлена! Ожидайте вызова на обзвон от рекрутов.',
      flags: MessageFlags.Ephemeral
    });
  }

  // 3. Действия рекрутов по заявке
  if (interaction.isButton() && customId.startsWith('rec_')) {
    const canReview = await hasPermission(member, 'perm_family_apps');
    if (!canReview) {
      return interaction.reply({ content: '⛔ У вас нет прав проверять заявки в семью.', flags: MessageFlags.Ephemeral });
    }

    const [action, ticketId] = customId.split(':');

    if (action === 'rec_close_chat') {
      await interaction.reply({ content: '🔒 Канал обзвона будет удалён через 5 секунд...' });
      setTimeout(() => interaction.channel.delete().catch(() => null), 5000);
      return;
    }

    const { data: ticket } = await supabase.from('tickets_and_reports').select('*').eq('id', ticketId).single();
    if (!ticket) {
      return interaction.reply({ content: '❌ Заявка не найдена в базе.', flags: MessageFlags.Ephemeral });
    }

    const config = await getGuildConfig(guild.id);
    const targetMember = await guild.members.fetch(ticket.user_id).catch(() => null);

    if (action === 'rec_call') {
      if (targetMember) {
        await targetMember.send(
          `📞 **Вас вызывают на обзвон в семью на сервере ${guild.name}!**\n` +
          `Рекрут: ${user} (\`${user.tag}\`). Зайдите в голосовой канал **Ожидание обзвона**.`
        ).catch(() => null);
      }

      return interaction.reply({
        content: `📞 ${user} вызвал <@${ticket.user_id}> на обзвон!`
      });
    }

    if (action === 'rec_chat') {
      const catId = config?.categories?.interview_cat || null;
      const allowedRoleIds = Array.isArray(config?.roles?.perm_family_apps) ? config.roles.perm_family_apps : [];

      const overwrites = [
        { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
        { id: ticket.user_id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] },
        { id: user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] }
      ];

      for (const rId of allowedRoleIds) {
        overwrites.push({
          id: rId,
          allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory]
        });
      }

           const safeName = (ticket.payload?.nick || 'candidate').toLowerCase().replace(/[^a-z0-9а-яё-]/gi, '').slice(0, 15) || 'user';
      const chatChannel = await guild.channels.create({
        name: `обзвон-${safeName}`,
        type: ChannelType.GuildText,
        parent: catId,
        permissionOverwrites: overwrites
      });

      const closeRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`rec_close_chat:${ticket.id}`).setLabel('Закрыть чат обзвона').setEmoji('🔒').setStyle(ButtonStyle.Danger)
      );

      await chatChannel.send({
        content: `👋 Привет, <@${ticket.user_id}>! Рекрут ${user} открыл этот приватный чат по твоей заявке **#${ticket.id}** (${ticket.payload?.dir?.toUpperCase()}).`,
        components: [closeRow]
      });

      return interaction.reply({
        content: `✅ Приватный чат обзвона создан: ${chatChannel}`,
        flags: MessageFlags.Ephemeral
      });
    }

    if (action === 'rec_accept') {
      if (ticket.status !== 'pending') {
        return interaction.reply({ content: '⚠️ Эта заявка уже рассмотрена.', flags: MessageFlags.Ephemeral });
      }

      const dir = ticket.payload?.dir || 'rp';
      const nick = ticket.payload?.nick || 'Без ника';

      if (targetMember) {
        if (config?.roles?.guest_role) await targetMember.roles.remove(config.roles.guest_role).catch(() => null);

        const configuredJoinRoles = Array.isArray(config?.join_roles?.[dir]) ? config.join_roles[dir] : [];
        if (configuredJoinRoles.length > 0) {
          await targetMember.roles.add(configuredJoinRoles).catch(() => null);
        } else {
          if (config?.roles?.rank_1) await targetMember.roles.add(config.roles.rank_1).catch(() => null);
          const dirRole = dir === 'capt' ? config?.roles?.dir_capt : config?.roles?.dir_rp;
          if (dirRole) await targetMember.roles.add(dirRole).catch(() => null);
        }
      }

      await supabase.from('users').upsert([{
        discord_id: ticket.user_id,
        guild_id: guild.id,
        nickname: nick,
        direction: dir.toUpperCase(),
        rank_name: '1 | Test',
        joined_family_at: new Date().toISOString(),
        accepted_by: user.id
      }], { onConflict: 'guild_id,discord_id' });

      await supabase
        .from('tickets_and_reports')
        .update({ status: 'approved', reviewer_id: user.id })
        .eq('id', ticket.id);

      const updatedEmbed = EmbedBuilder.from(interaction.message.embeds[0])
        .setColor('#57F287')
        .addFields({ name: '✅ Решение', value: `Принят рекрутом ${user}`, inline: false });
      applyBotFooter(updatedEmbed, client);

      await interaction.update({ embeds: [updatedEmbed], components: [] });

      if (config?.channels?.apply_results) {
        const resCh = await guild.channels.fetch(config.channels.apply_results).catch(() => null);
        if (resCh && resCh.isTextBased()) {
          const resEmbed = new EmbedBuilder()
            .setTitle('✅ Итог заявки: ПРИНЯТ')
            .setColor('#57F287')
            .addFields(
              { name: 'Кандидат', value: `<@${ticket.user_id}> (\`${nick}\`)`, inline: true },
              { name: 'Состав', value: dir.toUpperCase(), inline: true },
              { name: 'Принял', value: `${user}`, inline: true }
            )
            .setTimestamp();
          applyBotFooter(resEmbed, client);
          await resCh.send({ content: `<@${ticket.user_id}>`, embeds: [resEmbed] });
        }
      }

      await sendLog(guild, 'family_accept', {
        title: `✅ Игрок принят в семью (Заявка #${ticket.id})`,
        color: '#57F287',
        user,
        fields: [
          { name: 'Новый участник', value: `<@${ticket.user_id}> (\`${nick}\`)`, inline: true },
          { name: 'Состав', value: dir.toUpperCase(), inline: true },
          { name: 'Принял рекрут', value: `${user}`, inline: true }
        ]
      });

      if (targetMember) {
        await targetMember.send(`🎉 Поздравляем! Ваша заявка на сервере **${guild.name}** одобрена рекрутом ${user.tag}.`).catch(() => null);
      }
      return;
    }

    if (action === 'rec_reject') {
      if (ticket.status !== 'pending') {
        return interaction.reply({ content: '⚠️ Эта заявка уже рассмотрена.', flags: MessageFlags.Ephemeral });
      }

      const modal = new ModalBuilder()
        .setCustomId(`rec_reject_modal:${ticket.id}`)
        .setTitle('Отклонение заявки');

      modal.addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('rej_reason').setLabel('Причина отказа').setStyle(TextInputStyle.Short).setRequired(true)
        )
      );
      return interaction.showModal(modal);
    }
  }

  // 4. Подтверждение отклонения заявки + кнопка "Обжаловать решение"
  if (interaction.isModalSubmit() && customId.startsWith('rec_reject_modal:')) {
    const ticketId = customId.split(':')[1];
    const reason = interaction.fields.getTextInputValue('rej_reason');

    const { data: ticket } = await supabase.from('tickets_and_reports').select('*').eq('id', ticketId).single();
    if (!ticket) return interaction.reply({ content: '❌ Заявка не найдена.', flags: MessageFlags.Ephemeral });

    const config = await getGuildConfig(guild.id);
    await supabase.from('tickets_and_reports').update({ status: 'rejected', reviewer_id: user.id }).eq('id', ticket.id);

    const updatedEmbed = EmbedBuilder.from(interaction.message.embeds[0])
      .setColor('#ED4245')
      .addFields({ name: `❌ Отклонил: ${user.tag}`, value: `Причина: ${reason}`, inline: false });
    applyBotFooter(updatedEmbed, client);

    await interaction.update({ embeds: [updatedEmbed], components: [] });

    if (config?.channels?.apply_results) {
      const resCh = await guild.channels.fetch(config.channels.apply_results).catch(() => null);
      if (resCh && resCh.isTextBased()) {
        const resEmbed = new EmbedBuilder()
          .setTitle('❌ Итог заявки: ОТКЛОНЕН')
          .setColor('#ED4245')
          .addFields(
            { name: 'Кандидат', value: `<@${ticket.user_id}> (\`${ticket.payload?.nick || '—'}\`)`, inline: true },
            { name: 'Состав', value: (ticket.payload?.dir || '—').toUpperCase(), inline: true },
            { name: 'Отклонил', value: `${user}`, inline: true },
            { name: 'Причина', value: reason, inline: false }
          )
          .setTimestamp();
        applyBotFooter(resEmbed, client);

        const appealRow = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId(`tk_open:appeal:${ticket.id}`)
            .setLabel('Обжаловать решение')
            .setEmoji('⚖️')
            .setStyle(ButtonStyle.Secondary)
        );

        await resCh.send({ content: `<@${ticket.user_id}>`, embeds: [resEmbed], components: [appealRow] });
      }
    }

    await sendLog(guild, 'family_apps', {
      title: `❌ Заявка #${ticket.id} отклонена`,
      color: '#ED4245',
      user,
      fields: [
        { name: 'Кандидат', value: `<@${ticket.user_id}>`, inline: true },
        { name: 'Отклонил', value: `${user}`, inline: true },
        { name: 'Причина', value: reason, inline: false }
      ]
    });
  }
}
