-- Queue state is separate from clinical encounter status. Staff RPCs run with
-- the caller's permissions so the existing Visits row policies still apply.
begin;
create schema if not exists his_queue;
revoke all on schema his_queue from public, anon;
grant usage on schema his_queue to authenticated;

create table his_queue.tickets (
  visit_id text not null,
  patient_id text not null,
  service_day date not null,
  ticket_number integer check (ticket_number > 0),
  status text not null check (status in ('waiting','called','excluded')),
  room smallint check (room > 0),
  called_at timestamptz,
  updated_at timestamptz not null default now(),
  updated_by uuid not null,
  primary key (visit_id,patient_id,service_day),
  unique (service_day,ticket_number),
  check ((status = 'excluded') = (ticket_number is null)),
  check ((status = 'called') = (room is not null and called_at is not null))
);
create table his_queue.counters (
  service_day date primary key,
  last_number integer not null check (last_number > 0)
);
create table his_queue.room_changes (
  visit_id text not null,
  patient_id text not null,
  service_day date not null,
  previous_room smallint not null check (previous_room > 0),
  next_room smallint not null check (next_room > 0),
  changed_at timestamptz not null default now(),
  changed_by uuid not null,
  foreign key (visit_id,patient_id,service_day) references his_queue.tickets (visit_id,patient_id,service_day)
);

alter table his_queue.tickets enable row level security;
alter table his_queue.counters enable row level security;
alter table his_queue.room_changes enable row level security;

create policy queue_staff_tickets_read on his_queue.tickets for select to authenticated
using (
  public.his_one_is_active_user() and exists (
    select 1 from public."HIS_One_Visits" v where v."Visit_ID"=visit_id and v."Patient_ID"=patient_id
  )
);
create policy queue_staff_tickets_write on his_queue.tickets for all to authenticated
using (public.his_one_is_active_user() and public.his_one_can_table_write('HIS_One_Visits','update')
  and exists (select 1 from public."HIS_One_Visits" v where v."Visit_ID"=visit_id and v."Patient_ID"=patient_id))
with check (updated_by=auth.uid() and public.his_one_is_active_user()
  and public.his_one_can_table_write('HIS_One_Visits','update')
  and exists (select 1 from public."HIS_One_Visits" v where v."Visit_ID"=visit_id and v."Patient_ID"=patient_id));
create policy queue_staff_counters on his_queue.counters for all to authenticated
using (public.his_one_is_active_user() and public.his_one_can_table_write('HIS_One_Visits','update'))
with check (public.his_one_is_active_user() and public.his_one_can_table_write('HIS_One_Visits','update'));
create policy queue_staff_room_changes on his_queue.room_changes for insert to authenticated
with check (changed_by=auth.uid() and public.his_one_is_active_user()
  and public.his_one_can_table_write('HIS_One_Visits','update')
  and exists (select 1 from his_queue.tickets t
    where t.visit_id=room_changes.visit_id and t.patient_id=room_changes.patient_id
      and t.service_day=room_changes.service_day));

grant select, insert, update on his_queue.tickets, his_queue.counters to authenticated;
grant insert on his_queue.room_changes to authenticated;

create function public.his_opd_queue_can_manage() returns boolean
language sql stable security invoker set search_path = ''
as $$
  select auth.uid() is not null
    and coalesce(public.his_one_is_active_user(), false)
    and coalesce(public.his_one_can_table_write('HIS_One_Visits','update'), false);
$$;
revoke all on function public.his_opd_queue_can_manage() from public, anon;
grant execute on function public.his_opd_queue_can_manage() to authenticated;

create function his_queue.room_number(label text) returns smallint
language sql immutable strict set search_path = ''
as $$
  select case when digits::integer > 0 then digits::smallint end
  from (
    select substring(pg_catalog.translate(label,'໐໑໒໓໔໕໖໗໘໙','0123456789'),
      '(?i)(?:ເບີ|room)[[:space:]#:-]*([0-9]{1,4})(?:[^0-9]|$)') as digits
  ) as parsed;
$$;
revoke all on function his_queue.room_number(text) from public, anon;
grant execute on function his_queue.room_number(text) to authenticated;

-- Visit timestamps are stored as text in HIS. An invalid legacy value is not queueable.
create function his_queue.visit_timestamp(value text) returns timestamptz
language sql stable strict set search_path = '' set timezone = 'UTC'
as $$
  select case when pg_catalog.pg_input_is_valid(value, 'timestamptz') then value::timestamptz end;
$$;
revoke all on function his_queue.visit_timestamp(text) from public, anon;
grant execute on function his_queue.visit_timestamp(text) to authenticated;

create function public.his_opd_queue_rooms()
returns table (room smallint, label text)
language sql stable security invoker set search_path = ''
as $$
  select numbered.room, min(numbered.label)
  from (
    select his_queue.room_number(m."Value"::text) as room, m."Value"::text as label
    from public."HIS_One_MasterData" m
    where m."Category"='Department' and public.his_one_is_active_user()
      and public.his_one_can_table_write('HIS_One_Visits','update')
  ) numbered
  where numbered.room is not null
  group by numbered.room order by numbered.room;
$$;
revoke all on function public.his_opd_queue_rooms() from public, anon;
grant execute on function public.his_opd_queue_rooms() to authenticated;

create function public.his_opd_queue_action(
  p_visit_id text, p_patient_id text, p_action text, p_room smallint default null,
  p_expected_room smallint default null, p_service_day date default null
) returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  v_day date := (now() at time zone 'Asia/Vientiane')::date;
  v_visit_status text;
  v_triage_day date;
  v_number integer;
  v_ticket his_queue.tickets%rowtype;
begin
  if not public.his_opd_queue_can_manage() then
    raise exception using errcode='42501', message='QUEUE_ACTION_DENIED';
  end if;
  if p_visit_id is null or p_patient_id is null or p_action is null
     or p_action not in ('admit','exclude','call','change_room')
     or (p_service_day is not null and p_service_day <> v_day)
     or (p_action in ('call','change_room') and not exists (
       select 1 from public.his_opd_queue_rooms() configured where configured.room=p_room
     )) then
    raise exception using errcode='22023', message='INVALID_QUEUE_ACTION';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    pg_catalog.jsonb_build_array('his-opd-queue',p_visit_id,p_patient_id)::text,0));
  select v."Status",(his_queue.visit_timestamp(v."Date"::text) at time zone 'Asia/Vientiane')::date
    into strict v_visit_status,v_triage_day from public."HIS_One_Visits" v
    where v."Visit_ID"=p_visit_id and v."Patient_ID"=p_patient_id;

  select * into v_ticket from his_queue.tickets
    where visit_id=p_visit_id and patient_id=p_patient_id and service_day=v_day for update;
  if not found then
    if p_action not in ('admit','exclude') or v_visit_status is distinct from 'Waiting OPD'
       or v_triage_day is distinct from v_day then
      raise exception using errcode='22023', message='VISIT_NOT_READY_FOR_QUEUE';
    end if;
    if p_action='admit' then
      insert into his_queue.counters (service_day,last_number) values (v_day,1)
      on conflict (service_day) do update set last_number=his_queue.counters.last_number+1
      returning last_number into v_number;
    end if;
    insert into his_queue.tickets (visit_id,patient_id,service_day,ticket_number,status,updated_by)
    values (p_visit_id,p_patient_id,v_day,v_number,case when p_action='admit' then 'waiting' else 'excluded' end,auth.uid())
    returning * into v_ticket;
  elsif p_action='admit' and v_ticket.ticket_number is not null
     or p_action='exclude' and v_ticket.status='excluded' then
    return to_jsonb(v_ticket);
  elsif p_action='call' and v_ticket.status='waiting' and v_visit_status='Waiting OPD' then
    update his_queue.tickets set status='called',room=p_room,called_at=now(),updated_at=now(),updated_by=auth.uid()
    where visit_id=p_visit_id and patient_id=p_patient_id and service_day=v_day returning * into v_ticket;
  elsif p_action='change_room' and v_ticket.status='called' then
    if v_ticket.room is distinct from p_expected_room then
      raise exception using errcode='40001', message='QUEUE_ROOM_CHANGED';
    end if;
    if v_ticket.room is distinct from p_room then
      insert into his_queue.room_changes (visit_id,patient_id,service_day,previous_room,next_room,changed_by)
      values (p_visit_id,p_patient_id,v_day,v_ticket.room,p_room,auth.uid());
      update his_queue.tickets set room=p_room,updated_at=now(),updated_by=auth.uid()
      where visit_id=p_visit_id and patient_id=p_patient_id and service_day=v_day returning * into v_ticket;
    end if;
  else
    raise exception using errcode='22023', message='QUEUE_STATE_CHANGED';
  end if;
  return to_jsonb(v_ticket);
end;
$$;

revoke all on function public.his_opd_queue_action(text,text,text,smallint,smallint,date) from public, anon;
grant execute on function public.his_opd_queue_action(text,text,text,smallint,smallint,date) to authenticated;
-- Staff see the identifiers needed to locate a visit. The TV feed deliberately
-- returns only queue number and room, even to an authenticated operator.
create function public.his_opd_queue_staff_list()
returns table (visit_id text, patient_id text, patient_name text, service_day date,
  ticket_number integer, queue_status text, room smallint, called_at timestamptz, triaged_at timestamptz,
  department text, site text, suggested_room smallint)
language sql stable security invoker set search_path = ''
as $$
  select v."Visit_ID",v."Patient_ID",v."Patient_Name"::text,
    coalesce(t.service_day,(now() at time zone 'Asia/Vientiane')::date),
    t.ticket_number,coalesce(t.status,'pending'),t.room,t.called_at,triage.recorded_at,
    v."Department"::text,v."Site"::text,configured.room
  from public."HIS_One_Visits" v
  cross join lateral (select his_queue.visit_timestamp(v."Date"::text) as recorded_at) triage
  left join his_queue.tickets t on t.visit_id=v."Visit_ID" and t.patient_id=v."Patient_ID"
    and t.service_day=(now() at time zone 'Asia/Vientiane')::date
  left join public.his_opd_queue_rooms() configured on configured.room=his_queue.room_number(v."Department"::text)
  where public.his_one_is_active_user()
    and public.his_one_can_table_write('HIS_One_Visits','update')
    and (
      (v."Status"='Waiting OPD' and t.status='waiting')
      or (t.visit_id is null and v."Status"='Waiting OPD'
        and (triage.recorded_at at time zone 'Asia/Vientiane')::date=(now() at time zone 'Asia/Vientiane')::date)
      or t.status in ('called','excluded')
    )
  order by triage.recorded_at,v."Visit_ID",v."Patient_ID";
$$;
create function public.his_opd_queue_display()
returns table (ticket_number integer, room smallint)
language sql stable security invoker set search_path = ''
as $$
  select t.ticket_number,t.room
  from his_queue.tickets t
  where t.status='called' and t.service_day=(now() at time zone 'Asia/Vientiane')::date
  order by t.called_at desc,t.ticket_number desc
  limit 5;
$$;

revoke all on function public.his_opd_queue_staff_list(), public.his_opd_queue_display() from public, anon;
grant execute on function public.his_opd_queue_staff_list(), public.his_opd_queue_display() to authenticated;
commit;
