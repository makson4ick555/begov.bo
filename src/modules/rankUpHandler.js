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
import { FAMILY_RANKS } from './rolesManager.js';
import { RANK_DIRECTIONS, getAllowedReviewersForRank } from './rankAppHandler.js';

const PROMO_RANKS = [
  { key: 'rank_2', num: 2, label: '2 | Begov', branchPrefix: null, needDept: false },
  { key: 'rank_3', num: 3, label: '3 | Main', branchPrefix: null, needDept: false },
  { key: 'rank_4', num: 4, label: '4 | Main+', branchPrefix: null, needDept: false },
  { key: 'rank_5', num: 5, label: '5 | Recruit (Выбор направления)', branchPrefix: null, needDept: true },
  { key: 'rank_6', num: 6, label: '6 | Senior (Выбор отдела)', branchPrefix: 'r6', needDept: true },
  { key: 'rank_7', num: 7, label: '7 | Dep.High (Выбор отдела)', branchPrefix: 'r7', needDept: true },
  { key: 'rank_8', num: 8, label: '8 | Dep. Curator (Выбор отдела)', branchPrefix: 'r8', needDept: true },
  { key: 'rank_9', num: 9, label: '9 | Curator (Выбор отдела)', branchPrefix: 'r9', needDept: true },
  { key: 'rank_10', num: 10, label: '10 | Coller', branchPrefix: null, needDept: true },
  { key: 'rank_11', num: 11, label: '11 | Assistant Leader', branchPrefix: null, needDept: true },
  { key: 'rank_12', num: 12, label: '12 | Advisor Leader', branchPrefix: null, needDept: true },
  { key: 'rank_13', num: 13, label: '13 | Dep leader', branchPrefix: null, needDept: true }
];

export async function handleRankUpInteraction(interaction) {
  const { customId, guild, user, member, client } = interaction;

  // 1. Старт отчёта на повышение
  if (interaction.isButton() && customId === 'rankup_report_start') {
    const menu = new StringSelectMenuBuilder()
      .setCustomId('ru_pick_rank')
      .setPlaceholder('Выбери целевой ранг для повышения...')
      .addOptions(
        PROMO_RANKS.map((r) => ({
          label: r.label,
          description: r.num <= 3 ? 'Упрощённая форма (по одобренной заявке)' : 'Полный отчёт о проделанной работе',
          value: r.key,
          emoji: '📈'
        }))
      );

    return interaction.reply({
      content: '📈 **Отчёт на повышение:** выбери ранг, на который повышаешься:',
      components: [new ActionRowBuilder().addComponents(menu)],
      flags: MessageFlags.Ephemeral
    });
  }

  // 2. Выбор ранга (с 5 ранга — выбор направления)
  if (interaction.isStringSelectMenu() && customId === 'ru_pick_rank') {
    const rankKey = interaction.values[0];
    const rObj = PROMO_RANKS.find((r) => r.key === rankKey);

    if (rObj?.needDept) {
      const dMenu = new StringSelectMenuBuilder()
        .setCustomId(`ru_pick_dir:${rankKey}`)
        .setPlaceholder('Выбери направление / отдел...')
        .addOptions(RANK_DIRECTIONS);

      return interaction.update({
        content: `🧭 **Шаг 2 (${rObj.label.split(' (')[0]}):** Выбери направление:`,
        components: [new ActionRowBuilder().addComponents(dMenu)]
      });
    }

    return openRankUpModal(interaction, rankKey, 'none');
  }

  if (interaction.isStringSelectMenu() && customId.startsWith('ru_pick_dir:')) {
    const rankKey = customId.split(':')[1];
    const dirKey = interaction.values[0];
    return openRankUpModal(interaction, rankKey, dirKey);
  }

  // 3. Отправка отчёта на повышение
  if (interaction.isModalSubmit() && customId.startsWith('ru_submit:')) {
    const [, rankKey, dirKey] = customId.split(':');
    const rObj = PROMO_RANKS.find((r) => r.key === rankKey);
    const dirObj = RANK_DIRECTIONS.find((d) => d.key === dirKey);
    const config = await getGuildConfig(guild.id);
    const reviewChId = config?.channels?.rank_reports;

    if (!reviewChId) {
      return interaction.reply({
        content: '❌ Канал **«отчет-на-повышение»** не привязан в админ-панели.',
        flags: MessageFlags.Ephemeral
      });
    }

    const nickStatic = interaction.fields.getTextInputValue('ru_nick').trim();
    let workDone = 'По одобренной заявке на ранг';
    let proofLink = '';

    const configPre = await getGuildConfig(guild.id);
    const customFields = Array.isArray(configPre?.rankup_forms?.rankup) ? configPre.rankup_forms.rankup : [];
    const customAnswers = [];
    for (const f of customFields.slice(0, (rObj?.num || 2) <= 3 ? 3 : 2)) {
      const val = interaction.fields.getTextInputValue(f.id);
      if (val && val.trim()) customAnswers.push({ label: f.label, value: val.trim().slice(0, 1024) });
    }

    // Для Main (3) и ниже — проверка ссылки на одобренную заявку этого пользователя в БД
    if ((rObj?.num || 2) <= 3) {
      proofLink = interaction.fields.getTextInputValue('ru_app_link').trim();
      const msgIdMatch = proofLink.match(/\/(\d{17,20})(?:\/)?$/);
      const extractedMsgId = msgIdMatch ? msgIdMatch[1] : null;

      if (!extractedMsgId) {
        return interaction.reply({
          content: '❌ Укажите корректную ссылку на сообщение с вашей одобренной заявкой в Discord!',
          flags: MessageFlags.Ephemeral
        });
      }

      const { data: userApprovedApps } = await supabase
        .from('tickets_and_reports')
        .select('*')
        .eq('guild_id', guild.id)
        .eq('user_id', user.id)
        .eq('report_type', 'role_app')
        .eq('status', 'approved');

      const matchedApp = (userApprovedApps || []).find(
        (app) => app.message_id === extractedMsgId || app.payload?.itogMessageId === extractedMsgId
      );

      if (!matchedApp) {
        return interaction.reply({
          content: '❌ Эта ссылка не найдена среди **ваших одобренных заявок** в базе данных! Проверьте ссылку или дождитесь одобрения заявки.',
          flags: MessageFlags.Ephemeral
        });
      }
    } else {
      workDone = interaction.fields.getTextInputValue('ru_work').trim();
      proofLink = interaction.fields.getTextInputValue('ru_proof').trim();
    }

    const targetRankName = dirObj
      ? `${rObj?.label.split(' (')[0]} (${dirObj.label.replace(/^[^ ]+ /, '')})`
      : (rObj?.label || rankKey);

    const { data: ticket, error } = await supabase
      .from('tickets_and_reports')
      .insert([{
        guild_id: guild.id,
        user_id: user.id,
        report_type: 'rank_up',
        status: 'pending',
        payload: {
          rankKey,
          rankNum: rObj?.num || 2,
          branchPrefix: rObj?.branchPrefix || null,
          dirKey,
          targetRankName,
          nickStatic,
          workDone,
          proofLink,
          customAnswers
        }
      }])
      .select()
      .single();

    if (error || !ticket) {
      return interaction.reply({ content: '❌ Ошибка сохранения отчёта в БД.', flags: MessageFlags.Ephemeral });
    }

    const reviewCh = await guild.channels.fetch(reviewChId).catch(() => null);
    if (reviewCh && reviewCh.isTextBased()) {
      const embed = new EmbedBuilder()
        .setTitle(`📈 Отчёт на повышение #${ticket.id}`)
        .setColor('#5865F2')
        .setThumbnail(user.displayAvatarURL())
        .addFields(
          { name: '👤 Участник', value: `${user}`, inline: true },
          { name: '🪪 Ник и Статик', value: `\`${nickStatic}\``, inline: true },
          { name: '🎖 Целевой ранг', value: `**${targetRankName}**`, inline: true },
          { name: '📋 Проделанная работа', value: workDone.slice(0, 1024), inline: false },
          { name: '🔗 Доказательства / Ссылка', value: proofLink.slice(0, 1024), inline: false },
          ...(Array.isArray(ticket.payload?.customAnswers) && ticket.payload.customAnswers.length
            ? ticket.payload.customAnswers.slice(0, 5).map((a) => ({ name: `📝 ${String(a.label).slice(0, 250)}`, value: String(a.value).slice(0, 1024) || '—', inline: false }))
            : [])
        )
        .setTimestamp();

      applyBotFooter(embed, client);

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`ru_approve:${ticket.id}`).setLabel('Одобрить и выдать роли').setEmoji('✅').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`ru_reject:${ticket.id}`).setLabel('Отклонить').setEmoji('❌').setStyle(ButtonStyle.Danger)
      );

      const sentMsg = await reviewCh.send({ embeds: [embed], components: [row] });
      await supabase
        .from('tickets_and_reports')
        .update({ message_id: sentMsg.id, channel_id: reviewCh.id })
        .eq('id', ticket.id);
    }

    return interaction.reply({
      content: `✅ Ваш отчёт на повышение до **${targetRankName}** отправлен на проверку!`,
      flags: MessageFlags.Ephemeral
    });
  }

  // 4. Проверка отчёта на повышение -> применение матрицы повышений и выдача ролей
  if (interaction.isButton() && (customId.startsWith('ru_approve:') || customId.startsWith('ru_reject:'))) {
    const [action, ticketId] = customId.split(':');
    const { data: ticket } = await supabase.from('tickets_and_reports').select('*').eq('id', ticketId).single();
    if (!ticket || ticket.status !== 'pending') {
      return interaction.reply({ content: '⚠️ Этот отчёт уже проверен.', flags: MessageFlags.Ephemeral });
    }

    const config = await getGuildConfig(guild.id);
    const allowedRoles = getAllowedReviewersForRank(config, ticket.payload?.rankNum || 2, ticket.payload?.dirKey);
    const canReview =
      member.permissions.has('Administrator') ||
      (allowedRoles.length > 0 && member.roles.cache.some((r) => allowedRoles.includes(r.id)));

    if (!canReview) {
      return interaction.reply({
        content: '⛔ У вас нет прав проверять отчёты на повышение для этого ранга и отдела.',
        flags: MessageFlags.Ephemeral
      });
    }

    const isApprove = action === 'ru_approve';
    await supabase
      .from('tickets_and_reports')
      .update({ status: isApprove ? 'approved' : 'rejected', reviewer_id: user.id })
      .eq('id', ticket.id);

    const rolesCfg = config?.roles || {};
    const promotionsCfg = config?.promotions || {};
    const targetMember = await guild.members.fetch(ticket.user_id).catch(() => null);
    let promoTransitionText = `— -> **${ticket.payload?.targetRankName}**`;

    if (isApprove && targetMember) {
      let oldRoleMention = '—';
      let newRoleMention = '—';

            // 1) Проверяем настроенную матрицу повышений "роль -> роль" (guild_config.promotions)
      let appliedMatrix = false;
      for (const [fromRoleId, toRoleId] of Object.entries(promotionsCfg)) {
        if (targetMember.roles.cache.has(fromRoleId) && toRoleId) {
          oldRoleMention = `<@&${fromRoleId}>`;
          newRoleMention = `<@&${toRoleId}>`;
          await targetMember.roles.remove(fromRoleId).catch(() => null);
          await targetMember.roles.add(toRoleId).catch(() => null);
          appliedMatrix = true;
          break;
        }
      }

      // 2) Если матрица не сработала или дополняем основным рангом + веткой отдела
      const oldRankRoles = [];
      for (const r of FAMILY_RANKS) {
        if (rolesCfg[r.key] && targetMember.roles.cache.has(rolesCfg[r.key])) {
          oldRankRoles.push(rolesCfg[r.key]);
          if (!appliedMatrix) oldRoleMention = `<@&${rolesCfg[r.key]}>`;
        }
      }
      for (const [k, val] of Object.entries(rolesCfg)) {
        if (k.startsWith('branch_') && typeof val === 'string' && targetMember.roles.cache.has(val)) {
          oldRankRoles.push(val);
        }
      }

      if (!appliedMatrix && oldRankRoles.length) {
        await targetMember.roles.remove(oldRankRoles).catch(() => null);
      }

      const rolesToAdd = [];
      const targetMainRole = rolesCfg[ticket.payload?.rankKey];
      if (targetMainRole && !appliedMatrix) {
        rolesToAdd.push(targetMainRole);
        newRoleMention = `<@&${targetMainRole}>`;
      }

      if (ticket.payload?.branchPrefix && ticket.payload?.dirKey && ticket.payload.dirKey !== 'none') {
        const branchRoleId = rolesCfg[`branch_${ticket.payload.branchPrefix}_${ticket.payload.dirKey}`];
        if (branchRoleId) {
          rolesToAdd.push(branchRoleId);
          newRoleMention += ` + <@&${branchRoleId}>`;
        }
      }

      if (rolesToAdd.length) {
        await targetMember.roles.add(rolesToAdd).catch(() => null);
      }

      promoTransitionText = `${oldRoleMention} → ${newRoleMention}`;

      await supabase
        .from('users')
        .update({ rank_name: ticket.payload?.targetRankName, nickname: ticket.payload?.nickStatic })
        .eq('guild_id', guild.id)
        .eq('discord_id', ticket.user_id);

      await targetMember
        .send(
          `🎉 Ваш отчёт на повышение одобрен проверяющим ${user.tag}!\n` +
          `Повышение: **${ticket.payload?.targetRankName}**. Роли успешно выданы!`
        )
        .catch(() => null);
    } else if (!isApprove && targetMember) {
      await targetMember
        .send(`❌ Ваш отчёт на повышение до **${ticket.payload?.targetRankName}** отклонён проверяющим ${user.tag}.`)
        .catch(() => null);
    }

    const updatedEmbed = EmbedBuilder.from(interaction.message.embeds[0])
      .setColor(isApprove ? '#57F287' : '#ED4245')
      .addFields({
        name: isApprove ? `✅ Одобрил: ${user.tag}` : `❌ Отклонил: ${user.tag}`,
        value: isApprove ? `Роли успешно выданы (${promoTransitionText})` : 'Отчёт отклонён',
        inline: false
      });
    applyBotFooter(updatedEmbed, client);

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

    await interaction.update({ embeds: [updatedEmbed], components });

    if (isApprove) {
      await sendLog(guild, 'rank_changes', {
        title: `🎖 Повышение в ранге (Отчёт #${ticket.id})`,
        color: '#57F287',
        user,
        fields: [
          { name: 'Участник', value: `<@${ticket.user_id}>`, inline: true },
          { name: 'Ник и Статик', value: `\`${ticket.payload?.nickStatic || '—'}\``, inline: true },
          { name: 'Повышение', value: promoTransitionText, inline: true },
          { name: 'Доказательства / ссылка', value: (ticket.payload?.proofLink || '—').slice(0, 1024), inline: false },
          { name: 'Проверил', value: `${user} — **Роли успешно выданы**`, inline: false }
        ]
      });
    }
  }
}

async function openRankUpModal(interaction, rankKey, dirKey) {
  const rObj = PROMO_RANKS.find((r) => r.key === rankKey);
  const isSimple = (rObj?.num || 2) <= 3;
  const config = await getGuildConfig(interaction.guild.id);
  const customFields = Array.isArray(config?.rankup_forms?.rankup) ? config.rankup_forms.rankup : [];

  const modal = new ModalBuilder()
    .setCustomId(`ru_submit:${rankKey}:${dirKey}`)
    .setTitle(`Повышение: ${(rObj?.label.split(' (')[0] || rankKey).slice(0, 30)}`);

  if (isSimple) {
    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('ru_nick')
          .setLabel('Имя и статик')
          .setPlaceholder('Например: Ivan Begov #12345')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('ru_app_link')
          .setLabel('Ссылка на одобренную заявку')
          .setPlaceholder('https://discord.com...')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
      )
    );
  } else {
    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('ru_nick')
          .setLabel('Имя и статик')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('ru_work')
          .setLabel('Проделанная работа для повышения')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('ru_proof')
          .setLabel('Ссылки на доказательства / одобренную заявку')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
      )
    );
  }

  for (const f of customFields.slice(0, isSimple ? 3 : 2)) {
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
