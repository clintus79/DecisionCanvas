-- Fixes "infinite recursion detected in policy for relation sessions".
--
-- Root cause: sessions' "viewer read granted" policy queries
-- session_viewer_grants, and session_viewer_grants' "owner full access"
-- policy queried back into sessions via an inline exists() subquery — a
-- two-table RLS evaluation cycle. See 0001_init.sql (now updated in source
-- for future fresh installs) for the full explanation.

create function public.is_session_owner(p_session_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.sessions s where s.id = p_session_id and s.owner_id = auth.uid()
  );
$$;

grant execute on function public.is_session_owner(uuid) to authenticated;

drop policy "session_viewer_grants: owner full access" on public.session_viewer_grants;

create policy "session_viewer_grants: owner full access" on public.session_viewer_grants
  for all using (public.is_session_owner(session_id))
  with check (public.is_session_owner(session_id));
