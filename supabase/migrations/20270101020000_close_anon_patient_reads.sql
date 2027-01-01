begin;
set local lock_timeout='2s';
set local statement_timeout='10s';
revoke select on public."HIS_One_Patients" from anon;
drop policy if exists his_directory_read_only on public."HIS_One_Patients";
do $check$
begin
  if has_any_column_privilege('anon','public."HIS_One_Patients"','SELECT,INSERT,UPDATE')
    or has_table_privilege('anon','public."HIS_One_Patients"','DELETE,TRUNCATE')
    or not has_table_privilege('authenticated','public."HIS_One_Patients"','SELECT')
    or not has_table_privilege('service_role','public."HIS_One_Patients"','SELECT')
    or not exists(select 1 from pg_policies where schemaname='public' and tablename='HIS_One_Patients'
      and policyname='his_staff_read' and cmd='SELECT' and roles='{authenticated}') then
    raise exception 'Unexpected patient directory privileges';
  end if;
end $check$;
notify pgrst,'reload schema';
commit;

