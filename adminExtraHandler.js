import {
  EmbedBuilder,
  ActionRowBuilder,
  UserSelectMenuBuilder,
  ChannelSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ChannelType,
  MessageFlags
} from 'discord.js';
import { supabase } from '../config/supabase.js';
import { getGuildConfig } from '../utils/configManager.js';
import { sendLog } from '../utils/logger.js';

export async function handleAdminExtraInteraction(interaction) {
  const { customId, guild, user } = interaction;

  // ================= 1. УПРАВЛЕНИЕ ИГРОКОМ =================
  if (interaction.isButton() && customId === 'adm_player_manage') {
    const picker = new UserSelectMenuBuilder().setCustomId('ax_pm_user').setPlaceholder('Выбери участника семьи...');
    return interaction.reply({
      content: '👤 **Управление игроком:** выбери участника:',
      components: [new ActionRowBuilder().addComponents(picker)],
      flags: MessageFlags.Ephemeral
    });
  }

  if (interaction.isUserSelectMenu() && customId === 'ax_pm_user') {
    const targetId = interaction.values[0];
    const { data: uRow } = await supabase.from('users').select('*').eq('discord_id', targetId).single();
    const hours = Math.floor((uRow?.voice_seconds || 0) / 3600);

    const embed = new EmbedBuilder()
      .setTitle('👤 Карточка управления игроком')
      .setDescription(`Игрок: <@${targetId}> (\`${uRow?.nickname || 'Ник не указан'}\`)`)
      .addFields(
        { name: 'Ранг', value: uRow?.rank_name || 'Гость', inline: true },
        { name: 'Направление', value: uRow?.direction || '—', inline: true },
        { name: 'Баллы / Варны', value: `${uRow?.points || 0} б. | ${uRow?.warns || 0}/3`, inline: true },
        { name: 'Войс / МП', value: `${hours} ч. | ${uRow?.mp_count || 0} МП`, inline: true },
        { name: 'Статус ЧС', value: uRow?.is_blacklisted ? '⛔ В ЧС' : '🟢 Чист', inline: true }
      )
      .setColor('#5865F2');

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`ax_pm_nick:${targetId}`).setLabel('Изменить ник').setEmoji('✏️').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`ax_pm_kick:${targetId}`).setLabel('Исключить из семьи').setEmoji('👢').setStyle(ButtonStyle.Danger)
    );

    return interaction.update({ content: null, embeds: [embed], components: [row] });
  }

  if (interaction.isButton() && customId.startsWith('ax_pm_nick:')) {
    const targetId = customId.split(':')[1];
    const modal = new ModalBuilder().setCustomId(`ax_pm_nick_save:${targetId}`).setTitle('Смена игрового ника');
    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('new_nick').setLabel('Новый игровой Ник и Static').setStyle(TextInputStyle.Short).setRequired(true)
      )
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId.startsWith('ax_pm_nick_save:')) {
    const targetId = customId.split(':')[1];
    const newNick = interaction.fields.getTextInputValue('new_nick');
    await supabase.from('users').upsert([{ discord_id: targetId, guild_id: guild.id, nickname: newNick }]);
    const m = await guild.members.fetch(targetId).catch(() => null);
    if (m) await m.setNickname(newNick.slice(0, 32)).catch(() => null);
    return interaction.reply({ content: `✅ Ник <@${targetId}> обновлён на **${newNick}**.`, flags: MessageFlags.Ephemeral });
  }

  if (interaction.isButton() && customId.startsWith('ax_pm_kick:')) {
    const targetId = customId.split(':')[1];
    const modal = new ModalBuilder().setCustomId(`ax_pm_kick_confirm:${targetId}`).setTitle('Исключение из семьи');
    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('k_reason').setLabel('Причина исключения').setStyle(TextInputStyle.Short).setRequired(true)
      )
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId.startsWith('ax_pm_kick_confirm:')) {
    const targetId = customId.split(':')[1];
    const reason = interaction.fields.getTextInputValue('k_reason');
    await supabase.from('users').update({ rank_name: 'Исключён', direction: '—' }).eq('discord_id', targetId);

    const m = await guild.members.fetch(targetId).catch(() => null);
    if (m) {
      await m.send(`👢 Вы были исключены из семьи на сервере **${guild.name}**.\n**Причина:** ${reason}`).catch(() => null);
      await m.kick(reason).catch(() => null);
    }

    await sendLog(guild, 'family_kick', {
      title: '👢 Исключение из семьи',
      color: '#ED4245',
      user,
      fields: [
        { name: 'Исключён', value: `<@${targetId}>`, inline: true },
        { name: 'Исполнитель', value: `${user}`, inline: true },
        { name: 'Причина', value: reason, inline: false }
      ]
    });

    return interaction.reply({ content: `✅ Участник <@${targetId}> исключён, лог отправлен.`, flags: MessageFlags.Ephemeral });
  }

  // ================= 2. АКТИВ И ДАЙДЖЕСТ =================
  if (interaction.isButton() && customId === 'adm_activity') {
    const { data: users } = await supabase
      .from('users')
      .select('*')
      .eq('guild_id', guild.id)
      .order('voice_seconds', { ascending: false })
      .limit(10);

    const list = users?.length
      ? users.map((u, idx) => {
          const hrs = ((u.voice_seconds || 0) / 3600).toFixed(1);
          return `**${idx + 1}.** <@${u.discord_id}> — 🎙 **${hrs} ч.** | 🎯 **${u.mp_count || 0} МП** | ⭐ **${u.points || 0} б.**`;
        }).join('\n')
      : 'Данных по активу пока нет.';

    const embed = new EmbedBuilder()
      .setTitle('📊 Топ-10 активности семьи')
      .setDescription(list)
      .setColor('#57F287')
      .setTimestamp();

    return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  }

  // ================= 3. СПИСОК ПОРТФЕЛЕЙ =================
  if (interaction.isButton() && customId === 'adm_portfolios') {
    const { data: users } = await supabase
      .from('users')
      .select('discord_id, nickname, portfolio_channel_id')
      .eq('guild_id', guild.id)
      .not('portfolio_channel_id', 'is', null);

    const list = users?.length
      ? users.map((u) => `• <@${u.discord_id}> (${u.nickname || '—'}) -> <#${u.portfolio_channel_id}>`).join('\n').slice(0, 3800)
      : 'Активных портфелей пока нет.';

    const embed = new EmbedBuilder()
      .setTitle(`📁 Активные личные портфели (${users?.length || 0})`)
      .setDescription(list)
      .setColor('#5865F2');

    return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  }

  // ================= 4. ЧЁРНЫЙ СПИСОК =================
  if (interaction.isButton() && customId === 'adm_blacklist') {
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('ax_bl_pick:add').setLabel('Добавить в ЧС').setEmoji('⛔').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId('ax_bl_pick:remove').setLabel('Убрать из ЧС').setEmoji('🟢').setStyle(ButtonStyle.Success)
    );
    return interaction.reply({ content: '⛔ **Управление Чёрным списком:**', components: [row], flags: MessageFlags.Ephemeral });
  }

  if (interaction.isButton() && customId.startsWith('ax_bl_pick:')) {
    const mode = customId.split(':')[1];
    const picker = new UserSelectMenuBuilder().setCustomId(`ax_bl_exec:${mode}`).setPlaceholder('Выбери пользователя...');
    return interaction.update({ content: '👇 Выбери пользователя:', components: [new ActionRowBuilder().addComponents(picker)] });
  }

  if (interaction.isUserSelectMenu() && customId.startsWith('ax_bl_exec:')) {
    const mode = customId.split(':')[1];
    const targetId = interaction.values[0];
    const isAdd = mode === 'add';

    await supabase.from('users').upsert([{ discord_id: targetId, guild_id: guild.id, is_blacklisted: isAdd }]);
    await sendLog(guild, 'staff_actions', {
      title: isAdd ? '⛔ Пользователь внесён в ЧС семьи' : '🟢 Пользователь вынесен из ЧС семьи',
      color: isAdd ? '#ED4245' : '#57F287',
      user,
      fields: [{ name: 'Пользователь', value: `<@${targetId}>`, inline: true }]
    });

    return interaction.update({
      content: isAdd ? `⛔ <@${targetId}> внесён в ЧС семьи.` : `🟢 <@${targetId}> убран из ЧС семьи.`,
      components: []
    });
  }

  // ================= 5. ЗАПРОС ОТКАТОВ =================
  if (interaction.isButton() && customId === 'adm_vod_req') {
    const picker = new UserSelectMenuBuilder().setCustomId('ax_vod_user').setPlaceholder('У кого запросить откат?');
    return interaction.reply({
      content: '🎥 **Запрос отката:** выбери игрока:',
      components: [new ActionRowBuilder().addComponents(picker)],
      flags: MessageFlags.Ephemeral
    });
  }

  if (interaction.isUserSelectMenu() && customId === 'ax_vod_user') {
    const targetId = interaction.values[0];
    const modal = new ModalBuilder().setCustomId(`ax_vod_modal:${targetId}`).setTitle('Запрос отката');
    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('v_event').setLabel('С какого капта / МП нужен откат и срок').setStyle(TextInputStyle.Paragraph).setRequired(true)
      )
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId.startsWith('ax_vod_modal:')) {
    const targetId = customId.split(':')[1];
    const details = interaction.fields.getTextInputValue('v_event');
    const m = await guild.members.fetch(targetId).catch(() => null);

    if (m) {
      await m.send(
        `🎥 **Запрос отката от старшего состава (${guild.name})!**\n**Детали:** ${details}\n**Запросил:** ${user.tag}`
      ).catch(() => null);
    }

    await sendLog(guild, 'events_log', {
      title: '🎥 Запрошен откат у игрока',
      color: '#FEE75C',
      user,
            fields: [
        { name: 'Игрок', value: `<@${targetId}>`, inline: true },
        { name: 'Запросил', value: `${user}`, inline: true },
        { name: 'Детали', value: details, inline: false }
      ]
    });

    return interaction.reply({ content: `✅ Запрос отката отправлен игроку <@${targetId}> в ЛС и в логи.`, flags: MessageFlags.Ephemeral });
  }

  // ================= 6. МОДЕРАЦИЯ (МУТ / ТАЙМАУТ) =================
  if (interaction.isButton() && customId === 'adm_moderation') {
    const picker = new UserSelectMenuBuilder().setCustomId('ax_mod_user').setPlaceholder('Выбери нарушителя...');
    return interaction.reply({
      content: '🛡️ **Модерация (Выдать мут/таймаут):** выбери пользователя:',
      components: [new ActionRowBuilder().addComponents(picker)],
      flags: MessageFlags.Ephemeral
    });
  }

  if (interaction.isUserSelectMenu() && customId === 'ax_mod_user') {
    const targetId = interaction.values[0];
    const modal = new ModalBuilder().setCustomId(`ax_mod_modal:${targetId}`).setTitle('Выдача таймаута (Мута)');
    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('m_mins').setLabel('Длительность в минутах (например: 30)').setStyle(TextInputStyle.Short).setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('m_reason').setLabel('Причина мута').setStyle(TextInputStyle.Short).setRequired(true)
      )
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId.startsWith('ax_mod_modal:')) {
    const targetId = customId.split(':')[1];
    const mins = Math.max(1, parseInt(interaction.fields.getTextInputValue('m_mins'), 10) || 10);
    const reason = interaction.fields.getTextInputValue('m_reason');

    const m = await guild.members.fetch(targetId).catch(() => null);
    if (m) {
      await m.timeout(mins * 60 * 1000, reason).catch(() => null);
    }

    await sendLog(guild, 'staff_actions', {
      title: `🔇 Выдан таймаут (${mins} мин.)`,
      color: '#ED4245',
      user,
      fields: [
        { name: 'Нарушитель', value: `<@${targetId}>`, inline: true },
        { name: 'Модератор', value: `${user}`, inline: true },
        { name: 'Причина', value: reason, inline: false }
      ]
    });

    return interaction.reply({ content: `✅ Пользователю <@${targetId}> выдан мут на **${mins} мин.**`, flags: MessageFlags.Ephemeral });
  }

  // ================= 7. АУДИТ, ОТПУСК, АФК, РЕКРУТЫ, СТАФФ =================
  if (interaction.isButton() && customId === 'adm_audit') {
    const members = await guild.members.fetch();
    const noNick = members.filter((m) => !m.user.bot && !m.nickname).size;
    return interaction.reply({
      content: `🔍 **Экспресс-аудит сервера:**\n• Всего участников: **${members.size}**\n• Без установленного серверного ника: **${noNick} чел.**`,
      flags: MessageFlags.Ephemeral
    });
  }

  if (interaction.isButton() && customId === 'adm_vacations') {
    const config = await getGuildConfig(guild.id);
    const vacRoleId = config?.roles?.vacation_role;
    if (!vacRoleId) return interaction.reply({ content: '⚠️ Роль Отпуска не привязана.', flags: MessageFlags.Ephemeral });

    const role = await guild.roles.fetch(vacRoleId).catch(() => null);
    const list = role?.members.size ? role.members.map((m) => `• ${m}`).join('\n') : 'Сейчас в отпуске никого нет.';
    return interaction.reply({ content: `🏖 **Участники в отпуске:**\n${list}`, flags: MessageFlags.Ephemeral });
  }

  if (interaction.isButton() && customId === 'adm_afk_stats') {
    const { data: afkUsers } = await supabase.from('users').select('discord_id').eq('guild_id', guild.id).eq('is_afk', true);
    const list = afkUsers?.length ? afkUsers.map((u) => `• <@${u.discord_id}>`).join('\n') : 'Сейчас в АФК никого нет.';
    return interaction.reply({ content: `💤 **Сейчас в статусе АФК (${afkUsers?.length || 0}):**\n${list}`, flags: MessageFlags.Ephemeral });
  }

  if (interaction.isButton() && customId === 'adm_recruit_active') {
    const { data: accepted } = await supabase
      .from('users')
      .select('accepted_by')
      .eq('guild_id', guild.id)
      .not('accepted_by', 'is', null);

    const counts = {};
    for (const row of accepted || []) {
      counts[row.accepted_by] = (counts[row.accepted_by] || 0) + 1;
    }

    const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    const text = sorted.length
      ? sorted.map(([id, cnt], i) => `**${i + 1}.** <@${id}> — принял **${cnt}** чел.`).join('\n')
      : 'Статистика принятий пока пуста.';

    return interaction.reply({ content: `📈 **Актив рекрутов (кто сколько принял):**\n${text}`, flags: MessageFlags.Ephemeral });
  }

  if (interaction.isButton() && customId === 'adm_staff_list') {
    const config = await getGuildConfig(guild.id);
    const r = config?.roles || {};
    const staffKeys = ['rank_leader', 'rank_13', 'rank_12', 'rank_11', 'rank_10', 'rank_9', 'rank_8', 'rank_7', 'rank_6'];
    await guild.members.fetch();

    const lines = [];
    for (const k of staffKeys) {
      if (!r[k]) continue;
      const role = guild.roles.cache.get(r[k]);
      if (role && role.members.size) {
        lines.push(`**${role.name}:** ${role.members.map((m) => `${m}`).join(', ')}`);
      }
    }

    return interaction.reply({
      content: lines.length ? `👑 **Действующий старший состав:**\n\n${lines.join('\n')}` : '⚠️ Старшие ранги (6–13) ещё не привязаны в разделе «Роли и доступы».',
      flags: MessageFlags.Ephemeral
    });
  }

  // ================= 8. СОЗДАТЬ КАНАЛ В КАТЕГОРИИ =================
  if (interaction.isButton() && customId === 'adm_create_entity') {
    const catPicker = new ChannelSelectMenuBuilder()
      .setCustomId('ax_create_ch_cat')
      .setPlaceholder('Выбери категорию для нового канала...')
      .setChannelTypes([ChannelType.GuildCategory]);

    return interaction.reply({
      content: '➕ **Создание канала:** выбери категорию, в которой создать новый текстовый канал:',
      components: [new ActionRowBuilder().addComponents(catPicker)],
      flags: MessageFlags.Ephemeral
    });
  }

  if (interaction.isChannelSelectMenu() && customId === 'ax_create_ch_cat') {
    const catId = interaction.values[0];
    const modal = new ModalBuilder().setCustomId(`ax_create_ch_modal:${catId}`).setTitle('Новый текстовый канал');
    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('ch_name').setLabel('Название канала').setStyle(TextInputStyle.Short).setRequired(true)
      )
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId.startsWith('ax_create_ch_modal:')) {
    const catId = customId.split(':')[1];
    const name = interaction.fields.getTextInputValue('ch_name');
    const created = await guild.channels.create({
      name,
      type: ChannelType.GuildText,
      parent: catId
    });
    return interaction.reply({ content: `✅ Канал ${created} успешно создан!`, flags: MessageFlags.Ephemeral });
  }
}
