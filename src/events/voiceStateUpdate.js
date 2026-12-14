import { supabase } from '../config/supabase.js';
import { getGuildConfig } from '../utils/configManager.js';

const voiceSessions = new Map();

export default {
  name: 'voiceStateUpdate',
  async execute(oldState, newState) {
    const member = newState.member || oldState.member;
    if (!member || member.user.bot) return;

    const userId = member.id;
    const guildId = member.guild.id;
    const key = `${guildId}:${userId}`;

    // Зашёл в войс (и не в AFK-канале сервера)
    if (!oldState.channelId && newState.channelId) {
      if (newState.channelId !== member.guild.afkChannelId) {
        voiceSessions.set(key, Date.now());
      }
      return;
    }

    // Вышел из войса или перешёл в AFK-канал
    if (oldState.channelId && (!newState.channelId || newState.channelId === member.guild.afkChannelId)) {
      const joinedAt = voiceSessions.get(key);
      if (!joinedAt) return;
      voiceSessions.delete(key);

      const secondsSpent = Math.floor((Date.now() - joinedAt) / 1000);
      if (secondsSpent < 5) return;

      const config = await getGuildConfig(guildId);
      const ptsPerHour = Number(config?.roles?.voice_points_per_hour || 0);

      let { data: uRow } = await supabase
        .from('users')
        .select('voice_seconds, points')
        .eq('guild_id', guildId)
        .eq('discord_id', userId)
        .maybeSingle();

      const oldSeconds = Number(uRow?.voice_seconds || 0);
      const newSeconds = oldSeconds + secondsSpent;

      // Считаем, сколько новых полных часов накопилось
      const oldHours = Math.floor(oldSeconds / 3600);
      const newHours = Math.floor(newSeconds / 3600);
      const earnedHours = Math.max(0, newHours - oldHours);
      const earnedPoints = ptsPerHour > 0 ? earnedHours * ptsPerHour : 0;

      if (!uRow) {
        await supabase.from('users').insert([{
          discord_id: userId,
          guild_id: guildId,
          voice_seconds: newSeconds,
          points: earnedPoints
        }]);
      } else {
        await supabase
          .from('users')
          .update({
            voice_seconds: newSeconds,
            points: Number(uRow.points || 0) + earnedPoints
          })
          .eq('guild_id', guildId)
          .eq('discord_id', userId);
      }
    }
  }
};
