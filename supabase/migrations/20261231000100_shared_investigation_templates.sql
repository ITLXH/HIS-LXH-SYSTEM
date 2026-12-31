begin;
create table public."HIS_One_InvestigationTemplates" (
  singleton boolean primary key default true check(singleton),
  revision integer not null default 1 check(revision>0),
  templates jsonb not null check(jsonb_typeof(templates)='array' and jsonb_array_length(templates) between 1 and 20),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table public."HIS_One_InvestigationTemplates" enable row level security;
revoke all on public."HIS_One_InvestigationTemplates" from public, anon, authenticated;

create function public.his_read_investigation_templates(known_revision integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.his_one_is_active_user() is not true then
    raise insufficient_privilege;
  end if;
  return coalesce((select jsonb_build_object('revision',revision,'templates',
      case when revision is distinct from known_revision then templates end)
    from public."HIS_One_InvestigationTemplates" where singleton),
    jsonb_build_object('revision',0,'templates',null));
end;
$$;

create function public.his_save_investigation_templates(expected_revision integer, forms jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare saved_revision integer;
begin
  if auth.uid() is null or public.his_one_is_active_user() is not true or public.his_one_is_admin() is not true then
    raise insufficient_privilege;
  end if;
  if forms is null or jsonb_typeof(forms)<>'array' or octet_length(forms::text)>12582912 then
    raise exception 'Invalid investigation forms' using errcode='22023';
  end if;
  if exists(select 1 from jsonb_array_elements(forms) f
      where jsonb_typeof(f->'items') is distinct from 'array'
         or jsonb_typeof(f->'fields') is distinct from 'array'
         or jsonb_typeof(f->'pages') is distinct from 'array'
         or jsonb_array_length(f->'pages') not between 1 and 10
         or jsonb_array_length(f->'items')>1000 or jsonb_array_length(f->'fields')>100
         or coalesce(f->>'id','') !~ '^[a-zA-Z0-9_-]+$') then
    raise exception 'Invalid investigation template' using errcode='22023';
  end if;
  if expected_revision=0 then
    insert into public."HIS_One_InvestigationTemplates"(templates,updated_by)
      values(forms,auth.uid()) on conflict do nothing returning revision into saved_revision;
  else
    update public."HIS_One_InvestigationTemplates" set templates=forms,updated_by=auth.uid(),
      revision=revision+1,updated_at=now()
      where singleton and revision=expected_revision returning revision into saved_revision;
  end if;
  if saved_revision is null then raise exception 'Template revision conflict' using errcode='PT409'; end if;
  return saved_revision;
end;
$$;
revoke all on function public.his_read_investigation_templates(integer), public.his_save_investigation_templates(integer,jsonb) from public, anon, authenticated;
grant execute on function public.his_read_investigation_templates(integer), public.his_save_investigation_templates(integer,jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;
