import {
  EmbedBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ChannelSelectMenuBuilder,
  RoleSelectMenuBuilder,
  UserSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ChannelType,
  AttachmentBuilder,
  MessageFlags
} from 'discord.js';
import { supabase } from '../config/supabase.js';
import {
  getGuildConfig,
  updateGuildConfig,
  getPanelConfig,
  updatePanelConfig,
  applyBotFooter
} from '../utils/configManager.js';
import { sendLog, ensureLogThreads } from '../utils/logger.js';
import { RANK_APPS_CONFIG, RANK_DIRECTIONS } from './rankAppHandler.js';
import { CURATOR_DEPARTMENTS } from './curatorHandler.js';

const CHANNEL_SLOTS = {
  recruit: [
    { label: '👋 Канал Welcome (Вход новичков)', description: 'Бот пишет сюда приветствие при заходе на сервер', value: 'channels:welcome' },
    { label: '📕 Канал с правилами семьи', description: 'Ссылка на него идёт в меню приветствия', value: 'channels:family_rules' },
    { label: '📩 Канал подачи заявок в семью', description: 'Куда через Мастер ставится панель Capt / RP', value: 'channels:family_apply' },
    { label: '🎯 Канал проверки заявок в семью (Рекруты)', description: 'Сюда падают анкеты новичков с кнопками Обзвон/Принять', value: 'channels:recruit_apps' },
    { label: '📁 Папка для чатов обзвона', description: 'Категория, где создаются временные каналы обзвона', value: 'categories:interview_cat' },
    { label: '🎖 Канал проверки заявок на ранг (2–12)', description: 'Сюда падают заявки на ранги с кнопками Одобрить/Отклонить', value: 'channels:rank_review' },
    { label: '📋 Публичный канал итогов заявок', description: 'Сюда бот пишет: кого приняли или отклонили', value: 'channels:apply_results' }
  ],
  events_port: [
    { label: '⚔️ Канал сборов CAPT (Плюсы на капт / ВЗХ)', description: 'Отдельный канал только для плюсов на Capt сборы', value: 'channels:events_capt' },
    { label: '🎯 Канал сборов RP / МП (Плюсы на МП / ФЗ)', description: 'Отдельный канал только для плюсов на МП и регруппы', value: 'channels:events_rp' },
    { label: '📁 Папка портфелей: Test', description: 'Категория для личных каналов новичков Test', value: 'categories:port_test' },
    { label: '📁 Папка портфелей: Begov', description: 'Категория для личных каналов Begov', value: 'categories:port_beg' },
    { label: '📁 Папка портфелей: Main', description: 'Категория для личных каналов Main', value: 'categories:port_main' },
    { label: '📁 Папка портфелей: Tier 1', description: 'Категория для переноса портфелей Tier 1', value: 'categories:port_tier1' },
    { label: '📁 Папка портфелей: Tier 2', description: 'Категория для переноса портфелей Tier 2', value: 'categories:port_tier2' },
    { label: '📁 Папка портфелей: Tier 3', description: 'Категория для переноса портфелей Tier 3', value: 'categories:port_tier3' },
    { label: '📁 Папка портфелей: Без тира', description: 'Категория для портфелей без тира', value: 'categories:port_no_tier' }
  ],
  reports: [
    { label: '⭐ Проверка отчётов на баллы', description: 'Сюда падают отчёты на баллы с кнопкой Принять (+X б.)', value: 'channels:points' },
    { label: '📈 Проверка отчётов на повышение', description: 'Сюда падают отчёты на повышение с выдачей ролей', value: 'channels:rank_reports' },
    { label: '📦 Проверка отчётов на скупку (Sclad)', description: 'Сюда падают отчёты на скупку для проверки', value: 'channels:buyouts' },
    { label: '💰 Запросы на выплату денег (Sclad)', description: 'Сюда падают одобренные скупки с кнопкой Выплачено', value: 'channels:payout_req' },
    { label: '🛡 Проверка на читы (Cheat Hunter)', description: 'Закрытый канал с пингом @Cheat Hunter', value: 'channels:cheat_review' },
    { label: '📑 Общие сводки отчётов кураторов', description: 'Короткие сводки о сданных отчётах отделов', value: 'channels:curator_summary' },
    { label: '💡 Канал предложений по улучшению', description: 'Сюда бот постит идеи игроков с реакциями 👍 👎', value: 'channels:suggestions' },
    { label: '❓ Закрытый канал вопросов лидеру', description: 'Сюда падают вопросы лидеру и еженедельный дайджест', value: 'channels:leader_questions' }
  ],
  logs: [
    { label: '🚪 Лог: Заходы и выходы с сервера', description: 'Записывает каждый вход и выход игрока', value: 'channels:join_leave' },
    { label: '✅ Лог: Принятие в семью', description: 'Кто принят, в какой состав и какой рекрут принял', value: 'channels:family_accept' },
    { label: '👢 Лог: Исключение из семьи', description: 'Кого кикнули из семьи и за что', value: 'channels:family_kick' },
    { label: '📝 Лог: Подача/отказ заявок в семью', description: 'История всех заявок Capt/RP', value: 'channels:family_apps' },
    { label: '🎖 Лог: Повышения и смена рангов', description: 'Кто кого повысил (старая роль -> новая роль)', value: 'channels:rank_changes' },
    { label: '🛒 Лог: Покупки в магазине семьи', description: 'Кто и что купил за баллы', value: 'channels:shop' },
    { label: '🎁 Лог: Итоги розыгрышей', description: 'История проведённых розыгрышей и победителей', value: 'channels:giveaway' },
    { label: '💵 Лог: Подтверждённые выплаты', description: 'Кто кому выплатил деньги за скупку', value: 'channels:payouts' },
    { label: '⚠️ Лог: Выдача выговоров (1/3–3/3)', description: 'Кому выдали варн, за что и кто выдал', value: 'channels:warn_give' },
    { label: '🛡 Лог: Снятие и отработка варнов', description: 'Кому сняли варн и по какой причине', value: 'channels:warn_work' },
    { label: '🏖 Лог: АФК и Отпуск', description: 'Кто ушёл в АФК/отпуск и кто вернулся', value: 'channels:afk_vac' },
    { label: '📣 Лог: Сборы и запросы откатов', description: 'История сборов Capt/МП и запросов откатов', value: 'channels:events_log' },
    { label: '👮 Лог: Действия стаффа и портфели', description: 'Муты, тикеты, читы, портфели, склад', value: 'channels:staff_actions' },
    { label: '🛠 Лог: Админ-панель и авто-бэкапы', description: 'Изменения настроек и еженедельные бэкапы', value: 'channels:admin_panel' },
    { label: '🚨 Лог: Ошибки бота (bot_errors)', description: 'Технические ошибки при работе бота', value: 'channels:bot_errors' },
    { label: '🧵 Канал «логи» (общий, для веток)', description: 'Один канал вместо всех логов — бот сам раскладывает логи по веткам', value: 'channels:logs' }
  ]
};

const PANELS_LIST = [
  { label: '👋 Приветствие новичков (Welcome)', description: 'Авто-сообщение при входе с меню навигации', value: 'welcome_panel' },
  { label: '📩 Подача заявки в семью (Capt / RP)', description: 'Ставить в канал #заявка-в-семью', value: 'family_apply_panel' },
  { label: '📕 Правила семьи и сервера', description: 'Ставить в канал #правила', value: 'rules_panel' },
  { label: '📌 Требования для вступления', description: 'Ставить в канал #требования-заявок', value: 'req_panel' },
  { label: '📁 Создание личного портфеля', description: 'Кнопки Test / Begov / Main', value: 'portfolio_panel' },
  { label: '⭐ Отчёт на получение баллов', description: 'Ставить в канал #отчёт-на-баллы', value: 'points_panel' },
  { label: '📈 Отчёт на повышение ранга', description: 'Ставить в канал #отчет-на-повышение', value: 'rankup_panel' },
  { label: '🎖 Заявки на ранг / отдел (2–12)', description: 'Ставить в канал #заявка-на-ранг', value: 'roleapp_panel' },
  { label: '🛡 Проверка на читы (Cheat Hunter)', description: 'Ставить в канал #запрос-проверки', value: 'cheat_hunter_panel' },
  { label: '📑 Отчёты кураторов отделов', description: 'Ставить в канал #задачи-кураторов', value: 'curator_panel' },
  { label: '⚠️ Информация о системе выговоров', description: 'Инфо-панель без кнопок', value: 'warn_info_panel' },
  { label: '🛡 Отработка или обжалование варна', description: 'Кнопки отработки и тикета обжалования', value: 'warn_work_panel' },
  { label: '⚖️ Панель выдачи варнов (Для Discipline)', description: 'Ставить в закрытый канал отдела Discipline', value: 'warn_staff_panel' },
  { label: '🛒 Магазин семьи за баллы', description: 'Ставить в канал #магазин-семьи', value: 'shop_panel' },
  { label: '📦 Сдача отчёта на скупку', description: 'Ставить в канал #скупка', value: 'buyout_panel' },
  { label: '🏖 Оформление АФК и Отпуска', description: 'Ставить в канал #афк-отпуск', value: 'afk_panel' },
  { label: '💡 Предложения и Вопросы лидеру', description: 'Ставить в канал #предложения-и-вопросы', value: 'suggest_panel' },
  { label: '📣 Панель создания сборов (Стафф)', description: 'Ставить в канал для создания сборов', value: 'event_create_panel' },
  { label: '🎛 Взаимодействие (всё в одном)', description: 'Магазин, скупка, АФК/отпуск, варны, топ, повышение, заявка на ранг', value: 'interaction_panel' },
  { label: '📑 Информация для кураторов', description: 'Обязанности, отчёты, нормы и дедлайны кураторов', value: 'curator_info_panel' },
  { label: '🏰 Информация о семье (Majestic)', description: 'Основная инфа семьи: сервер, состав, направления', value: 'majestic_info_panel' }
];

const PANEL_DEFAULTS = {
  interaction_panel: {
    title: '🎛 Взаимодействие — Begov Famq',
    description:
      '**Всё для участников семьи в одной панели:**\n\n' +
      '**🛒 Магазин** — трать баллы за активность.\n' +
      '**📦 Скупка** — сдай отчёт на скупку и получи выплату.\n' +
      '**💤 АФК / 🏖 Отпуск / ✅ Вернуться** — управление своим присутствием.\n' +
      '**🛠 Отработать / ⚖️ Обжаловать / ⚠️ Инфо** — работа с выговорами.\n' +
      '**📈 Отчёт на повышение** — подай отчёт, роли выдадутся автоматически после одобрения.\n' +
      '**🎖 Заявка на ранг** — подай заявку на следующий ранг (с 5 ранга — с направлением отдела).\n' +
      '**🏆 Топ** — топ-10 семьи по баллам.\n' +
      '**📋 Требования** — что нужно для каждого ранга.',
    color: '#5865F2'
  },
  family_apply_panel: {
    title: '📩 Заявка в семью Begov Famq',
    description:
      '**Добро пожаловать на собеседование в семью Begov Famq!**\n\n' +
      '**📌 Основные требования:**\n' +
      '• Возраст: **от 16 лет**.\n' +
      '• Наличие **GG от 7 минут** на сервере **Majestic RP (Portland)**.\n' +
      '• Норма: **B33 / MCL / CAPT за 60 дней**.\n' +
      '• Записи с сайгой и спешником приветствуются.\n\n' +
      '**📋 Как подать заявку:**\n' +
      '1. Выбери ниже направление: **⚔️ Capt** или **🎭 RP**.\n' +
      '2. Заполни все поля анкеты честно и подробно.\n' +
      '3. Дождись приглашения на обзвон — куратор свяжется с тобой лично.\n\n' +
      '**⚡ После отправки:**\n' +
      '• Твоя анкета попадёт в канал заявок, её увидят кураторы.\n' +
      '• Бот создаст личный тикет-приветствие и уведомит тебя о статусе.\n' +
      '• Обзвон обычно проходит в течение 24 часов. Не пропусти звонок!\n\n' +
      '❗️ Подавать заявку можно только с одного аккаунта. Мультиаккаунты — блокировка без права повторной подачи.',
    color: '#5865F2'
  },
  curator_info_panel: {
    title: '📑 Информация для кураторов отделов',
    description:
      '**Кто такой куратор отдела?**\n' +
      'Куратор (8–9 ранг) отвечает за свой отдел: набор, активность, нормы и отчётность перед руководством семьи.\n\n' +
      '**📋 Обязанности куратора:**\n' +
      '• Вести состав отдела и следить за активностью игроков.\n' +
      '• Принимать новичков в отдел и помогать им адаптироваться.\n' +
      '• Следить за выполнением норм отдела (набор, мероприятия, склад).\n' +
      '• Проводить собрания отдела и доводить новости руководства.\n' +
      '• Своевременно сдавать отчёты по своему отделу.\n\n' +
      '**📨 Как сдать отчёт:**\n' +
      '1. Нажми кнопку «Отправить отчёт» в канале задач кураторов.\n' +
      '2. Выбери свой отдел и укажи отчётный период.\n' +
      '3. Заполни показатели по нормам и приложи ссылку на отчёт (Яндекс.Диск / Google Диск).\n' +
      '4. Отчёт уйдёт в канал отдела на проверку Leader Staff.\n\n' +
      '**⏰ Дедлайны:** период сдачи настраивается руководством (по умолчанию 14 дней). За 1 день до дедлайна бот пришлёт напоминание в ЛС тем, кто не сдал.\n\n' +
      '**⚠️ Важно:** отчёт без ссылки на диск или с пустыми нормами будет отклонён. При отклонении бот пришлёт причину — исправь и отправь отчёт заново.',
    color: '#5865F2'
  },
  majestic_info_panel: {
    title: '🏰 Begov Family — Majestic RP | Portland',
    description:
      '**⚔️ О семье:** мы — активная семья на сервере **Majestic RP (Portland)**. Наша сила — в дисциплине, командной игре и постоянном развитии состава.\n\n' +
      '**🎭 Направления семьи:**\n' +
      '• **Capt** — основной стрелковый состав: капты, бизвары, ВЗХ. Для тех, кто любит экшен.\n' +
      '• **RP** — ролевые мероприятия: семейные МП, контракты, встречи. Для тех, кто любит отыгрыш.\n\n' +
      '**🎖 Как попасть в семью:** подай заявку через канал заявок, дождись обзвона и покажи свои навыки. После принятия тебя встретит куратор отдела.\n\n' +
      '**⭐ Баллы и повышение:** за активность (войс, МП, сборы, помощь семье) ты получаешь баллы. Баллы тратятся в магазине семьи и открывают путь к повышению ранга — от Test до Leader.\n\n' +
      '**📜 Устав:** обязательный документ каждого члена семьи. Незнание правил не освобождает от ответственности.',
    color: '#5865F2'
  }
};

export async function handleAdminInteraction(interaction) {
  const { customId, guild, user } = interaction;

  // ================= 1. УПРАВЛЕНИЕ НАБОРОМ =================
  if (interaction.isButton() && customId === 'adm_recruit_control') {
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('adm_rec_sub:family').setLabel('Набор в семью (Capt / RP)').setEmoji('📩').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('adm_rec_sub:ranks').setLabel('Заявки на ранг (2–12)').setEmoji('🎖').setStyle(ButtonStyle.Secondary)
    );
    return interaction.reply({
      content: '📋 **Управление набором:** выбери раздел для открытия/закрытия заявок:',
      components: [row],
      flags: MessageFlags.Ephemeral
    });
  }

  if (interaction.isButton() && (customId === 'adm_rec_sub:family' || customId.startsWith('adm_toggle_dir:'))) {
    let config = await getGuildConfig(guild.id);
    if (customId.startsWith('adm_toggle_dir:')) {
      const dir = customId.split(':')[1];
      const key = dir === 'capt' ? 'status_capt_open' : 'status_rp_open';
      const nextVal = config?.roles?.[key] === 'closed' ? 'open' : 'closed';
      config = await updateGuildConfig(guild.id, 'roles', key, nextVal);
      await refreshSinglePanel(guild, 'family_apply_panel');
    }

        const captOpen = config?.roles?.status_capt_open !== 'closed';
    const rpOpen = config?.roles?.status_rp_open !== 'closed';
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('adm_toggle_dir:capt').setLabel(captOpen ? 'Capt: ОТКРЫТ' : 'Capt: ЗАКРЫТ').setEmoji(captOpen ? '🟢' : '🔴').setStyle(captOpen ? ButtonStyle.Success : ButtonStyle.Danger),
      new ButtonBuilder().setCustomId('adm_toggle_dir:rp').setLabel(rpOpen ? 'RP: ОТКРЫТ' : 'RP: ЗАКРЫТ').setEmoji(rpOpen ? '🟢' : '🔴').setStyle(rpOpen ? ButtonStyle.Success : ButtonStyle.Danger)
    );
    return interaction.update({
      content: `📩 **Управление набором в семью:**\n• ⚔️ **Capt:** ${captOpen ? '🟢 Открыт' : '🔴 Закрыт'}\n• 🎭 **RP:** ${rpOpen ? '🟢 Открыт' : '🔴 Закрыт'}`,
      components: [row]
    });
  }

  if (interaction.isButton() && customId === 'adm_rec_sub:ranks') {
    const config = await getGuildConfig(guild.id);
    const closedRanks = Array.isArray(config?.roles?.closed_ranks) ? config.roles.closed_ranks : [];
    const options = RANK_APPS_CONFIG.map((r) => {
      const isClosed = closedRanks.includes(r.key);
      return {
        label: r.label,
        description: isClosed ? 'ЗАКРЫТО (нажми, чтобы открыть)' : 'ОТКРЫТО (нажми, чтобы закрыть)',
        value: r.key,
        emoji: isClosed ? '🔴' : '🟢'
      };
    });
    const menu = new StringSelectMenuBuilder()
      .setCustomId('adm_toggle_rank_item')
      .setPlaceholder('Выбери ранг (2–12)...')
      .addOptions(options);
    return interaction.update({
      content: '🎖 **Управление заявками на ранг:**',
      components: [new ActionRowBuilder().addComponents(menu)]
    });
  }

  if (interaction.isStringSelectMenu() && customId === 'adm_toggle_rank_item') {
    const rankKey = interaction.values[0];
    const config = await getGuildConfig(guild.id);
    let closedRanks = Array.isArray(config?.roles?.closed_ranks) ? [...config.roles.closed_ranks] : [];
    const isClosed = closedRanks.includes(rankKey);
    closedRanks = isClosed ? closedRanks.filter((k) => k !== rankKey) : [...closedRanks, rankKey];
    await updateGuildConfig(guild.id, 'roles', 'closed_ranks', closedRanks);
    await refreshSinglePanel(guild, 'roleapp_panel');

    const options = RANK_APPS_CONFIG.map((r) => {
      const closed = closedRanks.includes(r.key);
      return { label: r.label, description: closed ? 'ЗАКРЫТО' : 'ОТКРЫТО', value: r.key, emoji: closed ? '🔴' : '🟢' };
    });
    const menu = new StringSelectMenuBuilder()
      .setCustomId('adm_toggle_rank_item')
      .setPlaceholder('Переключить ещё ранг...')
      .addOptions(options);
    return interaction.update({
      content: `✅ Статус \`${rankKey}\` изменён на **${isClosed ? '🟢 ОТКРЫТ' : '🔴 ЗАКРЫТ'}**!`,
      components: [new ActionRowBuilder().addComponents(menu)]
    });
  }

  // ================= 2. СЛУЖЕБНЫЕ КАНАЛЫ (ПОНЯТНАЯ ПОШАГОВАЯ НАСТРОЙКА) =================
  if (interaction.isButton() && customId === 'adm_channels') {
    const row1 = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('adm_ch_group:recruit').setLabel('1. Набор и Welcome').setEmoji('📩').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('adm_ch_group:events_port').setLabel('2. Сборы Capt/МП и Портфели').setEmoji('⚔️').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('adm_ch_group:reports').setLabel('3. Проверка отчётов и Склад').setEmoji('📊').setStyle(ButtonStyle.Primary)
    );
    const row2 = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('adm_ch_group:logs').setLabel('4. Каналы логов').setEmoji('📜').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('adm_ch_status').setLabel('Показать, что уже привязано').setEmoji('📋').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId('adm_log_threads').setLabel('Логи в ветках').setEmoji('🧵').setStyle(ButtonStyle.Primary)
    );
    return interaction.reply({
      content:
        '🔌 **Простая настройка каналов (4 шага):**\n' +
        'Выбирай разделы по очереди с **1 по 4** — внутри каждого пункта написано, для чего нужен канал:',
      components: [row1, row2],
      flags: MessageFlags.Ephemeral
    });
  }

  if (interaction.isButton() && customId === 'adm_ch_status') {
    const config = await getGuildConfig(guild.id);
    const allSlots = [
      ...CHANNEL_SLOTS.recruit,
      ...CHANNEL_SLOTS.events_port,
      ...CHANNEL_SLOTS.reports,
      ...CHANNEL_SLOTS.logs
    ];
    const lines = allSlots.map((s) => {
      const [sec, key] = s.value.split(':');
      const id = config?.[sec]?.[key];
      return `${id ? '🟢' : '⚪'} **${s.label}**: ${id ? `<#${id}>` : '*не выбран*'}`;
    });
    const embed = new EmbedBuilder()
      .setTitle('📋 Сводка всех привязанных каналов и папок')
      .setDescription(lines.join('\n').slice(0, 4000))
      .setColor('#5865F2');
    applyBotFooter(embed);
    return interaction.update({ content: null, embeds: [embed], components: [] });
  }

  if (interaction.isButton() && customId.startsWith('adm_ch_group:')) {
    const group = customId.split(':')[1];
    const menu = new StringSelectMenuBuilder()
      .setCustomId(`adm_select_ch_slot:${group}`)
      .setPlaceholder('Выбери, какой канал настраиваем...')
      .addOptions(CHANNEL_SLOTS[group]);
    return interaction.update({
      content: '🔌 **Шаг 1/2:** Выбери нужный пункт из списка ниже:',
      components: [new ActionRowBuilder().addComponents(menu)]
    });
  }

  if (interaction.isStringSelectMenu() && customId.startsWith('adm_select_ch_slot:')) {
    const group = customId.split(':')[1];
    const slot = interaction.values[0];
    const slotObj = CHANNEL_SLOTS[group]?.find((s) => s.value === slot);
    const isCategory = slot.startsWith('categories:');
    const picker = new ChannelSelectMenuBuilder()
      .setCustomId(`adm_save_ch:${slot}`)
      .setPlaceholder(isCategory ? 'Выбери категорию (папку) на сервере...' : 'Выбери текстовый канал на сервере...')
      .setChannelTypes(isCategory ? [ChannelType.GuildCategory] : [ChannelType.GuildText]);

    return interaction.update({
      content:
        `👇 **Шаг 2/2 — Настройка:** **${slotObj?.label || slot}**\n` +
        `ℹ️ **Зачем нужен:** *${slotObj?.description || ''}*`,
      components: [new ActionRowBuilder().addComponents(picker)]
    });
  }

  if (interaction.isChannelSelectMenu() && customId.startsWith('adm_save_ch:')) {
    const parts = customId.split(':');
    const section = parts[1];
    const key = parts[2];
    const fullSlot = `${section}:${key}`;
    const selectedId = interaction.values[0];
    const allSlots = [
      ...CHANNEL_SLOTS.recruit,
      ...CHANNEL_SLOTS.events_port,
      ...CHANNEL_SLOTS.reports,
      ...CHANNEL_SLOTS.logs
    ];
    const slotObj = allSlots.find((s) => s.value === fullSlot);
    await updateGuildConfig(guild.id, section, key, selectedId);
    return interaction.update({
      content: `✅ Готово! **${slotObj?.label || key}** привязан к <#${selectedId}>!`,
      components: []
    });
  }
  if (interaction.isButton() && customId === 'adm_log_threads') {
    const config = await getGuildConfig(guild.id);
    const enabled = config?.log_threads === true;
    const current = config?.channels?.logs ? `<#${config.channels.logs}>` : '*не выбран*';
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('adm_lt_enable').setLabel(enabled ? 'Пересоздать ветки' : 'Включить').setEmoji('🧵').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId('adm_lt_disable').setLabel('Выключить (писать в отдельные каналы)').setEmoji('📜').setStyle(ButtonStyle.Secondary)
    );
    return interaction.reply({
      content:
        `🧵 **Логи в ветках** сейчас: ${enabled ? '🟢 ВКЛ' : '⚪ ВЫКЛ'}\n` +
        `📍 Общий канал логов: ${current}\n\n` +
        '**Как работает:** вместо 10+ отдельных лог-каналов нужен один канал «логи». ' +
        'Бот сам создаст в нём ветки (🪖-сборы, 🧭-кураторы, ⚠️-выговоры, 📩-заявки-в-семью и т.д.) ' +
        'и будет раскладывать каждый лог в свою ветку. Нажми «Включить» и выбери канал:',
      components: [row],
      flags: MessageFlags.Ephemeral
    });
  }

  if (interaction.isButton() && customId === 'adm_lt_enable') {
    const picker = new ChannelSelectMenuBuilder()
      .setCustomId('adm_lt_ch')
      .setPlaceholder('Выбери канал «логи» — бот создаст в нём ветки...')
      .setChannelTypes([ChannelType.GuildText]);
    return interaction.update({
      content: '👇 **Выбери общий канал логов** (например #логи). Существующие ветки бот подхватит, а недостающие создаст сам:',
      components: [new ActionRowBuilder().addComponents(picker)]
    });
  }

  if (interaction.isButton() && customId === 'adm_lt_disable') {
    await updateGuildConfig(guild.id, 'log_threads', null, false);
    return interaction.update({
      content: '📜 Ветки логов **выключены**. Бот снова пишет логи в отдельные каналы (если они привязаны в разделе «4. Каналы логов»).',
      components: []
    });
  }

  if (interaction.isChannelSelectMenu() && customId === 'adm_lt_ch') {
    const chId = interaction.values[0];
    const parent = await guild.channels.fetch(chId).catch(() => null);
    if (!parent || !parent.isTextBased()) {
      return interaction.update({ content: '❌ Канал не найден. Попробуй ещё раз.', components: [] });
    }
    await updateGuildConfig(guild.id, 'channels', 'logs', chId);
    const map = await ensureLogThreads(guild, parent);
    await updateGuildConfig(guild.id, 'log_threads', null, true);
    const count = new Set(Object.values(map)).size;
    return interaction.update({
      content: `✅ **Готово!** Канал логов: ${parent}\n🧵 Веток создано/найдено: **${count}**\n📌 Режим «логи в ветках» **ВКЛЮЧЁН** — все логи теперь падают в ${parent} по нужным веткам.\n\nОтдельные лог-каналы больше не используются — их можно удалить или скрыть.`,
      components: []
    });
  }

  // ================= 3. КОНСТРУКТОР И МАСТЕР ПАНЕЛЕЙ (С ОБНОВЛЕНИЕМ БЕЗ ДУБЛЕЙ) =================
  if (interaction.isButton() && customId === 'adm_constructor') {
    const menu = new StringSelectMenuBuilder()
      .setCustomId('adm_edit_panel_select')
      .setPlaceholder('Выбери панель...')
      .addOptions(PANELS_LIST);
    return interaction.reply({
      content: '🎨 **Конструктор панелей:** выбери панель для редактирования:',
      components: [new ActionRowBuilder().addComponents(menu)],
      flags: MessageFlags.Ephemeral
    });
  }

  if (interaction.isStringSelectMenu() && customId === 'adm_edit_panel_select') {
    const panelKey = interaction.values[0];
    const panel = await getPanelConfig(guild.id, panelKey, PANEL_DEFAULTS[panelKey] || {});
    const modal = new ModalBuilder().setCustomId(`adm_modal_panel:${panelKey}`).setTitle('Редактор панели');
    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('p_title').setLabel('Заголовок').setStyle(TextInputStyle.Short).setValue(panel.title || '').setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('p_desc').setLabel('Текст описания').setStyle(TextInputStyle.Paragraph).setValue(panel.description || '').setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('p_image').setLabel('Картинка сверху/снизу (URL, необяз.)').setStyle(TextInputStyle.Short).setValue(panel.image_url || '').setRequired(false)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('p_color').setLabel('Цвет HEX (#5865F2)').setStyle(TextInputStyle.Short).setValue(panel.color || '#5865F2').setRequired(false)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('p_thumb').setLabel('Мини-картинка справа: thumbnail (URL)').setStyle(TextInputStyle.Short).setValue(panel.extra_data?.thumbnail || '').setRequired(false)
      )
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId.startsWith('adm_modal_panel:')) {
    const panelKey = customId.split(':')[1];
    const title = interaction.fields.getTextInputValue('p_title').slice(0, 256);
    const description = interaction.fields.getTextInputValue('p_desc').slice(0, 4096);
    const imgRaw = interaction.fields.getTextInputValue('p_image').trim();
    const image_url = imgRaw.startsWith('http') ? imgRaw : null;
    const colRaw = interaction.fields.getTextInputValue('p_color').trim();
    const color = /^#[0-9A-F]{6}$/i.test(colRaw) ? colRaw : '#5865F2';
    const thumbRaw = interaction.fields.getTextInputValue('p_thumb').trim();
    const currentPanel = await getPanelConfig(guild.id, panelKey, PANEL_DEFAULTS[panelKey] || {});
    const extra_data = { ...(currentPanel.extra_data || {}), thumbnail: thumbRaw.startsWith('http') ? thumbRaw : null };

    await updatePanelConfig(guild.id, panelKey, { title, description, image_url, color, extra_data });
    await refreshSinglePanel(guild, panelKey);

    const uploadRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`adm_img_upload:${panelKey}`).setLabel('Загрузить свою картинку').setEmoji('🖼').setStyle(ButtonStyle.Primary)
    );
    return interaction.reply({
      content: `✅ Панель \`${panelKey}\` сохранена и обновлена в канале!\n💡 Не хотите возиться с URL? Нажмите кнопку ниже и просто отправьте картинку в чат.`,
      components: [uploadRow],
      flags: MessageFlags.Ephemeral
    });
  }

  if (interaction.isButton() && customId.startsWith('adm_img_upload:')) {
    const panelKey = customId.split(':')[1];
    await interaction.update({ content: '🖼 **Отправьте картинку в этот канал в течение 60 секунд** (вложением, не ссылкой). Бот автоматически возьмёт её для панели.', components: [] });

    const filter = (m) => m.author.id === user.id && m.attachments.size > 0;
    try {
      const collected = await interaction.channel.awaitMessages({ filter, max: 1, time: 60_000, errors: ['time'] });
      const msg = collected.first();
      const file = msg.attachments.find((a) => a.contentType && a.contentType.startsWith('image/'));
      if (!file) {
        return interaction.editReply({ content: '❌ Это не картинка. Попробуйте ещё раз через редактор панели.' });
      }
      await updatePanelConfig(guild.id, panelKey, { image_url: file.url });
      await refreshSinglePanel(guild, panelKey);
      await interaction.editReply({ content: `✅ Картинка сохранена и установлена на панель \`${panelKey}\`!` });
      await msg.delete().catch(() => null);
    } catch {
      await interaction.editReply({ content: '⌛ Время ожидания картинки истекло. Попробуйте ещё раз.' });
    }
    return;
  }

  if (interaction.isButton() && customId === 'adm_master') {
    const boundLines = [];
    for (const p of PANELS_LIST) {
      if (p.value === 'welcome_panel') continue;
      const pData = await getPanelConfig(guild.id, p.value);
      boundLines.push(`${pData?.channel_id ? '🟢' : '⚪'} **${p.label}**: ${pData?.channel_id ? `<#${pData.channel_id}>` : '*не привязана*'}`);
    }

    const embed = new EmbedBuilder()
      .setTitle('📟 Мастер панелей управления')
      .setDescription(
        'Привяжи каждую панель к своему каналу. Кнопка **«Обновить все панели»** заменяет/обновляет сообщения на месте без дублей.\n\n' +
        boundLines.join('\n').slice(0, 3800)
      )
      .setColor('#57F287');
    applyBotFooter(embed);

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('adm_master_bind').setLabel('Привязать панель к каналу').setEmoji('🔗').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('adm_master_refresh_all').setLabel('Обновить все панели').setEmoji('🔄').setStyle(ButtonStyle.Success)
    );
    return interaction.reply({ embeds: [embed], components: [row], flags: MessageFlags.Ephemeral });
  }

  if (interaction.isButton() && customId === 'adm_master_bind') {
    const menu = new StringSelectMenuBuilder()
      .setCustomId('adm_publish_select_panel')
      .setPlaceholder('Выбери панель...')
      .addOptions(PANELS_LIST.filter((p) => p.value !== 'welcome_panel'));
    return interaction.update({
      embeds: [],
      content: '🔗 **Шаг 1/2:** Выбери панель для размещения:',
      components: [new ActionRowBuilder().addComponents(menu)]
    });
  }

  if (interaction.isStringSelectMenu() && customId === 'adm_publish_select_panel') {
    const panelKey = interaction.values[0];
    const chPicker = new ChannelSelectMenuBuilder()
      .setCustomId(`adm_publish_send:${panelKey}`)
      .setPlaceholder('Выбери канал...')
      .setChannelTypes([ChannelType.GuildText]);
    return interaction.update({
      content: `🔗 **Шаг 2/2:** Выбери канал для \`${panelKey}\`:`,
      components: [new ActionRowBuilder().addComponents(chPicker)]
    });
  }

  if (interaction.isChannelSelectMenu() && customId.startsWith('adm_publish_send:')) {
    const panelKey = customId.split(':')[1];
    const targetChannelId = interaction.values[0];
    const targetChannel = await guild.channels.fetch(targetChannelId).catch(() => null);
    if (!targetChannel) return interaction.update({ content: '❌ Канал не найден.', components: [] });

    const oldPanel = await getPanelConfig(guild.id, panelKey);
    if (oldPanel?.channel_id && oldPanel?.message_id) {
      const oldCh = await guild.channels.fetch(oldPanel.channel_id).catch(() => null);
      const oldMsg = oldCh ? await oldCh.messages.fetch(oldPanel.message_id).catch(() => null) : null;
      if (oldMsg) await oldMsg.delete().catch(() => null);
    }

    const embed = await buildPanelEmbed(guild, panelKey);
    const components = await buildPanelComponents(guild.id, panelKey);
    const sentMsg = await targetChannel.send({ embeds: [embed], components });
    await updatePanelConfig(guild.id, panelKey, { channel_id: targetChannelId, message_id: sentMsg.id });

    return interaction.update({
      content: `✅ Панель \`${panelKey}\` опубликована в <#${targetChannelId}> (ID сохранён в БД)!`,
      components: []
    });
  }

  if (interaction.isButton() && customId === 'adm_master_refresh_all') {
    await interaction.deferUpdate();
    let updatedCount = 0;
    let replacedCount = 0;
    let skippedCount = 0;

    for (const p of PANELS_LIST) {
      if (p.value === 'welcome_panel') continue;
      const res = await refreshSinglePanel(guild, p.value);
      if (res === 'edited') updatedCount++;
      else if (res === 'replaced') replacedCount++;
      else skippedCount++;
    }

    return interaction.editReply({
      embeds: [],
      content:
        `✅ **Панели обновлены без дублей!**\n` +
        `• Отредактировано на месте: **${updatedCount}**\n` +
        `• Переотправлено на место: **${replacedCount}**\n` +
        `• Не привязано: **${skippedCount}**`,
      components: []
    });
  }

  // ================= 4. ПОВЫШЕНИЯ, ТРЕБОВАНИЯ, ПОЛЯ ФОРМ И ПРОВЕРЯЮЩИЕ =================
  if (interaction.isButton() && customId === 'adm_promo_matrix') {
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('adm_pm_add').setLabel('Матрица: Роль → Роль').setEmoji('🔄').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('adm_pm_list').setLabel('Список правил').setEmoji('📋').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('adm_pm_req').setLabel('Требования на ранг').setEmoji('📊').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('adm_pm_form').setLabel('Поля заявки на ранг').setEmoji('📝').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('adm_pm_rev').setLabel('Проверяющие по рангам').setEmoji('👮').setStyle(ButtonStyle.Secondary)
    );
    const row2 = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('adm_ruform').setLabel('Поля отчёта на повышение').setEmoji('📈').setStyle(ButtonStyle.Secondary)
    );
    return interaction.reply({
      content:
        '🎖 **Настройка повышений, требований и анкет (без правки кода):**\n' +
        '💡 При одобрении бот **сам** выдаёт роли по матрице «роль → роль» и настроенным рангам — проверяющему ничего выбирать не нужно.',
      components: [row, row2],
      flags: MessageFlags.Ephemeral
    });
  }

  if (interaction.isButton() && customId === 'adm_pm_list') {
    const config = await getGuildConfig(guild.id);
    const rules = Object.entries(config?.promotions || {});
    if (!rules.length) {
      return interaction.update({ content: '📋 Матрица повышений пуста. Добавьте правила кнопкой «Матрица: Роль → Роль».', components: [] });
    }
    const embed = new EmbedBuilder()
      .setTitle('🔄 Матрица повышений (роль → роль)')
      .setDescription(rules.map(([from, to]) => `• <@&${from}> → <@&${to}>`).join('\n').slice(0, 4000))
      .setColor('#5865F2');
    applyBotFooter(embed, guild.client);
    const menu = new StringSelectMenuBuilder()
      .setCustomId('adm_pm_del')
      .setPlaceholder('Выбери правило для удаления...')
      .addOptions(rules.slice(0, 25).map(([from, to]) => ({
        label: `${from} → ${to}`.slice(0, 100),
        value: from
      })));
    return interaction.update({ content: null, embeds: [embed], components: [new ActionRowBuilder().addComponents(menu)] });
  }

  if (interaction.isStringSelectMenu() && customId === 'adm_pm_del') {
    const fromId = interaction.values[0];
    const config = await getGuildConfig(guild.id);
    const rules = { ...(config?.promotions || {}) };
    delete rules[fromId];
    await updateGuildConfig(guild.id, 'promotions', null, rules);
    return interaction.update({ content: `✅ Правило удалено: <@&${fromId}> → …`, components: [] });
  }

  if (interaction.isButton() && customId === 'adm_pm_add') {
    const picker = new RoleSelectMenuBuilder().setCustomId('adm_pm_from').setPlaceholder('Шаг 1: Выбери ТЕКУЩУЮ роль (откуда повышаем)...');
    return interaction.update({ content: '🔄 **Матрица повышений (1/2):** выбери старую роль:', components: [new ActionRowBuilder().addComponents(picker)] });
  }

  if (interaction.isRoleSelectMenu() && customId === 'adm_pm_from') {
    const fromId = interaction.values[0];
    const picker = new RoleSelectMenuBuilder().setCustomId(`adm_pm_to:${fromId}`).setPlaceholder('Шаг 2: Выбери НОВУЮ роль (на какую повышаем)...');
    return interaction.update({ content: `🔄 **Матрица повышений (2/2):** <@&${fromId}> → выбери новую роль:`, components: [new ActionRowBuilder().addComponents(picker)] });
  }

  if (interaction.isRoleSelectMenu() && customId.startsWith('adm_pm_to:')) {
    const fromId = customId.split(':')[1];
    const toId = interaction.values[0];
    await updateGuildConfig(guild.id, 'promotions', fromId, toId);
    return interaction.update({ content: `✅ Правило повышения сохранено: <@&${fromId}> → <@&${toId}>!`, components: [] });
  }

  if (interaction.isButton() && customId === 'adm_pm_req') {
    const menu = new StringSelectMenuBuilder()
      .setCustomId('adm_req_pick_rank')
      .setPlaceholder('Выбери ранг для настройки требований...')
      .addOptions(RANK_APPS_CONFIG.map((r) => ({ label: r.label, value: r.key, emoji: '📊' })));
    return interaction.update({ content: '📊 Выбери ранг:', components: [new ActionRowBuilder().addComponents(menu)] });
  }

   if (interaction.isStringSelectMenu() && customId === 'adm_req_pick_rank') {
    const rankKey = interaction.values[0];
    const config = await getGuildConfig(guild.id);
    const cur = config?.requirements?.[rankKey] || {};
    const modal = new ModalBuilder().setCustomId(`adm_req_save:${rankKey}`).setTitle('Требования к рангу');
    modal.addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('r_pts').setLabel('Минимум баллов (0 = без лимита)').setStyle(TextInputStyle.Short).setValue(String(cur.min_points || 0)).setRequired(true)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('r_hrs').setLabel('Минимум часов в войсе (0 = без лимита)').setStyle(TextInputStyle.Short).setValue(String(cur.min_voice_hours || 0)).setRequired(true)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('r_days').setLabel('Минимум дней в семье (0 = без лимита)').setStyle(TextInputStyle.Short).setValue(String(cur.min_days || 0)).setRequired(true)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('r_warn').setLabel('Запретить при наличии варнов? (да / нет)').setStyle(TextInputStyle.Short).setValue(cur.no_warns ? 'да' : 'нет').setRequired(true))
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId.startsWith('adm_req_save:')) {
    const rankKey = customId.split(':')[1];
    const reqObj = {
      min_points: parseInt(interaction.fields.getTextInputValue('r_pts'), 10) || 0,
      min_voice_hours: parseInt(interaction.fields.getTextInputValue('r_hrs'), 10) || 0,
      min_days: parseInt(interaction.fields.getTextInputValue('r_days'), 10) || 0,
      no_warns: ['да', 'yes', '1'].includes(interaction.fields.getTextInputValue('r_warn').toLowerCase().trim())
    };
    await updateGuildConfig(guild.id, 'requirements', rankKey, reqObj);
    return interaction.reply({ content: `✅ Требования для \`${rankKey}\` сохранены!`, flags: MessageFlags.Ephemeral });
  }

  if (interaction.isButton() && customId === 'adm_pm_form') {
    const menu = new StringSelectMenuBuilder()
      .setCustomId('adm_form_pick_rank')
      .setPlaceholder('Выбери ранг для настройки полей анкеты...')
      .addOptions(RANK_APPS_CONFIG.map((r) => ({ label: r.label, value: r.key, emoji: '📝' })));
    return interaction.update({ content: '📝 Выбери ранг для редактирования полей модалки:', components: [new ActionRowBuilder().addComponents(menu)] });
  }

  if (interaction.isStringSelectMenu() && customId === 'adm_form_pick_rank') {
    const rankKey = interaction.values[0];
    return showFieldEditor(interaction, 'rank', rankKey);
  }

  if (interaction.isButton() && customId === 'adm_ruform') {
    return showFieldEditor(interaction, 'rankup', 'rankup');
  }

  if (interaction.isStringSelectMenu() && customId === 'adm_cur_form_dept') {
    return showFieldEditor(interaction, 'cur', interaction.values[0]);
  }

  // ----- Универсальный редактор полей форм (админ-панель) -----
  if (interaction.isButton() && customId.startsWith('adm_fe_add:')) {
    const [, kind, key] = customId.split(':');
    const modal = new ModalBuilder().setCustomId(`adm_fe_save:${kind}:${key}`).setTitle('Новое поле формы');
    modal.addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('f_lbl').setLabel('Название поля (label, ≤ 45)').setStyle(TextInputStyle.Short).setRequired(true)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('f_stl').setLabel('Стиль: short или paragraph').setStyle(TextInputStyle.Short).setValue('paragraph').setRequired(true)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('f_req').setLabel('Обязательное? (да / нет)').setStyle(TextInputStyle.Short).setValue('да').setRequired(true)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('f_plc').setLabel('Подсказка внутри (placeholder)').setStyle(TextInputStyle.Short).setRequired(false)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('f_trg').setLabel('Куда писать: embed / log / db / all').setStyle(TextInputStyle.Short).setValue('embed').setRequired(true))
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId.startsWith('adm_fe_save:')) {
    const [, kind, key] = customId.split(':');
    const section = FIELD_EDITOR_SECTIONS[kind];
    const config = await getGuildConfig(guild.id);
    const list = Array.isArray(config?.[section]?.[key]) ? [...config[section][key]] : [];
    if (list.length >= 5) {
      return interaction.reply({ content: '❌ Максимум 5 полей в одной форме (ограничение Discord).', flags: MessageFlags.Ephemeral });
    }
    list.push({
      id: `fld_${Date.now()}`,
      label: interaction.fields.getTextInputValue('f_lbl').slice(0, 45),
      style: interaction.fields.getTextInputValue('f_stl').toLowerCase().includes('short') ? 'short' : 'paragraph',
      required: ['да', 'yes', '1'].includes(interaction.fields.getTextInputValue('f_req').toLowerCase().trim()),
      placeholder: interaction.fields.getTextInputValue('f_plc').trim().slice(0, 100),
      target: interaction.fields.getTextInputValue('f_trg').toLowerCase().trim() || 'embed'
    });
    await updateGuildConfig(guild.id, section, key, list);
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    await interaction.deleteReply().catch(() => null);
    return showFieldEditor(interaction, kind, key);
  }

  if (interaction.isStringSelectMenu() && customId.startsWith('adm_fe_sel:')) {
    const [, kind, key] = customId.split(':');
    const idx = parseInt(interaction.values[0], 10);
    const section = FIELD_EDITOR_SECTIONS[kind];
    const config = await getGuildConfig(guild.id);
    const list = Array.isArray(config?.[section]?.[key]) ? config[section][key] : [];
    const f = list[idx];
    if (!f) return interaction.update({ content: '❌ Поле не найдено, обновите редактор.', components: [] });

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`adm_fe_edit:${kind}:${key}:${idx}`).setLabel('Изменить').setEmoji('✏️').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`adm_fe_up:${kind}:${key}:${idx}`).setLabel('Выше').setEmoji('⬆️').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`adm_fe_down:${kind}:${key}:${idx}`).setLabel('Ниже').setEmoji('⬇️').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`adm_fe_del:${kind}:${key}:${idx}`).setLabel('Удалить').setEmoji('🗑').setStyle(ButtonStyle.Danger)
    );
    return interaction.update({
      content: `📝 Поле **${idx + 1}. ${f.label}**\nЧто с ним сделать?`,
      components: [row]
    });
  }

  if (interaction.isButton() && customId.startsWith('adm_fe_edit:')) {
    const [, kind, key, idxStr] = customId.split(':');
    const section = FIELD_EDITOR_SECTIONS[kind];
    const config = await getGuildConfig(guild.id);
    const list = Array.isArray(config?.[section]?.[key]) ? config[section][key] : [];
    const f = list[parseInt(idxStr, 10)];
    if (!f) return interaction.reply({ content: '❌ Поле не найдено.', flags: MessageFlags.Ephemeral });

    const modal = new ModalBuilder().setCustomId(`adm_fe_edit_save:${kind}:${key}:${idxStr}`).setTitle('Изменение поля');
    modal.addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('f_lbl').setLabel('Название поля (label, ≤ 45)').setStyle(TextInputStyle.Short).setValue(f.label).setRequired(true)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('f_stl').setLabel('Стиль: short или paragraph').setStyle(TextInputStyle.Short).setValue(f.style || 'paragraph').setRequired(true)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('f_req').setLabel('Обязательное? (да / нет)').setStyle(TextInputStyle.Short).setValue(f.required ? 'да' : 'нет').setRequired(true)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('f_plc').setLabel('Подсказка внутри (placeholder)').setStyle(TextInputStyle.Short).setValue(f.placeholder || '').setRequired(false)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('f_trg').setLabel('Куда писать: embed / log / db / all').setStyle(TextInputStyle.Short).setValue(f.target || 'embed').setRequired(true))
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId.startsWith('adm_fe_edit_save:')) {
    const [, kind, key, idxStr] = customId.split(':');
    const idx = parseInt(idxStr, 10);
    const section = FIELD_EDITOR_SECTIONS[kind];
    const config = await getGuildConfig(guild.id);
    const list = Array.isArray(config?.[section]?.[key]) ? [...config[section][key]] : [];
    if (!list[idx]) return interaction.reply({ content: '❌ Поле не найдено.', flags: MessageFlags.Ephemeral });
    list[idx] = {
      ...list[idx],
      label: interaction.fields.getTextInputValue('f_lbl').slice(0, 45),
      style: interaction.fields.getTextInputValue('f_stl').toLowerCase().includes('short') ? 'short' : 'paragraph',
      required: ['да', 'yes', '1'].includes(interaction.fields.getTextInputValue('f_req').toLowerCase().trim()),
      placeholder: interaction.fields.getTextInputValue('f_plc').trim().slice(0, 100),
      target: interaction.fields.getTextInputValue('f_trg').toLowerCase().trim() || 'embed'
    };
    await updateGuildConfig(guild.id, section, key, list);
    await interaction.deferUpdate();
    return showFieldEditor(interaction, kind, key);
  }

  if (interaction.isButton() && (customId.startsWith('adm_fe_up:') || customId.startsWith('adm_fe_down:') || customId.startsWith('adm_fe_del:'))) {
    const parts = customId.split(':');
    const action = parts[0];
    const [, kind, key, idxStr] = parts;
    const idx = parseInt(idxStr, 10);
    const section = FIELD_EDITOR_SECTIONS[kind];
    const config = await getGuildConfig(guild.id);
    const list = Array.isArray(config?.[section]?.[key]) ? [...config[section][key]] : [];
    if (!list[idx]) return interaction.update({ content: '❌ Поле не найдено, обновите редактор.', components: [] });

    if (action === 'adm_fe_up' && idx > 0) {
      [list[idx - 1], list[idx]] = [list[idx], list[idx - 1]];
    } else if (action === 'adm_fe_down' && idx < list.length - 1) {
      [list[idx + 1], list[idx]] = [list[idx], list[idx + 1]];
    } else if (action === 'adm_fe_del') {
      list.splice(idx, 1);
    }

    await updateGuildConfig(guild.id, section, key, list);
    return showFieldEditor(interaction, kind, key);
  }

  if (interaction.isButton() && customId.startsWith('adm_fe_reset:')) {
    const [, kind, key] = customId.split(':');
    await updateGuildConfig(guild.id, FIELD_EDITOR_SECTIONS[kind], key, []);
    return showFieldEditor(interaction, kind, key);
  }

  // ----- Проверяющие: по рангу и направлению -----
  if (interaction.isButton() && customId === 'adm_pm_rev') {
    const menu = new StringSelectMenuBuilder()
      .setCustomId('adm_rev_pick_rank')
      .setPlaceholder('Выбери ранг для назначения проверяющих...')
      .addOptions(RANK_APPS_CONFIG.map((r) => ({ label: r.label, value: String(r.num), emoji: '👮' })));
    return interaction.update({ content: '👮 **Шаг 1:** Выбери ранг:', components: [new ActionRowBuilder().addComponents(menu)] });
  }

  if (interaction.isStringSelectMenu() && customId === 'adm_rev_pick_rank') {
    const rankNum = parseInt(interaction.values[0], 10);
    const config = await getGuildConfig(guild.id);
    const cur = config?.reviewers?.[String(rankNum)];
    const curText = describeReviewers(cur);

    if (rankNum >= 5) {
      const dirMenu = new StringSelectMenuBuilder()
        .setCustomId(`adm_rev_pick_dir:${rankNum}`)
        .setPlaceholder('Выбери направление/отдел...')
        .addOptions(RANK_DIRECTIONS.map((d) => ({ label: d.label, value: d.key })));
      return interaction.update({
        content: `👮 **Шаг 2 (ранг ${rankNum}):** Выбери направление.\nТекущие проверяющие: ${curText}`,
        components: [new ActionRowBuilder().addComponents(dirMenu)]
      });
    }

    const picker = new RoleSelectMenuBuilder().setCustomId(`adm_rev_save:${rankNum}:none`).setPlaceholder('Выбери роли-проверяющие...').setMinValues(1).setMaxValues(10);
    return interaction.update({
      content: `👮 Выбери роли, которые проверяют заявки и повышения на **${rankNum} ранг**.\nТекущие проверяющие: ${curText}`,
      components: [new ActionRowBuilder().addComponents(picker)]
    });
  }

  if (interaction.isStringSelectMenu() && customId.startsWith('adm_rev_pick_dir:')) {
    const rankNum = customId.split(':')[1];
    const dirKey = interaction.values[0];
    const config = await getGuildConfig(guild.id);
    const cur = config?.reviewers?.[rankNum];
    const curForDir = cur && !Array.isArray(cur) ? cur[dirKey] : null;
    const curText = Array.isArray(curForDir) && curForDir.length ? curForDir.map((id) => `<@&${id}>`).join(', ') : '*не заданы*';

    const picker = new RoleSelectMenuBuilder().setCustomId(`adm_rev_save:${rankNum}:${dirKey}`).setPlaceholder('Выбери роли-проверяющие...').setMinValues(1).setMaxValues(10);
    return interaction.update({
      content: `👮 Проверяющие для **ранга ${rankNum}** / направления **${dirKey.toUpperCase()}**.\nСейчас: ${curText}\n\nВыбери новые роли (старые заменятся):`,
      components: [new ActionRowBuilder().addComponents(picker)]
    });
  }

  if (interaction.isRoleSelectMenu() && customId.startsWith('adm_rev_save:')) {
    const [, rankNum, dirKey] = customId.split(':');
    const config = await getGuildConfig(guild.id);
    let cur = config?.reviewers?.[rankNum] || {};

    if (dirKey === 'none') {
      cur = interaction.values;
    } else {
      const obj = (cur && !Array.isArray(cur)) ? { ...cur } : {};
      obj[dirKey] = interaction.values;
      cur = obj;
    }

    await updateGuildConfig(guild.id, 'reviewers', rankNum, cur);
    return interaction.update({
      content: `✅ Проверяющие для **ранга ${rankNum}**${dirKey !== 'none' ? ` / **${dirKey.toUpperCase()}**` : ''} сохранены:\n${describeReviewers(cur)}`,
      components: []
    });
  }

  // ================= 5. КУРАТОРЫ, НОРМЫ И КАНАЛЫ ОТДЕЛОВ =================
  if (interaction.isButton() && customId === 'adm_curator_cfg') {
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('adm_cur_ch').setLabel('Каналы отчётов отделов').setEmoji('📌').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('adm_cur_norm').setLabel('Добавить норму').setEmoji('➕').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('adm_cur_norm_list').setLabel('Список норм').setEmoji('📋').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('adm_cur_form').setLabel('Поля отчёта отдела').setEmoji('📝').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('adm_cur_rev').setLabel('Проверяющие по отделам').setEmoji('👮').setStyle(ButtonStyle.Secondary)
    );
    const row2 = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('adm_cur_period').setLabel('Период сдачи (дней)').setEmoji('⏰').setStyle(ButtonStyle.Secondary)
    );
    return interaction.reply({ content: '📑 **Настройка отчётов кураторов отделов:**', components: [row, row2], flags: MessageFlags.Ephemeral });
  }

  if (interaction.isButton() && customId === 'adm_cur_norm_list') {
    const menu = new StringSelectMenuBuilder()
      .setCustomId('adm_cur_norm_list_dept')
      .setPlaceholder('Выбери отдел...')
      .addOptions(CURATOR_DEPARTMENTS.map((d) => ({ label: d.label, value: d.key })));
    return interaction.update({ content: '📊 Выбери отдел для просмотра норм:', components: [new ActionRowBuilder().addComponents(menu)] });
  }

  if (interaction.isStringSelectMenu() && customId === 'adm_cur_norm_list_dept') {
    const dept = interaction.values[0];
    const config = await getGuildConfig(guild.id);
    const norms = Array.isArray(config?.curator_norms?.[dept]) ? config.curator_norms[dept] : [];
    const embed = new EmbedBuilder()
      .setTitle(`📊 Нормы отдела ${dept.toUpperCase()}`)
      .setDescription(norms.length ? norms.map((n, i) => `**${i + 1}.** ${n.name} — цель: **${n.target}**`).join('\n').slice(0, 4000) : 'Нормы не заданы.')
      .setColor('#5865F2');
    applyBotFooter(embed, guild.client);

    const components = [];
    if (norms.length) {
      const menu = new StringSelectMenuBuilder()
        .setCustomId(`adm_cur_norm_del:${dept}`)
        .setPlaceholder('Выбери норму для удаления...')
        .addOptions(norms.slice(0, 25).map((n, i) => ({ label: `${i + 1}. ${n.name}`.slice(0, 100), value: String(i) })));
      components.push(new ActionRowBuilder().addComponents(menu));
    }
    return interaction.update({ content: null, embeds: [embed], components });
  }

  if (interaction.isStringSelectMenu() && customId.startsWith('adm_cur_norm_del:')) {
    const dept = customId.split(':')[1];
    const idx = parseInt(interaction.values[0], 10);
    const config = await getGuildConfig(guild.id);
    const list = Array.isArray(config?.curator_norms?.[dept]) ? [...config.curator_norms[dept]] : [];
    const removed = list.splice(idx, 1)[0];
    await updateGuildConfig(guild.id, 'curator_norms', dept, list);
    return interaction.update({ content: `✅ Норма «${removed?.name || idx}» удалена из отдела **${dept.toUpperCase()}**.`, components: [] });
  }

  if (interaction.isButton() && customId === 'adm_cur_form') {
    const menu = new StringSelectMenuBuilder()
      .setCustomId('adm_cur_form_dept')
      .setPlaceholder('Выбери отдел...')
      .addOptions(CURATOR_DEPARTMENTS.map((d) => ({ label: d.label, value: d.key })));
    return interaction.update({ content: '📝 Выбери отдел для редактирования полей отчёта:', components: [new ActionRowBuilder().addComponents(menu)] });
  }

  if (interaction.isButton() && customId === 'adm_cur_ch') {
    const menu = new StringSelectMenuBuilder()
      .setCustomId('adm_cur_ch_dept')
      .setPlaceholder('Выбери отдел...')
      .addOptions(CURATOR_DEPARTMENTS.map((d) => ({ label: d.label, value: d.key })));
    return interaction.update({ content: '📌 Выбери отдел для привязки его канала отчётов:', components: [new ActionRowBuilder().addComponents(menu)] });
  }

  if (interaction.isStringSelectMenu() && customId === 'adm_cur_ch_dept') {
    const dept = interaction.values[0];
    const picker = new ChannelSelectMenuBuilder()
      .setCustomId(`adm_cur_ch_save:${dept}`)
      .setPlaceholder('Выбери канал отдела...')
      .setChannelTypes([ChannelType.GuildText]);
    return interaction.update({ content: `👇 Выбери канал для отчётов отдела **${dept.toUpperCase()}**:`, components: [new ActionRowBuilder().addComponents(picker)] });
  }

  if (interaction.isChannelSelectMenu() && customId.startsWith('adm_cur_ch_save:')) {
    const dept = customId.split(':')[1];
    const chId = interaction.values[0];
    const config = await getGuildConfig(guild.id);
    const curMap = { ...(config?.channels?.curator_reports || {}), [dept]: chId };
    await updateGuildConfig(guild.id, 'channels', 'curator_reports', curMap);
    return interaction.update({ content: `✅ Канал отчётов отдела **${dept.toUpperCase()}** привязан к <#${chId}>!`, components: [] });
  }

    if (interaction.isButton() && customId === 'adm_cur_norm') {
    const menu = new StringSelectMenuBuilder()
      .setCustomId('adm_cur_norm_dept')
      .setPlaceholder('Выбери отдел...')
      .addOptions(CURATOR_DEPARTMENTS.map((d) => ({ label: d.label, value: d.key })));
    return interaction.update({ content: '📊 Выбери отдел для добавления нормы:', components: [new ActionRowBuilder().addComponents(menu)] });
  }

  if (interaction.isStringSelectMenu() && customId === 'adm_cur_norm_dept') {
    const dept = interaction.values[0];
    const modal = new ModalBuilder().setCustomId(`adm_cur_norm_save:${dept}`).setTitle(`Норма отдела ${dept.toUpperCase()}`);
    modal.addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('n_name').setLabel('Название показателя (например: Принято рекрутов)').setStyle(TextInputStyle.Short).setRequired(true)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('n_trg').setLabel('Целевое число за период (например: 15)').setStyle(TextInputStyle.Short).setRequired(true))
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId.startsWith('adm_cur_norm_save:')) {
    const dept = customId.split(':')[1];
    const name = interaction.fields.getTextInputValue('n_name').trim();
    const target = parseInt(interaction.fields.getTextInputValue('n_trg'), 10) || 1;
    const config = await getGuildConfig(guild.id);
    const list = Array.isArray(config?.curator_norms?.[dept]) ? [...config.curator_norms[dept]] : [];
    list.push({ name, target });
    await updateGuildConfig(guild.id, 'curator_norms', dept, list);
    return interaction.reply({ content: `✅ Норма **«${name}: ${target}»** добавлена для отдела **${dept.toUpperCase()}**!`, flags: MessageFlags.Ephemeral });
  }

  if (interaction.isButton() && customId === 'adm_cur_rev') {
    const menu = new StringSelectMenuBuilder()
      .setCustomId('adm_cur_rev_dept')
      .setPlaceholder('Выбери отдел...')
      .addOptions(CURATOR_DEPARTMENTS.map((d) => ({ label: d.label, value: d.key })));
    return interaction.update({ content: '👮 Выбери отдел для назначения проверяющей роли:', components: [new ActionRowBuilder().addComponents(menu)] });
  }

  if (interaction.isStringSelectMenu() && customId === 'adm_cur_rev_dept') {
    const dept = interaction.values[0];
    const picker = new RoleSelectMenuBuilder()
      .setCustomId(`adm_cur_rev_save:${dept}`)
      .setPlaceholder('Выбери проверяющую роль...')
      .setMinValues(1)
      .setMaxValues(5);
    return interaction.update({ content: `👇 Выбери роли, которые одобряют отчёты отдела **${dept.toUpperCase()}**:`, components: [new ActionRowBuilder().addComponents(picker)] });
  }

  if (interaction.isRoleSelectMenu() && customId.startsWith('adm_cur_rev_save:')) {
    const dept = customId.split(':')[1];
    await updateGuildConfig(guild.id, 'reviewers', `curator_${dept}`, interaction.values);
    return interaction.update({ content: `✅ Проверяющие для отчётов отдела **${dept.toUpperCase()}** сохранены!`, components: [] });
  }

  if (interaction.isButton() && customId === 'adm_cur_period') {
    const modal = new ModalBuilder().setCustomId('adm_cur_period_save').setTitle('Период отчётов кураторов');
    modal.addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('p_days').setLabel('Количество дней (по умолчанию 14)').setStyle(TextInputStyle.Short).setValue('14').setRequired(true))
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId === 'adm_cur_period_save') {
    const days = Math.max(1, parseInt(interaction.fields.getTextInputValue('p_days'), 10) || 14);
    await updateGuildConfig(guild.id, 'curator_reports_period', null, days);
    return interaction.reply({ content: `✅ Период отчётов кураторов установлен: **${days} дн.**`, flags: MessageFlags.Ephemeral });
  }

  // ================= 6. СКЛАД, НОВОСТИ И НАСТРОЙКИ ТИКЕТОВ =================
  if (interaction.isButton() && customId === 'adm_sclad_news') {
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('sc_admin_menu').setLabel('Управление складом (Sclad)').setEmoji('📦').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('news_master_start').setLabel('Опубликовать новость (Air Famq)').setEmoji('📰').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId('adm_tk_cfg').setLabel('Настройки тикетов').setEmoji('🎫').setStyle(ButtonStyle.Secondary)
    );
    return interaction.reply({ content: '📦 **Склад, Новости и Тикеты:** выбери раздел:', components: [row], flags: MessageFlags.Ephemeral });
  }

  if (interaction.isButton() && customId === 'adm_tk_cfg') {
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('adm_tk_toggle').setLabel('Вкл / Выкл тикеты').setEmoji('🔌').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('adm_tk_mode').setLabel('Режим закрытия (Удалить / Архив)').setEmoji('📁').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('adm_tk_cat').setLabel('Категория тикетов').setEmoji('📂').setStyle(ButtonStyle.Secondary)
    );
    return interaction.update({ content: '🎫 **Настройки спорных тикетов:**', components: [row] });
  }

  if (interaction.isButton() && customId === 'adm_tk_toggle') {
    const config = await getGuildConfig(guild.id);
    const cur = config?.ticket_settings || { enabled: true, mode: 'delete', category_id: null };
    const next = { ...cur, enabled: !cur.enabled };
    await updateGuildConfig(guild.id, 'ticket_settings', null, next);
    return interaction.update({ content: `✅ Спорные тикеты теперь **${next.enabled ? '🟢 ВКЛЮЧЕНЫ' : '🔴 ОТКЛЮЧЕНЫ'}**!`, components: [] });
  }

  if (interaction.isButton() && customId === 'adm_tk_mode') {
    const config = await getGuildConfig(guild.id);
    const cur = config?.ticket_settings || { enabled: true, mode: 'delete', category_id: null };
    const nextMode = cur.mode === 'archive' ? 'delete' : 'archive';
    await updateGuildConfig(guild.id, 'ticket_settings', null, { ...cur, mode: nextMode });
    return interaction.update({ content: `✅ При закрытии тикет будет: **${nextMode === 'archive' ? '📁 Архивироваться' : '🗑️ Удаляться'}**!`, components: [] });
  }

  if (interaction.isButton() && customId === 'adm_tk_cat') {
    const picker = new ChannelSelectMenuBuilder()
      .setCustomId('adm_tk_cat_save')
      .setPlaceholder('Выбери категорию для тикетов...')
      .setChannelTypes([ChannelType.GuildCategory]);
    return interaction.update({ content: '📂 Выбери категорию для спорных тикетов:', components: [new ActionRowBuilder().addComponents(picker)] });
  }

  if (interaction.isChannelSelectMenu() && customId === 'adm_tk_cat_save') {
    const config = await getGuildConfig(guild.id);
    const cur = config?.ticket_settings || { enabled: true, mode: 'delete' };
    await updateGuildConfig(guild.id, 'ticket_settings', null, { ...cur, category_id: interaction.values[0] });
    return interaction.update({ content: `✅ Категория тикетов привязана к <#${interaction.values[0]}>!`, components: [] });
  }

  // ================= 6.4 ПУБЛИКАЦИЯ ВСЕХ ПАНЕЛЕЙ =================
  if (interaction.isButton() && customId === 'adm_publish_all') {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    let edited = 0;
    let replaced = 0;
    let skipped = 0;
    const failed = [];

    for (const p of PANELS_LIST) {
      if (p.value === 'welcome_panel') continue;
      try {
        const res = await refreshSinglePanel(guild, p.value);
        if (res === 'edited') edited++;
        else if (res === 'replaced') replaced++;
        else skipped++;
      } catch (err) {
        skipped++;
        failed.push(p.label);
      }
    }

    const summary =
      `• ✏️ Обновлено на месте: **${edited}**\n` +
      `• 📤 Переотправлено: **${replaced}**\n` +
      `• ⚪ Без привязанного канала: **${skipped}**\n\n` +
      (failed.length ? `⚠️ Ошибки: ${failed.join(', ')}` : 'Все привязанные панели обновлены без дублей.');

    const embed = new EmbedBuilder()
      .setTitle('📢 Публикация всех панелей завершена')
      .setDescription(summary.slice(0, 4000))
      .setColor('#57F287');
    applyBotFooter(embed, guild.client);
    return interaction.editReply({ embeds: [embed] });
  }

  // ================= 6.5 ПРОВЕРКА НАСТРОЕК =================
  if (interaction.isButton() && customId === 'adm_check') {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const config = await getGuildConfig(guild.id);
    const problems = [];

    const requiredChannels = [
      ['welcome', 'канал Welcome'], ['family_apply', 'канал заявок в семью'], ['recruit_apps', 'канал проверки заявок'],
      ['rank_review', 'канал проверки заявок на ранг'], ['rank_reports', 'канал отчётов на повышение'], ['points', 'канал отчётов на баллы'],
      ['apply_results', 'канал итогов заявок'], ['family_accept', 'лог принятия в семью'], ['join_leave', 'лог входов/выходов'],
      ['rank_changes', 'лог повышений'], ['admin_panel', 'лог админ-панели'], ['bot_errors', 'лог ошибок бота']
    ];
    for (const [key, label] of requiredChannels) {
      if (!config?.channels?.[key]) problems.push(`⚪ Канал **${label}** (\`${key}\`) не привязан — раздел «Служебные каналы»`);
    }

    const r = config?.roles || {};
    for (const rankKey of ['rank_1', 'rank_2', 'rank_3']) {
      if (!r[rankKey]) problems.push(`⚪ Роль \`${rankKey}\` не привязана — раздел «Ранги (1–13)»`);
    }
    if (!r.guest_role) problems.push('⚪ Роль «Гость» не привязана — новички не будут получать её автоматически');
    if (!r.cheat_hunter) problems.push('⚪ Роль Cheat Hunter не привязана — проверки на читы не будут пинговать');
    if (!Object.keys(config?.promotions || {}).length) problems.push('⚪ **Матрица повышений пуста** — при одобрении отчёта роли выдаваться не будут!');
    if (!Object.keys(config?.reviewers || {}).length) problems.push('⚪ Проверяющие не назначены — проверять смогут только администраторы');

    const jr = config?.join_roles || {};
    if (!jr.capt?.length && !r.dir_capt) problems.push('⚪ Роли при принятии Capt не заданы (и роль направления Capt не привязана)');
    if (!jr.rp?.length && !r.dir_rp) problems.push('⚪ Роли при принятии RP не заданы (и роль направления RP не привязана)');

    let unbound = 0;
    for (const p of PANELS_LIST) {
      const pd = await getPanelConfig(guild.id, p.value);
      if (!pd?.channel_id) unbound++;
    }
    if (unbound) problems.push(`⚪ Панелей не привязано к каналам: **${unbound}** — раздел «Мастер панелей»`);

    const embed = new EmbedBuilder()
      .setTitle(problems.length ? '🔍 Проверка настроек: есть что доработать' : '🔍 Проверка настроек: всё готово!')
      .setDescription(
        problems.length
          ? problems.join('\n').slice(0, 4000)
          : '✅ Все ключевые каналы, роли и матрица повышений настроены. Бот готов работать в автоматическом режиме!'
      )
      .setColor(problems.length ? '#FEE75C' : '#57F287');
    applyBotFooter(embed, guild.client);
    return interaction.editReply({ embeds: [embed] });
  }

  // ================= 7. БЭКАП И БАЛЛЫ =================
  if (interaction.isButton() && customId === 'adm_backup') {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const [cfg, panels, users, shop] = await Promise.all([
      supabase.from('guild_config').select('*').eq('guild_id', guild.id),
      supabase.from('panels_config').select('*').eq('guild_id', guild.id),
      supabase.from('users').select('*').eq('guild_id', guild.id),
      supabase.from('shop_and_tasks').select('*').eq('guild_id', guild.id)
    ]);
    const file = new AttachmentBuilder(
      Buffer.from(JSON.stringify({ cfg: cfg.data, panels: panels.data, users: users.data, shop: shop.data }, null, 2)),
      { name: 'begov_backup.json' }
    );
    return interaction.editReply({ content: '💾 **Бэкап базы данных готов:**', files: [file] });
  }

  if (interaction.isButton() && (customId === 'adm_points_add' || customId === 'adm_points_sub')) {
    const mode = customId === 'adm_points_add' ? 'add' : 'sub';
    const userPicker = new UserSelectMenuBuilder().setCustomId(`adm_pts_user:${mode}`).setPlaceholder('Выбери игрока...');
    return interaction.reply({
      content: '👇 Выбери участника:',
      components: [new ActionRowBuilder().addComponents(userPicker)],
      flags: MessageFlags.Ephemeral
    });
  }

  if (interaction.isUserSelectMenu() && customId.startsWith('adm_pts_user:')) {
    const mode = customId.split(':')[1];
    const targetId = interaction.values[0];
    const modal = new ModalBuilder()
      .setCustomId(`adm_pts_modal:${mode}:${targetId}`)
      .setTitle(mode === 'add' ? 'Начислить баллы' : 'Снять баллы');
    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('pts_amount').setLabel('Количество баллов').setStyle(TextInputStyle.Short).setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('pts_reason').setLabel('Причина').setStyle(TextInputStyle.Short).setRequired(true)
      )
    );
    return interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && customId.startsWith('adm_pts_modal:')) {
    const [, mode, targetId] = customId.split(':');
    const amount = Math.abs(parseInt(interaction.fields.getTextInputValue('pts_amount'), 10));
    const reason = interaction.fields.getTextInputValue('pts_reason');
    if (isNaN(amount) || amount <= 0) {
      return interaction.reply({ content: '❌ Введи число > 0.', flags: MessageFlags.Ephemeral });
    }

        let { data: uRow } = await supabase.from('users').select('*').eq('guild_id', guild.id).eq('discord_id', targetId).maybeSingle();
    if (!uRow) {
      const { data: created } = await supabase
        .from('users')
        .insert([{ discord_id: targetId, guild_id: guild.id, points: 0 }])
        .select()
        .single();
      uRow = created;
    }
    const newPoints = mode === 'add' ? (uRow.points || 0) + amount : Math.max(0, (uRow.points || 0) - amount);
    await supabase.from('users').update({ points: newPoints }).eq('guild_id', guild.id).eq('discord_id', targetId);
    await sendLog(guild, 'points', {
      title: mode === 'add' ? '➕ Начислены баллы' : '➖ Сняты баллы',
      color: mode === 'add' ? '#57F287' : '#ED4245',
      user,
      fields: [
        { name: 'Игрок', value: `<@${targetId}>`, inline: true },
        { name: 'Баланс', value: `**${newPoints}**`, inline: true },
        { name: 'Причина', value: reason }
      ]
    });
    return interaction.reply({ content: `✅ Баланс <@${targetId}>: **${newPoints} баллов**.`, flags: MessageFlags.Ephemeral });
  }
}

const FIELD_EDITOR_SECTIONS = { rank: 'rank_forms', rankup: 'rankup_forms', cur: 'curator_forms' };
const FIELD_EDITOR_TITLES = { rank: 'анкеты заявки на ранг', rankup: 'отчёта на повышение', cur: 'отчёта куратора отдела' };

async function showFieldEditor(interaction, kind, key) {
  const section = FIELD_EDITOR_SECTIONS[kind];
  const config = await getGuildConfig(interaction.guild.id);
  const list = Array.isArray(config?.[section]?.[key]) ? config[section][key] : [];
  const title = FIELD_EDITOR_TITLES[kind] || key;

  const desc = list.length
    ? list.map((f, i) =>
        `**${i + 1}.** ${f.label} — ${f.style === 'short' ? 'короткое' : 'развёрнутое'}` +
        `${f.required ? ', обязательное' : ', необязательное'}` +
        `${f.placeholder ? ` · подсказка: «${f.placeholder}»` : ''}` +
        ` · куда: ${f.target || 'embed'}`
      ).join('\n')
    : '*Пока используются стандартные поля. Добавьте свои — они будут идти после базовых.*';

  const embed = new EmbedBuilder()
    .setTitle(`📝 Редактор полей: ${title}`)
    .setDescription(desc.slice(0, 4000))
    .setColor('#5865F2');
  applyBotFooter(embed, interaction.guild.client);

  const rows = [new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`adm_fe_add:${kind}:${key}`).setLabel('Добавить поле').setEmoji('➕').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`adm_fe_reset:${kind}:${key}`).setLabel('Сбросить').setEmoji('🔄').setStyle(ButtonStyle.Secondary)
  )];
  if (list.length) {
    const menu = new StringSelectMenuBuilder()
      .setCustomId(`adm_fe_sel:${kind}:${key}`)
      .setPlaceholder('Выбери поле для изменения...')
      .addOptions(list.slice(0, 25).map((f, i) => ({ label: `${i + 1}. ${f.label}`.slice(0, 100), value: String(i) })));
    rows.push(new ActionRowBuilder().addComponents(menu));
  }

  const payload = { content: null, embeds: [embed], components: rows };
  if (interaction.deferred && !interaction.replied) {
    return interaction.followUp({ ...payload, flags: MessageFlags.Ephemeral });
  }
  return interaction.update(payload);
}

function describeReviewers(cur) {
  if (Array.isArray(cur)) {
    return cur.length ? cur.map((id) => `<@&${id}>`).join(', ') : '*не заданы*';
  }
  if (cur && typeof cur === 'object') {
    const parts = Object.entries(cur).map(([dir, ids]) =>
      `${dir.toUpperCase()}: ${Array.isArray(ids) && ids.length ? ids.map((id) => `<@&${id}>`).join(', ') : '—'}`
    );
    return parts.length ? parts.join(' • ') : '*не заданы*';
  }
  return '*не заданы*';
}

async function refreshSinglePanel(guild, panelKey) {
  const pData = await getPanelConfig(guild.id, panelKey);
  if (!pData?.channel_id || !pData?.message_id) return 'skipped';

  const channel = await guild.channels.fetch(pData.channel_id).catch(() => null);
  if (!channel || !channel.isTextBased()) return 'skipped';

  const embed = await buildPanelEmbed(guild, panelKey);
  const components = await buildPanelComponents(guild.id, panelKey);
  const existingMsg = await channel.messages.fetch(pData.message_id).catch(() => null);

  if (existingMsg) {
    await existingMsg.edit({ embeds: [embed], components }).catch(() => null);
    return 'edited';
  }

  const newMsg = await channel.send({ embeds: [embed], components }).catch(() => null);
  if (newMsg) {
    await updatePanelConfig(guild.id, panelKey, { message_id: newMsg.id });
    return 'replaced';
  }
  return 'skipped';
}

async function buildPanelEmbed(guild, panelKey) {
  const panel = await getPanelConfig(guild.id, panelKey, PANEL_DEFAULTS[panelKey] || {});
  const config = await getGuildConfig(guild.id);
  let desc = panel.description || '';

  if (panelKey === 'family_apply_panel') {
    const captOpen = config?.roles?.status_capt_open !== 'closed';
    const rpOpen = config?.roles?.status_rp_open !== 'closed';
    desc += `\n\n**Актуальный статус набора:**\n• ⚔️ **Capt состав:** ${captOpen ? '🟢 ОТКРЫТ' : '🔴 ЗАКРЫТ'}\n• 🎭 **RP состав:** ${rpOpen ? '🟢 ОТКРЫТ' : '🔴 ЗАКРЫТ'}`;
  } else if (panelKey === 'roleapp_panel') {
    const closedRanks = Array.isArray(config?.roles?.closed_ranks) ? config.roles.closed_ranks : [];
    const ranksStatus = RANK_APPS_CONFIG.map((r) => `${closedRanks.includes(r.key) ? '🔴' : '🟢'} ${r.label}`).join('\n');
    desc += `\n\n**Доступные вакансии на ранг:**\n${ranksStatus}`;
  }

  const validColor = /^#[0-9A-F]{6}$/i.test(panel.color || '') ? panel.color : '#5865F2';
  const embed = new EmbedBuilder()
    .setTitle(panel.title)
    .setDescription(desc.slice(0, 4096))
    .setColor(validColor);

  if (panel.image_url && panel.image_url.startsWith('http')) embed.setImage(panel.image_url);
  if (panel.extra_data?.thumbnail && panel.extra_data.thumbnail.startsWith('http')) {
    embed.setThumbnail(panel.extra_data.thumbnail);
  }
  if (Array.isArray(panel.extra_data?.fields) && panel.extra_data.fields.length) {
    embed.addFields(panel.extra_data.fields.slice(0, 25));
  }

  applyBotFooter(embed);
  return embed;
}

async function buildPanelComponents(guildId, panelKey) {
  const config = await getGuildConfig(guildId);
  switch (panelKey) {
    case 'family_apply_panel': {
      const captOpen = config?.roles?.status_capt_open !== 'closed';
      const rpOpen = config?.roles?.status_rp_open !== 'closed';
      return [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId('apply_open:capt')
            .setLabel(captOpen ? 'Подать заявку (Capt)' : 'Набор (Capt) закрыт')
            .setEmoji('⚔️')
            .setStyle(captOpen ? ButtonStyle.Danger : ButtonStyle.Secondary)
            .setDisabled(!captOpen),
          new ButtonBuilder()
            .setCustomId('apply_open:rp')
            .setLabel(rpOpen ? 'Подать заявку (RP)' : 'Набор (RP) закрыт')
            .setEmoji('🎭')
            .setStyle(rpOpen ? ButtonStyle.Primary : ButtonStyle.Secondary)
            .setDisabled(!rpOpen)
        )
      ];
    }
    case 'interaction_panel':
      return [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('shop_open_menu').setLabel('Магазин').setEmoji('🛒').setStyle(ButtonStyle.Success),
          new ButtonBuilder().setCustomId('buyout_report_start').setLabel('Скупка').setEmoji('📦').setStyle(ButtonStyle.Primary),
          new ButtonBuilder().setCustomId('afk_modal:afk').setLabel('АФК').setEmoji('💤').setStyle(ButtonStyle.Secondary),
          new ButtonBuilder().setCustomId('afk_modal:vac').setLabel('Отпуск').setEmoji('🏖').setStyle(ButtonStyle.Secondary),
          new ButtonBuilder().setCustomId('afk_return').setLabel('Вернуться').setEmoji('✅').setStyle(ButtonStyle.Success)
        ),
        new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('warn_action:work').setLabel('Отработать').setEmoji('🛠').setStyle(ButtonStyle.Primary),
          new ButtonBuilder().setCustomId('tk_open:warn:0').setLabel('Обжаловать').setEmoji('⚖️').setStyle(ButtonStyle.Danger),
          new ButtonBuilder().setCustomId('int_warn_info').setLabel('Инфо').setEmoji('⚠️').setStyle(ButtonStyle.Secondary),
          new ButtonBuilder().setCustomId('rankup_report_start').setLabel('Отчёт на повышение').setEmoji('📈').setStyle(ButtonStyle.Primary),
          new ButtonBuilder().setCustomId('roleapp_start').setLabel('Заявка на ранг').setEmoji('🎖').setStyle(ButtonStyle.Primary)
        ),
        new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('int_top').setLabel('Топ семьи').setEmoji('🏆').setStyle(ButtonStyle.Success),
          new ButtonBuilder().setCustomId('int_req').setLabel('Требования').setEmoji('📋').setStyle(ButtonStyle.Secondary)
        )
      ];
    case 'roleapp_panel': {
      const closedRanks = Array.isArray(config?.roles?.closed_ranks) ? config.roles.closed_ranks : [];
      const anyOpen = closedRanks.length < RANK_APPS_CONFIG.length;
      return [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId('roleapp_start')
            .setLabel(anyOpen ? 'Подать заявку на ранг / отдел' : 'Все заявки закрыты')
            .setEmoji('🎖')
            .setStyle(anyOpen ? ButtonStyle.Primary : ButtonStyle.Secondary)
            .setDisabled(!anyOpen)
        )
      ];
    }
    case 'cheat_hunter_panel':
      return [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('ch_request_start').setLabel('Запросить проверку').setEmoji('🛡️').setStyle(ButtonStyle.Danger)
        )
      ];
    case 'curator_panel':
      return [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('cur_report_start').setLabel('Отправить отчёт').setEmoji('📑').setStyle(ButtonStyle.Primary)
        )
      ];
    case 'portfolio_panel':
      return [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('port_create:test').setLabel('Портфель Test').setEmoji('🔰').setStyle(ButtonStyle.Secondary),
          new ButtonBuilder().setCustomId('port_create:beg').setLabel('Портфель Begov').setEmoji('📁').setStyle(ButtonStyle.Primary),
          new ButtonBuilder().setCustomId('port_create:main').setLabel('Портфель Main').setEmoji('🏆').setStyle(ButtonStyle.Success)
        )
      ];
    case 'points_panel':
      return [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('points_report_start').setLabel('Отправить отчёт на баллы').setEmoji('⭐').setStyle(ButtonStyle.Success)
        )
      ];
    case 'rankup_panel':
      return [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('rankup_report_start').setLabel('Подать отчёт на повышение').setEmoji('📈').setStyle(ButtonStyle.Primary)
        )
      ];
    case 'warn_work_panel':
      return [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('warn_action:work').setLabel('Отработать выговор').setEmoji('🛠').setStyle(ButtonStyle.Primary),
          new ButtonBuilder().setCustomId('tk_open:warn:0').setLabel('Обжаловать выговор (Тикет)').setEmoji('⚖️').setStyle(ButtonStyle.Secondary)
        )
      ];
    case 'warn_staff_panel':
      return [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('wn_adm_pick:give').setLabel('Выдать выговор').setEmoji('⚠️').setStyle(ButtonStyle.Danger),
          new ButtonBuilder().setCustomId('wn_adm_pick:remove').setLabel('Снять выговор').setEmoji('🛡️').setStyle(ButtonStyle.Success),
          new ButtonBuilder().setCustomId('wn_active_list').setLabel('Список активных варнов').setEmoji('📋').setStyle(ButtonStyle.Secondary)
        )
      ];
    case 'shop_panel':
      return [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('shop_open_menu').setLabel('Открыть витрину магазина').setEmoji('🛒').setStyle(ButtonStyle.Success)
        )
      ];
    case 'buyout_panel':
      return [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('buyout_report_start').setLabel('Отправить отчёт на скупку').setEmoji('📦').setStyle(ButtonStyle.Primary)
        )
      ];
    case 'afk_panel':
      return [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('afk_modal:afk').setLabel('Отойти в АФК').setEmoji('💤').setStyle(ButtonStyle.Secondary),
          new ButtonBuilder().setCustomId('afk_modal:vac').setLabel('Взять отпуск').setEmoji('🏖').setStyle(ButtonStyle.Primary),
          new ButtonBuilder().setCustomId('afk_return').setLabel('Вернуться в строй').setEmoji('✅').setStyle(ButtonStyle.Success)
        )
      ];
    case 'suggest_panel':
      return [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('suggest_modal:idea').setLabel('Предложение по улучшению').setEmoji('💡').setStyle(ButtonStyle.Primary),
          new ButtonBuilder().setCustomId('suggest_modal:question').setLabel('Вопрос к лидеру').setEmoji('❓').setStyle(ButtonStyle.Secondary)
        )
      ];
    case 'event_create_panel':
      return [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('event_create_start').setLabel('Создать сбор (МП / Капт)').setEmoji('📣').setStyle(ButtonStyle.Danger)
        )
      ];
    default:
      return [];
  }
}
