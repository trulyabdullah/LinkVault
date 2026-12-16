-- One encrypted .linkvault snapshot per account. No plaintext bookmark fields.
begin;

create table public.vaults (
	owner_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
	encrypted_snapshot bytea not null check (octet_length(encrypted_snapshot) > 0),
	revision bigint not null default 1,
	updated_at timestamptz not null default now()
);

alter table public.vaults enable row level security;
revoke all on public.vaults from public, anon, authenticated;
grant select on public.vaults to authenticated;
grant insert (encrypted_snapshot), update (encrypted_snapshot) on public.vaults to authenticated;

create policy "Read own vault" on public.vaults
	for select to authenticated
	using ((select auth.uid()) = owner_id);

create policy "Create own vault" on public.vaults
	for insert to authenticated
	with check ((select auth.uid()) = owner_id);

create policy "Edit own vault" on public.vaults
	for update to authenticated
	using ((select auth.uid()) = owner_id)
	with check ((select auth.uid()) = owner_id);

-- Sync will use UPDATE ... WHERE revision = <last seen> RETURNING revision.
-- The browser has no permission to set the revision or the owner itself.
create function public.bump_vault_revision()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
	new.revision := old.revision + 1;
	new.updated_at := now();
	return new;
end;
$$;

revoke execute on function public.bump_vault_revision() from public, anon, authenticated;

create trigger vault_revision
	before update on public.vaults
	for each row execute function public.bump_vault_revision();

commit;
