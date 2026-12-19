import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createPatientLookupAjax, patientLookupTokens } from '../src/patientLookup.js';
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
tables.Patients = Array.from({ length: 45 }, (_, i) => ({ Patient_ID: `P${String(i).padStart(3, '0')}`,
  Old_Patient_ID: `OLD-${i}`, First_Name: i === 0 ? 'ຄົນເຈັບ' : 'Synthetic', Last_Name: 'Test - Family', Phone_Number: `020${i}` }));
let session = {};
const ajax = createPatientLookupAjax({ client, table: () => 'Patients', getSession: () => session });
const lookup = (term, page = 1) => new Promise((resolve, reject) => ajax.transport({ data: ajax.data({ term, page }) }, resolve, reject));
let result = await lookup('');
assert.equal(result.results.length, 20);
assert.equal(result.pagination.more, true);
assert.equal((await lookup('', 3)).results.length, 5);
assert.equal((await lookup('', 3)).pagination.more, false);
assert.equal((await lookup('OLD-0')).results[0].id, 'P000', 'old HN lookup');
assert.equal((await lookup('ຄົນເຈັບ Family')).results[0].id, 'P000', 'Lao name and family name tokens');
assert.equal((await lookup('0200')).results[0].id, 'P000', 'actual phone column');
assert.equal((await lookup('P000')).results[0].patientName, 'ຄົນເຈັບ Test - Family');
assert.equal((await lookup('missing-patient')).results.length, 0);
assert.ok(patientLookupTokens('x),Patient_ID.eq.secret,"\\%_*:(').every(token => !/[,%().:*_"\\]/.test(token)), 'filter punctuation cannot inject OR clauses');
const schema = fs.readFileSync(new URL('../supabase/restore_chunks/01_schema_only.sql', import.meta.url), 'utf8')
  + fs.readFileSync(new URL('../supabase/migrations/20260620130000_add_old_patient_id.sql', import.meta.url), 'utf8');
for (const column of [...requests[0].select.split(','), 'Phone_Number']) assert.ok(schema.includes(`"${column}"`));
assert.ok(requests.every(r => r.range[1] - r.range[0] === 20), 'at most 21 labels per picker request');
gate = deferred();
const beforeSharing = requests.length;
const a = lookup('P000'), b = lookup('P000');
await tick();
assert.equal(requests.length - beforeSharing, 1, 'two pickers share identical pending search');
gate.resolve(); gate = null;
await Promise.all([a, b]);
let callbacks = 0;
gate = deferred();
const oldGate = gate;
const transport = ajax.transport({ data: ajax.data({ term: 'P000' }) }, () => callbacks++, () => callbacks++);
await tick(); transport.abort(); oldGate.resolve(); gate = null;
await tick(); assert.equal(callbacks, 0, 'obsolete search callback is suppressed');
gate = deferred();
const logoutGate = gate;
ajax.transport({ data: ajax.data({ term: 'P000' }) }, () => callbacks++, () => callbacks++);
await tick(); session = null; logoutGate.resolve(); gate = null;
await tick(); assert.equal(callbacks, 0, 'logout suppresses picker results');
session = {}; fail = 'Patients';
await assert.rejects(lookup('P000'), /Mock read failed/);
fail = ''; assert.equal((await lookup('P000')).results[0].id, 'P000', 'failure allows retry');
assert.doesNotMatch(block('window.preloadDropdownDataCallback =', 'window.currentDashRangeType ='), /fetchSupabaseRows\('Patients'/, 'startup no longer reads the registry for pickers');

// Use the actual patient-selection handlers, including names containing " - ".
const values = new Map(), handlers = new Map();
const jquery = selector => ({
  select2(options) { if (options === 'data') return [{ id: 'P000', patientName: 'Test - Family', text: 'P000 - Test - Family' }]; return this; },
  on(_event, fn) { handlers.set(selector, fn); return this; }, val(value) { values.set(selector, value); return this; },
});
const pickerContext = vm.createContext({ $: jquery, patientLookupOptions: {} });
vm.runInContext(block("$('#a_patient').select2", "$('#a_org').select2"), pickerContext);
vm.runInContext(block("$('#pv_patient').select2", "$('#emrAddDrugSelect').select2"), pickerContext);
handlers.get('#a_patient').call({}); handlers.get('#pv_patient').call({});
assert.equal(values.get('#a_target_id'), 'P000'); assert.equal(values.get('#pv_patient_id'), 'P000');
assert.equal(values.get('#a_target_name'), 'Test - Family'); assert.equal(values.get('#pv_patient_name'), 'Test - Family');
