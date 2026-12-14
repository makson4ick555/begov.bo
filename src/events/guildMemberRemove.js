import { sendLog } from '../utils/logger.js';

export default {
  name: 'guildMemberRemove',
  async execute(member) {
    const { guild, user } = member;
    const roles = member.roles.cache
      .filter((r) => r.id !== guild.id)
      .map((r) => `${r}`)
      .join(', ') || 'Нет ролей';

    await sendLog(guild, 'join_leave', {
      title: '📤 Участник покинул сервер',
      color: '#ED4245',
      user,
      thumbnail: user.displayAvatarURL(),
      fields: [
        { name: 'Пользователь', value: `${user.tag} (\`${user.id}\`)`, inline: true },
        { name: 'Были роли', value: roles.slice(0, 1024), inline: false }
      ]
    });
  }
};
