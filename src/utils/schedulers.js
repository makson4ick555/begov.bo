import { EmbedBuilder, AttachmentBuilder } from 'discord.js';
import { supabase } from '../config/supabase.js';
import { getGuildConfig, applyBotFooter } from './configManager.js';
import { sendLog } from './logger.js';
import { publishDepartmentSummaries } from '../modules/curatorToolsHandler.js';

const reminderGuard = new Map();

export function startSchedulers(client) {
  // 1. Проверка истёкших отпусков и АФК каждый час
  setInterval(async () => {
    try {
      const nowIso = new Date().toISOString();
      const { data: expiredUsers } = await supabase
        .from('users')
        .select('*')
        .not('vacation_until', 'is', null)
        .lte('vacation_until', nowIso);

      if (!expiredUsers?.length) return;

      for (const u of expiredUsers) {
        const guild = client.guilds.cache.get(u.guild_id);
        if (!guild) continue;

        const config = await getGuildConfig(guild.id);
        const member = await guild.members.fetch(u.discord_id).catch(() => null);

        if (member && config?.roles?.vacation_role) {
          await member.roles.remove(config.roles.vacation_role).catch(() => null);
        }

        await supabase
          .from('users')
          .update({ vacation_until: null, is_afk: false })
          .eq('guild_id', guild.id)
          .eq('discord_id', u.discord_id);

        if (member) {
          await member
            .send(`✅ Срок вашего отпуска / АФК на сервере **${guild.name}** истёк. Роль отпуска автоматически снята, добро пожаловать обратно в строй!`)
            .catch(() => null);
        }

        await sendLog(guild, 'afk_vac', {
          title: '⏰ Автоматическое завершение отпуска / АФК',
          color: '#57F287',
          fields: [{ name: 'Участник', value: `<@${u.discord_id}>`, inline: true }]
        });
      }
    } catch (err) {
      console.error('[Scheduler Vacation Error]:', err);
    }
  }, 60 * 60 * 1000);

  // 2. Ежедневная проверка дедлайнов отчётов кураторов (раз в 24 часа)
  setInterval(async () => {
    try {
      for (const [, guild] of client.guilds.cache) {
        const config = await getGuildConfig(guild.id);
        const periodDays = Number(config?.curator_reports_period || 14);
        const warnThresholdMs = (periodDays - 1) * 24 * 60 * 60 * 1000;
        const cutoffIso = new Date(Date.now() - warnThresholdMs).toISOString();

        const curatorRoles = [
          config?.roles?.rank_9,
          config?.roles?.rank_8
        ].filter(Boolean);

        if (!curatorRoles.length) continue;

        await guild.members.fetch().catch(() => null);
        const curators = guild.members.cache.filter(
          (m) => !m.user.bot && m.roles.cache.some((r) => curatorRoles.includes(r.id))
        );

        for (const [, curMember] of curators) {
          const { data: recentReports } = await supabase
            .from('curator_reports')
            .select('id')
            .eq('guild_id', guild.id)
            .eq('discord_id', curMember.id)
            .gte('created_at', cutoffIso);

          if (!recentReports || recentReports.length === 0) {
            const remindKey = `${guild.id}:${curMember.id}`;
            const lastReminded = reminderGuard.get(remindKey) || 0;
            if (Date.now() - lastReminded < 20 * 60 * 60 * 1000) continue;
            reminderGuard.set(remindKey, Date.now());

            await curMember
              .send(
                `⏰ **Напоминание о дедлайне отчёта куратора (${guild.name})!**\n` +
                `Период сдачи отчёта составляет **${periodDays} дн.**, и до крайнего срока остался **1 день**.\n` +
                `Пожалуйста, отправьте отчёт своего отдела в канале **задачи-кураторов**.`
              )
              .catch(() => null);
          }
        }
      }
    } catch (err) {
      console.error('[Scheduler Curator Reminder Error]:', err);
    }
  }, 24 * 60 * 60 * 1000);

  // 3. Еженедельный дайджест руководству (10+) и авто-бэкап конфига (раз в 7 дней)
  setInterval(async () => {
    try {
      for (const [, guild] of client.guilds.cache) {
        const config = await getGuildConfig(guild.id);

        // Авто-бэкап конфига в лог админ-панели
        const adminLogId = config?.channels?.admin_panel;
        if (adminLogId) {
          const logCh = await guild.channels.fetch(adminLogId).catch(() => null);
          if (logCh && logCh.isTextBased()) {
            const [cfg, panels] = await Promise.all([
              supabase.from('guild_config').select('*').eq('guild_id', guild.id),
              supabase.from('panels_config').select('*').eq('guild_id', guild.id)
            ]);
            const backupBuf = Buffer.from(
              JSON.stringify({ exported_at: new Date().toISOString(), config: cfg.data, panels: panels.data }, null, 2)
            );
            const file = new AttachmentBuilder(backupBuf, {
              name: `auto_backup_${new Date().toISOString().slice(0, 10)}.json`
            });
            await logCh.send({ content: '💾 **Еженедельный автоматический бэкап конфигурации:**', files: [file] }).catch(() => null);
          }
        }

        // Еженедельный дайджест руководству (10+)
        const digestChId = config?.channels?.leader_questions || config?.channels?.admin_panel;
        if (digestChId) {
          const digestCh = await guild.channels.fetch(digestChId).catch(() => null);
          if (digestCh && digestCh.isTextBased()) {
            const weekAgoIso = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

            const [{ data: topUsers }, { data: warnUsers }, { data: apps }, { data: curReps }] = await Promise.all([
              supabase.from('users').select('discord_id, points, voice_seconds').eq('guild_id', guild.id).order('points', { ascending: false }).limit(5),
              supabase.from('users').select('discord_id, warns').eq('guild_id', guild.id).gt('warns', 0),
              supabase.from('tickets_and_reports').select('status').eq('guild_id', guild.id).eq('report_type', 'family_app').gte('created_at', weekAgoIso),
              supabase.from('curator_reports').select('discord_id, department, norms_met, status').eq('guild_id', guild.id).gte('created_at', weekAgoIso)
            ]);

            const topText = topUsers?.length
              ? topUsers.map((u, i) => `${i + 1}. <@${u.discord_id}> — **${u.points || 0} б.** | 🎙 ${Math.floor((u.voice_seconds || 0) / 3600)} ч.`).join('\n')
              : 'Нет данных';

            const warnsText = warnUsers?.length
              ? warnUsers.map((u) => `• <@${u.discord_id}> (**${u.warns}/3**)`).join('\n').slice(0, 1000)
              : 'Активных выговоров нет';

            const approvedApps = (apps || []).filter((a) => a.status === 'approved').length;
            const rejectedApps = (apps || []).filter((a) => a.status === 'rejected').length;

            const curText = curReps?.length
              ? curReps.map((r) => `• <@${r.discord_id}> [${r.department.toUpperCase()}]: ${r.norms_met ? '✅ Норма' : '⚠️ Не выполнена'} (${r.status})`).join('\n').slice(0, 1000)
              : 'За неделю отчёты кураторов не поступали';

            const digestEmbed = new EmbedBuilder()
              .setTitle('📊 Еженедельный дайджест руководства семьи (10+)')
              .setColor('#5865F2')
              .addFields(
                { name: '🏆 Топ-5 по баллам и войсу', value: topText, inline: false },
                { name: '📩 Заявки в семью за 7 дней', value: `Принято: **${approvedApps}** | Отклонено: **${rejectedApps}**`, inline: true },
                { name: '⚠️ Активные выговоры', value: warnsText, inline: false },
                { name: '📑 Отчёты кураторов за неделю', value: curText, inline: false }
              )
              .setTimestamp();

            applyBotFooter(digestEmbed, client);
            await digestCh.send({ embeds: [digestEmbed] }).catch(() => null);
          }
        }
      }
    } catch (err) {
      console.error('[Scheduler Weekly Digest Error]:', err);
    }
  }, 7 * 24 * 60 * 60 * 1000);

  // 4. Ежедневное напоминание об открытых задачах кураторов
  setInterval(async () => {
    try {
      const { data: openTasks } = await supabase
        .from('curator_tasks')
        .select('*')
        .eq('status', 'open');

      if (!openTasks?.length) return;

      const byAssignee = new Map();
      for (const t of openTasks) {
        if (!byAssignee.has(t.assignee_id)) byAssignee.set(t.assignee_id, []);
        byAssignee.get(t.assignee_id).push(t);
      }

      for (const [assigneeId, tasks] of byAssignee) {
        const guild = client.guilds.cache.get(tasks[0].guild_id);
        if (!guild) continue;

        const member = await guild.members.fetch(assigneeId).catch(() => null);
        if (!member) continue;

        const lines = tasks
          .slice(0, 10)
          .map((t) => `📌 **#${t.id}** — ${(t.task_text || '').slice(0, 150)}\n⏰ Дедлайн: ${t.deadline_text || '—'}${t.department ? ` • Отдел: ${t.department.toUpperCase()}` : ''}`)
          .join('\n\n');

        await member
          .send(`📋 **Напоминание: у вас открытые задачи от кураторов (${tasks.length})**\n\n${lines}`)
          .catch(() => null);
      }
    } catch (err) {
      console.error('[Scheduler Open Tasks Error]:', err);
    }
  }, 24 * 60 * 60 * 1000);

  // 5. Авто-сводки по отделам кураторов — раз в неделю
  setInterval(async () => {
    try {
      for (const [, guild] of client.guilds.cache) {
        await publishDepartmentSummaries(guild).catch(() => null);
      }
    } catch (err) {
      console.error('[Scheduler Dept Summaries Error]:', err);
    }
  }, 7 * 24 * 60 * 60 * 1000);
}
