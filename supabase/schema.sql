-- Run this in the Supabase SQL Editor before importing dishes.
create table if not exists public.dishes (
  id text primary key,
  name jsonb not null default '{}'::jsonb,
  description jsonb not null default '{}'::jsonb,
  origin jsonb not null default '{}'::jsonb,
  recipe jsonb not null default '{}'::jsonb,
  image text,
  updated_at timestamptz not null default now()
);

alter table public.dishes enable row level security;

create table if not exists public.dish_editors (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.dish_editors enable row level security;
revoke all on public.dish_editors from anon, authenticated;

create or replace function public.is_dish_editor()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.dish_editors where user_id = (select auth.uid())
  );
$$;
revoke all on function public.is_dish_editor() from public;
grant execute on function public.is_dish_editor() to authenticated;

drop policy if exists "Anyone can read dishes" on public.dishes;
create policy "Anyone can read dishes" on public.dishes
  for select to anon, authenticated using (true);

drop policy if exists "Signed-in editors can insert dishes" on public.dishes;
create policy "Signed-in editors can insert dishes" on public.dishes
  for insert to authenticated with check (public.is_dish_editor());

drop policy if exists "Signed-in editors can update dishes" on public.dishes;
create policy "Signed-in editors can update dishes" on public.dishes
  for update to authenticated using (public.is_dish_editor())
  with check (public.is_dish_editor());

drop policy if exists "Signed-in editors can delete dishes" on public.dishes;
create policy "Signed-in editors can delete dishes" on public.dishes
  for delete to authenticated using (public.is_dish_editor());

grant select on public.dishes to anon, authenticated;
grant insert, update, delete on public.dishes to authenticated;

-- Create auth accounts in the dashboard, then add their UUID to dish_editors.

insert into storage.buckets (id, name, public)
values ('dish-images', 'dish-images', true)
on conflict (id) do update set public = true;

drop policy if exists "Public can view dish images" on storage.objects;
create policy "Public can view dish images" on storage.objects
  for select to anon, authenticated using (bucket_id = 'dish-images');

drop policy if exists "Editors can upload dish images" on storage.objects;
create policy "Editors can upload dish images" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'dish-images' and public.is_dish_editor());

drop policy if exists "Editors can update dish images" on storage.objects;
create policy "Editors can update dish images" on storage.objects
  for update to authenticated
  using (bucket_id = 'dish-images' and public.is_dish_editor())
  with check (bucket_id = 'dish-images' and public.is_dish_editor());

drop policy if exists "Editors can delete dish images" on storage.objects;
create policy "Editors can delete dish images" on storage.objects
  for delete to authenticated
  using (bucket_id = 'dish-images' and public.is_dish_editor());
