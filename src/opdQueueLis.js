import { resolveOpdTestInvestigationType } from './opdTestPersistence.js';

const valid = id => /^[a-zA-Z0-9_-]+$/.test(id || '');
const ids = item => [item.lisOrderId, item.externalOrderId, item.orderNo, item.localOrderId].filter(valid).map(String);

export function matchQueuePdfs(visit, items, orders, files, dateKey) {
  const hn = String(visit.patientId);
  const day = dateKey(visit.dateInput || visit.rawDate);
  const labs = items.filter(item => item && resolveOpdTestInvestigationType(item) === 'lab');
  const orderMap = new Map(orders.filter(o => o.patient_id === hn).map(o => [String(o.order_id), o]));
  const linked = [], patient = [], seen = new Set();
  for (const file of files) {
    const order = orderMap.get(String(file.order_id));
    const path = file.storage_path || '';
    if (!order || !valid(file.order_id) || seen.has(path) || !/\.pdf$/i.test(path) && file.file_type !== 'application/pdf') continue;
    if (order.visit_id != null && String(order.visit_id) !== String(visit.visitId)) continue;
    const parts = path.split('/');
    if (parts.some(p => !p || p === '.' || p === '..') ||
        (/^patients?$/i.test(parts[0]) ? parts[1] !== hn : parts[0] !== String(file.order_id))) continue;
    seen.add(path);
    const entry = { ...file, order };
    if (labs.some(item => ids(item).includes(String(file.order_id)))) linked.push(entry);
    else if (day && order.order_datetime && day === dateKey(order.order_datetime)) patient.push(entry);
  }
  const matched = new Set(linked.map(file => String(file.order_id)));
  const updated = items.map(item => labs.includes(item) && ids(item).some(id => matched.has(id))
    ? { ...item, resultStatus: 'ready' } : item);
  return { linked, patient, updated };
}

export async function readQueuePdfs(visits, read, dateKey, parse, observe = () => {}, queue = visits) {
  const patients = [...new Set(visits.map(v => v.patientId).filter(valid))];
  if (!patients.length) { observe([]); return visits.map(() => ({linked:[],patient:[],updated:[]})); }
  const orders = await read({ table:'lis_one_test_orders', select:'order_id,patient_id,order_datetime',
    filter:'patient_id=in.(' + patients.join(',') + ')', order:'order_datetime.desc', limit:1000 });
  // Use the whole loaded queue, including filtered and off-page visits.
  const owners = new Map(), days = new Map();
  function record(map,key,visit) {
    if (!map.has(key)) map.set(key,new Set());
    map.get(key).add(visit.visitId || visit);
  }
  for (const visit of queue) {
    if (!patients.includes(visit.patientId)) continue;
    record(days,visit.patientId + ':' + dateKey(visit.dateInput || visit.rawDate),visit);
    for (const item of parse(visit.labOrdersStr)) {
      if (!item || resolveOpdTestInvestigationType(item) !== 'lab') continue;
      for (const id of ids(item)) record(owners,visit.patientId + ':' + id,visit);
    }
  }
  const rows = visits.map(visit => ({visit, items:parse(visit.labOrdersStr)}));
  const keys = [...new Set(orders.filter(o => valid(o.order_id) && rows.some(({visit,items}) =>
    visit.patientId === o.patient_id && ((o.order_datetime && dateKey(visit.dateInput || visit.rawDate) === dateKey(o.order_datetime))
    || items.some(item => item && ids(item).includes(String(o.order_id)))))).map(o => o.order_id))];
  observe(keys);
  const files = [];
  for (let i=0; i<keys.length; i+=50) {
    files.push(...await read({table:'lis_one_order_result_files', select:'order_id,file_type,storage_path,uploaded_at',
      filter:'order_id=in.(' + keys.slice(i,i+50).join(',') + ')', order:'uploaded_at.desc', limit:1000}));
  }
  files.sort((a,b) => String(b.uploaded_at).localeCompare(String(a.uploaded_at)));
  return rows.map(({visit,items}) => {
    const scoped = orders.filter(order => {
      if (order.patient_id !== visit.patientId) return false;
      const known = owners.get(visit.patientId + ':' + order.order_id);
      if (known) return known.size === 1 && known.has(visit.visitId || visit);
      return order.order_datetime && days.get(visit.patientId + ':' + dateKey(order.order_datetime))?.size === 1;
    });
    return matchQueuePdfs(visit,items,scoped,files,dateKey);
  });
}
