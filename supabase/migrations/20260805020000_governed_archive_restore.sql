-- Stage B, Slice 2: governed archive/restore for clients, projects, and
-- pages (sessions). Same pattern as rename_client_governed()
-- (20260805000000): security invoker, so still fully subject to each
-- table's existing owner-scoped RLS policy - this is not a privilege
-- escalation, only an atomicity/audit wrapper around the exact mutation
-- src/app/(workspace)/tree-actions.ts already performed. organisation_id
-- for the audit record is derived server-side by joining up to the owning
-- client (only clients carries organisation_id so far - see
-- 20260805000000) - never trusted from the caller.
--
-- Cascade and non-cascade behaviour intentionally mirrors the pre-existing
-- direct-.update() implementation exactly:
--   - archive cascades downward (client -> its non-archived projects -> their
--     non-archived pages; project -> its non-archived pages; page -> its
--     immediate non-archived sub-pages only, matching the existing one-level
--     parent_session_id cascade - not a redesign of that behaviour).
--   - restore never cascades (restoring a client/project/page only clears
--     that one row's archived_at; anything archived underneath it stays
--     archived and needs its own explicit restore).
-- Repeated calls are deliberately idempotent-permissive, matching the
-- existing UI actions: calling archive/restore again on an already
-- archived/restored row still succeeds (RLS still passes, the row still
-- exists), re-stamps archived_at, and writes one more audit event: it is
-- not a no-op and not an error, exactly like the direct-.update() version
-- it replaces. Cascaded descendants that are already archived are simply
-- excluded from the `archived_at is null` cascade filter, so they aren't
-- re-touched or double-counted.

-- ---------------------------------------------------------------------------
-- clients
-- ---------------------------------------------------------------------------

create function public.archive_client_governed(p_client_id uuid, p_correlation_id uuid default null)
returns public.clients
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_org_id uuid;
  v_now timestamptz := now();
  v_project_ids uuid[];
  v_page_count int := 0;
  v_project_count int := 0;
  v_result public.clients;
begin
  select organisation_id into v_org_id
  from public.clients
  where id = p_client_id;

  if not found then
    raise exception 'client not found or not accessible';
  end if;

  select array_agg(id) into v_project_ids
  from public.projects
  where client_id = p_client_id and archived_at is null;

  if v_project_ids is not null then
    update public.sessions
    set archived_at = v_now
    where project_id = any (v_project_ids) and archived_at is null;
    get diagnostics v_page_count = row_count;

    update public.projects
    set archived_at = v_now
    where id = any (v_project_ids);
    get diagnostics v_project_count = row_count;
  end if;

  update public.clients
  set archived_at = v_now
  where id = p_client_id
  returning * into v_result;

  insert into public.audit_events (
    organisation_id, actor_id, action, entity_type, entity_id, correlation_id,
    before_data, after_data
  ) values (
    v_org_id, auth.uid(), 'client.archived', 'client', p_client_id, coalesce(p_correlation_id, gen_random_uuid()),
    jsonb_build_object('archived_at', null),
    jsonb_build_object(
      'archived_at', v_now,
      'cascaded_project_count', v_project_count,
      'cascaded_page_count', v_page_count
    )
  );

  return v_result;
end;
$$;

create function public.restore_client_governed(p_client_id uuid, p_correlation_id uuid default null)
returns public.clients
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_org_id uuid;
  v_old_archived_at timestamptz;
  v_result public.clients;
begin
  select organisation_id, archived_at into v_org_id, v_old_archived_at
  from public.clients
  where id = p_client_id;

  if not found then
    raise exception 'client not found or not accessible';
  end if;

  update public.clients
  set archived_at = null
  where id = p_client_id
  returning * into v_result;

  insert into public.audit_events (
    organisation_id, actor_id, action, entity_type, entity_id, correlation_id,
    before_data, after_data
  ) values (
    v_org_id, auth.uid(), 'client.restored', 'client', p_client_id, coalesce(p_correlation_id, gen_random_uuid()),
    jsonb_build_object('archived_at', v_old_archived_at),
    jsonb_build_object('archived_at', null)
  );

  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- projects
-- ---------------------------------------------------------------------------

create function public.archive_project_governed(p_project_id uuid, p_correlation_id uuid default null)
returns public.projects
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_org_id uuid;
  v_now timestamptz := now();
  v_page_count int := 0;
  v_result public.projects;
begin
  select c.organisation_id into v_org_id
  from public.projects p
  join public.clients c on c.id = p.client_id
  where p.id = p_project_id;

  if not found then
    raise exception 'project not found or not accessible';
  end if;

  update public.sessions
  set archived_at = v_now
  where project_id = p_project_id and archived_at is null;
  get diagnostics v_page_count = row_count;

  update public.projects
  set archived_at = v_now
  where id = p_project_id
  returning * into v_result;

  insert into public.audit_events (
    organisation_id, actor_id, action, entity_type, entity_id, correlation_id,
    before_data, after_data
  ) values (
    v_org_id, auth.uid(), 'project.archived', 'project', p_project_id, coalesce(p_correlation_id, gen_random_uuid()),
    jsonb_build_object('archived_at', null),
    jsonb_build_object('archived_at', v_now, 'cascaded_page_count', v_page_count)
  );

  return v_result;
end;
$$;

create function public.restore_project_governed(p_project_id uuid, p_correlation_id uuid default null)
returns public.projects
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_org_id uuid;
  v_old_archived_at timestamptz;
  v_result public.projects;
begin
  select c.organisation_id, p.archived_at into v_org_id, v_old_archived_at
  from public.projects p
  join public.clients c on c.id = p.client_id
  where p.id = p_project_id;

  if not found then
    raise exception 'project not found or not accessible';
  end if;

  update public.projects
  set archived_at = null
  where id = p_project_id
  returning * into v_result;

  insert into public.audit_events (
    organisation_id, actor_id, action, entity_type, entity_id, correlation_id,
    before_data, after_data
  ) values (
    v_org_id, auth.uid(), 'project.restored', 'project', p_project_id, coalesce(p_correlation_id, gen_random_uuid()),
    jsonb_build_object('archived_at', v_old_archived_at),
    jsonb_build_object('archived_at', null)
  );

  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- pages (sessions) - entity_type is 'page' (product-facing term), matching
-- how rename_client_governed used 'client' rather than the table name.
-- ---------------------------------------------------------------------------

create function public.archive_page_governed(p_page_id uuid, p_correlation_id uuid default null)
returns public.sessions
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_org_id uuid;
  v_now timestamptz := now();
  v_sub_page_count int := 0;
  v_result public.sessions;
begin
  select c.organisation_id into v_org_id
  from public.sessions s
  join public.projects p on p.id = s.project_id
  join public.clients c on c.id = p.client_id
  where s.id = p_page_id;

  if not found then
    raise exception 'page not found or not accessible';
  end if;

  -- Matches the existing one-level parent_session_id cascade exactly (not
  -- a recursive descendant walk) - see tree-actions.ts's archivePage().
  update public.sessions
  set archived_at = v_now
  where parent_session_id = p_page_id and archived_at is null;
  get diagnostics v_sub_page_count = row_count;

  update public.sessions
  set archived_at = v_now
  where id = p_page_id
  returning * into v_result;

  insert into public.audit_events (
    organisation_id, actor_id, action, entity_type, entity_id, correlation_id,
    before_data, after_data
  ) values (
    v_org_id, auth.uid(), 'page.archived', 'page', p_page_id, coalesce(p_correlation_id, gen_random_uuid()),
    jsonb_build_object('archived_at', null),
    jsonb_build_object('archived_at', v_now, 'cascaded_sub_page_count', v_sub_page_count)
  );

  return v_result;
end;
$$;

create function public.restore_page_governed(p_page_id uuid, p_correlation_id uuid default null)
returns public.sessions
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_org_id uuid;
  v_old_archived_at timestamptz;
  v_result public.sessions;
begin
  select c.organisation_id, s.archived_at into v_org_id, v_old_archived_at
  from public.sessions s
  join public.projects p on p.id = s.project_id
  join public.clients c on c.id = p.client_id
  where s.id = p_page_id;

  if not found then
    raise exception 'page not found or not accessible';
  end if;

  update public.sessions
  set archived_at = null
  where id = p_page_id
  returning * into v_result;

  insert into public.audit_events (
    organisation_id, actor_id, action, entity_type, entity_id, correlation_id,
    before_data, after_data
  ) values (
    v_org_id, auth.uid(), 'page.restored', 'page', p_page_id, coalesce(p_correlation_id, gen_random_uuid()),
    jsonb_build_object('archived_at', v_old_archived_at),
    jsonb_build_object('archived_at', null)
  );

  return v_result;
end;
$$;

grant execute on function public.archive_client_governed(uuid, uuid) to authenticated;
grant execute on function public.restore_client_governed(uuid, uuid) to authenticated;
grant execute on function public.archive_project_governed(uuid, uuid) to authenticated;
grant execute on function public.restore_project_governed(uuid, uuid) to authenticated;
grant execute on function public.archive_page_governed(uuid, uuid) to authenticated;
grant execute on function public.restore_page_governed(uuid, uuid) to authenticated;
