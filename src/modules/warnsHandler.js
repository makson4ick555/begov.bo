import {
  EmbedBuilder,
  ActionRowBuilder,
  UserSelectMenuBuilder,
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
import { hasPermission } from './rolesManager.js';

async function syncWarnRoles(member, config, warnCount) {
  if (!member) return;
  const r = config?.roles || {};
  const allWarnRoles = [r.warn_1, r.warn_2, r.warn_3].filter(Boolean);
  if (allWarnRoles.length) {
    await member.roles.remove(allWarnRoles).catch(() => null);
  }
  if (warnCount === 1 && r.warn_1) await member.roles.add(r.warn_1).catch(() => null);
  if (warnCount === 2 && r.warn_2) await member.roles.add(r.warn_2).catch(() => null);
  if (warnCount >= 3 && r.warn_3) await member.roles.add(r.warn_3).catch(() => null);
}

export async function handleWarnsInteraction(interaction) {
  const { customId, guild, user, member } = interaction;

  // ================= 1. ОТКРЫТИЕ ПАНЕЛИ ВЫГОВОРОВ ИЗ АДМИНКИ =================
  if (interaction.isButton() && customId === 'adm_warn_panel') {
    const canWarn = await hasPermission(member, 'perm_warn_manage');
    if (!canWarn) {
      return interaction.reply({ content: '⛔ У вас нет прав управлять выговорами.', flags: MessageFlags.Ephemeral });
    }

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('wn_adm_pick:give').setLabel('Выдать выговор').setEmoji('⚠️').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId('wn_adm_pick:remove').setLabel('Снять выговор').setEmoji('🛡️').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId('wn_active_list').setLabel('Список активных варнов').setEmoji('📋').setStyle(ButtonStyle.Secondary)
    );

    return interaction.reply({
      content: '⚖️ **Управление выговорами (Discipline):** выбери действие:',
      components: [row],
      flags: MessageFlags.Ephemeral
    });
  }

  // Список всех активных выговоров на сервере
  if (interaction.isButton() && customId === 'wn_active_list') {
    const canWarn = await hasPermission(member, 'perm_warn_manage');
    if (!canWarn) {
      return interaction.reply({ content: '⛔ У вас нет прав просматривать этот список.', flags: MessageFlags.Ephemeral });
    }

    const { data: warnedUsers } = await supabase
      .from('users')
      .select('discord_id, nickname, warns')
      .eq('guild_id', guild.id)
      .gt('warns', 0)
      .order('warns', { ascending: false });

    const listText = warnedUsers?.length
      ? warnedUsers
          .map((u) => `• <@${u.discord_id}> (\`${u.nickname || '—'}\`) — **${u.warns}/3** ${u.warns >= 3 ? '🚨 **ЛИМИТ!**' : ''}`)
          .join('\n')
          .slice(0, 3900)
      : '🟢 Активных выговоров в семье сейчас нет!';

    const embed = new EmbedBuilder()
      .setTitle(`📋 Активные выговоры состава (${warnedUsers?.length || 0})`)
      .setDescription(listText)
      .setColor(warnedUsers?.length ? '#ED4245' : '#57F287')
      .setTimestamp();
    applyBotFooter(embed);

    return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  }

  // Выбор игрока для выдачи или снятия выговора
  if (interaction.isButton() && customId.startsWith('wn_adm_pick:')) {
    const canWarn = await hasPermission(member, 'perm_warn_manage');
    if (!canWarn) {
      return interaction.reply({ content: '⛔ У вас нет прав управлять выговорами.', flags: MessageFlags.Ephemeral });
    }

    const mode = customId.split(':')[1];
    const userPicker = new UserSelectMenuBuilder()
      .setCustomId(`wn_adm_user:${mode}`)
      .setPlaceholder('Выбери участника семьи...');

    return interaction.reply({
      content: mode === 'give' ? '⚠️ Выбери игрока для выдачи выговора:' : '🛡️ Выбери игрока для снятия выговора:',
      components: [new ActionRowBuilder().addComponents(userPicker)],
      flags: MessageFlags.Ephemeral
    });
  }

  if (interaction.isUserSelectMenu() && customId.startsWith('wn_adm_user:')) {
    const mode = customId.split(':')[1];
    const targetId = interaction.values[0];

    const modal = new ModalBuilder()
      .setCustomId(`wn_adm_modal:${mode}:${targetId}`)
      .setTitle(mode === 'give' ? 'Выдать выговор' : 'Снять выговор');

    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('w_reason')
          .setLabel(mode === 'give' ? 'Причина выдачи и пункт устава' : 'Почему снимается выговор?')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('w_proof')
          .setLabel('Ссылка на доказательства / откат (необяз.)')
          .setStyle(TextInputStyle.Short)
          .setRequired(false)
      )
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId.startsWith('wn_adm_modal:')) {
    const [, mode, targetId] = customId.split(':');
    const reason = interaction.fields.getTextInputValue('w_reason').trim();
    const proof = interaction.fields.getTextInputValue('w_proof').trim() || 'Не приложено';
    const config = await getGuildConfig(guild.id);

    let { data: uRow } = await supabase.from('users').select('*').eq('discord_id', targetId).maybeSingle();
    if (!uRow) {
      const { data: created } = await supabase
        .from('users')
        .insert([{ discord_id: targetId, guild_id: guild.id, warns: 0 }])
        .select()
        .single();
      uRow = created;
    }

    const currentWarns = uRow?.warns || 0;
    const newWarns = mode === 'give' ? Math.min(3, currentWarns + 1) : Math.max(0, currentWarns - 1);

    await supabase.from('users').update({ warns: newWarns }).eq('discord_id', targetId);

    const targetMember = await guild.members.fetch(targetId).catch(() => null);
    await syncWarnRoles(targetMember, config, newWarns);

    if (targetMember) {
      const dmEmbed = new EmbedBuilder()
        .setTitle(mode === 'give' ? `⚠️ Вам выдан выговор (${newWarns}/3)` : `🛡️ С вас снят выговор (${newWarns}/3)`)
        .setDescription(
          `• **Сервер:** ${guild.name}\n` +
          `• **Статус выговоров:** **${newWarns}/3**\n` +
          `• **Причина:** ${reason}\n` +
          `• **Доказательства:** ${proof}\n` +
          `• **Исполнитель:** ${user.tag}` +
          (newWarns >= 3 ? '\n\n🚨 **Внимание! Вы достигли лимита 3/3 выговоров.**' : '')
        )
        .setColor(mode === 'give' ? '#ED4245' : '#57F287')
        .setTimestamp();
      applyBotFooter(dmEmbed);

      const dmComponents = [];
      if (mode === 'give') {
        dmComponents.push(
          new ActionRowBuilder().addComponents(
            new ButtonBuilder()
              .setCustomId('tk_open:warn:0')
              .setLabel('Обжаловать выговор (Открыть тикет)')
              .setEmoji('⚖️')
              .setStyle(ButtonStyle.Secondary)
          )
        );
      }

      await targetMember.send({ embeds: [dmEmbed], components: dmComponents }).catch(() => null);
    }

    const limitNotice = mode === 'give' && newWarns >= 3
      ? '\n🚨 **ДОСТИГНУТ ЛИМИТ 3/3 ВЫГОВОРОВ! Требуется исключение или понижение.**'
      : '';

    await sendLog(guild, mode === 'give' ? 'warn_give' : 'warn_work', {
      title: mode === 'give' ? `⚠️ Выдан выговор (${newWarns}/3)` : `🛡️ Снят выговор (${newWarns}/3)`,
      color: mode === 'give' ? '#ED4245' : '#57F287',
      description: limitNotice || undefined,
      user,
      fields: [
        { name: 'Участник', value: `<@${targetId}>`, inline: true },
        { name: 'Выговоры', value: `**${newWarns}/3**`, inline: true },
        { name: 'Исполнитель', value: `${user}`, inline: true },
        { name: 'Причина', value: reason.slice(0, 1024), inline: false },
        { name: 'Доказательства', value: proof.slice(0, 1024), inline: false }
      ]
    });

    return interaction.reply({
      content: `✅ Статус выговоров <@${targetId}> обновлён: **${newWarns}/3**.${limitNotice}`,
      flags: MessageFlags.Ephemeral
    });
  }

  // ================= 2. ОТРАБОТКА ВЫГОВОРА ОТ ИГРОКА =================
  if (interaction.isButton() && customId.startsWith('warn_action:')) {
    const type = customId.split(':')[1];
    const { data: uRow } = await supabase.from('users').select('warns').eq('discord_id', user.id).maybeSingle();
    const warns = uRow?.warns || 0;

    if (warns <= 0) {
      return interaction.reply({ content: '✅ У вас нет активных выговоров (0/3)!', flags: MessageFlags.Ephemeral });
    }

    const modal = new ModalBuilder()
      .setCustomId(`wn_user_submit:${type}`)
      .setTitle('Отчёт на отработку выговора');

    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('wu_nick').setLabel('Ваш игровой Ник и Static').setStyle(TextInputStyle.Short).setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('wu_proof')
          .setLabel('Доказательства отработки (ссылки на скрины/откаты)')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
      )
    );

    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId.startsWith('wn_user_submit:')) {
    const type = customId.split(':')[1];
    const nick = interaction.fields.getTextInputValue('wu_nick');
    const proof = interaction.fields.getTextInputValue('wu_proof');
    const config = await getGuildConfig(guild.id);
    const targetChId = config?.channels?.warn_work;

        if (!targetChId) {
      return interaction.reply({ content: '❌ Канал для отработки варнов не привязан в админке.', flags: MessageFlags.Ephemeral });
    }

    const { data: ticket } = await supabase
      .from('tickets_and_reports')
      .insert([{
        guild_id: guild.id,
        user_id: user.id,
        report_type: 'warn_appeal',
        status: 'pending',
        payload: { type, nick, proof }
      }])
      .select()
      .single();

    const targetCh = await guild.channels.fetch(targetChId).catch(() => null);
    if (targetCh && targetCh.isTextBased()) {
      const embed = new EmbedBuilder()
        .setTitle(`🛠 Заявка на отработку выговора #${ticket.id}`)
        .setColor('#FEE75C')
        .addFields(
          { name: 'Игрок', value: `${user} (\`${nick}\`)`, inline: true },
          { name: 'Доказательства отработки', value: proof.slice(0, 1024), inline: false }
        )
        .setTimestamp();
      applyBotFooter(embed);

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`wn_rev_ok:${ticket.id}`).setLabel('Принять (Снять 1 варн)').setEmoji('✅').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`wn_rev_no:${ticket.id}`).setLabel('Отклонить').setEmoji('❌').setStyle(ButtonStyle.Danger)
      );

      await targetCh.send({ embeds: [embed], components: [row] });
    }

    return interaction.reply({ content: '✅ Ваша заявка на отработку отправлена отделу Discipline!', flags: MessageFlags.Ephemeral });
  }

  // ================= 3. ПРОВЕРКА ОТРАБОТКИ =================
  if (interaction.isButton() && (customId.startsWith('wn_rev_ok:') || customId.startsWith('wn_rev_no:'))) {
    const canWarn = await hasPermission(member, 'perm_warn_manage');
    if (!canWarn) {
      return interaction.reply({ content: '⛔ У вас нет прав рассматривать отработки варнов.', flags: MessageFlags.Ephemeral });
    }

    const [action, ticketId] = customId.split(':');
    const { data: ticket } = await supabase.from('tickets_and_reports').select('*').eq('id', ticketId).single();
    if (!ticket || ticket.status !== 'pending') {
      return interaction.reply({ content: '⚠️ Заявка уже рассмотрена.', flags: MessageFlags.Ephemeral });
    }

    const isOk = action === 'wn_rev_ok';
    await supabase.from('tickets_and_reports').update({ status: isOk ? 'approved' : 'rejected', reviewer_id: user.id }).eq('id', ticket.id);

    const config = await getGuildConfig(guild.id);
    const targetMember = await guild.members.fetch(ticket.user_id).catch(() => null);

    if (isOk) {
      const { data: uRow } = await supabase.from('users').select('warns').eq('discord_id', ticket.user_id).single();
      const newWarns = Math.max(0, (uRow?.warns || 1) - 1);
      await supabase.from('users').update({ warns: newWarns }).eq('discord_id', ticket.user_id);
      await syncWarnRoles(targetMember, config, newWarns);

      if (targetMember) {
        await targetMember.send(`✅ Ваша отработка выговора одобрена (${user.tag})! Активных выговоров: **${newWarns}/3**.`).catch(() => null);
      }
    } else if (targetMember) {
      await targetMember.send(`❌ Ваша заявка на отработку выговора отклонена (${user.tag}).`).catch(() => null);
    }

    const updatedEmbed = EmbedBuilder.from(interaction.message.embeds[0])
      .setColor(isOk ? '#57F287' : '#ED4245')
      .addFields({ name: isOk ? `✅ Одобрил: ${user.tag}` : `❌ Отклонил: ${user.tag}`, value: isOk ? 'Снят 1 выговор' : 'Отклонено', inline: false });
    applyBotFooter(updatedEmbed);

    return interaction.update({ embeds: [updatedEmbed], components: [] });
  }
}
