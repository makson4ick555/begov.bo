import {
  EmbedBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  RoleSelectMenuBuilder,
  ChannelSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ChannelType,
  MessageFlags
} from 'discord.js';
import { getGuildConfig, updateGuildConfig, applyBotFooter } from '../utils/configManager.js';
import { sendLog } from '../utils/logger.js';

export const FAMILY_RANKS = [
  { key: 'rank_1', label: '1 | Test' },
  { key: 'rank_2', label: '2 | Begov' },
  { key: 'rank_3', label: '3 | Main' },
  { key: 'rank_4', label: '4 | Main+' },
  { key: 'rank_5', label: '5 | Recruit' },
  { key: 'rank_6', label: '6 | Senior' },
  { key: 'rank_7', label: '7 | Dep.High' },
  { key: 'rank_8', label: '8 | Dep. Curator' },
  { key: 'rank_9', label: '9 | Curator' },
  { key: 'rank_10', label: '10 | Coller' },
  { key: 'rank_11', label: '11 | Assistant Leader' },
  { key: 'rank_12', label: '12 | Advisor Leader' },
  { key: 'rank_13', label: '13 | Dep leader' },
  { key: 'rank_leader', label: 'Leader' }
];

const BRANCHED_RANKS = [
  { key: 'r6', label: '6 | Senior (Ветки: High ... Discipline)' },
  { key: 'r7', label: '7 | Dep.High (Ветки: Senior ... Discipline)' },
  { key: 'r8', label: '8 | Dep. Curator (Ветки: Senior ... Discipline)' },
  { key: 'r9', label: '9 | Curator (Ветки: Senior ... Discipline)' }
];

const BRANCH_NAMES = [
  { key: 'high_senior', label: 'High / Senior' },
  { key: 'recruit', label: 'Recruit' },
  { key: 'main', label: 'Main' },
  { key: 'begov', label: 'Begov' },
  { key: 'test', label: 'Test' },
  { key: 'rp', label: 'Rp' },
  { key: 'capt', label: 'Capt' },
  { key: 'sclad', label: 'Sclad' },
  { key: 'discipline', label: 'Discipline' }
];

export const SERVICE_ROLES_LIST = [
  {
    key: 'guest_role',
    label: '👤 Роль Гостя (при входе на сервер)',
    when: 'Выдаётся автоматически всем новичкам при заходе на сервер и снимается после принятия в семью.'
  },
  {
    key: 'dir_capt',
    label: '⚔️ Направление: Capt состав',
    when: 'Выдаётся при одобрении заявки в Capt состав (если не задан отдельный список стартовых ролей).'
  },
  {
    key: 'dir_rp',
    label: '🎭 Направление: RP состав',
    when: 'Выдаётся при одобрении заявки в RP состав (если не задан отдельный список стартовых ролей).'
  },
  {
    key: 'dept_recruit',
    label: '📢 Отдел: Recruiting (Рекруты)',
    when: 'Упоминается (пинг) при подаче новой заявки в семью (Capt / RP).'
  },
  {
    key: 'dept_sclad',
    label: '📦 Отдел: Sclad (Склад)',
    when: 'Упоминается в канале склада, когда позиция переводится из «Не хватает» в «В наличии».'
  },
  {
    key: 'dept_discipline',
    label: '⚖️ Отдел: Discipline (Дисциплина)',
    when: 'Служебная роль отдела дисциплины и контроля выговоров.'
  },
  {
    key: 'vacation_role',
    label: '🏖 Статус: В отпуске',
    when: 'Выдаётся при нажатии «Взять отпуск» и автоматически снимается по истечении срока или по кнопке «Вернуться в строй».'
  },
  {
    key: 'warn_1',
    label: '⚠️ Выговор 1/3',
    when: 'Автоматически выдаётся при 1 активном выговоре и снимается при отработке или переходе на 2/3.'
  },
  {
    key: 'warn_2',
    label: '⚠️ Выговор 2/3',
    when: 'Автоматически выдаётся при 2 активных выговорах (заменяя 1/3) и снижается до 1/3 при отработке.'
  },
  {
    key: 'warn_3',
    label: '🚫 Выговор 3/3 (Лимит)',
    when: 'Автоматически выдаётся при достижении лимита 3/3 выговоров.'
  },
  {
    key: 'cheat_hunter',
    label: '🛡 Проверяющий: Cheat Hunter',
    when: 'Упоминается при запросе проверки на читы и даёт доступ к кнопкам «Взять в работу / Чист / Читы».'
  },
  {
    key: 'cheat_punish_role',
    label: '🚫 Наказание за читы (вердикт «Читы»)',
    when: 'Автоматически выдаётся игроку, если проверяющий Cheat Hunter вынес вердикт «Проверено: читы».'
  },
  {
    key: 'tier_1',
    label: '🏆 Статус: Tier 1',
    when: 'Выдаётся игрокам основного тир-состава (Tier 1).'
  },
  {
    key: 'tier_2',
    label: '🏆 Статус: Tier 2',
    when: 'Выдаётся игрокам второго тир-состава (Tier 2).'
  },
  {
    key: 'tier_3',
    label: '🏆 Статус: Tier 3',
    when: 'Выдаётся игрокам третьего тир-состава (Tier 3).'
  },
  {
    key: 'media_status',
    label: '🎬 Статус: Media',
    when: 'Выдаётся медиа-партнёрам семьи.'
  }
];

export const PERMISSION_ACTIONS = [
  { key: 'perm_family_apps', label: '📩 Проверять заявки в семью и проводить обзвоны' },
  { key: 'perm_points_check', label: '⭐ Проверять отчёты на баллы' },
  { key: 'perm_rank_check', label: '🎖 Проверять заявки на ранг' },
  { key: 'perm_rankup_check', label: '📈 Проверять отчёты на повышение' },
  { key: 'perm_leader_staff', label: '👑 Права Leader Staff (высший контроль)' },
  { key: 'perm_create_events', label: '📣 Создавать сборы (Capt / МП / ВЗХ)' },
  { key: 'perm_buyout_check', label: '📦 Проверять скупку и подтверждать выплаты' },
  { key: 'perm_warn_manage', label: '⚠️ Выдавать и снимать выговоры' },
  { key: 'perm_giveaway', label: '🎁 Запускать розыгрыши' },
  { key: 'perm_view_portfolios', label: '📁 Видеть личные портфели участников' },
  { key: 'perm_admin_access', label: '🛠 Доступ к админ-панели и /embed' }
];

export async function handleRolesManager(interaction) {
  const { customId, guild, user } = interaction;

  // ================= ОТДЕЛЬНОЕ МЕНЮ "СЛУЖЕБНЫЕ РОЛИ" =================
  if (interaction.isButton() && customId === 'rm_service_roles') {
    const config = await getGuildConfig(guild.id);
    const options = SERVICE_ROLES_LIST.map((r) => ({
      label: r.label,
      description: r.when.slice(0, 95),
      value: r.key,
      emoji: config?.roles?.[r.key] ? '🟢' : '⚪'
    }));

    const menu = new StringSelectMenuBuilder()
      .setCustomId('rm_srv_pick')
      .setPlaceholder('Выбери служебную роль для настройки...')
      .addOptions(options);

    const btnRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('rm_srv_status').setLabel('Показать все привязанные служебные роли').setEmoji('📋').setStyle(ButtonStyle.Success)
    );

    return interaction.reply({
      content:
        '🏷 **Настройка служебных ролей бота:**\n' +
        'Выбери пункт из списка — бот подскажет, **когда и за что** он выдаёт или упоминает эту роль:',
      components: [new ActionRowBuilder().addComponents(menu), btnRow],
      flags: MessageFlags.Ephemeral
    });
  }

  if (interaction.isButton() && customId === 'rm_srv_status') {
    const config = await getGuildConfig(guild.id);
    const lines = SERVICE_ROLES_LIST.map((r) => {
      const id = config?.roles?.[r.key];
      return `${id ? '🟢' : '⚪'} **${r.label}**: ${id ? `<@&${id}>` : '*не привязана*'}\n└ *${r.when}*`;
    });

    const embed = new EmbedBuilder()
      .setTitle('📋 Сводка служебных ролей и логика их выдачи')
      .setDescription(lines.join('\n').slice(0, 4000))
      .setColor('#5865F2');
    applyBotFooter(embed, guild.client);

    return interaction.update({ content: null, embeds: [embed], components: [] });
  }

  if (interaction.isStringSelectMenu() && customId === 'rm_srv_pick') {
    const slotKey = interaction.values[0];
    const roleObj = SERVICE_ROLES_LIST.find((r) => r.key === slotKey);
    const picker = new RoleSelectMenuBuilder()
      .setCustomId(`rm_srv_save:${slotKey}`)
      .setPlaceholder('Выбери роль на сервере...');

    return interaction.update({
      content:
        `🏷 **Настройка:** **${roleObj?.label || slotKey}**\n` +
        `ℹ️ **Когда и как работает:** *${roleObj?.when || ''}*\n\n` +
        `👇 Выбери нужную роль Discord из меню ниже:`,
      components: [new ActionRowBuilder().addComponents(picker)]
    });
  }

  if (interaction.isRoleSelectMenu() && customId.startsWith('rm_srv_save:')) {
    const slotKey = customId.split(':')[1];
    const roleId = interaction.values[0];
    const roleObj = SERVICE_ROLES_LIST.find((r) => r.key === slotKey);
    await updateGuildConfig(guild.id, 'roles', slotKey, roleId);

    return interaction.update({
      content: `✅ Готово! **${roleObj?.label || slotKey}** привязана к <@&${roleId}>.`,
      components: []
    });
  }

  // ================= ГЛАВНЫЙ ЦЕНТР РАНГОВ И ПРАВ =================
  if (interaction.isButton() && customId === 'adm_roles') {
    const embed = new EmbedBuilder()
      .setTitle('🎭 Центр управления рангами, сборами и правами')
      .setDescription(
        '• ➕ **Создать роль** — мгновенное создание новой роли на сервере.\n' +
        '• 🎖 **Ранги (1–13)** и **🌿 Ветки 6–9 рангов** — основная иерархия.\n' +
        '• 📣 **Роли на сборы (Capt / RP)** — кто может записываться на капты и МП.\n' +
        '• ✅ **Роли при принятии** — какие роли выдавать новичкам в Capt и RP.\n' +
        '• 🛡️ **Матрица прав** — какие роли могут проверять отчёты, заявки и склад.'
      )
      .setColor('#5865F2');

    applyBotFooter(embed, guild.client);

    const row1 = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('rm_create_role').setLabel('Создать роль').setEmoji('➕').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId('rm_bind_ranks').setLabel('Ранги (1–13)').setEmoji('🎖').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('rm_bind_branches').setLabel('Ветки 6–9 рангов').setEmoji('🌿').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('rm_overview').setLabel('Обзор рангов').setEmoji('📋').setStyle(ButtonStyle.Secondary)
    );

    const row2 = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('rm_event_roles').setLabel('Роли на сборы (Capt/RP)').setEmoji('📣').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId('rm_join_roles').setLabel('Роли при принятии').setEmoji('✅').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId('rm_permissions').setLabel('Настроить права').setEmoji('🛡️').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId('rm_nav').setLabel('Навигация по ролям').setEmoji('🧭').setStyle(ButtonStyle.Primary)
    );

       return interaction.reply({ embeds: [embed], components: [row1, row2], flags: MessageFlags.Ephemeral });
  }

  // Настройка ролей для записи на сборы (Capt / RP / Common)
  if (interaction.isButton() && customId === 'rm_event_roles') {
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('rm_ev_pick:capt').setLabel('Роли для сборов Capt').setEmoji('⚔️').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId('rm_ev_pick:rp').setLabel('Роли для сборов RP').setEmoji('🎭').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('rm_ev_pick:common').setLabel('Роли для общих сборов').setEmoji('📢').setStyle(ButtonStyle.Secondary)
    );
    return interaction.update({
      embeds: [],
      content: '📣 **Доступ к записи на сборы:** выбери направление:',
      components: [row]
    });
  }

  if (interaction.isButton() && customId.startsWith('rm_ev_pick:')) {
    const dirKey = customId.split(':')[1];
    const picker = new RoleSelectMenuBuilder()
      .setCustomId(`rm_ev_save:${dirKey}`)
      .setPlaceholder('Выбери от 1 до 10 ролей...')
      .setMinValues(1)
      .setMaxValues(10);

    return interaction.update({
      content: `👇 Выбери все роли, которым разрешена запись на сборы **${dirKey.toUpperCase()}**:`,
      components: [new ActionRowBuilder().addComponents(picker)]
    });
  }

  if (interaction.isRoleSelectMenu() && customId.startsWith('rm_ev_save:')) {
    const dirKey = customId.split(':')[1];
    const roleIds = interaction.values;
    await updateGuildConfig(guild.id, 'event_roles', dirKey, roleIds);
    return interaction.update({
      content: `✅ Роли для записи на сборы **${dirKey.toUpperCase()}** сохранены: ${roleIds.map((id) => `<@&${id}>`).join(', ')}`,
      components: []
    });
  }

  // Настройка ролей при принятии в семью (Capt / RP)
  if (interaction.isButton() && customId === 'rm_join_roles') {
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('rm_jr_pick:capt').setLabel('При принятии в Capt').setEmoji('⚔️').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId('rm_jr_pick:rp').setLabel('При принятии в RP').setEmoji('🎭').setStyle(ButtonStyle.Primary)
    );
    return interaction.update({
      embeds: [],
      content: '✅ **Роли при принятии в семью:** выбери направление:',
      components: [row]
    });
  }

  if (interaction.isButton() && customId.startsWith('rm_jr_pick:')) {
    const dirKey = customId.split(':')[1];
    const picker = new RoleSelectMenuBuilder()
      .setCustomId(`rm_jr_save:${dirKey}`)
      .setPlaceholder('Выбери роли для новичка...')
      .setMinValues(1)
      .setMaxValues(10);

    return interaction.update({
      content: `👇 Выбери все роли, которые бот выдаст новичку при принятии в **${dirKey.toUpperCase()}**:`,
      components: [new ActionRowBuilder().addComponents(picker)]
    });
  }

  if (interaction.isRoleSelectMenu() && customId.startsWith('rm_jr_save:')) {
    const dirKey = customId.split(':')[1];
    const roleIds = interaction.values;
    await updateGuildConfig(guild.id, 'join_roles', dirKey, roleIds);
    return interaction.update({
      content: `✅ Стартовые роли для **${dirKey.toUpperCase()}** сохранены: ${roleIds.map((id) => `<@&${id}>`).join(', ')}`,
      components: []
    });
  }

  // Создание новой роли
  if (interaction.isButton() && customId === 'rm_create_role') {
    const modal = new ModalBuilder().setCustomId('rm_modal_create_role').setTitle('Создание новой роли');
    modal.addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('role_name').setLabel('Название роли').setStyle(TextInputStyle.Short).setRequired(true)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('role_color').setLabel('Цвет HEX (#5865F2)').setStyle(TextInputStyle.Short).setValue('#5865F2').setRequired(false)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('role_hoist').setLabel('Отдельно в списке? (да / нет)').setStyle(TextInputStyle.Short).setValue('да').setRequired(true))
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId === 'rm_modal_create_role') {
    const name = interaction.fields.getTextInputValue('role_name');
    const color = interaction.fields.getTextInputValue('role_color') || '#5865F2';
    const hoist = ['да', 'yes', '1'].includes(interaction.fields.getTextInputValue('role_hoist').toLowerCase().trim());

    try {
      const createdRole = await guild.roles.create({ name, color, hoist, reason: `Админ-панель (${user.tag})` });
      await sendLog(guild, 'admin_panel', {
        title: '➕ Создана новая роль',
        color: '#57F287',
        user,
        fields: [{ name: 'Роль', value: `${createdRole} (\`${createdRole.id}\`)`, inline: true }]
      });
      return interaction.reply({ content: `✅ Роль ${createdRole} создана!`, flags: MessageFlags.Ephemeral });
    } catch {
      return interaction.reply({ content: '❌ Ошибка создания роли. Проверь права бота и HEX-цвет.', flags: MessageFlags.Ephemeral });
    }
  }

  // Привязка основных рангов (1–13)
  if (interaction.isButton() && customId === 'rm_bind_ranks') {
    const config = await getGuildConfig(guild.id);
    const options = FAMILY_RANKS.map((r) => ({
      label: r.label,
      description: config?.roles?.[r.key] ? `ID: ${config.roles[r.key]}` : 'Не настроено',
      value: r.key,
      emoji: config?.roles?.[r.key] ? '🟢' : '⚪'
    }));
    const menu = new StringSelectMenuBuilder().setCustomId('rm_select_slot:rank').setPlaceholder('Выбери ранг...').addOptions(options);
    return interaction.update({ embeds: [], content: '🎖 **Выбери основной ранг (1–13):**', components: [new ActionRowBuilder().addComponents(menu)] });
  }

  // Привязка веток 6–9 рангов
  if (interaction.isButton() && customId === 'rm_bind_branches') {
    const menu = new StringSelectMenuBuilder().setCustomId('rm_branch_pick_rank').setPlaceholder('Выбери ранг (6, 7, 8 или 9)...').addOptions(BRANCHED_RANKS);
    return interaction.update({ embeds: [], content: '🌿 **Шаг 1/2:** Выбери ранг для настройки веток:', components: [new ActionRowBuilder().addComponents(menu)] });
  }

  if (interaction.isStringSelectMenu() && customId === 'rm_branch_pick_rank') {
    const rPrefix = interaction.values[0];
    const config = await getGuildConfig(guild.id);
    const options = BRANCH_NAMES.map((b) => {
      const fullKey = `branch_${rPrefix}_${b.key}`;
      return {
        label: `Отдел: ${b.label}`,
        description: config?.roles?.[fullKey] ? `ID: ${config.roles[fullKey]}` : 'Не настроено',
        value: fullKey,
        emoji: config?.roles?.[fullKey] ? '🟢' : '⚪'
      };
    });
    const menu = new StringSelectMenuBuilder().setCustomId('rm_select_slot:branch').setPlaceholder('Выбери ветку...').addOptions(options);
    return interaction.update({ content: `🌿 **Шаг 2/2 (${rPrefix.toUpperCase()}):** Выбери ветку:`, components: [new ActionRowBuilder().addComponents(menu)] });
  }

  if (interaction.isStringSelectMenu() && customId.startsWith('rm_select_slot:')) {
    const slotKey = interaction.values[0];
    const picker = new RoleSelectMenuBuilder().setCustomId(`rm_save_single_role:${slotKey}`).setPlaceholder('Выбери роль...');
    return interaction.update({ content: `👇 Выбери роль Discord для \`${slotKey}\`:`, components: [new ActionRowBuilder().addComponents(picker)] });
  }

  if (interaction.isRoleSelectMenu() && customId.startsWith('rm_save_single_role:')) {
    const slotKey = customId.split(':')[1];
    const roleId = interaction.values[0];
    await updateGuildConfig(guild.id, 'roles', slotKey, roleId);
    return interaction.update({ content: `✅ Сохранено: \`${slotKey}\` -> <@&${roleId}>!`, components: [] });
  }

  // Матрица прав
  if (interaction.isButton() && customId === 'rm_permissions') {
    const config = await getGuildConfig(guild.id);
    const options = PERMISSION_ACTIONS.map((p) => {
      const assigned = Array.isArray(config?.roles?.[p.key]) ? config.roles[p.key] : [];
      return {
        label: p.label,
        description: assigned.length ? `Ролей: ${assigned.length} шт.` : 'Не назначено',
        value: p.key,
        emoji: assigned.length ? '🟢' : '⚪'
      };
    });
    const menu = new StringSelectMenuBuilder().setCustomId('rm_select_perm_action').setPlaceholder('Выбери действие...').addOptions(options);
    return interaction.update({ embeds: [], content: '🛡️ **Матрица прав:** выбери действие:', components: [new ActionRowBuilder().addComponents(menu)] });
  }

  if (interaction.isStringSelectMenu() && customId === 'rm_select_perm_action') {
    const permKey = interaction.values[0];
    const permObj = PERMISSION_ACTIONS.find((p) => p.key === permKey);
    const rolePicker = new RoleSelectMenuBuilder().setCustomId(`rm_save_perm_roles:${permKey}`).setPlaceholder('Выбери роли...').setMinValues(1).setMaxValues(10);
    return interaction.update({ content: `🛡️ **Право:** ${permObj?.label || permKey}\n👇 Выбери роли:`, components: [new ActionRowBuilder().addComponents(rolePicker)] });
  }

  if (interaction.isRoleSelectMenu() && customId.startsWith('rm_save_perm_roles:')) {
    const permKey = customId.split(':')[1];
    const selectedRoleIds = interaction.values;
    const permObj = PERMISSION_ACTIONS.find((p) => p.key === permKey);
    await updateGuildConfig(guild.id, 'roles', permKey, selectedRoleIds);
    return interaction.update({ content: `✅ Права для **${permObj?.label || permKey}** обновлены: ${selectedRoleIds.map((id) => `<@&${id}>`).join(', ')}`, components: [] });
  }

    // Обзор настроек
  if (interaction.isButton() && customId === 'rm_overview') {
    const config = await getGuildConfig(guild.id);
    const r = config?.roles || {};
    const ev = config?.event_roles || {};
    const jr = config?.join_roles || {};

    const ranksText = FAMILY_RANKS.map((item) => `• ${item.label}: ${r[item.key] ? `<@&${r[item.key]}>` : '—'}`).join('\n');
    const evText =
      `• **Сборы Capt:** ${ev.capt?.length ? ev.capt.map((id) => `<@&${id}>`).join(', ') : '—'}\n` +
      `• **Сборы RP:** ${ev.rp?.length ? ev.rp.map((id) => `<@&${id}>`).join(', ') : '—'}\n` +
      `• **При принятии Capt:** ${jr.capt?.length ? jr.capt.map((id) => `<@&${id}>`).join(', ') : '—'}\n` +
      `• **При принятии RP:** ${jr.rp?.length ? jr.rp.map((id) => `<@&${id}>`).join(', ') : '—'}`;

    const embed = new EmbedBuilder()
      .setTitle('📋 Сводка рангов, сборов и стартовых ролей')
      .addFields(
        { name: '🎖 Иерархия рангов', value: ranksText.slice(0, 1024), inline: false },
        { name: '📣 Сборы и стартовые роли', value: evText.slice(0, 1024), inline: false }
      )
      .setColor('#5865F2');

    applyBotFooter(embed, guild.client);
    return interaction.update({ content: null, embeds: [embed], components: [] });
  }

  // ================= НАВИГАЦИЯ: ЧТО КАКАЯ РОЛЬ ДЕЛАЕТ =================
  if (interaction.isButton() && customId === 'rm_nav') {
    const picker = new ChannelSelectMenuBuilder()
      .setCustomId('rm_nav_send')
      .setPlaceholder('Выбери канал для панели навигации по ролям...')
      .setChannelTypes([ChannelType.GuildText]);
    return interaction.update({
      content: '🧭 **Навигация по ролям:** бот соберёт панель, где написано, что делает каждая роль (ранги, направления, служебные роли и права). Выбери канал публикации:',
      components: [new ActionRowBuilder().addComponents(picker)]
    });
  }

  if (interaction.isChannelSelectMenu() && customId === 'rm_nav_send') {
    const chId = interaction.values[0];
    const targetCh = await guild.channels.fetch(chId).catch(() => null);
    if (!targetCh || !targetCh.isTextBased()) {
      return interaction.update({ content: '❌ Канал не найден.', components: [] });
    }

    const config = await getGuildConfig(guild.id);
    const r = config?.roles || {};
    const navTexts = config?.role_nav || {};

    const ranksLines = FAMILY_RANKS.map((item) => {
      const roleId = r[item.key];
      if (!roleId) return null;
      const custom = navTexts[item.key];
      return `> ${`<@&${roleId}>`} — **${item.label}**${custom ? `\n> *${String(custom).slice(0, 300)}*` : ''}`;
    }).filter(Boolean);

    const branchLines = Object.entries(r)
      .filter(([k, v]) => k.startsWith('branch_') && typeof v === 'string')
      .map(([k, v]) => `> ${`<@&${v}>`} — ветка \`${k.replace('branch_', '').replace('_', ' ')}\``);

    const serviceLines = SERVICE_ROLES_LIST
      .filter((sr) => r[sr.key])
      .map((sr) => `> ${`<@&${r[sr.key]}>`} — ${sr.label.split(' ').slice(1).join(' ')}\n> *${sr.when}*`);

    const permLines = PERMISSION_ACTIONS
      .map((pa) => {
        const ids = Array.isArray(r[pa.key]) ? r[pa.key] : [];
        if (!ids.length) return null;
        return `> **${pa.label}**:\n> ${ids.map((id) => `<@&${id}>`).join(', ')}`;
      })
      .filter(Boolean);

    const embed = new EmbedBuilder()
      .setTitle('🧭 Навигация по ролям семьи')
      .setDescription(
        'Здесь написано, **что делает каждая роль** и какие у неё возможности.\n\n' +
        (ranksLines.length ? `**🎖 Ранги (иерархия семьи):**\n${ranksLines.join('\n')}\n\n` : '') +
        (branchLines.length ? `🌿 **Ветки отделов (6–9 ранги):**\n${branchLines.join('\n')}\n\n` : '') +
        (serviceLines.length ? `🏷 **Служебные роли (выдаёт бот):**\n${serviceLines.join('\n')}\n\n` : '') +
        (permLines.length ? `🛡 **Права и возможности:**\n${permLines.join('\n')}` : 'Права ещё не настроены.')
      )
      .setColor('#5865F2')
      .setThumbnail(guild.iconURL({ size: 256 }));
    applyBotFooter(embed, guild.client);

    const sent = await targetCh.send({ embeds: [embed] }).catch(() => null);
    if (!sent) return interaction.update({ content: '❌ Не удалось отправить панель — проверь права бота в этом канале.', components: [] });

    const editMenu = new StringSelectMenuBuilder()
      .setCustomId('rm_nav_edit_pick')
      .setPlaceholder('Добавить своё описание к рангу (необязательно)...')
      .addOptions(FAMILY_RANKS.map((f) => ({ label: f.label, value: f.key, emoji: '🎖' })));

    return interaction.update({
      content: `✅ Панель навигации опубликована в <#${chId}>!\n💡 Хочешь добавить своё описание к какому-то рангу? Выбери его ниже:`,
      components: [new ActionRowBuilder().addComponents(editMenu)]
    });
  }

  if (interaction.isStringSelectMenu() && customId === 'rm_nav_edit_pick') {
    const slotKey = interaction.values[0];
    const roleObj = FAMILY_RANKS.find((f) => f.key === slotKey);
    const config = await getGuildConfig(guild.id);
    const cur = config?.role_nav?.[slotKey] || '';

    const modal = new ModalBuilder().setCustomId(`rm_nav_edit_save:${slotKey}`).setTitle('Описание роли');
    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('nav_text')
          .setLabel(`Что делает ${roleObj?.label || slotKey}?`)
          .setStyle(TextInputStyle.Paragraph)
          .setValue(String(cur).slice(0, 300))
          .setPlaceholder('Например: управляет составом Capt, проводит сборы')
          .setRequired(false)
      )
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId.startsWith('rm_nav_edit_save:')) {
    const slotKey = customId.split(':')[1];
    const config = await getGuildConfig(guild.id);
    const navTexts = { ...(config?.role_nav || {}) };
    const text = interaction.fields.getTextInputValue('nav_text').trim();
    if (text) navTexts[slotKey] = text.slice(0, 300);
    else delete navTexts[slotKey];
    await updateGuildConfig(guild.id, 'role_nav', null, navTexts);
    return interaction.reply({ content: text ? '✅ Описание сохранено — обнови панель навигации, чтобы увидеть его.' : '✅ Описание удалено.', flags: MessageFlags.Ephemeral });
  }
}

export async function hasPermission(member, permKey) {
  if (!member) return false;
  if (member.permissions.has('Administrator')) return true;
  const config = await getGuildConfig(member.guild.id);
  const allowedRoles = config?.roles?.[permKey];
  if (!Array.isArray(allowedRoles) || !allowedRoles.length) return false;
  return member.roles.cache.some((role) => allowedRoles.includes(role.id));
}


