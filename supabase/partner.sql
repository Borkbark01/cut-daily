-- Run once in the Supabase SQL editor. Create both accounts in Authentication first.
create table public.partner_pairs (
  id uuid primary key default gen_random_uuid(),
  first_user uuid not null references auth.users(id) on delete cascade,
  second_user uuid not null references auth.users(id) on delete cascade,
  check (first_user <> second_user)
);

create table public.partner_summaries (
  pair_id uuid not null references public.partner_pairs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 1),
  habit_rate integer not null check (habit_rate between 0 and 100),
  steps_days integer not null check (steps_days between 0 and 7),
  water_days integer not null check (water_days between 0 and 7),
  workouts integer not null check (workouts between 0 and 7),
  workout_target integer not null check (workout_target between 1 and 7),
  checkin boolean not null,
  primary key (pair_id, user_id, week_start)
);

alter table public.partner_pairs enable row level security;
alter table public.partner_summaries enable row level security;
revoke all on public.partner_pairs, public.partner_summaries from anon, authenticated;
grant select on public.partner_pairs to authenticated;
grant select, insert, update, delete on public.partner_summaries to authenticated;

create policy pair_members on public.partner_pairs for select to authenticated
using ((select auth.uid()) in (first_user, second_user));

-- The referenced pair is itself filtered by pair_members.
create policy shared_read on public.partner_summaries for select to authenticated
using (exists (select 1 from public.partner_pairs pair where pair.id = pair_id));

create policy owner_insert on public.partner_summaries for insert to authenticated
with check (user_id = (select auth.uid()) and
  exists (select 1 from public.partner_pairs pair where pair.id = pair_id));

create policy owner_update on public.partner_summaries for update to authenticated
using (user_id = (select auth.uid()) and
  exists (select 1 from public.partner_pairs pair where pair.id = pair_id))
with check (user_id = (select auth.uid()) and
  exists (select 1 from public.partner_pairs pair where pair.id = pair_id));

create policy owner_delete on public.partner_summaries for delete to authenticated
using (user_id = (select auth.uid()) and
  exists (select 1 from public.partner_pairs pair where pair.id = pair_id));
