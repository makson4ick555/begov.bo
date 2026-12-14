import { EmbedBuilder, MessageFlags } from 'discord.js';
import { getGuildConfig, getPanelConfig, applyBotFooter } from '../utils/configManager.js';
import { logBotError } from '../utils/logger.js';
import { handleAdminInteraction } from '../modules/adminHandler.js';
import { handleRolesManager } from '../modules/rolesManager.js';
import { handleRecruitInteraction } from '../modules/recruitHandler.js';
import { handleRankAppInteraction } from '../modules/rankAppHandler.js';
import { handlePortfolioInteraction } from '../modules/portfolioHandler.js';
import { handlePointsShopInteraction } from '../modules/pointsShopHandler.js';
import { handleRankUpInteraction } from '../modules/rankUpHandler.js';
import { handleWarnsInteraction } from '../modules/warnsHandler.js';
import { handleBuyoutInteraction } from '../modules/buyoutHandler.js';
import { handleAfkSuggestInteraction } from '../modules/afkSuggestHandler.js';
import { handleEventsMapsInteraction } from '../modules/eventsMapsHandler.js';
import { handleAdminExtraInteraction } from '../modules/adminExtraHandler.js';
import { handleCuratorInteraction } from '../modules/curatorHandler.js';
import { handleTicketsCheatInteraction } from '../modules/ticketsCheatHandler.js';
import { handleScladNewsInteraction } from '../modules/scladNewsHandler.js';
import { handleEmbedBuilderInteraction } from '../modules/embedBuilderHandler.js';
import { handleMessageEditorInteraction } from '../modules/messageEditorHandler.js';
import { handleCuratorToolsInteraction } from '../modules/curatorToolsHandler.js';
import { handleInteractionPanel } from '../modules/interactionPanelHandler.js';

export default {
  name: 'interactionCreate',
  async execute(interaction, client) {
    // 1. Слэш-команды (/admin, /profile, /embed)
    if (interaction.isChatInputCommand()) {
      const command = client.commands.get(interaction.commandName);
      if (!command) return;
      try {
        await command.execute(interaction);
      } catch (err) {
        await logBotError(interaction.guild, `Command /${interaction.commandName}`, err);
        if (!interaction.replied && !interaction.deferred) {
          await interaction.reply({ content: '❌ Произошла ошибка при выполнении команды.', flags: MessageFlags.Ephemeral }).catch(() => null);
        }
      }
      return;
    }

    const id = interaction.customId;
    if (!id) return;

    try {
      // 1.5 Универсальный редактор сообщений (/edit)
      if (id.startsWith('med_')) {
        return await handleMessageEditorInteraction(interaction);
      }

      // 2. Конструктор /embed
      if (id.startsWith('emb_')) {
        return await handleEmbedBuilderInteraction(interaction);
      }

      // 3. Отчёты кураторов отделов
      if (id.startsWith('cur_')) {
        return await handleCuratorInteraction(interaction);
      }

      // 3.5 Инструменты кураторов (задачи, собрания, стажировки)
      if (id.startsWith('ct_')) {
        return await handleCuratorToolsInteraction(interaction);
      }

      // 3.6 Панель взаимодействия (топ, требования, инфо по варнам)
      if (id.startsWith('int_')) {
        return await handleInteractionPanel(interaction);
      }

      // 4. Спорные тикеты и Cheat Hunter (проверка на читы)
      if (id.startsWith('tk_') || id.startsWith('ch_')) {
        return await handleTicketsCheatInteraction(interaction);
      }

      // 5. Склад (Sclad) и Новостной модуль (Air Famq)
      if (id.startsWith('sc_') || id.startsWith('news_')) {
        return await handleScladNewsInteraction(interaction);
      }

      // 6. Центр ролей, рангов и доступа на сборы (Capt/RP)
      if (id === 'adm_roles' || id.startsWith('rm_')) {
        return await handleRolesManager(interaction);
      }

      // 7. Магазин, баллы и розыгрыши
      if (id === 'adm_shop_tasks' || id === 'points_report_start' || id === 'shop_open_menu' || id.startsWith('ps_')) {
        return await handlePointsShopInteraction(interaction);
      }

      // 8. Выговоры (варны) и отработка
      if (id === 'adm_warn_panel' || id.startsWith('warn_action:') || id.startsWith('wn_')) {
        return await handleWarnsInteraction(interaction);
      }

      // 9. Сборы (Capt/МП) и Карты каптов
      if (id === 'adm_maps' || id === 'event_create_start' || id.startsWith('ev_') || id.startsWith('mp_')) {
        return await handleEventsMapsInteraction(interaction);
      }

      // 10. Дополнительные инструменты админ-панели
      const extraAdminIds = [
        'adm_player_manage', 'adm_activity', 'adm_portfolios', 'adm_blacklist',
        'adm_vod_req', 'adm_moderation', 'adm_audit', 'adm_vacations',
        'adm_afk_stats', 'adm_recruit_active', 'adm_staff_list', 'adm_create_entity'
      ];
      if (extraAdminIds.includes(id) || id.startsWith('ax_')) {
        return await handleAdminExtraInteraction(interaction);
      }

      // 11. Главная админ-панель
      if (id.startsWith('adm_')) {
        return await handleAdminInteraction(interaction);
      }

      // 12. Набор в семью (Capt / RP) и панель рекрутов
      if (id.startsWith('apply_') || id.startsWith('rec_')) {
        return await handleRecruitInteraction(interaction);
      }

      // 13. Заявки на ранг / отдел (2–12 ранги)
      if (id === 'roleapp_start' || id.startsWith('roleapp_') || id.startsWith('ra_')) {
        return await handleRankAppInteraction(interaction);
      }

      // 14. Личные портфели
      if (id.startsWith('port_')) {
        return await handlePortfolioInteraction(interaction);
      }

      // 15. Отчёты на повышение
      if (id === 'rankup_report_start' || id.startsWith('ru_')) {
        return await handleRankUpInteraction(interaction);
      }

      // 16. Скупка и выплаты
      if (id === 'buyout_report_start' || id.startsWith('bo_')) {
        return await handleBuyoutInteraction(interaction);
      }

      // 17. АФК, Отпуск, Предложения и Вопросы лидеру
      if (id.startsWith('afk_') || id.startsWith('suggest_') || id.startsWith('sug_')) {
        return await handleAfkSuggestInteraction(interaction);
      }

      // 18. Навигация в Welcome
      if (interaction.isStringSelectMenu() && id === 'welcome_navigation') {
        const choice = interaction.values[0];
        const config = await getGuildConfig(interaction.guild.id);
        const navTexts = await getPanelConfig(interaction.guild.id, 'welcome_nav_texts', {
          extra_data: {
            nav_apply: `Перейди в канал <#${config?.channels?.family_apply || '0'}>, выбери направление (**Capt** или **RP**) и заполни анкету.`,
            nav_rules: `Обязательно прочитай устав в канале <#${config?.channels?.family_rules || '0'}> перед подачей заявки.`,
            nav_directions: `**Capt** — основной стрелковый состав для каптов и бизваров.\n**RP** — участие в семейных МП, контрактах и жизни семьи.`,
            nav_voice: `Заходи в голосовой канал **Ожидание обзвона** или **Гостевой войс** в категории Приветствие.`
          }
        });

        const titles = {
          nav_apply: '📩 Как подать заявку в семью',
          nav_rules: '📕 Правила и устав семьи',
          nav_directions: '⚔️ Направления: Capt и RP',
          nav_voice: '🔊 Голосовые каналы для гостей'
        };

        const replyEmbed = new EmbedBuilder()
          .setTitle(titles[choice] || '🧭 Навигация')
          .setDescription(navTexts.extra_data?.[choice] || 'Информация скоро будет добавлена.')
          .setColor('#5865F2');
        applyBotFooter(replyEmbed, client);

        await interaction.reply({ embeds: [replyEmbed], flags: MessageFlags.Ephemeral });
      }
    } catch (err) {
      await logBotError(interaction.guild, `Interaction ${id}`, err);
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply({ content: '❌ Произошла ошибка при обработке кнопки.', flags: MessageFlags.Ephemeral }).catch(() => null);
      }
    }
  }
};
