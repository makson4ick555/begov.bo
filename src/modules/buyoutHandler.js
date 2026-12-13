import {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags
} from 'discord.js';
import { supabase } from '../config/supabase.js';
import { getGuildConfig } from '../utils/configManager.js';
import { sendLog } from '../utils/logger.js';
import { hasPermission } from './rolesManager.js';

export async function handleBuyoutInteraction(interaction) {
  const { customId, guild, user, member } = interaction;

  // 1. Кнопка "Отправить отчёт на скупку"
  if (interaction.isButton() && customId === 'buyout_report_start') {
    const modal = new ModalBuilder()
      .setCustomId('bo_submit')
      .setTitle('Отчёт на скупку');

    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('bo_nick')
          .setLabel('Ваш игровой Ник и Static ID')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('bo_items')
          .setLabel('Что и в каком количестве вы сдали?')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('bo_sum')
          .setLabel('Итоговая сумма к выплате ($)')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('bo_proof')
          .setLabel('Ссылки на скриншоты / видео сдачи')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
      )
    );

    return interaction.showModal(modal);
  }

  // 2. Отправка отчёта на проверку в Sclad
  if (interaction.isModalSubmit() && customId === 'bo_submit') {
    const config = await getGuildConfig(guild.id);
    const reviewChId = config?.channels?.buyouts;

    if (!reviewChId) {
      return interaction.reply({
        content: '❌ Канал для проверки/логов скупки не привязан в админ-панели.',
        flags: MessageFlags.Ephemeral
      });
    }

    const nick = interaction.fields.getTextInputValue('bo_nick');
    const items = interaction.fields.getTextInputValue('bo_items');
    const sum = interaction.fields.getTextInputValue('bo_sum');
    const proof = interaction.fields.getTextInputValue('bo_proof');

    const { data: ticket, error } = await supabase
      .from('tickets_and_reports')
      .insert([{
        guild_id: guild.id,
        user_id: user.id,
        report_type: 'buyout',
        status: 'pending',
        payload: { nick, items, sum, proof }
      }])
      .select()
      .single();

    if (error || !ticket) {
      return interaction.reply({ content: '❌ Ошибка сохранения отчёта в базу.', flags: MessageFlags.Ephemeral });
    }

    const reviewCh = await guild.channels.fetch(reviewChId).catch(() => null);
    if (reviewCh && reviewCh.isTextBased()) {
      const embed = new EmbedBuilder()
        .setTitle(`📦 Отчёт на скупку #${ticket.id}`)
        .setColor('#FEE75C')
        .setThumbnail(user.displayAvatarURL())
        .addFields(
          { name: 'Сотрудник', value: `${user} (\`${nick}\`)`, inline: true },
          { name: 'Сумма к выплате', value: `**${sum}**`, inline: true },
          { name: 'Сданные ресурсы / предметы', value: items.slice(0, 1024), inline: false },
          { name: 'Доказательства', value: proof.slice(0, 1024), inline: false }
        )
        .setTimestamp();

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`bo_approve:${ticket.id}`).setLabel('Одобрить скупку').setEmoji('✅').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`bo_reject:${ticket.id}`).setLabel('Отклонить').setEmoji('❌').setStyle(ButtonStyle.Danger)
      );

      await reviewCh.send({ embeds: [embed], components: [row] });
    }

    return interaction.reply({
      content: '✅ Ваш отчёт на скупку отправлен отделу Sclad на проверку!',
      flags: MessageFlags.Ephemeral
    });
  }

  // 3. Проверка скупки (Одобрить -> отправка в Запрос выплат / Отклонить)
  if (interaction.isButton() && (customId.startsWith('bo_approve:') || customId.startsWith('bo_reject:'))) {
    const canCheck = await hasPermission(member, 'perm_buyout_check');
    if (!canCheck) {
      return interaction.reply({ content: '⛔ У вас нет прав проверять скупку и выплаты.', flags: MessageFlags.Ephemeral });
    }

    const [action, ticketId] = customId.split(':');
    const { data: ticket } = await supabase.from('tickets_and_reports').select('*').eq('id', ticketId).single();
    if (!ticket || ticket.status !== 'pending') {
      return interaction.reply({ content: '⚠️ Этот отчёт уже проверен.', flags: MessageFlags.Ephemeral });
    }

    const isApprove = action === 'bo_approve';
    await supabase
      .from('tickets_and_reports')
      .update({ status: isApprove ? 'approved' : 'rejected', reviewer_id: user.id })
      .eq('id', ticket.id);

    const updatedEmbed = EmbedBuilder.from(interaction.message.embeds[0])
      .setColor(isApprove ? '#57F287' : '#ED4245')
      .setFooter({ text: `${isApprove ? 'Одобрил' : 'Отклонил'}: ${user.tag}` });

    await interaction.update({ embeds: [updatedEmbed], components: [] });

    if (isApprove) {
      const config = await getGuildConfig(guild.id);
      const payoutChId = config?.channels?.payout_req;

      if (payoutChId) {
        const payoutCh = await guild.channels.fetch(payoutChId).catch(() => null);
        if (payoutCh && payoutCh.isTextBased()) {
          const payEmbed = new EmbedBuilder()
            .setTitle(`💰 Запрос на выплату #${ticket.id}`)
            .setColor('#3498DB')
            .addFields(
              { name: 'Получатель', value: `<@${ticket.user_id}> (\`${ticket.payload?.nick || '—'}\`)`, inline: true },
              { name: 'Сумма выплаты', value: `**${ticket.payload?.sum || '—'}**`, inline: true },
              { name: 'Проверил (Sclad)', value: `${user}`, inline: true },
              { name: 'Позиции скупки', value: (ticket.payload?.items || '—').slice(0, 1024), inline: false }
            )
            .setTimestamp();

          const payRow = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
              .setCustomId(`bo_paid:${ticket.id}`)
              .setLabel('Выплачено')
              .setEmoji('💵')
              .setStyle(ButtonStyle.Success)
          );

          await payoutCh.send({ embeds: [payEmbed], components: [payRow] });
        }
      }
    } else {
      const targetMember = await guild.members.fetch(ticket.user_id).catch(() => null);
      if (targetMember) {
        await targetMember.send(`❌ Ваш отчёт на скупку **#${ticket.id}** отклонён проверяющим ${user.tag}.`).catch(() => null);
      }
    }
    return;
  }

  // 4. Кнопка "Выплачено" в канале запросов выплат
  if (interaction.isButton() && customId.startsWith('bo_paid:')) {
    const canPay = await hasPermission(member, 'perm_buyout_check');
    if (!canPay) {
      return interaction.reply({ content: '⛔ У вас нет прав подтверждать выплаты.', flags: MessageFlags.Ephemeral });
    }

    const ticketId = customId.split(':')[1];
    const { data: ticket } = await supabase.from('tickets_and_reports').select('*').eq('id', ticketId).single();
    if (!ticket || ticket.status === 'paid') {
      return interaction.reply({ content: '⚠️ Выплата по этому отчёту уже отмечена.', flags: MessageFlags.Ephemeral });
    }

    await supabase.from('tickets_and_reports').update({ status: 'paid' }).eq('id', ticket.id);

    const paidEmbed = EmbedBuilder.from(interaction.message.embeds[0])
      .setTitle(`✅ ВЫПЛАЧЕНО #${ticket.id}`)
      .setColor('#57F287')
      .setFooter({ text: `Выплатил: ${user.tag}` });

    await interaction.update({ embeds: [paidEmbed], components: [] });

    const targetMember = await guild.members.fetch(ticket.user_id).catch(() => null);
    if (targetMember) {
      await targetMember.send(
        `💵 Вам произведена выплата по скупке **#${ticket.id}** на сумму **${ticket.payload?.sum}** (Выплатил: ${user.tag}).`
      ).catch(() => null);
    }

    await sendLog(guild, 'payouts', {
      title: `💵 Произведена выплата по скупке #${ticket.id}`,
      color: '#57F287',
      user,
      fields: [
        { name: 'Получатель', value: `<@${ticket.user_id}> (\`${ticket.payload?.nick || '—'}\`)`, inline: true },
        { name: 'Сумма', value: `**${ticket.payload?.sum || '—'}**`, inline: true },
        { name: 'Выплатил', value: `${user}`, inline: true }
      ]
    });
  }
}
