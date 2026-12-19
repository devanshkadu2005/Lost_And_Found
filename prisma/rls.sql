-- Run once in the Supabase SQL editor after "npx prisma db push".
-- The app reads and writes through Prisma, which is not affected. This stops the
-- public anon key from reaching the tables; signed-in users may only read what
-- the live updates in the browser need.
alter table public.users enable row level security;
alter table public.categories enable row level security;
alter table public.items enable row level security;
alter table public.item_images enable row level security;
alter table public.matches enable row level security;
alter table public.claims enable row level security;
alter table public.claim_images enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.notifications enable row level security;
alter table public.user_badges enable row level security;
alter table public.audit_logs enable row level security;

-- The signed-in user's row id, readable inside the policies below
create or replace function public.current_profile_id() returns text
language sql stable security definer set search_path = '' as
$$ select id from public.users where auth_id = auth.uid()::text $$;

drop policy if exists "own notifications" on public.notifications;
create policy "own notifications" on public.notifications for select to authenticated
  using (user_id = public.current_profile_id());

drop policy if exists "own conversations" on public.conversations;
create policy "own conversations" on public.conversations for select to authenticated
  using (public.current_profile_id() in (participant_1_id, participant_2_id));

drop policy if exists "own messages" on public.messages;
create policy "own messages" on public.messages for select to authenticated
  using (conversation_id in (select id from public.conversations));

-- The browser listens for new rows and needs read access for that
grant select on public.conversations, public.messages, public.notifications to authenticated;
do $$ begin
  alter publication supabase_realtime add table public.messages, public.notifications;
exception when duplicate_object then null;
end $$;

-- Signed-in users may upload photos to the "item-images" and "claim-images" buckets
drop policy if exists "upload photos" on storage.objects;
create policy "upload photos" on storage.objects for insert to authenticated
  with check (bucket_id in ('item-images', 'claim-images'));
