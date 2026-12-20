import {buildOpdQueueOrderSummary,parseOpdQueueStoredList} from './opdTestPersistence.js';

// The PMC exchange uses decimal strings with at most six fractional places.
function units(value) {
  if (!/^\d{1,12}(\.\d{1,6})?$/.test(String(value))) return null;
  const [whole,fraction='']=String(value).split('.');
  return BigInt(whole+fraction.padEnd(6,'0'));
}

export function applyPmcStatus(meds,orders) {
  return meds.map(med=>{
    if (!med.prescriptionBatchId || !med.prescriptionItemId ||
        ['cancelled','canceled','rejected'].includes(String(med.pharmacyStatus || med.status).toLowerCase())) return med;
    const batches=orders.filter(o=>o.batchId===med.prescriptionBatchId);
    if (!batches.length) return med;
    const batch=batches[0];
    const lines=batch.lines?.filter(l=>l.lineId===med.prescriptionItemId) || [];
    const status=pharmacyStatus=>({...med,pharmacyStatus,dispensedAt:null});
    if (batches.length!==1 || batch.kind!=='ACTIVE' || lines.length!==1 || batch.hasPriorIssues) return status('error');
    const line=lines[0];
    const ordered=units(line.ordered), issued=units(line.issued), returned=units(line.returned);
    if (!ordered || ordered!==units(med.quantity) || issued===null || returned===null ||
        returned>issued || issued-returned>ordered || (med.unitCode && med.unitCode!==line.unitCode)) return status('error');
    if (line.review?.decision==='REJECTED') return status('rejected');
    if (line.review?.decision==='HOLD') return status('hold');
    if (issued-returned===ordered) return status('dispensed');
    if (issued>returned) return status('partial');
    if (returned) return status('returned');
    if (line.review?.decision==='READY') return status('ready');
    return med;
  });
}

async function withPmc(client,row) {
  const meds=parseOpdQueueStoredList(row.Prescription_JSON);
  if (!meds.some(m=>m.prescriptionBatchId && m.prescriptionItemId)) return row;
  try {
    const {data,error}=await client.rpc('pmc_opd_delivery_status_v1',{
      p_patient_id:row.Patient_ID,p_visit_id:row.Visit_ID
    });
    if (error || !Array.isArray(data?.orders)) {
      const reason = ['PGRST202','42883'].includes(error?.code) ? 'RPC ບໍ່ພົບ'
        : error?.code==='42501' ? 'ສິດບໍ່ພຽງພໍ' : 'ໂຫຼດບໍ່ສຳເລັດ';
      return {...row,pmcUnavailable:reason};
    }
    return {...row,Prescription_JSON:applyPmcStatus(meds,data.orders)};
  } catch {
    return {...row,pmcUnavailable:'ໂຫຼດບໍ່ສຳເລັດ'};
  }
}

// Payloads are invalidations only. Always reread through the signed-in client's RLS.
function localSignalsEnabled() {
  const flag=import.meta.env?.VITE_HIS_RESULT_SIGNALS;
  if (flag !== undefined) return flag === 'true';
  return import.meta.env?.DEV && window.location.origin === 'http://127.0.0.1:5173';
}

export function watchVisitResults({client,table,targets,allowed,paint,canReadPmc=()=>false,signalsEnabled=localSignalsEnabled()}) {
  let stopped=false, running=false, again=false, channel, key, timer, version=0;
  function subscribe(ids) {
    const next=ids.slice().sort().join(',');
    const signals=Boolean(signalsEnabled && canReadPmc());
    const subscriptionKey=next+'|'+signals;
    if (subscriptionKey===key) return;
    const old=channel;
    key=subscriptionKey;
    channel=null;
    if (old) void client.removeChannel(old);
    if (!next) return;
    const active=client.channel('opd-results-'+crypto.randomUUID());
    channel=active;
    if (signals) {
      active.on('postgres_changes',{event:'INSERT',schema:'public',table:'his_result_signals'},refresh);
    }
    active.on('postgres_changes',{event:'UPDATE',schema:'public',table,filter:'Visit_ID=in.('+next+')'},refresh)
      .subscribe(status=>{
        if (stopped || active!==channel) return;
        if (status==='SUBSCRIBED') void refresh();
        else if (['CLOSED','TIMED_OUT','CHANNEL_ERROR'].includes(status)) key=null;
      });
  }
  async function refresh() {
    if (stopped || document.hidden || !allowed()) return;
    if (running) {again=true;return}
    running=true;
    const token=version;
    const current=()=>!stopped && token===version && allowed();
    const list=targets().filter(v=>v?.patientId && /^[\w-]+$/.test(v.visitId||''));
    try {
      const ids=list.map(v=>v.visitId);
      subscribe(ids);
      if (!ids.length) return;
      const {data,error}=await client.from(table)
        .select('Visit_ID,Patient_ID,Lab_Orders_JSON,Prescription_JSON').in('Visit_ID',ids);
      if (error || !Array.isArray(data)) throw Error('Visit read unavailable');
      if (!current()) return;
      for (let i=0;i<list.length && current();i+=4) {
        await Promise.all(list.slice(i,i+4).map(async v=>{
          const row=data.find(r=>r.Visit_ID===v.visitId && r.Patient_ID===v.patientId);
          const result=row && canReadPmc() ? await withPmc(client,row) : row;
          if (current()) paint(v,result || null);
        }));
      }
    } catch {
      if (current()) list.forEach(v=>paint(v,null));
    } finally {
      running=false;
      if (again) {again=false;void refresh()}
    }
  }
  const redraw=()=>{version++;void refresh()};
  document.addEventListener('visibilitychange',refresh);
  window.addEventListener('online',refresh);
  timer=setInterval(refresh,10000);
  void refresh();
  return {redraw,refresh,stop(){
    stopped=true;
    clearInterval(timer);
    document.removeEventListener('visibilitychange',refresh);
    window.removeEventListener('online',refresh);
    if (channel) void client.removeChannel(channel);
  }};
}

export function queueSignal(key,item,warning='') {
  const label={lab:'Lab',ultrasound:'US',xray:'X-Ray',medication:'PMC'}[key];
  const done=key==='medication'?'ຈ່າຍຢາ':'ໄດ້ຜົນ';
  const state=item.state==='error'?'error':!item.count?'none':item.ready>=item.count?'ready':item.ready?'progress':'pending';
  const text=state==='error'?'ໂຫຼດບໍ່ສຳເລັດ':state==='none'?'ຍັງບໍ່ສັ່ງ':
    state==='pending'?(key==='medication'?'ລໍຖ້າຈ່າຍຢາ':'ສັ່ງແລ້ວ ລໍຖ້າຜົນ'):
    done+(state==='ready'?'ຄົບແລ້ວ':'ບາງສ່ວນ');
  return {state,percent:item.count ? Math.round(100*item.ready/item.count) : 0,description:label+' · '+text+(item.count?' '+item.ready+'/'+item.count:'')+warning};
}

export function updateQueueSignal(el,item,warning) {
  const signal=queueSignal(el.dataset.service,item,warning);
  el.className='is-'+signal.state;
  el.style.setProperty('--received',signal.percent+'%');
  el.setAttribute('aria-label',signal.description);
}

export function paintServiceCounts(node,row,canStart) {
  const summary=row && buildOpdQueueOrderSummary(row);
  for (const b of node.querySelectorAll('[data-service]')) {
    const type=b.dataset.service;
    if (type==='lab') continue;
    const item=summary?.[type] || {state:'error',count:0,ready:0};
    if (b.tagName==='SPAN') {
      updateQueueSignal(b,item,type==='medication' && row?.pmcUnavailable?' · PMC ⚠ ອ່ານໄດ້ສະເພາະ HIS':'');
      continue;
    }
    const error=item.state==='error';
    const value=error?'?':item.count?item.ready+'/'+item.count:canStart?'+':'—';
    const label={ultrasound:'Ultrasound',xray:'X-Ray',medication:'Pharmacy'}[type];
    const status=error?'ໂຫຼດບໍ່ສຳເລັດ':!item.count?'ຍັງບໍ່ສັ່ງ':(type==='medication'?'ຈ່າຍຢາ ':'ຮັບຜົນ ')+value;
    b.title=label+' · '+status+(type==='medication' && row?.pmcUnavailable?' · PMC ⚠ '+row.pmcUnavailable+' · ອ່ານໄດ້ສະເພາະ HIS':'');
    b.setAttribute('aria-label',b.title);
    if (b.tagName === 'BUTTON') b.disabled=!canStart && !item.count;
    b.dataset.ready=item.ready;
    b.className='opd-queue-order-chip '+'is-'+item.state;
    b.querySelector('b').textContent=b.closest?.('.order-icons') && !error ? (item.ready || '') : value;
  }
}
