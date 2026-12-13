import {
  EmbedBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder
} from 'discord.js';
import { getGuildConfig, getPanelConfig } from '../utils/configManager.js';
import { sendLog } from '../utils/logger.js';

export default {
  name: 'guildMemberAdd',
  async execute(member) {
    const { guild, user } = member;
    const config = await getGuildConfig(guild.id);

    const guestRoleId = config?.roles?.guest_role;
    if (guestRoleId) {
      await member.roles.add(guestRoleId).catch(() => null);
    }

    const welcomeChannelId = config?.channels?.welcome;
    if (welcomeChannelId) {
      const welcomeChannel = await guild.channels.fetch(welcomeChannelId).catch(() => null);
      if (welcomeChannel && welcomeChannel.isTextBased()) {
        const panel = await getPanelConfig(guild.id, 'welcome_panel', {
          title: '👋 Добро пожаловать в семью!',
          description:
            `Привет, {user}! Рады видеть тебя на нашем сервере.\n\n` +
            `Чтобы вступить в наши ряды, ознакомься с правилами и подай заявку в соответствующем канале. Используй меню навигации ниже, чтобы быстро сориентироваться!`,
          color: '#5865F2'
        });

        const formattedDesc = panel.description
          .replace(/{user}/g, `${member}`)
          .replace(/{server}/g, guild.name)
          .replace(/{count}/g, `${guild.memberCount}`);

        const embed = new EmbedBuilder()
          .setTitle(panel.title)
          .setDescription(formattedDesc)
          .setColor(panel.color)
          .setThumbnail(user.displayAvatarURL({ size: 256 }))
          .setFooter({ text: panel.footer_text })
          .setTimestamp();

        if (panel.image_url) {
          embed.setImage(panel.image_url);
        }

        const navMenu = new StringSelectMenuBuilder()
          .setCustomId('welcome_navigation')
          .setPlaceholder('🧭 Навигация по серверу (выбери раздел)')
          .addOptions(
            new StringSelectMenuOptionBuilder()
              .setLabel('Подать заявку в семью')
              .setDescription('Куда нажимать и как проходит обзвон')
              .setValue('nav_apply')
              .setEmoji('📩'),
            new StringSelectMenuOptionBuilder()
              .setLabel('Правила и устав')
              .setDescription('Основные требования к участникам')
              .setValue('nav_rules')
              .setEmoji('📕'),
            new StringSelectMenuOptionBuilder()
              .setLabel('Направления: Capt и RP')
              .setDescription('Чем отличаются отделы и куда лучше пойти')
              .setValue('nav_directions')
              .setEmoji('⚔️'),
            new StringSelectMenuOptionBuilder()
              .setLabel('Гостевой войс и обзвоны')
              .setDescription('Где ждать рекрутов после подачи заявки')
              .setValue('nav_voice')
              .setEmoji('🔊')
          );

        const row = new ActionRowBuilder().addComponents(navMenu);
        await welcomeChannel.send({ content: `${member}`, embeds: [embed], components: [row] });
      }
    }

    const createdTimestamp = Math.floor(user.createdTimestamp / 1000);
    await sendLog(guild, 'join_leave', {
      title: '📥 Участник зашёл на сервер',
      color: '#57F287',
      user,
      thumbnail: user.displayAvatarURL(),
      fields: [
        { name: 'Пользователь', value: `${member} (\`${user.tag}\`)`, inline: true },
        { name: 'Аккаунт создан', value: `<t:${createdTimestamp}:R>`, inline: true },
        { name: 'Всего на сервере', value: `${guild.memberCount} чел.`, inline: true }
      ]
    });
  }
};
