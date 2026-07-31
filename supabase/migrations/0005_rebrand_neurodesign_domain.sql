-- Rebrand: Incept -> NeuroDesign™. Restricts new signups to
-- @neurodesign.consulting instead of @incept.agency. Does NOT affect
-- existing accounts (the domain check only runs on signup, not sign-in).

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.is_anonymous then
    return new;
  end if;

  if new.email !~* '^[^@]+@neurodesign\.consulting$' then
    raise exception 'Signups are restricted to @neurodesign.consulting email addresses.';
  end if;

  insert into public.profiles (id, email, name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'name', new.email));

  return new;
end;
$$;
