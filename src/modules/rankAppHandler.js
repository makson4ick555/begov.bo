import {
  EmbedBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags
} from 'discord.js';
import { supabase } from '../config/supabase.js';
import { getGuildConfig, applyBotFooter } from '../utils/configManager.js';
import { sendLog } from '../utils/logger.js';

export const RANK_APPS_CONFIG = [
  { key: 'rank_2', num: 2, label: '2 | Begov', needDept: false },
  { key: 'rank_3', num: 3, label: '3 | Main', needDept: false },
  { key: 'rank_4', num: 4, label: '4 | Main+', needDept: false },
  { key: 'rank_5', num: 5, label: '5 | Recruit (Выбор направления)', needDept: true },
  { key: 'rank_6', num: 6, label: '6 | Senior (Выбор направления)', needDept: true },
  { key: 'rank_7', num: 7, label: '7 | Dep.High (Выбор направления)', needDept: true },
  { key: 'rank_8', num: 8, label: '8 | Dep. Curator (Выбор направления)', needDept: true },
  { key: 'rank_9', num: 9, label: '9 | Curator (Выбор направления)', needDept: true },
  { key: 'rank_10', num: 10, label: '10 | Coller (Выбор направления)', needDept: true },
  { key: 'rank_11', num: 11, label: '11 | Assistant Leader', needDept: true },
  { key: 'rank_12', num: 12, label: '12 | Advisor Leader', needDept: true }
];

export const RANK_DIRECTIONS = [
  { key: 'rp', label: '🎭 Направление: RP' },
  { key: 'capt', label: '⚔️ Направление: Capt' },
  { key: 'sclad', label: '📦 Направление: Sclad' },
  { key: 'discipline', label: '⚖️ Направление: Discipline' }
];

const DEFAULT_RANK_FIELDS = [
  { id: 'f_current', label: 'Ваш текущий ранг и ник/статик', style: 'short', required: true, placeholder: 'Например: 2 | Begov, Ivan Begov #12345', target: 'embed' },
  { id: 'f_exp', label: 'Ваш опыт работы в семье / отделе', style: 'paragraph', required: true, placeholder: 'Опишите ваш опыт...', target: 'embed' },
  { id: 'f_plans', label: 'Чем планируете заниматься на этом ранге?', style: 'paragraph', required: true, placeholder: 'Ваши задачи и цели...', target: 'embed' }
];

async function checkRankRequirements(guildId, userId, rankKey) {
  const config = await getGuildConfig(guildId);
  const req = config?.requirements?.[rankKey];
  if (!req) return { ok: true };

  const { data: uRow } = await supabase.from('users').select('*').eq('guild_id', guildId).eq('discord_id', userId).maybeSingle();
  const missing = [];

  if (req.min_points && Number(uRow?.points || 0) < Number(req.min_points)) {
    missing.push(`• Баллы: нужно **${req.min_points}** (у вас **${uRow?.points || 0}**)`);
  }

  const voiceHours = Math.floor(Number(uRow?.voice_seconds || 0) / 3600);
  if (req.min_voice_hours && voiceHours < Number(req.min_voice_hours)) {
    missing.push(`• Онлайн в войсе: нужно **${req.min_voice_hours} ч.** (у вас **${voiceHours} ч.**)`);
  }

  if (req.no_warns && Number(uRow?.warns || 0) > 0) {
    missing.push(`• Отсутствие выговоров: у вас активных варнов **${uRow.warns}/3**`);
  }

  if (req.min_days) {
    const joinedAt = uRow?.joined_family_at ? new Date(uRow.joined_family_at).getTime() : Date.now();
    const daysInFamily = Math.floor((Date.now() - joinedAt) / (1000 * 60 * 60 * 24));
    if (daysInFamily < Number(req.min_days)) {
      missing.push(`• Срок в семье: нужно **${req.min_days} дн.** (у вас **${daysInFamily} дн.**)`);
    }
  }

  return missing.length ? { ok: false, missing } : { ok: true };
}

export function getAllowedReviewersForRank(config, rankNum, deptKey) {
  const revCfg = config?.reviewers || {};
  const rankEntry = revCfg[String(rankNum)];

  if (Array.isArray(rankEntry) && rankEntry.length) {
    return rankEntry;
  }
  if (rankEntry && typeof rankEntry === 'object' && deptKey && Array.isArray(rankEntry[deptKey]) && rankEntry[deptKey].length) {
    return rankEntry[deptKey];
  }

  // Дефолтные правила из блока 5 ТЗ, если в админке ещё не переопределены
  const r = config?.roles || {};
  if (rankNum <= 4) {
    return [r.rank_6, r.rank_7, r.rank_8, r.rank_9, ...(r.perm_rank_check || [])].filter(Boolean);
  }
  if (rankNum === 5) {
    return [r.dept_recruit, r.branch_r8_recruit, r.branch_r9_recruit, ...(r.perm_rank_check || [])].filter(Boolean);
  }
  if (rankNum === 6 || rankNum === 7) {
    return [
      deptKey ? r[`branch_r8_${deptKey}`] : null,
      deptKey ? r[`branch_r9_${deptKey}`] : null,
      r.rank_8,
      r.rank_9
    ].filter(Boolean);
  }
  return Array.isArray(r.perm_leader_staff) ? r.perm_leader_staff : [];
}

export async function handleRankAppInteraction(interaction) {
  const { customId, guild, user, member, client } = interaction;

  // 1. Старт подачи заявки на ранг
  if (interaction.isButton() && customId === 'roleapp_start') {
    const { data: activeTicket } = await supabase
      .from('tickets_and_reports')
      .select('id')
      .eq('guild_id', guild.id)
      .eq('user_id', user.id)
      .eq('report_type', 'role_app')
      .eq('status', 'pending')
      .maybeSingle();

    if (activeTicket) {
      return interaction.reply({
        content: `⚠️ У вас уже есть активная заявка на ранг (**#${activeTicket.id}**). Можно иметь только одну заявку в рассмотрении.`,
        flags: MessageFlags.Ephemeral
      });
    }

    const config = await getGuildConfig(guild.id);
    const closedRanks = Array.isArray(config?.roles?.closed_ranks) ? config.roles.closed_ranks : [];
    const openRanks = RANK_APPS_CONFIG.filter((r) => !closedRanks.includes(r.key));

    if (!openRanks.length) {
      return interaction.reply({ content: '🔴 Все заявки на ранги сейчас закрыты.', flags: MessageFlags.Ephemeral });
    }

    const menu = new StringSelectMenuBuilder()
      .setCustomId('roleapp_pick_rank')
      .setPlaceholder('Выбери желаемый ранг...')
      .addOptions(
        openRanks.map((r) => ({
          label: r.label,
          description: r.needDept ? 'Обязательный выбор направления (Rp/Capt/Sclad/Discipline)' : 'Без выбора отдела',
          value: r.key,
          emoji: '🎖'
        }))
      );

    return interaction.reply({
      content: '🎖 **Шаг 1:** Выбери желаемый ранг:',
      components: [new ActionRowBuilder().addComponents(menu)],
      flags: MessageFlags.Ephemeral
    });
  }

  // 2. Выбор ранга -> проверка требований -> если 5+ ранг, выбор направления
  if (interaction.isStringSelectMenu() && customId === 'roleapp_pick_rank') {
    const rankKey = interaction.values[0];
    const rankObj = RANK_APPS_CONFIG.find((r) => r.key === rankKey);

    const reqCheck = await checkRankRequirements(guild.id, user.id, rankKey);
    if (!reqCheck.ok) {
      return interaction.update({
        content: `❌ **Вы не подходите по минимальным требованиям для ранга ${rankObj?.label || rankKey}:**\n\n${reqCheck.missing.join('\n')}`,
        components: []
      });
    }

    if (rankObj?.needDept) {
      const dirMenu = new StringSelectMenuBuilder()
        .setCustomId(`roleapp_pick_dir:${rankKey}`)
        .setPlaceholder('Выбери направление (обязательно с 5 ранга)...')
        .addOptions(RANK_DIRECTIONS);

      return interaction.update({
        content: `🧭 **Шаг 2 (${rankObj.label.split(' (')[0]}):** Выбери направление:`,
        components: [new ActionRowBuilder().addComponents(dirMenu)]
      });
    }

    return openConfiguredRankModal(interaction, rankKey, 'none');
  }

  // 3. Выбор направления (с 5 ранга) -> открытие модалки
  if (interaction.isStringSelectMenu() && customId.startsWith('roleapp_pick_dir:')) {
    const rankKey = customId.split(':')[1];
    const dirKey = interaction.values[0];
    return openConfiguredRankModal(interaction, rankKey, dirKey);
  }

  // 4. Отправка заполненной заявки в канал "проверка-заявок"
  if (interaction.isModalSubmit() && customId.startsWith('roleapp_submit:')) {
    const [, rankKey, dirKey] = customId.split(':');
    const config = await getGuildConfig(guild.id);
    const reviewChId = config?.channels?.rank_review || config?.channels?.rank_reports;

    if (!reviewChId) {
      return interaction.reply({
        content: '❌ Канал **«проверка-заявок»** ещё не привязан в админ-панели.',
        flags: MessageFlags.Ephemeral
      });
    }

    const rankObj = RANK_APPS_CONFIG.find((r) => r.key === rankKey);
    const dirObj = RANK_DIRECTIONS.find((d) => d.key === dirKey);
    const fieldsCfg = Array.isArray(config?.rank_forms?.[rankKey]) && config.rank_forms[rankKey].length
      ? config.rank_forms[rankKey]
      : DEFAULT_RANK_FIELDS;

    const answers = [];
    for (const f of fieldsCfg.slice(0, 5)) {
      const val = interaction.fields.getTextInputValue(f.id)?.trim() || '—';
      answers.push({ id: f.id, label: f.label, value: val, target: f.target || 'embed' });
    }

    const fullTitle = dirObj
      ? `${rankObj?.label.split(' (')[0]} — ${dirObj.label}`
      : (rankObj?.label || rankKey);

    const { data: ticket, error } = await supabase
      .from('tickets_and_reports')
      .insert([{
        guild_id: guild.id,
        user_id: user.id,
        report_type: 'role_app',
        status: 'pending',
        payload: {
          rankKey,
          rankNum: rankObj?.num || 2,
          dirKey,
          fullTitle,
          answers
        }
      }])
      .select()
      .single();

    if (error || !ticket) {
      return interaction.reply({ content: '❌ Ошибка сохранения заявки в БД.', flags: MessageFlags.Ephemeral });
    }

    const reviewCh = await guild.channels.fetch(reviewChId).catch(() => null);
    if (reviewCh && reviewCh.isTextBased()) {
      const embed = new EmbedBuilder()
        .setTitle(`🎖 Заявка на ранг #${ticket.id}`)
        .setColor('#FEE75C')
        .setThumbnail(user.displayAvatarURL())
        .addFields(
          { name: '👤 Кандидат', value: `${user} (\`${member.displayName}\`)`, inline: true },
          { name: '🎯 Желаемый ранг', value: `**${fullTitle}**`, inline: true }
        )
        .setTimestamp();

            for (const ans of answers) {
        if (ans.target === 'embed' || ans.target === 'all') {
          embed.addFields({ name: ans.label.slice(0, 256), value: ans.value.slice(0, 1024), inline: false });
        }
      }

      applyBotFooter(embed, client);

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`ra_approve:${ticket.id}`).setLabel('Одобрить').setEmoji('✅').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`ra_reject:${ticket.id}`).setLabel('Отклонить').setEmoji('❌').setStyle(ButtonStyle.Danger)
      );

      const sentMsg = await reviewCh.send({ embeds: [embed], components: [row] });
      await supabase
        .from('tickets_and_reports')
        .update({ message_id: sentMsg.id, channel_id: reviewCh.id })
        .eq('id', ticket.id);
    }

    const logFields = [
      { name: 'Кандидат', value: `${user}`, inline: true },
      { name: 'Желаемый ранг', value: fullTitle, inline: true }
    ];
    for (const ans of answers) {
      if (ans.target === 'log' || ans.target === 'all') {
        logFields.push({ name: ans.label.slice(0, 256), value: ans.value.slice(0, 1024), inline: false });
      }
    }

    await sendLog(guild, 'rank_reports', {
      title: `📝 Подана заявка на ранг #${ticket.id}`,
      color: '#FEE75C',
      user,
      fields: logFields
    });

    return interaction.reply({
      content: `✅ Ваша заявка **#${ticket.id}** на **${fullTitle}** отправлена на проверку! (Роли выдаются после одобрения через отчёт на повышение).`,
      flags: MessageFlags.Ephemeral
    });
  }

  // 5. Проверка заявки (Одобрить / Отклонить — открываем модалку для пояснения)
  if (interaction.isButton() && (customId.startsWith('ra_approve:') || customId.startsWith('ra_reject:'))) {
    const [action, ticketId] = customId.split(':');
    const { data: ticket } = await supabase.from('tickets_and_reports').select('*').eq('id', ticketId).single();
    if (!ticket || ticket.status !== 'pending') {
      return interaction.reply({ content: '⚠️ Эта заявка уже рассмотрена.', flags: MessageFlags.Ephemeral });
    }

    const config = await getGuildConfig(guild.id);
    const allowedRoles = getAllowedReviewersForRank(config, ticket.payload?.rankNum || 2, ticket.payload?.dirKey);
    const canReview =
      member.permissions.has('Administrator') ||
      (allowedRoles.length > 0 && member.roles.cache.some((r) => allowedRoles.includes(r.id)));

    if (!canReview) {
      return interaction.reply({
        content: '⛔ У вас нет прав проверять заявки на этот ранг и направление.',
        flags: MessageFlags.Ephemeral
      });
    }

    const isApprove = action === 'ra_approve';
    const modal = new ModalBuilder()
      .setCustomId(`ra_decision_modal:${isApprove ? 'approve' : 'reject'}:${ticket.id}`)
      .setTitle(isApprove ? 'Одобрение заявки на ранг' : 'Отклонение заявки на ранг');

    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('ra_note')
          .setLabel(isApprove ? 'Комментарий проверяющего' : 'Обязательная причина отказа')
          .setStyle(TextInputStyle.Paragraph)
          .setValue(isApprove ? 'Заявка одобрена. Подайте отчёт на повышение для получения ролей.' : '')
          .setRequired(!isApprove)
      )
    );

    return interaction.showModal(modal);
  }

  // 6. Фиксация решения -> публикация в канал "итог", ЛС кандидату, БЕЗ авто-выдачи ролей
  if (interaction.isModalSubmit() && customId.startsWith('ra_decision_modal:')) {
    const [, decision, ticketId] = customId.split(':');
    const note = interaction.fields.getTextInputValue('ra_note').trim() || 'Без комментария';

    const { data: ticket } = await supabase.from('tickets_and_reports').select('*').eq('id', ticketId).single();
    if (!ticket || ticket.status !== 'pending') {
      return interaction.reply({ content: '⚠️ Заявка уже рассмотрена.', flags: MessageFlags.Ephemeral });
    }

    const isApprove = decision === 'approve';
    const config = await getGuildConfig(guild.id);

    await supabase
      .from('tickets_and_reports')
      .update({ status: isApprove ? 'approved' : 'rejected', reviewer_id: user.id })
      .eq('id', ticket.id);

    const updatedReviewEmbed = EmbedBuilder.from(interaction.message.embeds[0])
      .setColor(isApprove ? '#57F287' : '#ED4245')
      .addFields({
        name: isApprove ? `✅ Одобрил: ${user.tag}` : `❌ Отклонил: ${user.tag}`,
        value: note.slice(0, 1024),
        inline: false
      });
    applyBotFooter(updatedReviewEmbed, client);

    await interaction.update({ embeds: [updatedReviewEmbed], components: [] });

    // Публикация в канал "итог" (apply_results)
    if (config?.channels?.apply_results) {
      const resCh = await guild.channels.fetch(config.channels.apply_results).catch(() => null);
      if (resCh && resCh.isTextBased()) {
        const resEmbed = new EmbedBuilder()
          .setTitle(isApprove ? `✅ Итог заявки на ранг #${ticket.id}: ОДОБРЕНА` : `❌ Итог заявки на ранг #${ticket.id}: ОТКЛОНЕНА`)
          .setColor(isApprove ? '#57F287' : '#ED4245')
          .addFields(
            { name: '👤 Кандидат', value: `<@${ticket.user_id}>`, inline: true },
            { name: '🎖 Ранг / Отдел', value: `**${ticket.payload?.fullTitle || '—'}**`, inline: true },
            { name: '👮 Проверил', value: `${user}`, inline: true },
            { name: '💬 Пояснение', value: note.slice(0, 1024), inline: false }
          )
          .setTimestamp();

        applyBotFooter(resEmbed, client);

        const components = [];
        if (!isApprove) {
          components.push(
            new ActionRowBuilder().addComponents(
              new ButtonBuilder()
                .setCustomId(`tk_open:appeal:${ticket.id}`)
                .setLabel('Обжаловать решение')
                .setEmoji('⚖️')
                .setStyle(ButtonStyle.Secondary)
            )
          );
        }

        const itogMsg = await resCh.send({ content: `<@${ticket.user_id}>`, embeds: [resEmbed], components });
        await supabase
          .from('tickets_and_reports')
          .update({ payload: { ...ticket.payload, itogMessageUrl: itogMsg.url, itogMessageId: itogMsg.id } })
          .eq('id', ticket.id);
      }
    }

    const targetMember = await guild.members.fetch(ticket.user_id).catch(() => null);
    if (targetMember) {
      await targetMember
        .send(
          isApprove
            ? `✅ Ваша заявка **#${ticket.id}** на ранг **${ticket.payload?.fullTitle}** одобрена (${user.tag})!\nПояснение: ${note}\n*Чтобы получить роли, подайте отчёт на повышение.*`
            : `❌ Ваша заявка **#${ticket.id}** на ранг **${ticket.payload?.fullTitle}** отклонена (${user.tag}).\nПричина: ${note}`
        )
        .catch(() => null);
    }

    await sendLog(guild, 'rank_changes', {
      title: isApprove ? `✅ Одобрена заявка на ранг #${ticket.id}` : `❌ Отклонена заявка на ранг #${ticket.id}`,
      color: isApprove ? '#57F287' : '#ED4245',
      user,
      fields: [
        { name: 'Кандидат', value: `<@${ticket.user_id}>`, inline: true },
        { name: 'Ранг', value: ticket.payload?.fullTitle || '—', inline: true },
        { name: 'Пояснение', value: note, inline: false }
      ]
    });
  }
}

async function openConfiguredRankModal(interaction, rankKey, dirKey) {
  const config = await getGuildConfig(interaction.guild.id);
  const rankObj = RANK_APPS_CONFIG.find((r) => r.key === rankKey);
  const fieldsCfg = Array.isArray(config?.rank_forms?.[rankKey]) && config.rank_forms[rankKey].length
    ? config.rank_forms[rankKey]
    : DEFAULT_RANK_FIELDS;

  const modal = new ModalBuilder()
    .setCustomId(`roleapp_submit:${rankKey}:${dirKey}`)
    .setTitle(`Заявка: ${(rankObj?.label.split(' (')[0] || rankKey).slice(0, 32)}`);

  for (const f of fieldsCfg.slice(0, 5)) {
    const input = new TextInputBuilder()
      .setCustomId(f.id)
      .setLabel(f.label.slice(0, 45))
      .setStyle(f.style === 'paragraph' ? TextInputStyle.Paragraph : TextInputStyle.Short)
      .setRequired(f.required !== false);

    if (f.placeholder) input.setPlaceholder(f.placeholder.slice(0, 100));
    modal.addComponents(new ActionRowBuilder().addComponents(input));
  }

  return interaction.showModal(modal);
}
