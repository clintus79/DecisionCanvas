-- Stage B, Slice 1: command and governance foundation.
--
-- Introduces organisations/memberships/roles and an append-only audit-event
-- log, per MASTER_CLAUDE_CODE_PRODUCT_SPEC.md section 4.1/4.2. Purely
-- additive: no existing table's RLS policy, column, or behaviour is
-- changed. `clients.organisation_id` is new metadata only - client access
-- remains governed entirely by the existing owner-scoped "clients: owner
-- full access" policy, untouched here. This slice does not yet make any
-- UI-visible behaviour depend on organisation membership or role.
--
-- Deterministic, idempotent-safe backfill: creates exactly one
-- organisation ("NeuroDesign"), one active 'admin' membership per existing
-- profile, and stamps every existing client with that organisation's id.
-- Every existing profile is backfilled as 'admin' rather than a lower role
-- because, today, every profile already has unrestricted owner-scoped
-- access to everything it owns - 'admin' is the closest existing analogue,
-- and nothing in this slice yet uses the role to narrow access, so this is
-- the choice least likely to ever regress someone's current access once a
-- later slice does start enforcing role-based checks.

-- ---------------------------------------------------------------------------
-- organisations
-- ---------------------------------------------------------------------------
create table public.organisations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger organisations_set_updated_at before update on public.organisations
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- organisation_memberships
-- ---------------------------------------------------------------------------
create type public.organisation_role as enum (
  'admin', 'method_owner', 'consultant', 'contributor', 'approver', 'viewer'
);

create type public.organisation_membership_status as enum (
  'active', 'invited', 'suspended'
);

create table public.organisation_memberships (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.organisation_role not null,
  status public.organisation_membership_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organisation_id, user_id)
);

create index organisation_memberships_user_id_idx on public.organisation_memberships (user_id);

create trigger organisation_memberships_set_updated_at before update on public.organisation_memberships
  for each row execute function public.set_updated_at();

-- SECURITY DEFINER, not a self-referencing RLS subquery on
-- organisation_memberships itself: a policy on this table that queries this
-- same table to decide visibility is exactly the recursive-RLS shape this
-- project has already been bitten by once (see
-- supabase/migrations-legacy/0001_init.sql's is_session_owner() comment,
-- and 20260804010000's profiles-exists check for the same reasoning
-- applied to a different table). This function runs with the privileges of
-- its owner (bypassing RLS internally), so policies that call it never
-- recurse back into organisation_memberships' own RLS evaluation.
create function public.is_organisation_member(p_organisation_id uuid, p_user_id uuid default auth.uid())
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.organisation_memberships m
    where m.organisation_id = p_organisation_id
      and m.user_id = p_user_id
      and m.status = 'active'
  );
$$;

alter table public.organisations enable row level security;

create policy "organisations: members can select" on public.organisations
  for select to authenticated
  using (public.is_organisation_member(id));

alter table public.organisation_memberships enable row level security;

create policy "organisation_memberships: select within own organisation" on public.organisation_memberships
  for select to authenticated
  using (public.is_organisation_member(organisation_id));

-- Deliberately no insert/update/delete policy on organisation_memberships
-- yet - membership management (invite/change-role/suspend) is not part of
-- this slice's scope. With RLS enabled and zero policies for those
-- commands, every such attempt is denied by default regardless of table
-- grants, which is exactly the safe default until a governed
-- membership-management command is added in a later slice.

-- ---------------------------------------------------------------------------
-- audit_events - append-only. No update/delete policy is defined for any
-- role, and update/delete are explicitly revoked from authenticated below
-- as a second, explicit guarantee (not just an artifact of missing
-- policies) that normal application roles can never alter or remove an
-- audit record once written.
-- ---------------------------------------------------------------------------
create table public.audit_events (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete restrict,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid not null,
  correlation_id uuid not null default gen_random_uuid(),
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz not null default now()
);

create index audit_events_organisation_id_created_at_idx on public.audit_events (organisation_id, created_at desc);
create index audit_events_entity_idx on public.audit_events (entity_type, entity_id);

alter table public.audit_events enable row level security;

create policy "audit_events: select within own organisation" on public.audit_events
  for select to authenticated
  using (public.is_organisation_member(organisation_id));

create policy "audit_events: insert within own organisation, as self" on public.audit_events
  for insert to authenticated
  with check (public.is_organisation_member(organisation_id) and actor_id = auth.uid());

-- TRUNCATE is not filtered by RLS at all in Postgres (it's a whole-table
-- operation, not a row-level one), so revoking it here is necessary, not
-- redundant with the row-level policies above - without this, a role that
-- otherwise cannot UPDATE/DELETE a single audit row could still empty the
-- entire table in one statement. This project's default-privileges grant
-- already hands every table (including this one) TRUNCATE by default; that
-- pre-existing, schema-wide pattern is out of scope to change here (it
-- predates this migration and applies uniformly to every table, not
-- something introduced by this slice), but audit_events specifically needs
-- this guarantee to hold, since its entire purpose is to be tamper-proof.
revoke update, delete, truncate on public.audit_events from authenticated;

-- ---------------------------------------------------------------------------
-- clients.organisation_id - additive metadata only. clients' own RLS policy
-- ("clients: owner full access", defined in the baseline migration) is
-- completely untouched; this column does not yet gate any access.
-- ---------------------------------------------------------------------------
alter table public.clients add column organisation_id uuid references public.organisations (id) on delete restrict;

-- Every existing client-creation code path (createClientOnly, and any
-- future one) inserts a client without knowing anything about
-- organisations yet - this slice deliberately does not touch that code
-- (see the migration header). Rather than require every call site to learn
-- about organisation_id, a BEFORE INSERT trigger fills it in from the
-- inserting owner's own organisation membership whenever it's left null,
-- so existing writes keep working completely unchanged. security definer
-- so the lookup doesn't depend on the caller already being able to prove
-- their own membership row is visible to them by other means.
create function public.clients_default_organisation_id()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.organisation_id is null then
    select m.organisation_id into new.organisation_id
    from public.organisation_memberships m
    where m.user_id = new.owner_id and m.status = 'active'
    order by m.created_at asc
    limit 1;
  end if;

  if new.organisation_id is null then
    raise exception 'owner % has no active organisation membership; cannot create a client without one', new.owner_id;
  end if;

  return new;
end;
$$;

create trigger clients_set_organisation_id before insert on public.clients
  for each row execute function public.clients_default_organisation_id();

-- ---------------------------------------------------------------------------
-- Deterministic backfill. Single-organisation, single-pass, safe to run on
-- any database state that has zero or more existing profiles/clients (the
-- fresh, empty local/CI case included) - the unique slug and the
-- organisation_memberships unique(organisation_id, user_id) constraint make
-- re-running this block harmless once it has already run (see the
-- do-nothing-on-conflict / not-exists guards below), matching the migration
-- runbook's determinism/idempotency expectations for backfills.
-- ---------------------------------------------------------------------------
do $$
declare
  v_org_id uuid;
begin
  insert into public.organisations (name, slug)
  values ('NeuroDesign', 'neurodesign')
  on conflict (slug) do nothing;

  select id into v_org_id from public.organisations where slug = 'neurodesign';

  insert into public.organisation_memberships (organisation_id, user_id, role, status)
  select v_org_id, p.id, 'admin', 'active'
  from public.profiles p
  where not exists (
    select 1 from public.organisation_memberships m
    where m.organisation_id = v_org_id and m.user_id = p.id
  );

  update public.clients
  set organisation_id = v_org_id
  where organisation_id is null;
end;
$$;

-- Without this, the backfill above only covers profiles that already
-- existed at migration time - any staff member who signs up afterward
-- would get a profiles row (via the existing trigger below) but no
-- organisation_membership, and their first client-creation attempt would
-- then fail the clients_set_organisation_id trigger above with "no active
-- organisation membership". Redefining handle_new_user() (originally
-- created in the baseline migration; this is a normal additive
-- `create or replace` in a new migration, not an edit to an
-- already-applied one) closes that gap by enrolling every new staff
-- signup into the single existing organisation automatically - correct for
-- this single-tenant stage, and exactly the same 'admin' choice used for
-- the backfill above, for the same reason (nothing yet narrows access by
-- role, so this is the option least likely to regress anyone's access).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid;
begin
  if new.is_anonymous then
    return new;
  end if;

  if new.email !~* '^[^@]+@neurodesign\.consulting$' then
    raise exception 'Signups are restricted to @neurodesign.consulting email addresses.';
  end if;

  insert into public.profiles (id, email, name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'name', new.email));

  select id into v_org_id from public.organisations where slug = 'neurodesign';
  if v_org_id is not null then
    insert into public.organisation_memberships (organisation_id, user_id, role, status)
    values (v_org_id, new.id, 'admin', 'active')
    on conflict (organisation_id, user_id) do nothing;
  end if;

  return new;
end;
$$;

-- Now that every existing (and every future, via the default below) client
-- is guaranteed to carry an organisation_id, enforce it going forward.
alter table public.clients alter column organisation_id set not null;

-- ---------------------------------------------------------------------------
-- Governed command: rename_client. security invoker (the default) is
-- deliberate, not an oversight - it means the UPDATE below runs under the
-- *calling* user's own privileges, so it is still subject to clients' own
-- "owner full access" RLS policy exactly as a direct UPDATE always was.
-- Routing renameClient() through this function changes *how* the mutation
-- happens (atomic UPDATE + audit_events INSERT in one transaction), not
-- *who* is allowed to do it - current access semantics are fully preserved.
-- ---------------------------------------------------------------------------
create function public.rename_client_governed(p_client_id uuid, p_name text)
returns public.clients
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_old_name text;
  v_org_id uuid;
  v_result public.clients;
begin
  select name, organisation_id into v_old_name, v_org_id
  from public.clients
  where id = p_client_id;

  if not found then
    raise exception 'client not found or not accessible';
  end if;

  update public.clients
  set name = p_name, updated_at = now()
  where id = p_client_id
  returning * into v_result;

  insert into public.audit_events (
    organisation_id, actor_id, action, entity_type, entity_id, before_data, after_data
  ) values (
    v_org_id, auth.uid(), 'client.renamed', 'client', p_client_id,
    jsonb_build_object('name', v_old_name), jsonb_build_object('name', p_name)
  );

  return v_result;
end;
$$;

grant execute on function public.is_organisation_member(uuid, uuid) to authenticated;
grant execute on function public.rename_client_governed(uuid, text) to authenticated;
