import {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  PermissionFlagsBits,
  MessageFlags
} from 'discord.js';
import { supabase } from '../config/supabase.js';
import { getGuildConfig, applyBotFooter } from '../utils/configManager.js';
import { sendLog } from '../utils/logger.js';
import { hasPermission } from './rolesManager.js';

const TIER_EMOJI = {
  'Test': '🔰',
  'Begov': '📁',
  'Main': '🏆',
  'Tier 1': '🥉',
  'Tier 2': '🥈',
  'Tier 3': '🥇',
  'Без тира': '📄'
};

const PORTFOLIO_LABELS = {
  port_test: 'Test',
  port_beg: 'Begov',
  port_main: 'Main',
  port_tier1: 'Tier 1',
  port_tier2: 'Tier 2',
  port_tier3: 'Tier 3',
  port_no_tier: 'Без тира'
};

export async function movePortfolioToTier(guild, userId, categorySlotKey, executorUser) {
  const config = await getGuildConfig(guild.id);
  const newCategoryId = config?.categories?.[categorySlotKey];
  if (!newCategoryId) {
    return { ok: false, reason: `Категория \`${categorySlotKey}\` не привязана в админ-панели.` };
  }

  const { data: uRow } = await supabase
    .from('users')
    .select('portfolio_channel_id')
    .eq('discord_id', userId)
    .single();

  if (!uRow?.portfolio_channel_id) {
    return { ok: false, reason: 'У этого участника ещё нет созданного личного портфеля.' };
  }

  const channel = await guild.channels.fetch(uRow.portfolio_channel_id).catch(() => null);
  if (!channel) {
    return { ok: false, reason: 'Канал портфеля не найден на сервере (возможно, был удалён).' };
  }

  const viewerRoles = Array.isArray(config?.roles?.perm_view_portfolios) ? config.roles.perm_view_portfolios : [];
  const overwrites = [
    { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
    {
      id: userId,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.EmbedLinks
      ]
    }
  ];

  for (const rId of viewerRoles) {
    overwrites.push({
      id: rId,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.ManageMessages
      ]
    });
  }

  await channel.setParent(newCategoryId, { lockPermissions: false }).catch(() => null);
  await channel.permissionOverwrites.set(overwrites).catch(() => null);

  const label = PORTFOLIO_LABELS[categorySlotKey] || categorySlotKey;
  await channel.setTopic(`Личный портфель (${userId}) | Текущий раздел: ${label}`).catch(() => null);

  await supabase
    .from('users')
    .update({ tier_level: label })
    .eq('discord_id', userId);

  await sendLog(guild, 'staff_actions', {
    title: '📁 Портфель перенесён в новый раздел / тир',
    color: '#5865F2',
    user: executorUser,
    fields: [
      { name: 'Владелец', value: `<@${userId}>`, inline: true },
      { name: 'Канал', value: `${channel}`, inline: true },
      { name: 'Новый раздел', value: `**${label}**`, inline: true }
    ]
  });

  return { ok: true, channel, label };
}

export async function handlePortfolioInteraction(interaction) {
  const { customId, guild, user, member } = interaction;

  // 1. Создание личного портфеля (Test / Begov / Main)
  if (interaction.isButton() && customId.startsWith('port_create:')) {
    const typeKey = customId.split(':')[1]; // 'test', 'beg', 'main'
    const config = await getGuildConfig(guild.id);

    const catSlotMap = {
      test: 'port_test',
      beg: 'port_beg',
      main: 'port_main'
    };

    const slotKey = catSlotMap[typeKey] || 'port_test';
    const parentCategoryId = config?.categories?.[slotKey];
    const labelName = PORTFOLIO_LABELS[slotKey] || typeKey;

    if (!parentCategoryId) {
      return interaction.reply({
        content: `❌ Категория для портфелей **${labelName}** ещё не привязана в админ-панели!`,
        flags: MessageFlags.Ephemeral
      });
    }

    // Лимит: один портфель на пользователя
    const { data: uRow } = await supabase.from('users').select('*').eq('discord_id', user.id).single();
    if (uRow?.portfolio_channel_id) {
      const existingCh = await guild.channels.fetch(uRow.portfolio_channel_id).catch(() => null);
      if (existingCh) {
        return interaction.reply({
          content: `⚠️ У вас уже есть открытый личный портфель: ${existingCh}. Второй создать нельзя.`,
          flags: MessageFlags.Ephemeral
        });
      }
    }

    const viewerRoles = Array.isArray(config?.roles?.perm_view_portfolios) ? config.roles.perm_view_portfolios : [];
    const overwrites = [
      { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
      {
        id: user.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.AttachFiles,
          PermissionFlagsBits.EmbedLinks
        ]
      }
    ];

    for (const rId of viewerRoles) {
      overwrites.push({
        id: rId,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.ManageMessages
        ]
      });
    }

    const rawName = uRow?.nickname || member.displayName || user.username;
    const staticId = uRow?.static || uRow?.static_id || '—';
    const cleanName = rawName.toLowerCase().replace(/[^a-z0-9а-яё_-]/gi, '-').replace(/-+/g, '-').slice(0, 20) || user.id;
    const tierEmoji = TIER_EMOJI[labelName] || '📁';

    try {
      const portChannel = await guild.channels.create({
        name: `${tierEmoji}портфель-${cleanName}`,
        type: ChannelType.GuildText,
        parent: parentCategoryId,
        permissionOverwrites: overwrites,
        topic: `Личный портфель (${user.id}) | ${rawName} — ${staticId} — ${labelName} | Текущий раздел: ${labelName}`
      });

      await supabase.from('users').upsert([{
        discord_id: user.id,
        guild_id: guild.id,
        portfolio_channel_id: portChannel.id,
        tier_level: labelName
      }], { onConflict: 'guild_id,discord_id' });

      const welcomeEmbed = new EmbedBuilder()
        .setTitle(`📁 Личный портфель: ${member.displayName}`)
        .setDescription(
          `Ваш личный портфель открыт в разделе **${labelName}**!\n\n` +
          `• Загружайте сюда откаты стрельбы, скриншоты статистики и отчёты.\n` +
          `• При получении тира канал будет автоматически перенесён в соответствующий раздел без потери истории.`
        )
        .setColor('#5865F2')
        .setThumbnail(user.displayAvatarURL())
        .setTimestamp();

      applyBotFooter(welcomeEmbed, guild.client);

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`port_delete:${user.id}`)
          .setLabel('Удалить портфель (Стафф)')
          .setEmoji('🗑️')
          .setStyle(ButtonStyle.Danger)
      );

      await portChannel.send({ content: `${user}`, embeds: [welcomeEmbed], components: [row] });

      await sendLog(guild, 'staff_actions', {
        title: '📁 Создан личный портфель',
        color: '#57F287',
        user,
        fields: [
          { name: 'Владелец', value: `${user}`, inline: true },
          { name: 'Раздел', value: labelName, inline: true },
          { name: 'Канал', value: `${portChannel}`, inline: true }
        ]
      });

      return interaction.reply({
        content: `✅ Ваш личный портфель создан: ${portChannel}`,
        flags: MessageFlags.Ephemeral
      });
    } catch (err) {
      console.error('[Portfolio Create Error]:', err);
      return interaction.reply({
        content: '❌ Не удалось создать канал портфеля. Проверь права бота.',
        flags: MessageFlags.Ephemeral
      });
    }
  }

  // 2. Удаление портфеля проверяющим составом
  if (interaction.isButton() && customId.startsWith('port_delete:')) {
    const ownerId = customId.split(':')[1];
    const canManage =
      member.permissions.has('Administrator') || (await hasPermission(member, 'perm_view_portfolios'));

    if (!canManage) {
      return interaction.reply({ content: '⛔ Удалять портфели может только старший состав.', flags: MessageFlags.Ephemeral });
    }

    await supabase.from('users').update({ portfolio_channel_id: null }).eq('discord_id', ownerId);
    await sendLog(guild, 'staff_actions', {
      title: '🗑️ Удалён личный портфель',
      color: '#ED4245',
      user,
      fields: [
        { name: 'Канал', value: `\`${interaction.channel.name}\``, inline: true },
        { name: 'Удалил', value: `${user}`, inline: true }
      ]
    });

    await interaction.reply({ content: '🗑️ Портфель отвязан и будет удалён через 5 секунд...' });
    setTimeout(() => interaction.channel.delete().catch(() => null), 5000);
  }
}

