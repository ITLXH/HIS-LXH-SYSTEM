begin;

create function public.his_opd_queue_history(p_service_day date, p_offset integer default 0)
returns table (ticket_number integer, patient_id text, patient_name text, room smallint, called_at timestamptz)
language sql stable security invoker set search_path = ''
as $$
  select t.ticket_number, t.patient_id, v."Patient_Name"::text, t.room, t.called_at
  from his_queue.tickets t
  join public."HIS_One_Visits" v on v."Visit_ID" = t.visit_id and v."Patient_ID" = t.patient_id
  where public.his_opd_queue_can_manage()
    and t.service_day = p_service_day
    and p_service_day <= (now() at time zone 'Asia/Vientiane')::date
    and t.status = 'called'
  order by t.called_at desc, t.ticket_number desc
  limit 51 offset greatest(p_offset, 0);
$$;

revoke all on function public.his_opd_queue_history(date,integer) from public, anon;
grant execute on function public.his_opd_queue_history(date,integer) to authenticated;

commit;
