import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { readPatientScopedRows } from '../src/clinicalReads.js';
const source = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const block = (start, end) => {
  const from = source.indexOf(start), to = source.indexOf(end, from);
  assert.ok(from >= 0 && to > from, `source block ${start}`);
  return source.slice(from, to);
};
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { resolve, promise }; };
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
let requests = [], fail = '', gate = null;
let tables = {};
const client = { from(table) {
  const spec = { table, filters: [], orders: [] };
  const query = {
    select(fields) { spec.select = fields; return this; },
    in(column, ids) { spec.ids = ids; return this; },
    or(expression) { spec.filters.push(expression); return this; },
    order(column, options) { spec.orders.push([column, options.ascending]); return this; },
    gte(column, value) { spec.min = [column, value]; return this; },
    lte(column, value) { spec.max = [column, value]; return this; },
    not() { return this; }, range(start, end) { spec.range = [start, end]; return this; },
    then(resolve, reject) {
      requests.push(spec);
      const execute = async () => {
        if (gate) await gate.promise;
        if (fail === table || fail === `${table}:${spec.ids ? 'scoped' : 'range'}`
            || fail === `${table}:page:${spec.range[0]}`) return { error: new Error('Mock read failed') };
        let rows = [...(tables[table] || [])];
        if (spec.ids) rows = rows.filter(row => spec.ids.includes(row.Patient_ID));
        if (spec.min) rows = rows.filter(row => row[spec.min[0]] >= spec.min[1]);
        if (spec.max) rows = rows.filter(row => row[spec.max[0]] <= spec.max[1]);
        for (const expression of spec.filters) rows = rows.filter(row => expression.split(',').some(part => {
          const [field, , term] = part.split('.');
          return String(row[field] || '').toLowerCase().includes(term.replaceAll('%', '').toLowerCase());
        }));
        rows.sort((a, b) => {
          for (const [column, ascending] of spec.orders) {
            if (a[column] !== b[column]) return (String(a[column]) < String(b[column]) ? -1 : 1) * (ascending ? 1 : -1);
          }
          return 0;
        });
        return { data: rows.slice(spec.range[0], spec.range[1] + 1) };
      };
      return execute().then(resolve, reject);
    },
  };
  return query;
} };

// More than 100 patients and 1000 historic encounters must be complete.
const day = '2026-10-06';
tables.Patients = Array.from({ length: 105 }, (_, i) => ({ Patient_ID: `P${String(i).padStart(3, '0')}`, First_Name: `Patient ${i}`, Registration_Date: '2025-01-01' }));
tables.Visits = tables.Patients.map((p, i) => ({ Visit_ID: `NEW${i}`, Patient_ID: p.Patient_ID, Date: `${day}T10:00:00Z`, Status: 'Waiting OPD' }));
tables.Visits.push(...Array.from({ length: 1001 }, (_, i) => ({ Patient_ID: 'P000', Visit_ID: `OLD${i}`, Date: '2025-01-01T10:00:00Z' })));
tables.Visits.push({ Patient_ID: 'P104', Visit_ID: 'LASTOLD', Date: '2025-01-01T10:00:00Z' });
requests = [];
let scoped = await readPatientScopedRows({ client, table: 'Visits', ids: tables.Patients.map(p => p.Patient_ID), select: 'Patient_ID,Visit_ID', orderBy: 'Visit_ID' });
assert.equal(scoped.length, 1107);
assert.ok(requests.every(r => r.ids.length <= 100));
fail = 'Visits:page:1000';
await assert.rejects(readPatientScopedRows({ client, table: 'Visits', ids: ['P000'], select: 'Patient_ID,Visit_ID', orderBy: 'Visit_ID' }));
fail = '';

const elements = new Map();
const $ = id => ({val:()=>elements.get(id),text:value=>elements.set(id,value)});
for(const prefix of ['rep','visit']) for(const end of ['StartDate','EndDate']) elements.set('#'+prefix+end,day);
let renderedReport, renderedHistory;
const w = { clinicalLoadedRanges:{},
  getLocalDateRangeIsoBounds: (s, e) => ({ startIso: `${s}T00:00:00Z`, endIso: `${e}T23:59:59Z` }),
  isSuspiciousDuplicateVisit: () => false, formatAgeFromDob: () => '30',

 renderReportPage: rows=>{renderedReport=rows}, renderVisitHistoryPage: rows=>{renderedHistory=rows}, updateReportObservationStats() {} };
const context=vm.createContext({window:w,supabaseClient:client,dbTable:n=>n,currentUser:{},$,readPatientScopedRows,console:{error(){}}});
vm.runInContext(block('window.clinicalReadFailureLabel =','window.fetchReportData ='),context);
vm.runInContext(block('window.buildPatientVisitSummaryData =', 'window.renderReportPage ='), context);
vm.runInContext(block('window._fetchVisitHistoryData =', '// Insurance/organization pill:'), context);
await w._fetchReportData(day, day);
assert.equal(renderedReport.length, 105, 'returning patients registered outside range are retrieved');
assert.equal(renderedReport.find(p => p.Patient_ID === 'P000').visitCount, 1002, 'all history pages count');
await w._fetchVisitHistoryData(day, day);
assert.equal(renderedHistory.length, 105);

const previousReport=renderedReport, previousHistory=renderedHistory;
for(const stage of ['Patients:scoped','Visits:scoped','Visits:page:1000']){
 fail=stage;
 await Promise.all([w._fetchReportData(day,day),w._fetchVisitHistoryData(day,day)]);
 assert.equal(renderedReport,previousReport);
 assert.equal(renderedHistory,previousHistory);
 for(const key of ['rep','visit']) assert.match(elements.get('#'+key+'RefreshTime'),/ບໍ່ສຳເລັດ/);
}
fail='';
for(const change of [()=>elements.set('#repEndDate','2030-01-01'),()=>{context.currentUser={}}]){
 gate=deferred();
 const pending=w._fetchReportData(day,day);
 await tick();change();gate.resolve();await pending;gate=null;
 assert.equal(renderedReport,previousReport);
 elements.set('#repEndDate',day);
}
console.log('PASS summary pagination, failed reads, stale date and session');
