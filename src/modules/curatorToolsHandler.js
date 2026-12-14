import {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  UserSelectMenuBuilder,
  ChannelSelectMenuBuilder,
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

export const CT_DEPARTMENTS = [
  { key: 'rp', label: '🎭 Отдел RP' },
  { key: 'capt', label: '⚔️ Отдел Capt' },
  { key: 'sclad', label: '📦 Отдел Sclad' },
  { key: 'discipline', label: '⚖️ Отдел Discipline' },
  { key: 'senior', label: '👔 Ветка Senior' },
  { key: 'recruit', label: '📢 Отдел Recruit' },
  { key: 'main', label: '⭐ Ветка Main' },
  { key: 'begov', label: '🔰 Ветка Begov' },
  { key: 'test', label: '🌱 Ветка Test' }
];

async function getTasksChannel(guild, config) {
  const chId = config?.channels?.curator_tasks || config?.channels?.curator_summary;
  if (!chId) return null;
  return guild.channels.fetch(chId).catch(() => null);
}

export async function handleCuratorToolsInteraction(interaction) {
  const { customId, guild, user, member } = interaction;

  // ---------- Меню инструментов ----------
  if (interaction.isButton() && customId === 'ct_menu') {
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('ct_task_user').setLabel('Выдать задачу').setEmoji('📌').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('ct_meeting').setLabel('Собрать на собрание').setEmoji('🏛').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('ct_myrec').setLabel('Мои рекруты').setEmoji('👶').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('ct_summary_now').setLabel('Сводка сейчас').setEmoji('📊').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('ct_int_panel').setLabel('Панель стажировок').setEmoji('🎓').setStyle(ButtonStyle.Success)
    );
    return interaction.reply({
      content: '🧰 **Инструменты кураторов:** выбери действие:',
      components: [row],
      flags: MessageFlags.Ephemeral
    });
  }

  // ---------- 1. Доска задач ----------
  if (interaction.isButton() && customId === 'ct_task_user') {
    const can = member.permissions.has('Administrator') || (await hasPermission(member, 'perm_leader_staff'));
    if (!can) return interaction.reply({ content: '⛔ Задачи выдаёт только Leader Staff.', flags: MessageFlags.Ephemeral });

    const picker = new UserSelectMenuBuilder().setCustomId('ct_task_pick').setPlaceholder('Выбери куратора для задачи...').setMaxValues(1);
    return interaction.update({ content: '📌 **Шаг 1:** Выбери куратора:', components: [new ActionRowBuilder().addComponents(picker)] });
  }

  if (interaction.isUserSelectMenu() && customId === 'ct_task_pick') {
    const targetId = interaction.values[0];
    const modal = new ModalBuilder().setCustomId(`ct_task_modal:${targetId}`).setTitle('Новая задача куратору');
    modal.addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('t_dept').setLabel('Отдел (rp/capt/sclad/…, можно пусто)').setStyle(TextInputStyle.Short).setRequired(false)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('t_text').setLabel('Текст задачи').setStyle(TextInputStyle.Paragraph).setRequired(true)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('t_deadline').setLabel('Дедлайн (например: 20.06 20:00)').setStyle(TextInputStyle.Short).setRequired(true))
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId.startsWith('ct_task_modal:')) {
    const targetId = customId.split(':')[1];
    const dept = interaction.fields.getTextInputValue('t_dept').trim().toLowerCase();
    const text = interaction.fields.getTextInputValue('t_text').trim().slice(0, 1024);
    const deadline = interaction.fields.getTextInputValue('t_deadline').trim().slice(0, 60);

    const { data: task, error } = await supabase
      .from('curator_tasks')
      .insert([{
        guild_id: guild.id,
        assignee_id: targetId,
        created_by: user.id,
        department: dept || null,
        task_text: text,
        deadline_text: deadline,
        status: 'open'
      }])
      .select()
      .single();

    if (error || !task) {
      return interaction.reply({ content: '❌ Ошибка сохранения задачи (проверьте, что таблица curator_tasks создана — см. sql/migrations.sql).', flags: MessageFlags.Ephemeral });
    }

    const config = await getGuildConfig(guild.id);
    const taskCh = await getTasksChannel(guild, config);
    if (taskCh && taskCh.isTextBased()) {
      const embed = new EmbedBuilder()
        .setTitle(`📌 Задача #${task.id} для <@${targetId}>`)
        .setColor('#FEE75C')
        .addFields(
          { name: '📋 Задача', value: text, inline: false },
          { name: '🏷 Отдел', value: dept ? dept.toUpperCase() : '—', inline: true },
          { name: '⏰ Дедлайн', value: deadline, inline: true },
          { name: '👤 Выдал', value: `${user}`, inline: true }
        )
        .setTimestamp();
      applyBotFooter(embed, guild.client);

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`ct_task_done:${task.id}`).setLabel('Выполнено').setEmoji('✅').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`ct_task_ext:${task.id}`).setLabel('Продлить').setEmoji('⏰').setStyle(ButtonStyle.Secondary)
      );
      const sent = await taskCh.send({ content: `<@${targetId}>`, embeds: [embed], components: [row] }).catch(() => null);
      if (sent) {
        await supabase.from('curator_tasks').update({ message_id: sent.id, channel_id: taskCh.id }).eq('id', task.id);
      }
    }

    return interaction.reply({ content: `✅ Задача #${task.id} выдана <@${targetId}>.`, flags: MessageFlags.Ephemeral });
  }

  if (interaction.isButton() && (customId.startsWith('ct_task_done:') || customId.startsWith('ct_task_ext:'))) {
    const [action, idStr] = customId.split(':');
    const taskId = idStr;
    const { data: task } = await supabase.from('curator_tasks').select('*').eq('id', taskId).single();
    if (!task) return interaction.reply({ content: '❌ Задача не найдена.', flags: MessageFlags.Ephemeral });

    const isAssignee = user.id === task.assignee_id;
    const isStaff = member.permissions.has('Administrator') || (await hasPermission(member, 'perm_leader_staff'));
    if (!isAssignee && !isStaff) {
      return interaction.reply({ content: '⛔ Эта задача выдана другому куратору.', flags: MessageFlags.Ephemeral });
    }

    if (action === 'ct_task_done') {
      await supabase.from('curator_tasks').update({ status: 'done', done_by: user.id, done_at: new Date().toISOString() }).eq('id', taskId);
      const updated = EmbedBuilder.from(interaction.message.embeds[0])
        .setColor('#57F287')
        .addFields({ name: '✅ Выполнено', value: `Выполнил: ${user}`, inline: false });
      applyBotFooter(updated, guild.client);
      await interaction.update({ embeds: [updated], components: [] });
      await interaction.message.reactions.removeAll().catch(() => null);

      await sendLog(guild, 'admin_panel', {
        title: `✅ Задача #${taskId} выполнена`,
        color: '#57F287',
        user,
        fields: [{ name: 'Куратор', value: `<@${task.assignee_id}>`, inline: true }]
      });
      return;
    }

    const modal = new ModalBuilder().setCustomId(`ct_task_ext_save:${taskId}`).setTitle('Продление дедлайна');
    modal.addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('t_deadline').setLabel('Новый дедлайн (например: 25.06 20:00)').setStyle(TextInputStyle.Short).setRequired(true))
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId.startsWith('ct_task_ext_save:')) {
    const taskId = customId.split(':')[1];
    const deadline = interaction.fields.getTextInputValue('t_deadline').trim().slice(0, 60);
    const { data: task } = await supabase.from('curator_tasks').select('*').eq('id', taskId).single();
    if (!task) return interaction.reply({ content: '❌ Задача не найдена.', flags: MessageFlags.Ephemeral });

    await supabase.from('curator_tasks').update({ deadline_text: deadline, status: 'open' }).eq('id', taskId);
    const updated = EmbedBuilder.from(interaction.message.embeds[0]);
    const fields = updated.data.fields.map((f) => (f.name === '⏰ Дедлайн' ? { ...f, value: `${deadline} (продлено: ${user})` } : f));
    updated.setFields(fields).setColor('#5865F2');
    applyBotFooter(updated, guild.client);
    return interaction.update({ embeds: [updated] });
  }

  // ---------- 2. Собрание ----------
  if (interaction.isButton() && customId === 'ct_meeting') {
    const picker = new ChannelSelectMenuBuilder()
      .setCustomId('ct_meeting_ch')
      .setPlaceholder('Выбери голосовой канал «Собрание»...')
      .setChannelTypes([ChannelType.GuildVoice]);
    return interaction.reply({ content: '🏛 Куда собрать кураторов?', components: [new ActionRowBuilder().addComponents(picker)], flags: MessageFlags.Ephemeral });
  }

  if (interaction.isChannelSelectMenu() && customId === 'ct_meeting_ch') {
    const chId = interaction.values[0];
    const config = await getGuildConfig(guild.id);
    const curatorRoles = [config?.roles?.rank_8, config?.roles?.rank_9].filter(Boolean);

    await guild.members.fetch().catch(() => null);
    const curators = guild.members.cache.filter(
      (m) => !m.user.bot && m.roles.cache.some((r) => curatorRoles.includes(r.id))
    );

    let moved = 0;
    for (const [, m] of curators) {
      if (m.voice.channelId && m.voice.channelId !== chId) {
        try {
          await m.voice.setChannel(chId);
          moved++;
          await new Promise((r) => setTimeout(r, 400));
        } catch { /* нет прав на перенос */ }
      }
    }

    const ch = await guild.channels.fetch(chId).catch(() => null);
    if (ch && ch.isTextBased() === false) {
      await guild.channels.fetch(chId);
    }
    const mention = curators.map((m) => `<@${m.id}>`).join(' ').slice(0, 1900);
    await interaction.channel?.send({
      content: `🏛 **Сбор на собрание!** ${mention}\\n📍 Канал: <#${chId}> (перенесено в войс: ${moved})`
    }).catch(() => null);

    return interaction.reply({ content: `✅ Кураторы оповещены, в войс перенесено: ${moved}.`, flags: MessageFlags.Ephemeral });
  }

  // ---------- 3. Мои рекруты ----------
  if (interaction.isButton() && customId === 'ct_myrec') {
    const { data: recruits } = await supabase
      .from('users')
      .select('*')
      .eq('guild_id', guild.id)
      .eq('accepted_by', user.id)
      .order('joined_family_at', { ascending: false })
      .limit(25);

    if (!recruits?.length) {
      return interaction.reply({ content: '👶 Вы пока не приняли ни одного рекрута (или они не записаны за вами).', flags: MessageFlags.Ephemeral });
    }

    const lines = recruits.map((r) => {
      const days = r.joined_family_at ? Math.floor((Date.now() - new Date(r.joined_family_at).getTime()) / 86_400_000) : 0;
      return `• <@${r.discord_id}> — **${r.nickname || '—'}** — ${days} дн. — ⭐ ${r.points || 0} — 🎙 ${Math.floor((r.voice_seconds || 0) / 3600)} ч. — ⚠️ ${r.warns || 0}/3`;
    });

    const embed = new EmbedBuilder()
      .setTitle(`👶 Мои рекруты (${recruits.length})`)
      .setDescription(lines.join('\\n').slice(0, 4000))
      .setColor('#5865F2');
    applyBotFooter(embed, guild.client);
    return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  }

  // ---------- 4. Сводка сейчас ----------
  if (interaction.isButton() && customId === 'ct_summary_now') {
    const can = member.permissions.has('Administrator') || (await hasPermission(member, 'perm_leader_staff'));
    if (!can) return interaction.reply({ content: '⛔ Сводку публикует Leader Staff.', flags: MessageFlags.Ephemeral });
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    await publishDepartmentSummaries(guild);
    return interaction.editReply({ content: '✅ Сводка по отделам опубликована в канале сводок.' });
  }

  // ---------- 5. Стажировки ----------
  if (interaction.isButton() && customId === 'ct_int_panel') {
    const picker = new ChannelSelectMenuBuilder()
      .setCustomId('ct_int_pub')
      .setPlaceholder('Выбери канал «заявки» для панели стажировок...')
      .setChannelTypes([ChannelType.GuildText]);
    return interaction.reply({ content: '🎓 Куда опубликовать панель заявок на стажировку?', components: [new ActionRowBuilder().addComponents(picker)], flags: MessageFlags.Ephemeral });
  }

  if (interaction.isChannelSelectMenu() && customId === 'ct_int_pub') {
    const chId = interaction.values[0];
    const ch = await guild.channels.fetch(chId).catch(() => null);
    if (!ch || !ch.isTextBased()) return interaction.update({ content: '❌ Канал не найден.', components: [] });

    const embed = new EmbedBuilder()
      .setTitle('🎓 Заявка на стажировку / обучение')
      .setDescription(
        'Хочешь попасть в состав и учиться у кураторов отдела?\\n\\n' +
        '• Заполни заявку кнопкой ниже (ник, статик, возраст, опыт).\\n' +
        '• Её рассмотрит Dep.Curator / Dep.High.\\n' +
        '• Результат придёт в личные сообщения, а куратор направления узнает о новом стажёре.'
      )
      .setColor('#57F287');
    applyBotFooter(embed, guild.client);

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('ct_int_apply').setLabel('Заполнить заявку').setEmoji('📝').setStyle(ButtonStyle.Success)
    );
    await ch.send({ embeds: [embed], components: [row] });
    return interaction.update({ content: `✅ Панель стажировок опубликована в <#${chId}>.`, components: [] });
  }

  if (interaction.isButton() && customId === 'ct_int_apply') {
    const { data: active } = await supabase
      .from('tickets_and_reports')
      .select('id')
      .eq('guild_id', guild.id)
      .eq('user_id', user.id)
      .eq('report_type', 'internship')
      .eq('status', 'pending')
      .maybeSingle();
    if (active) {
      return interaction.reply({ content: `⚠️ У вас уже есть заявка на стажировку (#${active.id}).`, flags: MessageFlags.Ephemeral });
    }

    const modal = new ModalBuilder().setCustomId('ct_int_modal').setTitle('Заявка на стажировку');
    modal.addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('i_nick').setLabel('Ник и статик').setStyle(TextInputStyle.Short).setRequired(true)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('i_age').setLabel('Возраст').setStyle(TextInputStyle.Short).setRequired(true)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('i_dept').setLabel('Желаемый отдел (rp/capt/sclad/discipline)').setStyle(TextInputStyle.Short).setRequired(true)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('i_exp').setLabel('Опыт и почему ты хочешь к нам').setStyle(TextInputStyle.Paragraph).setRequired(true))
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId === 'ct_int_modal') {
    const nick = interaction.fields.getTextInputValue('i_nick').trim().slice(0, 100);
    const age = interaction.fields.getTextInputValue('i_age').trim().slice(0, 5);
    const dept = interaction.fields.getTextInputValue('i_dept').trim().toLowerCase().slice(0, 20);
    const exp = interaction.fields.getTextInputValue('i_exp').trim().slice(0, 1024);

    const config = await getGuildConfig(guild.id);
    const reviewChId = config?.channels?.curator_tasks || config?.channels?.curator_summary;
    const reviewCh = reviewChId ? await guild.channels.fetch(reviewChId).catch(() => null) : null;
    if (!reviewCh || !reviewCh.isTextBased()) {
      return interaction.reply({ content: '❌ Канал рассмотрения стажировок не привязан (Сводки/Задачи кураторов).', flags: MessageFlags.Ephemeral });
    }

    const { data: ticket, error } = await supabase
      .from('tickets_and_reports')
      .insert([{
        guild_id: guild.id,
        user_id: user.id,
        report_type: 'internship',
        status: 'pending',
        payload: { nick, age, dept, exp }
      }])
      .select()
      .single();
    if (error || !ticket) {
      return interaction.reply({ content: '❌ Ошибка сохранения заявки в БД.', flags: MessageFlags.Ephemeral });
    }

    const embed = new EmbedBuilder()
      .setTitle(`🎓 Заявка на стажировку #${ticket.id}`)
      .setColor('#FEE75C')
      .setThumbnail(user.displayAvatarURL())
      .addFields(
        { name: '👤 Кандидат', value: `${user} (${nick})`, inline: true },
        { name: '🎂 Возраст', value: age, inline: true },
        { name: '🏷 Отдел', value: dept.toUpperCase(), inline: true },
        { name: '📋 Опыт и мотивация', value: exp, inline: false }
      )
      .setTimestamp();
    applyBotFooter(embed, guild.client);

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`ct_int_ok:${ticket.id}`).setLabel('Одобрить').setEmoji('✅').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`ct_int_no:${ticket.id}`).setLabel('Отклонить').setEmoji('❌').setStyle(ButtonStyle.Danger)
    );
    await reviewCh.send({ embeds: [embed], components: [row] });
    return interaction.reply({ content: '✅ Заявка на стажировку отправлена! Ответ придёт в личные сообщения.', flags: MessageFlags.Ephemeral });
  }

  if (interaction.isButton() && (customId.startsWith('ct_int_ok:') || customId.startsWith('ct_int_no:'))) {
    const can = member.permissions.has('Administrator') || (await hasPermission(member, 'perm_leader_staff')) || (await hasPermission(member, 'perm_rank_check'));
    if (!can) return interaction.reply({ content: '⛔ Рассматривать стажировки могут Dep.Curator и выше.', flags: MessageFlags.Ephemeral });

    const [action, ticketId] = customId.split(':');
    const { data: ticket } = await supabase.from('tickets_and_reports').select('*').eq('id', ticketId).single();
    if (!ticket || ticket.status !== 'pending') {
      return interaction.reply({ content: '⚠️ Эта заявка уже рассмотрена.', flags: MessageFlags.Ephemeral });
    }

    const approved = action === 'ct_int_ok';
    await supabase.from('tickets_and_reports').update({ status: approved ? 'approved' : 'rejected', reviewer_id: user.id }).eq('id', ticketId);

    const applicant = await guild.members.fetch(ticket.user_id).catch(() => null);
    if (applicant) {
      await applicant.send(
        approved
          ? `🎓 Ваша заявка на стажировку одобрена (${user.tag})! Отдел: **${String(ticket.payload?.dept || '—').toUpperCase()}**. Куратор направления свяжется с вами.`
          : `❌ Ваша заявка на стажировку отклонена (${user.tag}). Вы можете попробовать ещё раз позже.`
      ).catch(() => null);
    }

    const updated = EmbedBuilder.from(interaction.message.embeds[0])
      .setColor(approved ? '#57F287' : '#ED4245')
      .addFields({ name: approved ? '✅ Одобрено' : '❌ Отклонено', value: `Проверил: ${user}`, inline: false });
    applyBotFooter(updated, guild.client);
    await interaction.update({ embeds: [updated], components: [] });

    await sendLog(guild, 'admin_panel', {
      title: approved ? '🎓 Стажёр принят' : '🎓 Стажировка отклонена',
      color: approved ? '#57F287' : '#ED4245',
      user,
      fields: [{ name: 'Кандидат', value: `<@${ticket.user_id}>`, inline: true }]
    });
    return;
  }

  return interaction.reply({ content: '❓ Неизвестное действие.', flags: MessageFlags.Ephemeral });
}

// Публичная сводка по отделам (кнопка + планировщик)
export async function publishDepartmentSummaries(guild) {
  const config = await getGuildConfig(guild.id);
  const chId = config?.channels?.curator_summary;
  if (!chId) return false;
  const ch = await guild.channels.fetch(chId).catch(() => null);
  if (!ch || !ch.isTextBased()) return false;

  await guild.members.fetch().catch(() => null);
  const periodAgo = new Date(Date.now() - 14 * 86_400_000).toISOString();

  for (const dept of CT_DEPARTMENTS) {
    const members = guild.members.cache.filter(
      (m) => !m.user.bot && m.roles.cache.some((r) => r.id === config?.roles?.[`dept_${dept.key}`] || r.id === config?.roles?.[`branch_r6_${dept.key}`])
    );
    const { data: deptUsers } = await supabase
      .from('users')
      .select('discord_id, points, voice_seconds, warns, joined_family_at')
      .eq('guild_id', guild.id)
      .eq('direction', dept.key.toUpperCase())
      .order('points', { ascending: false })
      .limit(10);

    const { data: newRecruits } = await supabase
      .from('users')
      .select('discord_id')
      .eq('guild_id', guild.id)
      .eq('direction', dept.key.toUpperCase())
      .gte('joined_family_at', periodAgo);

    const { data: reports } = await supabase
      .from('curator_reports')
      .select('discord_id, status, norms_met')
      .eq('guild_id', guild.id)
      .eq('department', dept.key)
      .gte('created_at', periodAgo);

    const top = (deptUsers || []).slice(0, 5).map((u, i) =>
      `${i + 1}. <@${u.discord_id}> — ⭐ ${u.points || 0} — 🎙 ${Math.floor((u.voice_seconds || 0) / 3600)} ч. — ⚠️ ${u.warns || 0}/3`
    ).join('\\n');

    const reportsText = (reports || []).length
      ? reports.map((r) => `• <@${r.discord_id}> — ${r.norms_met ? '✅ нормы' : '⚠️ нормы не выполнены'} (${r.status})`).join('\\n')
      : 'Отчётов за период нет';

    const embed = new EmbedBuilder()
      .setTitle(`${dept.label} — сводка за 14 дней`)
      .setColor('#5865F2')
      .addFields(
        { name: '👥 Состав (по ролям отдела)', value: `${members.size} чел.`, inline: true },
        { name: '🆕 Новые рекруты за период', value: `${(newRecruits || []).length} чел.`, inline: true },
        { name: '🏆 Топ по баллам и войсу', value: top || 'Нет данных', inline: false },
        { name: '📑 Отчёты кураторов', value: reportsText.slice(0, 1024), inline: false }
      )
      .setTimestamp();
    applyBotFooter(embed, guild.client);

    await ch.send({ embeds: [embed] }).catch(() => null);
  }
  return true;
}
