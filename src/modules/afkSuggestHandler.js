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

export async function handleAfkSuggestInteraction(interaction) {
  const { customId, guild, user, member } = interaction;

  // ================= 1. АФК И ОТПУСК =================
  if (interaction.isButton() && customId.startsWith('afk_modal:')) {
    const mode = customId.split(':')[1]; // 'afk' или 'vac'
    const modal = new ModalBuilder()
      .setCustomId(`afk_submit:${mode}`)
      .setTitle(mode === 'afk' ? 'Отойти в АФК' : 'Оформление отпуска');

    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('a_duration')
          .setLabel(mode === 'afk' ? 'На какое время отходите? (например: 2 часа)' : 'Срок отпуска (например: до 15.12.2026)')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('a_reason')
          .setLabel('Причина')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
      )
    );

    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId.startsWith('afk_submit:')) {
    const mode = customId.split(':')[1];
    const duration = interaction.fields.getTextInputValue('a_duration');
    const reason = interaction.fields.getTextInputValue('a_reason');
    const config = await getGuildConfig(guild.id);

    await supabase.from('users').upsert([{
      discord_id: user.id,
      guild_id: guild.id,
      is_afk: mode === 'afk'
    }], { onConflict: 'guild_id,discord_id' });

    if (mode === 'vac' && config?.roles?.vacation_role) {
      await member.roles.add(config.roles.vacation_role).catch(() => null);
    }

    await sendLog(guild, 'afk_vac', {
      title: mode === 'afk' ? '💤 Участник отошёл в АФК' : '🏖 Участник взял отпуск',
      color: mode === 'afk' ? '#95A5A6' : '#3498DB',
      user,
      fields: [
        { name: 'Участник', value: `${user} (\`${member.displayName}\`)`, inline: true },
        { name: 'Срок', value: duration, inline: true },
        { name: 'Причина', value: reason, inline: false }
      ]
    });

    return interaction.reply({
      content: mode === 'afk'
        ? `💤 Вы отмечены в статусе **АФК** (${duration}). Не забудьте нажать «Вернуться в строй» по возвращении!`
        : `🏖 Отпуск оформлен на срок **${duration}**${config?.roles?.vacation_role ? ' (роль Отпуск выдана)' : ''}.`,
      flags: MessageFlags.Ephemeral
    });
  }

  if (interaction.isButton() && customId === 'afk_return') {
    const config = await getGuildConfig(guild.id);

    await supabase.from('users').upsert([{
      discord_id: user.id,
      guild_id: guild.id,
      is_afk: false,
      vacation_until: null
    }]);

    if (config?.roles?.vacation_role && member.roles.cache.has(config.roles.vacation_role)) {
      await member.roles.remove(config.roles.vacation_role).catch(() => null);
    }

    await sendLog(guild, 'afk_vac', {
      title: '✅ Участник вернулся в строй',
      color: '#57F287',
      user,
      fields: [{ name: 'Участник', value: `${user} (\`${member.displayName}\`)`, inline: true }]
    });

    return interaction.reply({
      content: '✅ С возвращением! Ваш статус АФК/Отпуск снят.',
      flags: MessageFlags.Ephemeral
    });
  }

  // ================= 2. ПРЕДЛОЖЕНИЯ И ВОПРОСЫ ЛИДЕРУ =================
  if (interaction.isButton() && customId.startsWith('suggest_modal:')) {
    const type = customId.split(':')[1]; // 'idea' или 'question'
    const modal = new ModalBuilder()
      .setCustomId(`sug_submit:${type}`)
      .setTitle(type === 'idea' ? 'Предложение по улучшению' : 'Вопрос к лидеру');

    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('s_title')
          .setLabel('Краткая тема')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('s_body')
          .setLabel(type === 'idea' ? 'Подробно опишите ваше предложение' : 'Ваш вопрос к руководству семьи')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
      )
    );

    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId.startsWith('sug_submit:')) {
    const type = customId.split(':')[1];
    const title = interaction.fields.getTextInputValue('s_title');
    const body = interaction.fields.getTextInputValue('s_body');
    const config = await getGuildConfig(guild.id);

    if (type === 'idea') {
      const sugChId = config?.channels?.suggestions;
      if (!sugChId) {
        return interaction.reply({ content: '❌ Канал для предложений не привязан в админ-панели.', flags: MessageFlags.Ephemeral });
      }

      const sugCh = await guild.channels.fetch(sugChId).catch(() => null);
      if (sugCh && sugCh.isTextBased()) {
        const embed = new EmbedBuilder()
          .setTitle(`💡 Предложение: ${title}`)
          .setDescription(body)
          .setColor('#F1C40F')
          .setAuthor({ name: member.displayName, iconURL: user.displayAvatarURL() })
          .setFooter({ text: 'Голосуйте реакциями ниже: 👍 За | 👎 Против' })
          .setTimestamp();

        const msg = await sugCh.send({ embeds: [embed] });
        await msg.react('👍').catch(() => null);
        await msg.react('👎').catch(() => null);
      }

      return interaction.reply({
        content: '✅ Ваше предложение опубликовано на голосование!',
        flags: MessageFlags.Ephemeral
      });
    } else {
      const qChId = config?.channels?.leader_questions;
      if (!qChId) {
        return interaction.reply({ content: '❌ Канал для вопросов лидеру не привязан в админ-панели.', flags: MessageFlags.Ephemeral });
      }

      const qCh = await guild.channels.fetch(qChId).catch(() => null);
      if (qCh && qCh.isTextBased()) {
        const embed = new EmbedBuilder()
          .setTitle(`❓ Вопрос лидеру: ${title}`)
          .setDescription(body)
          .setColor('#9B59B6')
          .addFields({ name: 'Автор вопроса', value: `${user} (\`${member.displayName}\`)`, inline: true })
          .setTimestamp();

        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId(`sug_answer:${user.id}`)
            .setLabel('Ответить игроку в ЛС')
            .setEmoji('💬')
            .setStyle(ButtonStyle.Primary)
        );

        await qCh.send({ embeds: [embed], components: [row] });
      }

      return interaction.reply({
        content: '✅ Ваш вопрос передан лидеру! Ответ придёт вам в личные сообщения.',
        flags: MessageFlags.Ephemeral
      });
    }
  }

  // Ответ лидера на вопрос
  if (interaction.isButton() && customId.startsWith('sug_answer:')) {
    const authorId = customId.split(':')[1];
    const modal = new ModalBuilder()
      .setCustomId(`sug_ans_modal:${authorId}`)
      .setTitle('Ответ на вопрос игрока');

    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('ans_text')
          .setLabel('Текст ответа')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
      )
    );

    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId.startsWith('sug_ans_modal:')) {
    const authorId = customId.split(':')[1];
    const ansText = interaction.fields.getTextInputValue('ans_text');

    const targetMember = await guild.members.fetch(authorId).catch(() => null);
    if (targetMember) {
      await targetMember.send(
        `💬 **Ответ руководства семьи (${guild.name}) на ваш вопрос:**\n\n${ansText}\n\n*Ответил: ${user.tag}*`
      ).catch(() => null);
    }

    const updatedEmbed = EmbedBuilder.from(interaction.message.embeds[0])
      .setColor('#57F287')
      .addFields({ name: `Ответ от ${user.tag}`, value: ansText.slice(0, 1024), inline: false });

    return interaction.update({ embeds: [updatedEmbed], components: [] });
  }
}

