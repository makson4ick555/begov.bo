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

export const CURATOR_DEPARTMENTS = [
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

export async function handleCuratorInteraction(interaction) {
  const { customId, guild, user, member } = interaction;

  // 1. Кнопка "Отправить отчёт" в канале задачи-кураторов
  if (interaction.isButton() && customId === 'cur_report_start') {
    const config = await getGuildConfig(guild.id);
    const allowedRoles = [
      config?.roles?.rank_8,
      config?.roles?.rank_9,
      ...(Array.isArray(config?.roles?.perm_leader_staff) ? config.roles.perm_leader_staff : [])
    ].filter(Boolean);

    const isCurator =
      member.permissions.has('Administrator') ||
      (allowedRoles.length > 0 && member.roles.cache.some((r) => allowedRoles.includes(r.id)));

    if (!isCurator) {
      return interaction.reply({
        content: '⛔ Отправлять отчёты кураторов могут только **Dep. Curator (8)**, **Curator (9)** и старший руководящий состав.',
        flags: MessageFlags.Ephemeral
      });
    }

    const menu = new StringSelectMenuBuilder()
      .setCustomId('cur_pick_dept')
      .setPlaceholder('Выбери свой отдел для отчёта...')
      .addOptions(CURATOR_DEPARTMENTS.map((d) => ({ label: d.label, value: d.key })));

    return interaction.reply({
      content: '📑 **Отчёт куратора:** выбери отдел, по которому сдаёшь отчёт:',
      components: [new ActionRowBuilder().addComponents(menu)],
      flags: MessageFlags.Ephemeral
    });
  }

  // 2. Открытие модального окна с нормами выбранного отдела
  if (interaction.isStringSelectMenu() && customId === 'cur_pick_dept') {
    const deptKey = interaction.values[0];
    const deptObj = CURATOR_DEPARTMENTS.find((d) => d.key === deptKey);
    const config = await getGuildConfig(guild.id);

    const norms = Array.isArray(config?.curator_norms?.[deptKey]) ? config.curator_norms[deptKey] : [];
    const normsPlaceholder = norms.length
      ? norms.map((n, i) => `${i + 1}) ${n.name} (Цель: ${n.target}) — введи число`).join('\n').slice(0, 100)
      : 'Опиши выполненные показатели по отделу...';

    let scladDefault = '';
    if (deptKey === 'sclad' && Array.isArray(config?.sclad_items)) {
      const needed = config.sclad_items.filter((i) => i.status === 'need');
      scladDefault = needed.length
        ? `Не хватает на складе: ${needed.map((i) => `${i.name} (${i.amount_note || 'нужно'})`).join(', ')}`
        : 'Все позиции склада в наличии.';
    }

    const modal = new ModalBuilder()
      .setCustomId(`cur_submit:${deptKey}`)
      .setTitle(`Отчёт: ${(deptObj?.label || deptKey).slice(0, 32)}`);

    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('c_period')
          .setLabel('Отчётный период (например: 01.12 – 14.12)')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('c_norms')
          .setLabel('Выполнение норм отдела (укажи цифры по пунктам)')
          .setStyle(TextInputStyle.Paragraph)
          .setPlaceholder(normsPlaceholder)
          .setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('c_text')
          .setLabel('Подробный отчёт, проблемы и предложения')
          .setStyle(TextInputStyle.Paragraph)
          .setValue(scladDefault.slice(0, 4000))
          .setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('c_disk')
          .setLabel('Ссылка на отчёт (Яндекс.Диск или Google Диск)')
          .setStyle(TextInputStyle.Short)
          .setPlaceholder('https://disk.yandex.ru/... или https://drive.google.com/...')
          .setRequired(true)
      )
    );

    const customFields = Array.isArray(config?.curator_forms?.[deptKey]) ? config.curator_forms[deptKey] : [];
    for (const f of customFields.slice(0, 1)) {
      modal.addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId(f.id)
            .setLabel((f.label || 'Доп. поле').slice(0, 45))
            .setPlaceholder((f.placeholder || '').slice(0, 100))
            .setStyle(f.style === 'short' ? TextInputStyle.Short : TextInputStyle.Paragraph)
            .setRequired(false)
        )
      );
    }

    return interaction.showModal(modal);
  }

  // 3. Проверка ссылки на Диск, подсчёт норм и отправка в канал отдела
  if (interaction.isModalSubmit() && customId.startsWith('cur_submit:')) {
    const deptKey = customId.split(':')[1];
    const deptObj = CURATOR_DEPARTMENTS.find((d) => d.key === deptKey);

    const period = interaction.fields.getTextInputValue('c_period').trim();
    const normsInput = interaction.fields.getTextInputValue('c_norms').trim();
    const reportText = interaction.fields.getTextInputValue('c_text').trim();
    const diskUrl = interaction.fields.getTextInputValue('c_disk').trim();

    const config0 = await getGuildConfig(guild.id);
    const customFields = Array.isArray(config0?.curator_forms?.[deptKey]) ? config0.curator_forms[deptKey] : [];
    const customAnswers = [];
    for (const f of customFields.slice(0, 1)) {
      const val = interaction.fields.getTextInputValue(f.id);
      if (val && val.trim()) customAnswers.push({ label: f.label, value: val.trim().slice(0, 1024) });
    }

    const diskOk =
      diskUrl.startsWith('https://disk.yandex.ru/') ||
      diskUrl.startsWith('https://yadi.sk/') ||
      diskUrl.startsWith('https://drive.google.com/');
    if (!diskOk) {
      return interaction.reply({
        content: '❌ Неверная ссылка! Ссылка на отчёт должна вести на **Яндекс.Диск** (`https://disk.yandex.ru/...`) или **Google Диск** (`https://drive.google.com/...`).',
        flags: MessageFlags.Ephemeral
      });
    }

    const config = await getGuildConfig(guild.id);
    const deptChannels = config?.channels?.curator_reports || {};
    const targetChId = deptChannels[deptKey];

    if (!targetChId) {
      return interaction.reply({
        content: `❌ Канал для отчётов отдела **${deptObj?.label || deptKey}** ещё не привязан в админ-панели.`,
        flags: MessageFlags.Ephemeral
      });
    }

    // Сверяем введённые числа с настроенными нормами отдела
    const normsList = Array.isArray(config?.curator_norms?.[deptKey]) ? config.curator_norms[deptKey] : [];
    const numbersInInput = (normsInput.match(/\d+/g) || []).map(Number);
    const missingNorms = [];
    const normsDetails = [];

    normsList.forEach((norm, idx) => {
      const targetNum = Number(norm.target) || 0;
      const actualNum = numbersInInput[idx] !== undefined ? numbersInInput[idx] : 0;
      const met = actualNum >= targetNum;
      normsDetails.push({ name: norm.name, target: targetNum, actual: actualNum, met });
      if (!met) {
        missingNorms.push(`${norm.name} (${actualNum}/${targetNum})`);
      }
    });

    const normsMet = missingNorms.length === 0;
    const normsSummaryText = normsList.length === 0
      ? 'Нормы для отдела не заданы (на усмотрение проверяющего)'
      : normsMet
        ? '✅ Выполнены'
        : `⚠️ Не выполнены: ${missingNorms.join(', ')}`;

    const { data: reportRow, error } = await supabase
      .from('curator_reports')
      .insert([{
        guild_id: guild.id,
        discord_id: user.id,
        department: deptKey,
        period_label: period,
        report_text: `${normsInput}\n\n${reportText}`,
        disk_url: diskUrl,
        norms_met: normsMet,
        norms_details: normsDetails,
        custom_answers: customAnswers,
        status: 'pending'
      }])
      .select()
      .single();

    if (error || !reportRow) {
      return interaction.reply({ content: '❌ Ошибка сохранения отчёта куратора в БД.', flags: MessageFlags.Ephemeral });
    }

    const deptChannel = await guild.channels.fetch(targetChId).catch(() => null);
    let sentMsg = null;

    if (deptChannel && deptChannel.isTextBased()) {
      const embed = new EmbedBuilder()
        .setTitle(`📑 Отчёт куратора #${reportRow.id} — ${deptObj?.label || deptKey.toUpperCase()}`)
        .setColor(normsMet ? '#5865F2' : '#FEE75C')
        .setThumbnail(user.displayAvatarURL())
        .addFields(
          { name: '👤 Куратор', value: `${user} (\`${member.displayName}\`)`, inline: true },
          { name: '🏷 Отдел', value: deptObj?.label || deptKey.toUpperCase(), inline: true },
          { name: '📅 Период', value: period, inline: true },
          { name: '📊 Статус норм', value: normsSummaryText, inline: false },
          { name: '📝 Показатели по нормам', value: normsInput.slice(0, 1024), inline: false },
          { name: '📋 Подробный отчёт', value: reportText.slice(0, 1024), inline: false },
          { name: '🔗 Ссылка на Диск', value: diskUrl, inline: false },
          ...(Array.isArray(customAnswers) && customAnswers.length
            ? customAnswers.map((a) => ({ name: `📝 ${String(a.label).slice(0, 250)}`, value: String(a.value).slice(0, 1024) || '—', inline: false }))
            : [])
        )
        .setTimestamp();

      applyBotFooter(embed, guild.client);

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`cur_approve:${reportRow.id}`).setLabel('Одобрить').setEmoji('✅').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`cur_reject:${reportRow.id}`).setLabel('Отклонить').setEmoji('❌').setStyle(ButtonStyle.Danger)
      );

      sentMsg = await deptChannel.send({ embeds: [embed], components: [row] });
      await supabase
        .from('curator_reports')
        .update({ message_id: sentMsg.id, channel_id: deptChannel.id })
        .eq('id', reportRow.id);
    }

    // Короткая сводка в общий канал "-отчеты-кураторов"
    const summaryChId = config?.channels?.curator_summary;
    if (summaryChId && sentMsg) {
      const sumCh = await guild.channels.fetch(summaryChId).catch(() => null);
      if (sumCh && sumCh.isTextBased()) {
        const sumEmbed = new EmbedBuilder()
          .setTitle(`📌 Сдан отчёт куратора #${reportRow.id}`)
          .setDescription(
            `• **Куратор:** ${user}\n` +
            `• **Отдел:** ${deptObj?.label || deptKey}\n` +
            `• **Период:** ${period}\n` +
            `• **Нормы:** ${normsSummaryText}\n` +
            `• **Полный отчёт:** [Перейти к отчёту](${sentMsg.url})`
          )
          .setColor('#5865F2')
          .setTimestamp();

               applyBotFooter(sumEmbed, guild.client);
        await sumCh.send({ embeds: [sumEmbed] }).catch(() => null);
      }
    }

    return interaction.reply({
      content: `✅ Ваш отчёт куратора **#${reportRow.id}** успешно отправлен в канал отдела!`,
      flags: MessageFlags.Ephemeral
    });
  }

  // 4. Проверка отчёта куратора (Одобрить / Отклонить)
  if (interaction.isButton() && (customId.startsWith('cur_approve:') || customId.startsWith('cur_reject:'))) {
    const [action, reportId] = customId.split(':');
    const { data: report } = await supabase.from('curator_reports').select('*').eq('id', reportId).single();

    if (!report || report.status !== 'pending') {
      return interaction.reply({ content: '⚠️ Этот отчёт уже проверен.', flags: MessageFlags.Ephemeral });
    }

    const config = await getGuildConfig(guild.id);
    const deptReviewerRoles = config?.reviewers?.[`curator_${report.department}`];
    const defaultLeaderRoles = Array.isArray(config?.roles?.perm_leader_staff) ? config.roles.perm_leader_staff : [];
    const allowedReviewers = Array.isArray(deptReviewerRoles) && deptReviewerRoles.length ? deptReviewerRoles : defaultLeaderRoles;

    const canCheck =
      member.permissions.has('Administrator') ||
      (allowedReviewers.length > 0 && member.roles.cache.some((r) => allowedReviewers.includes(r.id)));

    if (!canCheck) {
      return interaction.reply({
        content: '⛔ У вас нет прав проверять отчёты этого отдела.',
        flags: MessageFlags.Ephemeral
      });
    }

    if (action === 'cur_approve') {
      const modal = new ModalBuilder()
        .setCustomId(`cur_ok_modal:${report.id}`)
        .setTitle('Одобрение отчёта куратора');

      modal.addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('c_comm')
            .setLabel('Комментарий куратору (необязательно)')
            .setStyle(TextInputStyle.Short)
            .setValue('Отчёт принят, отличная работа!')
            .setRequired(false)
        )
      );
      return interaction.showModal(modal);
    } else {
      const modal = new ModalBuilder()
        .setCustomId(`cur_no_modal:${report.id}`)
        .setTitle('Отклонение отчёта куратора');

      modal.addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('c_reason')
            .setLabel('Обязательная причина отклонения')
            .setStyle(TextInputStyle.Paragraph)
            .setRequired(true)
        )
      );
      return interaction.showModal(modal);
    }
  }

  if (interaction.isModalSubmit() && (customId.startsWith('cur_ok_modal:') || customId.startsWith('cur_no_modal:'))) {
    const isApprove = customId.startsWith('cur_ok_modal:');
    const reportId = customId.split(':')[1];
    const note = isApprove
      ? (interaction.fields.getTextInputValue('c_comm') || 'Отчёт принят.')
      : interaction.fields.getTextInputValue('c_reason');

    const { data: report } = await supabase.from('curator_reports').select('*').eq('id', reportId).single();
    if (!report) return interaction.reply({ content: '❌ Отчёт не найден.', flags: MessageFlags.Ephemeral });

    await supabase
      .from('curator_reports')
      .update({
        status: isApprove ? 'approved' : 'rejected',
        reviewer_id: user.id,
        reject_reason: isApprove ? null : note
      })
      .eq('id', report.id);

    const updatedEmbed = EmbedBuilder.from(interaction.message.embeds[0])
      .setColor(isApprove ? '#57F287' : '#ED4245')
      .addFields({
        name: isApprove ? `✅ Одобрил: ${user.tag}` : `❌ Отклонил: ${user.tag}`,
        value: note.slice(0, 1024),
        inline: false
      });

    applyBotFooter(updatedEmbed, guild.client);
    await interaction.update({ embeds: [updatedEmbed], components: [] });

    const curMember = await guild.members.fetch(report.discord_id).catch(() => null);
    if (curMember) {
      await curMember
        .send(
          isApprove
            ? `✅ Ваш отчёт куратора **#${report.id}** (${report.department.toUpperCase()}) одобрен!\n**Комментарий (${user.tag}):** ${note}`
            : `❌ Ваш отчёт куратора **#${report.id}** (${report.department.toUpperCase()}) отклонён.\n**Причина (${user.tag}):** ${note}\nВы можете исправить недочёты и отправить отчёт заново.`
        )
        .catch(() => null);
    }

    await sendLog(guild, 'staff_actions', {
      title: isApprove ? `✅ Одобрен отчёт куратора #${report.id}` : `❌ Отклонён отчёт куратора #${report.id}`,
      color: isApprove ? '#57F287' : '#ED4245',
      user,
      fields: [
        { name: 'Куратор', value: `<@${report.discord_id}>`, inline: true },
        { name: 'Отдел', value: report.department.toUpperCase(), inline: true },
        { name: 'Комментарий / Причина', value: note, inline: false }
      ]
    });
  }
}
