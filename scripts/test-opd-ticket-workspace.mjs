import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
const nav = await readFile(new URL('../public/partials/navbar.html', import.meta.url), 'utf8');
const queueView = await readFile(new URL('../public/partials/views/queue_tickets.html', import.meta.url), 'utf8');
const queueTv = await readFile(new URL('../public/partials/views/queue_ticket_display.html', import.meta.url), 'utf8');
const vite = await readFile(new URL('../vite.config.js', import.meta.url), 'utf8');
assert.match(nav, /href="\/queue-tickets"[^>]+id="nav-queue_tickets"/);
assert.doesNotMatch(main, /click\.localOpdTickets/);
assert.ok(!main.includes('opdTicketFixture'), 'A legacy fixture URL must not select a separate data source');
assert.ok(!/data-queue-sample|fixture=1/.test(queueView), 'The staff view must not offer sample encounters');
assert.ok(!vite.includes('opdQueueFixturePlugin'), 'Vite must not expose a synthetic queue route');
assert.ok(queueView.includes('data-queue-latest') && queueView.includes('id="promoSettings"'),
  'The staff page has the latest call banner and media controls');
assert.match(queueView, /<span data-queue-latest-room>/, 'The latest examination room has its own display');
assert.match(queueView, /<span data-queue-latest-name>[\s\S]*?<span data-queue-latest-hn>/,
  'The latest patient name and HN display separately');
assert.doesNotMatch(queueView, /queue-page-brand|data-queue-refresh/, 'The staff header uses the navbar branding and automatic refresh');
assert.match(queueView, /data-queue-tv-link[\s\S]*?ເປີດໜ້າສະແດງຄິວ[\s\S]*?id="promoSettings"[\s\S]*?ຈັດການສະແດງໜ້າຄິວ/);
const tvPicker = queueView.match(/<dialog[^>]+data-queue-tv-picker[\s\S]*?<\/dialog>/)?.[0];
assert.match(tvPicker, /data-queue-tv-screens[\s\S]*?HDMI[\s\S]*?Windows \+ K/);
assert.doesNotMatch(tvPicker, /<select\b|<iframe\b|data-queue-tv-start|ສະແດງເຕັມຈໍ/);
assert.match(queueTv, /data-queue-tv-fullscreen/);
assert.doesNotMatch(queueTv, /data-queue-voice/);
assert.match(queueView, /data-queue-voice-status/);
const { queueVoiceClips, queueVoicePhrases } = await import('../src/opdTicketVoice.js');
assert.deepEqual(queueVoiceClips({ ticket_number: 7, room: 12, patient_name: 'Private' }),
  ['ticket', '0', '0', '7', 'room', '1', '2', 'thanks']);
assert.deepEqual(queueVoiceClips({ ticket_number: 1204, room: 9 }),
  ['ticket', '1', '2', '0', '4', 'room', '9', 'thanks']);
assert.deepEqual(queueVoiceClips({ ticket_number: 7, room: null }), []);
for (const clip of Object.keys(queueVoicePhrases)) {
  const [keomany, chanthavong] = await Promise.all(['lo', 'lo-chanthavong'].map(directory =>
    readFile(new URL(`../public/queue-voice/${directory}/${clip}.mp3`, import.meta.url))));
  assert.ok(keomany.length > 0 && chanthavong.length > 0, `Missing audio for ${clip}`);
  assert.ok(!keomany.equals(chanthavong), `Expected independent recordings for ${clip}`);
}
assert.match(queueView, /<select[^>]+data-queue-choice/, 'Staff can select an encounter from the HIS list');
assert.match(queueView, /data-queue-choice-actions/, 'The queue selector has a place for calling and printing the selected ticket');
assert.doesNotMatch(queueView, /data-queue-tab|data-queue-action-header/, 'Queue staff actions remain in the picker');
assert.match(queueView, /<input[^>]+type="date"[^>]+data-queue-history-date/);
assert.match(queueView, /<tbody data-queue-history-rows>/);
assert.match(queueView, /<th scope="col" data-queue-history-actions[^>]*>ຈັດການ<\/th>/);
assert.ok(queueTv.includes('id="promoPanel"') && queueTv.indexOf('id="promoPanel"') < queueTv.indexOf('queue-tv-table'),
  'TV media sits before the queue table');
assert.ok(queueTv.includes('href="/queue-tickets"'), 'TV can return to staff even when opened directly');
const tvHeader = queueTv.match(/<header\b[\s\S]*?<\/header>/)[0];
assert.match(tvHeader, /href="\/queue-tickets"[^>]+queue-tv-back[^>]+aria-label="ກັບໜ້າຈັດການຄິວ"[^>]*>\s*<span aria-hidden="true">×<\/span>/);
assert.deepEqual(Array.from(queueTv.matchAll(/<th scope="col">([^<]+)<\/th>/g), match => match[1]),
  ['ເລກຄິວ', 'HN', 'ຊື່ນາມສະກຸນ', 'ເບີຫ້ອງກວດ']);
assert.match(main, /'\/queue-tickets\/tv': 'queue_ticket_display'/);
assert.match(main, /queue_tickets: 'opd'/);
assert.match(main, /queue_ticket_display: 'opd'/);

const { buildOpdTicketPrintDocument, createOpdTicketBackend, ticketLabel } = await import('../src/opdTicketWorkspace.js');
const historyCalls = [];
const historyBackend = createOpdTicketBackend({ client: { rpc: async (name, args) => {
  historyCalls.push({ name, args });
  return { data: [{ ticket_number: 5, room: 4 }] };
} } });
assert.deepEqual(await historyBackend.listHistory('2026-12-03', 50), [{ ticket_number: 5, room: 4 }]);
assert.deepEqual(historyCalls, [{ name: 'his_opd_queue_history', args: { p_service_day: '2026-12-03', p_offset: 50 } }]);
assert.equal(await createOpdTicketBackend({ client: {
  rpc: async () => ({ error: { code: 'PGRST202' } })
} }).listHistory('2026-12-03', 0), null);
assert.equal(ticketLabel(1), 'A001');
assert.equal(ticketLabel(1204), 'A1204');

const printable = {
  queue_status: 'waiting', ticket_number: 7, service_day: '2026-12-03',
  patient_id: 'DO-NOT-PRINT-HN', patient_name: 'DO-NOT-PRINT-NAME'
};
const printedAt = new Date('2026-12-03T17:25:00Z');
const ticket = buildOpdTicketPrintDocument(printable, printedAt);
assert.match(ticket, /<footer[^>]*>\s*ຂອບໃຈທີ່ມາໃຊ້ບໍລິການ\s*<\/footer>/);
assert.match(ticket, /size: 80mm 60mm/);
assert.match(ticket, /<main>\s*<header class="ticket-brand">[\s\S]*?<img src="\/luckxay-logo\.jpg" alt="">[\s\S]*?ບັດຄິວ OPD/);
assert.match(ticket, /<strong>A007<\/strong>/);
assert.match(ticket, /<p class="ticket-details">04\/12\/2026 · 00:25<\/p>/);
assert.doesNotMatch(ticket, /DO-NOT-PRINT|ຫ້ອງກວດ/);
const calledTicket = buildOpdTicketPrintDocument({ ...printable, queue_status: 'called', room: 4 }, printedAt);
assert.match(calledTicket, /<p class="ticket-details">04\/12\/2026 · 00:25<\/p>/);
assert.doesNotMatch(calledTicket, /ຫ້ອງກວດ/);
assert.equal(buildOpdTicketPrintDocument({ ...printable, queue_status: 'pending' }), null);
assert.equal(buildOpdTicketPrintDocument({ ...printable, ticket_number: null }), null);
assert.equal(buildOpdTicketPrintDocument({ ...printable, ticket_number: '<img src=x>' }), null);

const calls = [];
const patient = { visit_id: 'LOCAL-1', patient_id: 'TEST-1', room: 2 };
const staffRows = [{ ...patient, queue_status: 'pending', patient_name: 'Sample OPD' }];
const display = [{ ticket_number: 1, room: 2, patient_id: 'TEST-1' }];
const rpc = (name, args) => {
  calls.push({ name, args });
  if (name === 'his_opd_queue_staff_list') return { data: staffRows };
  if (name === 'his_opd_queue_can_manage') return { data: true };
  return { data: name === 'his_opd_queue_display' ? display : [] };
};
const client = { rpc };
const readOnly = createOpdTicketBackend({ client });
await assert.rejects(readOnly.act(patient, 'call', 2), /QUEUE_READ_ONLY/);
assert.deepEqual(calls, []);
assert.deepEqual(await readOnly.listStaff(), staffRows);
assert.deepEqual(await readOnly.listDisplay(), [{ ticket_number: 1, room: 2 }]);

const displayQueries = [];
function projectedQuery(data, error) {
  const builder = {};
  for (const method of ['select', 'eq', 'order', 'in', 'limit']) {
    builder[method] = (...args) => { displayQueries.push([method, ...args]); return builder; };
  }
  builder.then = resolve => Promise.resolve({ data, error }).then(resolve);
  return builder;
}
const detailedDisplay = createOpdTicketBackend({
  client: {
    rpc: name => {
      assert.equal(name, 'his_opd_queue_staff_list');
      return projectedQuery([
        { ticket_number: 5, room: 4, patient_id: 'TEST-1', patient_name: 'Stored name' },
        { ticket_number: 2, room: 9, patient_id: 'TEST-2', patient_name: 'ນາງ ຊື່ເດີມ ທົດສອບ' }
      ]);
    },
    from: table => {
      assert.equal(table, 'Patients');
      return projectedQuery([{ Patient_ID: 'TEST-1', Title: ' ທ້າວ ', First_Name: 'ສົມໃຈ', Last_Name: 'ທົດສອບ' }]);
    }
  },
  patientsTable: 'Patients'
});
assert.deepEqual(await detailedDisplay.listDisplay(), [
  { ticket_number: 5, room: 4, patient_id: 'TEST-1', patient_name: 'ທ້າວ ສົມໃຈ ທົດສອບ' },
  { ticket_number: 2, room: 9, patient_id: 'TEST-2', patient_name: 'ນາງ ຊື່ເດີມ ທົດສອບ' }
]);
assert.deepEqual(displayQueries, [
  ['select', 'ticket_number,room,patient_id,patient_name,called_at'],
  ['eq', 'queue_status', 'called'],
  ['order', 'called_at', { ascending: false }],
  ['order', 'ticket_number', { ascending: false }],
  ['limit', 5],
  ['select', 'Patient_ID,Title,First_Name,Last_Name'],
  ['in', 'Patient_ID', ['TEST-1', 'TEST-2']]
]);

const restrictedDisplay = createOpdTicketBackend({
  client: {
    rpc: name => name === 'his_opd_queue_staff_list' ? projectedQuery([]) : { data: display },
    from: () => assert.fail('A TV user with no authorized called visits must not look up patient names')
  },
  patientsTable: 'Patients'
});
assert.deepEqual(await restrictedDisplay.listDisplay(), [{ ticket_number: 1, room: 2 }]);

const failedDetails = createOpdTicketBackend({
  client: {
    rpc: name => name === 'his_opd_queue_staff_list'
      ? projectedQuery(null, { code: '42703' }) : { data: display },
    from: () => assert.fail('A failed staff query must not look up patient names')
  },
  patientsTable: 'Patients'
});
assert.deepEqual(await failedDetails.listDisplay(), [{ ticket_number: 1, room: 2 }]);

const integrated = createOpdTicketBackend({ client: { rpc } });
assert.equal(await integrated.checkManagementAccess(), true);
await integrated.act({ ...patient, service_day: '2026-12-03' }, 'change_room', 9);
assert.deepEqual(calls.at(-1), {
  name: 'his_opd_queue_action',
  args: {
    p_visit_id: 'LOCAL-1', p_patient_id: 'TEST-1', p_action: 'change_room',
    p_room: 9, p_expected_room: 2, p_service_day: '2026-12-03'
  }
});
const hosted = createOpdTicketBackend({
  client: { rpc: async () => ({ error: { code: 'PGRST202' } }) }
});
assert.equal(await hosted.checkManagementAccess(), false);
await assert.rejects(hosted.act(patient, 'admit'), /QUEUE_READ_ONLY/);

const missing = { code: 'PGRST202' };
const filters = [];
const query = Object.fromEntries(['select', 'eq', 'gte', 'lt', 'order'].map(method => [
  method, (...args) => { filters.push([method, ...args]); return query; }
]));
query.limit = async limit => {
  assert.equal(limit, 200);
  return { data: [{
    Visit_ID: 'V', Patient_ID: 'P', Patient_Name: 'Sample', Department: 'Room 9',
    Date: '2026-12-03T18:00:00Z', Site: 'Onsite'
  }] };
};
const fallback = createOpdTicketBackend({
  client: { rpc: async () => ({ error: missing }), from: () => query },
  visitsTable: 'Visits',
  now: () => new Date('2026-12-03T17:30:00Z'),
});
assert.deepEqual(await fallback.listStaff(), [{
  visit_id: 'V', patient_id: 'P', patient_name: 'Sample', department: 'Room 9',
  triaged_at: '2026-12-03T18:00:00Z', site: 'Onsite', queue_status: 'pending'
}]);
assert.deepEqual(filters.slice(1, 4), [
  ['eq', 'Status', 'Waiting OPD'],
  ['gte', 'Date', '2026-12-03T17:00:00.000Z'],
  ['lt', 'Date', '2026-12-04T17:00:00.000Z'],
]);
assert.equal(await fallback.listDisplay(), null);
const denied = { code: '42501' };
await assert.rejects(createOpdTicketBackend({
  client: { rpc: async () => ({ error: denied }) }
}).listStaff(), error => error === denied);
console.log('OPD ticket route, server-authorized writes, TV projection and live read fallback passed');
