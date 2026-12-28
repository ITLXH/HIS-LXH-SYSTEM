-- One hospital database. UXI must already have uxi_doctor_orders.
create table public.his_order_attachments (
  hn text not null, visit text not null, kind text not null check(kind in ('lab','ultrasound','xray','medication')),
  batch text not null check(length(batch) between 1 and 200),
  source_hash bytea not null, pdf bytea not null check(octet_length(pdf) between 100 and 12582912
    and substring(pdf from 1 for 5)=convert_to('%PDF-','UTF8')),
  issued_by uuid not null default auth.uid(), issued_at timestamptz not null default now(),
  primary key(hn,visit,kind,batch,source_hash)
);
alter table public.his_order_attachments enable row level security;
revoke all on public.his_order_attachments from public,anon,authenticated;
grant insert(hn,visit,kind,batch,source_hash,pdf) on public.his_order_attachments to authenticated;

-- Runs as caller. The authenticated doctor must be able to read this visit under existing RLS.
create function public.his_pdf_lines(v public."HIS_One_Visits", k text, b text)
returns jsonb language sql immutable set search_path='' as $$
  select jsonb_agg(j order by n)
  from jsonb_array_elements(case
    when k='medication' and v."EMR_Revision"::text=b and v."Prescription_JSON" is json array then v."Prescription_JSON"::jsonb
    when k<>'medication' and v."Lab_Orders_JSON" is json array then v."Lab_Orders_JSON"::jsonb
    else '[]'::jsonb end) with ordinality a(j,n)
  where (k='medication' or (j->>'orderBatchId'=b and j->>'investigationType'=k and
    ((k='lab' and j->>'destinationSystem'='LIS') or (k in ('xray','ultrasound') and j->>'destinationSystem' in ('RIS','UXI')))))
    and coalesce(nullif(j->>'patientId',''),v."Patient_ID")=v."Patient_ID"
    and coalesce(nullif(j->>'visitId',''),v."Visit_ID")=v."Visit_ID"
    and (coalesce(j->>'historyOnly','false')<>'true' or
      (k<>'medication' and j @> '{"historySaved":true,"attachDoctorPdf":true}'::jsonb))
    and not exists(select 1 from unnest(array[j->>'status',j->>'lisStatus',j->>'risStatus',j->>'pharmacyStatus']) s
      where lower(trim(s)) in ('draft','cancelled','canceled','rejected','void'))
$$;
-- Encounter completion adds visit metadata and workflow state. Bind the document
-- to the ordered lines, not mutable delivery or results fields.
create function public.his_pdf_hash(k text, lines jsonb)
returns bytea language sql immutable strict set search_path='' as $$
  select sha256(convert_to(jsonb_agg(case when k='medication' then j else
    jsonb_build_array(j->>'orderBatchId',j->>'localOrderId',j->>'name',j->>'orderedAt',
      j->>'orderedByName',j->>'quantity',j->>'instructions',j->>'note',j->>'priorityValue',
      j->>'priority',j->>'scheduledAt',j->'repeatScheduledAt') end order by n)::text,'UTF8'))
  from jsonb_array_elements(lines) with ordinality a(j,n)
$$;
create policy attach_saved_order on public.his_order_attachments for insert to authenticated with check (
  issued_by=auth.uid() and public.his_one_has_action('opd','edit') and public.his_one_can_table_write('HIS_One_Visits','update')
  and exists(select 1 from public."HIS_One_Visits" v where v."Visit_ID"=visit and v."Patient_ID"=hn
    and source_hash=public.his_pdf_hash(kind,public.his_pdf_lines(v,kind,batch)))
);
create function public.his_attach_order_pdf(p_hn text,p_visit text,p_kind text,p_batch text,p_lines jsonb,p_pdf text)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  insert into public.his_order_attachments(hn,visit,kind,batch,source_hash,pdf)
    values(p_hn,p_visit,p_kind,p_batch,public.his_pdf_hash(p_kind,p_lines),decode(p_pdf,'base64'))
    on conflict do nothing;
  return true;
end $$;
revoke all on function public.his_pdf_lines(public."HIS_One_Visits",text,text), public.his_pdf_hash(text,jsonb) from public,anon;
grant execute on function public.his_pdf_lines(public."HIS_One_Visits",text,text), public.his_pdf_hash(text,jsonb) to authenticated;
revoke all on function public.his_attach_order_pdf(text,text,text,text,jsonb,text) from public,anon;
grant execute on function public.his_attach_order_pdf(text,text,text,text,jsonb,text) to authenticated;

-- No direct table reads. Only an active LIS server session can invoke the service-only lab RPC.
create function public.lis_order_pdf_v1(p_hn text,p_visit text,p_batch text)
returns text language sql stable security definer set search_path='' as $$
  select encode(a.pdf,'base64') from public.his_order_attachments a
  join public."HIS_One_Visits" v on v."Patient_ID"=a.hn and v."Visit_ID"=a.visit
  where a.kind='lab' and a.hn=p_hn and a.visit=p_visit and a.batch=p_batch
    and a.source_hash=public.his_pdf_hash(a.kind,public.his_pdf_lines(v,a.kind,a.batch))
$$;
revoke all on function public.lis_order_pdf_v1(text,text,text) from public,anon,authenticated;
grant execute on function public.lis_order_pdf_v1(text,text,text) to service_role;

-- Provision only the dedicated PMC server reader UUID, never a browser account.
create table public.his_pdf_pmc_readers(uid uuid primary key);
alter table public.his_pdf_pmc_readers enable row level security;
revoke all on public.his_pdf_pmc_readers from public,anon,authenticated;
create function public.his_pmc_order_pdf_v1(p_hn text,p_visit text,p_revision integer)
returns text language sql stable security definer set search_path='' as $$
  select encode(a.pdf,'base64') from public.his_order_attachments a
  join public."HIS_One_Visits" v on v."Patient_ID"=a.hn and v."Visit_ID"=a.visit
  where exists(select 1 from public.his_pdf_pmc_readers where uid=auth.uid())
    and a.kind='medication' and a.hn=p_hn and a.visit=p_visit and a.batch=p_revision::text
    and a.source_hash=public.his_pdf_hash(a.kind,public.his_pdf_lines(v,a.kind,a.batch))
$$;
revoke all on function public.his_pmc_order_pdf_v1(text,text,integer) from public,anon;
grant execute on function public.his_pmc_order_pdf_v1(text,text,integer) to authenticated;

-- Match the exact signed-in queue entry including UXI's existing batch/line digest.
create function public.uxi_order_pdf_v1(p_day date,p_id text)
returns text language plpgsql stable security definer set search_path='' set timezone='Asia/Vientiane' as $$
declare q jsonb; result text;
begin
  select j into strict q from jsonb_array_elements(public.uxi_doctor_orders(p_day,null)) j where j->>'id'=p_id;
  select encode(a.pdf,'base64') into result from public.his_order_attachments a
    join public."HIS_One_Visits" v on v."Patient_ID"=a.hn and v."Visit_ID"=a.visit
    where a.kind in ('xray','ultrasound') and a.kind=q->>'kind' and a.hn=q->>'hn' and a.visit=q->>'visit'
      and encode(sha256(convert_to(jsonb_build_array(a.hn,a.visit,a.batch,a.kind,q->'items')::text,'UTF8')),'hex')=p_id
      and a.source_hash=public.his_pdf_hash(a.kind,public.his_pdf_lines(v,a.kind,a.batch));
  return result;
end $$;
revoke all on function public.uxi_order_pdf_v1(date,text) from public,anon;
grant execute on function public.uxi_order_pdf_v1(date,text) to authenticated;
