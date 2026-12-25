-- Tabel antrean persetujuan akun staff baru (terpisah dari public.employees)
create table if not exists public.staff_signup_requests (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid not null unique references auth.users(id) on delete cascade,
  full_name text not null,
  email text not null,
  phone text,
  requested_note text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  employee_id uuid references public.employees(id) on delete set null,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_staff_signup_requests_status_created
  on public.staff_signup_requests (status, created_at desc);

-- Helper cek admin/owner aktif (hindari rekursi policy RLS)
create or replace function public.is_active_staff_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.employees e
    where e.auth_user_id = auth.uid()
      and e.is_active = true
      and lower(e.role) in ('admin', 'owner')
  );
$$;

-- RLS ketat untuk tabel staff_signup_requests
alter table public.staff_signup_requests enable row level security;

drop policy if exists "signup_requests_select_own_or_admin" on public.staff_signup_requests;
create policy "signup_requests_select_own_or_admin"
  on public.staff_signup_requests
  for select
  to authenticated
  using (auth_user_id = auth.uid() or public.is_active_staff_admin());

drop policy if exists "signup_requests_insert_own_pending" on public.staff_signup_requests;
create policy "signup_requests_insert_own_pending"
  on public.staff_signup_requests
  for insert
  to authenticated
  with check (
    auth_user_id = auth.uid()
    and status = 'pending'
    and employee_id is null
    and reviewed_by is null
    and reviewed_at is null
  );

drop policy if exists "signup_requests_update_admin" on public.staff_signup_requests;
create policy "signup_requests_update_admin"
  on public.staff_signup_requests
  for update
  to authenticated
  using (public.is_active_staff_admin())
  with check (public.is_active_staff_admin());

drop policy if exists "signup_requests_delete_admin" on public.staff_signup_requests;
create policy "signup_requests_delete_admin"
  on public.staff_signup_requests
  for delete
  to authenticated
  using (public.is_active_staff_admin());

-- Trigger otomatis saat user mendaftar dari form Daftar Akun Staff
create or replace function public.handle_new_staff_signup()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_source text;
  v_name text;
begin
  v_source := coalesce(new.raw_user_meta_data ->> 'signup_source', '');
  if v_source <> 'staff_app' then
    return new;
  end if;

  v_name := nullif(trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), '');
  if v_name is null then
    v_name := split_part(coalesce(new.email, 'staff'), '@', 1);
  end if;

  insert into public.staff_signup_requests (
    auth_user_id,
    full_name,
    email,
    phone,
    requested_note,
    status
  )
  values (
    new.id,
    v_name,
    coalesce(new.email, ''),
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'phone', '')), ''),
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'requested_note', '')), ''),
    'pending'
  )
  on conflict (auth_user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created_staff_request on auth.users;
create trigger on_auth_user_created_staff_request
  after insert on auth.users
  for each row execute function public.handle_new_staff_signup();