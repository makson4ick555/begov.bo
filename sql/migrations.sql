-- ============================================================
-- Begov Bot — миграции Supabase (выполнить в SQL Editor один раз)
-- ============================================================

-- 1. Таблица продвинутых сборов MCL/CAPT (лимит мест + резерв)
create table if not exists events (
  id bigint generated always as identity primary key,
  guild_id text not null,
  type text not null default 'mcl',            -- 'mcl' | 'capt'
  title text not null,
  time_text text,
  place text,
  info text,
  slots int not null default 25,
  reserve_slots int not null default 1,
  number int not null default 1,
  status text not null default 'open',         -- 'open' | 'closed' | 'finished'
  list jsonb not null default '[]'::jsonb,     -- [{ id, name, role }]
  reserve_list jsonb not null default '[]'::jsonb,
  history jsonb not null default '[]'::jsonb,  -- [{ t, id, where }] для кнопки «Откат»
  host_id text,
  channel_id text,
  message_id text,
  gift_given boolean not null default false,
  gift_note text,
  result text,                                  -- 'win' | 'loss'
  created_at timestamptz not null default now()
);

create index if not exists events_guild_msg_idx on events (guild_id, message_id);

-- 2. Таблица задач кураторов (доска задач ct_*)
create table if not exists curator_tasks (
  id bigint generated always as identity primary key,
  guild_id text not null,
  assignee_id text not null,
  created_by text not null,
  department text,
  task_text text not null,
  deadline_text text,                           -- свободный текст, напр. «20.06 20:00»
  status text not null default 'open',          -- 'open' | 'done' | 'overdue'
  message_id text,
  channel_id text,
  done_by text,
  done_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists curator_tasks_guild_assignee_idx on curator_tasks (guild_id, assignee_id, status);

-- 3. (Опционально) статик Majestic для топика портфеля «ник — статик — тир».
--    Если колонки нет, бот подставит «—» вместо статики.
alter table users add column if not exists static text;
