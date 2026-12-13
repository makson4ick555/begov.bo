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
import { getGuildConfig, updateGuildConfig, applyBotFooter } from '../utils/configManager.js';
import { sendLog } from '../utils/logger.js';
import { hasPermission } from './rolesManager.js';

const activeGiveaways = new Map();

export async function handlePointsShopInteraction(interaction) {
  const { customId, guild, user, member, client } = interaction;

  // ================= АДМИНКА: НАСТРОЙКА МАГАЗИНА, ЗАДАНИЙ, ВОЙСА И РОЗЫГРЫШЕЙ =================
  if (interaction.isButton() && customId === 'adm_shop_tasks') {
    const config = await getGuildConfig(guild.id);
    const curRate = Number(config?.roles?.voice_points_per_hour || 0);

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('ps_adm_add:task').setLabel('Добавить задание').setEmoji('⭐').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId('ps_adm_add:shop').setLabel('Добавить товар').setEmoji('🛒').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('ps_adm_voice_rate').setLabel(`Войс: ${curRate} б./час`).setEmoji('🎙').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('ps_adm_del_menu').setLabel('Удалить пункт').setEmoji('🗑️').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId('ps_giveaway_modal').setLabel('Розыгрыш').setEmoji('🎁').setStyle(ButtonStyle.Secondary)
    );

    return interaction.reply({
      content: `🛒 **Управление баллами, магазином и розыгрышами:**\n🎙 Текущая ставка за войс: **${curRate} баллов за 1 час**`,
      components: [row],
      flags: MessageFlags.Ephemeral
    });
  }

  if (interaction.isButton() && customId === 'ps_adm_voice_rate') {
    const modal = new ModalBuilder()
      .setCustomId('ps_adm_voice_save')
      .setTitle('Начисление баллов за войс');

    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('v_rate')
          .setLabel('Сколько баллов давать за 1 час в войсе?')
          .setPlaceholder('Например: 5 (введи 0 чтобы отключить)')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
      )
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId === 'ps_adm_voice_save') {
    const rate = Math.max(0, parseInt(interaction.fields.getTextInputValue('v_rate'), 10) || 0);
    await updateGuildConfig(guild.id, 'roles', 'voice_points_per_hour', rate);

    return interaction.reply({
      content: rate > 0
        ? `✅ Настроено! Теперь за каждый полный час в голосовом канале игроки автоматически получают **${rate} б.**`
        : '✅ Авто-начисление баллов за войс отключено (**0 б./час**).',
      flags: MessageFlags.Ephemeral
    });
  }

  if (interaction.isButton() && customId.startsWith('ps_adm_add:')) {
    const itemType = customId.split(':')[1];
    const modal = new ModalBuilder()
      .setCustomId(`ps_adm_create:${itemType}`)
      .setTitle(itemType === 'task' ? 'Новое задание на баллы' : 'Новый товар в магазин');

    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('i_name').setLabel('Название (например: Участие в МП)').setStyle(TextInputStyle.Short).setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('i_pts').setLabel('Количество баллов (число)').setStyle(TextInputStyle.Short).setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('i_desc')
          .setLabel(itemType === 'task' ? 'Какие поля/скрины приложить' : 'Описание товара / приза')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('i_role')
          .setLabel('ID выдаваемой роли (необязательно)')
          .setStyle(TextInputStyle.Short)
          .setRequired(false)
      )
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId.startsWith('ps_adm_create:')) {
    const itemType = customId.split(':')[1];
    const name = interaction.fields.getTextInputValue('i_name');
    const points_amount = Math.abs(parseInt(interaction.fields.getTextInputValue('i_pts'), 10));
    const description = interaction.fields.getTextInputValue('i_desc');
    const role_id = interaction.fields.getTextInputValue('i_role').trim() || null;

    if (isNaN(points_amount) || points_amount <= 0) {
      return interaction.reply({ content: '❌ Укажи корректное число баллов > 0.', flags: MessageFlags.Ephemeral });
    }

    await supabase.from('shop_and_tasks').insert([{
      guild_id: guild.id,
      item_type: itemType,
      name,
      description,
      points_amount,
      role_id
    }]);

    return interaction.reply({
      content: `✅ ${itemType === 'task' ? 'Задание' : 'Товар'} **«${name}»** (${points_amount} б.) добавлен!`,
      flags: MessageFlags.Ephemeral
    });
  }

  if (interaction.isButton() && customId === 'ps_adm_del_menu') {
    const { data: items } = await supabase.from('shop_and_tasks').select('*').eq('guild_id', guild.id).eq('is_active', true);
    if (!items?.length) {
      return interaction.reply({ content: '📭 Список заданий и товаров пока пуст.', flags: MessageFlags.Ephemeral });
    }
    const menu = new StringSelectMenuBuilder()
      .setCustomId('ps_adm_del_confirm')
      .setPlaceholder('Выбери пункт для удаления...')
      .addOptions(
        items.slice(0, 25).map((i) => ({
          label: `[${i.item_type === 'task' ? 'Задание' : 'Товар'}] ${i.name}`,
          description: `${i.points_amount} баллов`,
          value: String(i.id)
        }))
      );
    return interaction.update({ content: '🗑️ Выбери пункт для удаления:', components: [new ActionRowBuilder().addComponents(menu)] });
  }

  if (interaction.isStringSelectMenu() && customId === 'ps_adm_del_confirm') {
    const id = parseInt(interaction.values[0], 10);
    await supabase.from('shop_and_tasks').delete().eq('id', id);
    return interaction.update({ content: '✅ Пункт успешно удалён.', components: [] });
  }

  // ================= ОТЧЁТЫ НА БАЛЛЫ (ДЛЯ ИГРОКОВ И ПРОВЕРЯЮЩИХ) =================
  if (interaction.isButton() && customId === 'points_report_start') {
    const { data: tasks } = await supabase
      .from('shop_and_tasks')
      .select('*')
      .eq('guild_id', guild.id)
      .eq('item_type', 'task')
      .eq('is_active', true);

    if (!tasks?.length) {
      return interaction.reply({ content: '⚠️ Задания на баллы ещё не настроены в админ-панели.', flags: MessageFlags.Ephemeral });
    }

    const menu = new StringSelectMenuBuilder()
      .setCustomId('ps_task_select')
      .setPlaceholder('Выбери активность за которую сдаёшь отчёт...')
      .addOptions(
        tasks.slice(0, 25).map((t) => ({
          label: `${t.name} (+${t.points_amount} б.)`,
          description: (t.description || '').slice(0, 95),
          value: String(t.id),
          emoji: '⭐'
        }))
      );

    return interaction.reply({
      content: '⭐ **Выбери задание из списка ниже:**',
      components: [new ActionRowBuilder().addComponents(menu)],
      flags: MessageFlags.Ephemeral
    });
  }

  if (interaction.isStringSelectMenu() && customId === 'ps_task_select') {
    const taskId = interaction.values[0];
    const { data: task } = await supabase.from('shop_and_tasks').select('*').eq('id', taskId).single();
    if (!task) return interaction.reply({ content: '❌ Задание не найдено.', flags: MessageFlags.Ephemeral });

    const modal = new ModalBuilder()
      .setCustomId(`ps_task_submit:${task.id}`)
      .setTitle(`Отчёт: ${task.name.slice(0, 35)}`);

    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('t_nick').setLabel('Ваш игровой Ник и Static').setStyle(TextInputStyle.Short).setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('t_proof')
          .setLabel(`Доказательства (${(task.description || 'Ссылки на скрины/видео').slice(0, 35)})`)
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
      )
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId.startsWith('ps_task_submit:')) {
    const taskId = customId.split(':')[1];
    const { data: task } = await supabase.from('shop_and_tasks').select('*').eq('id', taskId).single();
    if (!task) return interaction.reply({ content: '❌ Задание не найдено.', flags: MessageFlags.Ephemeral });

    const nick = interaction.fields.getTextInputValue('t_nick');
    const proof = interaction.fields.getTextInputValue('t_proof');
    const config = await getGuildConfig(guild.id);
    const reviewChId = config?.channels?.points;

    if (!reviewChId) {
      return interaction.reply({ content: '❌ Канал для проверки/логов баллов не привязан в админке.', flags: MessageFlags.Ephemeral });
    }

    const { data: ticket } = await supabase
      .from('tickets_and_reports')
      .insert([{
        guild_id: guild.id,
        user_id: user.id,
        report_type: 'points',
        status: 'pending',
        payload: { taskName: task.name, points: task.points_amount, nick, proof }
      }])
      .select()
      .single();

    const reviewCh = await guild.channels.fetch(reviewChId).catch(() => null);
    if (reviewCh && reviewCh.isTextBased()) {
      const embed = new EmbedBuilder()
                .setTitle(`⭐ Отчёт на баллы #${ticket.id}`)
        .setColor('#FEE75C')
        .addFields(
          { name: 'Игрок', value: `${user} (\`${nick}\`)`, inline: true },
          { name: 'Активность', value: `${task.name} (**+${task.points_amount} б.**)`, inline: true },
          { name: 'Доказательства', value: proof.slice(0, 1024), inline: false }
        )
        .setTimestamp();
      applyBotFooter(embed, client);

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`ps_pts_ok:${ticket.id}`).setLabel(`Принять (+${task.points_amount} б.)`).setEmoji('✅').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`ps_pts_no:${ticket.id}`).setLabel('Отклонить').setEmoji('❌').setStyle(ButtonStyle.Danger)
      );

      await reviewCh.send({ embeds: [embed], components: [row] });
    }

    return interaction.reply({ content: '✅ Ваш отчёт на баллы отправлен на проверку!', flags: MessageFlags.Ephemeral });
  }

  if (interaction.isButton() && (customId.startsWith('ps_pts_ok:') || customId.startsWith('ps_pts_no:'))) {
    const canCheck = await hasPermission(member, 'perm_points_check');
    if (!canCheck) {
      return interaction.reply({ content: '⛔ У вас нет прав проверять отчёты на баллы.', flags: MessageFlags.Ephemeral });
    }

    const [action, ticketId] = customId.split(':');
    const { data: ticket } = await supabase.from('tickets_and_reports').select('*').eq('id', ticketId).single();
    if (!ticket || ticket.status !== 'pending') {
      return interaction.reply({ content: '⚠️ Отчёт уже проверен.', flags: MessageFlags.Ephemeral });
    }

    const isOk = action === 'ps_pts_ok';
    await supabase
      .from('tickets_and_reports')
      .update({ status: isOk ? 'approved' : 'rejected', reviewer_id: user.id })
      .eq('id', ticket.id);

    if (isOk) {
      let { data: uRow } = await supabase.from('users').select('*').eq('discord_id', ticket.user_id).single();
      if (!uRow) {
        const { data: created } = await supabase
          .from('users')
          .insert([{ discord_id: ticket.user_id, guild_id: guild.id, points: 0 }])
          .select()
          .single();
        uRow = created;
      }
      const addPts = ticket.payload?.points || 0;
      const isMp = (ticket.payload?.taskName || '').toLowerCase().includes('мп');
      await supabase
        .from('users')
        .update({
          points: (uRow.points || 0) + addPts,
          mp_count: isMp ? (uRow.mp_count || 0) + 1 : (uRow.mp_count || 0)
        })
        .eq('discord_id', ticket.user_id);
    }

    const updatedEmbed = EmbedBuilder.from(interaction.message.embeds[0])
      .setColor(isOk ? '#57F287' : '#ED4245')
      .addFields({ name: isOk ? `✅ Начислил: ${user.tag}` : `❌ Отклонил: ${user.tag}`, value: isOk ? `+${ticket.payload?.points || 0} баллов` : 'Отчёт отклонён', inline: false });
    applyBotFooter(updatedEmbed, client);

    const components = [];
    if (!isOk) {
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

    return interaction.update({ embeds: [updatedEmbed], components });
  }

  // ================= МАГАЗИН СЕМЬИ =================
  if (interaction.isButton() && customId === 'shop_open_menu') {
    const { data: items } = await supabase
      .from('shop_and_tasks')
      .select('*')
      .eq('guild_id', guild.id)
      .eq('item_type', 'shop')
      .eq('is_active', true);

    if (!items?.length) {
      return interaction.reply({ content: '🛒 В магазине пока нет товаров.', flags: MessageFlags.Ephemeral });
    }

    const { data: uRow } = await supabase.from('users').select('points').eq('discord_id', user.id).single();
    const balance = uRow?.points || 0;

    const menu = new StringSelectMenuBuilder()
      .setCustomId('ps_shop_buy')
      .setPlaceholder('Выбери товар для покупки...')
      .addOptions(
        items.slice(0, 25).map((i) => ({
          label: `${i.name} — ${i.points_amount} б.`,
          description: (i.description || 'Нажми для покупки').slice(0, 95),
          value: String(i.id),
          emoji: '🎁'
        }))
      );

    return interaction.reply({
      content: `🛒 **Магазин семьи** | Ваш баланс: **${balance} баллов**\nВыбери товар для обмена:`,
      components: [new ActionRowBuilder().addComponents(menu)],
      flags: MessageFlags.Ephemeral
    });
  }

  if (interaction.isStringSelectMenu() && customId === 'ps_shop_buy') {
    const itemId = interaction.values[0];
    const { data: item } = await supabase.from('shop_and_tasks').select('*').eq('id', itemId).single();
    if (!item) return interaction.reply({ content: '❌ Товар не найден.', flags: MessageFlags.Ephemeral });

    const { data: uRow } = await supabase.from('users').select('*').eq('discord_id', user.id).single();
    const balance = uRow?.points || 0;

    if (balance < item.points_amount) {
      return interaction.update({
        content: `❌ Недостаточно баллов! Нужно **${item.points_amount} б.**, у вас **${balance} б.**`,
        components: []
      });
    }

    const newBalance = balance - item.points_amount;
    await supabase.from('users').update({ points: newBalance }).eq('discord_id', user.id);

    if (item.role_id) {
      await member.roles.add(item.role_id).catch(() => null);
    }

    await sendLog(guild, 'shop', {
      title: '🛒 Покупка в магазине семьи',
      color: '#57F287',
      user,
      fields: [
        { name: 'Покупатель', value: `${user}`, inline: true },
        { name: 'Товар', value: `**${item.name}**`, inline: true },
        { name: 'Списано / Остаток', value: `-${item.points_amount} б. (Осталось: **${newBalance}**)`, inline: true }
      ]
    });

    return interaction.update({
      content: `✅ Вы успешно приобрели **«${item.name}»** за **${item.points_amount} б.**! Ваш остаток: **${newBalance} б.**`,
      components: []
    });
  }

  // ================= РОЗЫГРЫШИ =================
  if (interaction.isButton() && customId === 'ps_giveaway_modal') {
    const canGiveaway = await hasPermission(member, 'perm_giveaway');
    if (!canGiveaway) {
      return interaction.reply({ content: '⛔ У вас нет прав запускать розыгрыши.', flags: MessageFlags.Ephemeral });
    }

    const modal = new ModalBuilder().setCustomId('ps_giveaway_start').setTitle('Запуск розыгрыша');
    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('gw_prize').setLabel('Приз розыгрыша').setStyle(TextInputStyle.Short).setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('gw_mins').setLabel('Длительность в минутах (например: 60)').setStyle(TextInputStyle.Short).setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('gw_winners').setLabel('Количество победителей (число)').setStyle(TextInputStyle.Short).setValue('1').setRequired(true)
      )
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId === 'ps_giveaway_start') {
    const prize = interaction.fields.getTextInputValue('gw_prize');
    const mins = Math.max(1, parseInt(interaction.fields.getTextInputValue('gw_mins'), 10) || 10);
    const winnersCount = Math.max(1, parseInt(interaction.fields.getTextInputValue('gw_winners'), 10) || 1);
    const endTs = Math.floor((Date.now() + mins * 60000) / 1000);

    const embed = new EmbedBuilder()
      .setTitle(`🎉 РОЗЫГРЫШ: ${prize}`)
      .setDescription(
        `Нажмите на кнопку ниже, чтобы принять участие!\n\n` +
        `• **Организатор:** ${user}\n` +
        `• **Победителей:** ${winnersCount}\n` +
        `• **Итоги:** <t:${endTs}:R>\n` +
        `• **Участников:** 0`
      )
      .setColor('#F1C40F')
      .setTimestamp();
    applyBotFooter(embed, client);

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('ps_gw_join').setLabel('Участвовать (0)').setEmoji('🎉').setStyle(ButtonStyle.Success)
    );

    await interaction.reply({ content: '✅ Розыгрыш запущен в текущем канале!', flags: MessageFlags.Ephemeral });
    const gwMsg = await interaction.channel.send({ embeds: [embed], components: [row] });

    activeGiveaways.set(gwMsg.id, { participants: new Set(), prize, winnersCount, hostId: user.id });

    setTimeout(async () => {
      const gwData = activeGiveaways.get(gwMsg.id);
      if (!gwData) return;
      activeGiveaways.delete(gwMsg.id);

      const pool = [...gwData.participants];
      const winners = [];
      for (let i = 0; i < gwData.winnersCount && pool.length > 0; i++) {
        const idx = Math.floor(Math.random() * pool.length);
        winners.push(pool.splice(idx, 1)[0]);
      }

      const winnersText = winners.length ? winners.map((id) => `<@${id}>`).join(', ') : 'Никто не участвовал';
      const endEmbed = EmbedBuilder.from(gwMsg.embeds[0])
        .setTitle(`🏁 РОЗЫГРЫШ ЗАВЕРШЁН: ${gwData.prize}`)
        .setDescription(`**Победители:** ${winnersText}\n**Всего участников:** ${gwData.participants.size}`)
        .setColor('#57F287');
      applyBotFooter(endEmbed, client);

      await gwMsg.edit({ embeds: [endEmbed], components: [] }).catch(() => null);
      if (winners.length) {
        await gwMsg.channel.send(`🎉 Поздравляем победителей розыгрыша **«${gwData.prize}»**: ${winnersText}!`).catch(() => null);
      }

      await sendLog(guild, 'giveaway', {
        title: '🎁 Итоги розыгрыша',
        color: '#F1C40F',
        user,
        fields: [
          { name: 'Приз', value: gwData.prize, inline: true },
          { name: 'Победители', value: winnersText, inline: false }
        ]
      });
        }, mins * 60000);
  }

  if (interaction.isButton() && customId === 'ps_gw_join') {
    const gwData = activeGiveaways.get(interaction.message.id);
    if (!gwData) {
      return interaction.reply({ content: '⏰ Этот розыгрыш уже завершён.', flags: MessageFlags.Ephemeral });
    }
    if (gwData.participants.has(user.id)) {
      return interaction.reply({ content: '⚠️ Вы уже участвуете в этом розыгрыше!', flags: MessageFlags.Ephemeral });
    }

    gwData.participants.add(user.id);
    const updatedRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('ps_gw_join').setLabel(`Участвовать (${gwData.participants.size})`).setEmoji('🎉').setStyle(ButtonStyle.Success)
    );
    await interaction.update({ components: [updatedRow] });
  }
}

