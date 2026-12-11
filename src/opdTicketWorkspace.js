import { mountOpdTicketMedia } from './opdTicketMedia.js';
import { mountQueueTvFullscreen, mountQueueTvPicker } from './opdTicketDisplay.js';
import { createQueueVoice, mountQueueVoiceSettings } from './opdTicketVoice.js';

const queueDay = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Vientiane', year: 'numeric', month: '2-digit', day: '2-digit'
});
const clockTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Vientiane', hour: '2-digit', minute: '2-digit', second: '2-digit'
});
const queueCallTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Vientiane', hour: '2-digit', minute: '2-digit'
});
const missingRpc = error => ['PGRST202', '42883'].includes(error?.code);
const tvQueueLimit = 5;
const tvPulseDuration = 4000;

export const ticketLabel = number => 'A' + String(number).padStart(3, '0');

export const isLoopbackHost = host => ['localhost', '127.0.0.1', '[::1]'].includes(host);
export function isLocalQueueEndpoint(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && isLoopbackHost(url.hostname) &&
      !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash;
  } catch {
    return false;
  }
}

export function buildOpdTicketPrintDocument({ queue_status, ticket_number }, printedAt = new Date()) {
  if (!['waiting', 'called'].includes(queue_status) || !Number.isSafeInteger(ticket_number) || ticket_number < 1) {
    return null;
  }
  const label = ticketLabel(ticket_number);
  const day = queueDay.format(printedAt).split('-').reverse().join('/');
  const time = queueCallTime.format(printedAt);
  const logoUrl = typeof window === 'undefined' ? '/luckxay-logo.jpg'
    : new URL('/luckxay-logo.jpg', window.location.origin).href;
  return `<!doctype html><html lang="lo"><head><meta charset="utf-8"><title>ບັດຄິວ ${label}</title>
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+Lao:wght@400;600;700&display=swap">
    <style>
      @page { size: 80mm 60mm; margin: 4mm; }
      body { margin: 0; text-align: center; color: #161616; font: 10pt/1.45 "Noto Sans Lao", "Lao UI", sans-serif; }
      main { box-sizing: border-box; max-width: 72mm; margin: 0 auto; padding: 2.5mm 4mm;
        border: 0.35mm solid currentColor; border-radius: 2mm; break-inside: avoid; }
      p { margin: 0; }
      .ticket-brand { display: grid; grid-template-columns: 16mm minmax(0, 1fr) 16mm; align-items: center;
        padding-bottom: 2mm; border-bottom: 0.25mm solid currentColor; }
      .ticket-brand img { grid-area: 1 / 1; display: block; width: 16mm; height: 13mm; object-fit: contain; }
      .ticket-brand div { grid-area: 1 / 2; }
      .ticket-brand p:first-child { font-size: 12pt; font-weight: 700; }
      strong { display: block; margin: 1.5mm 0 0.5mm; font-size: min(36pt, ${250 / label.length}pt);
        line-height: 1.1; font-weight: 700; font-variant-numeric: tabular-nums; }
      .ticket-details { font-size: 10pt; font-weight: 600; font-variant-numeric: tabular-nums; }
      footer { margin-top: 2mm; padding-top: 2mm; border-top: 0.25mm dashed currentColor; }
    </style></head>
    <body><main>
      <header class="ticket-brand">
        <img src="${logoUrl}" alt="">
        <div><p>ໂຮງໝໍ ຫຼັກໄຊ</p><p>ບັດຄິວ OPD</p></div>
      </header>
      <strong>${label}</strong>
      <p class="ticket-details">${day} · ${time}</p>
      <footer>ຂອບໃຈທີ່ມາໃຊ້ບໍລິການ</footer>
    </main></body></html>`;
}

export function createOpdTicketBackend({
  client, visitsTable, patientsTable, now = () => new Date()
}) {
  let mayManage = false;

  return {
    async checkManagementAccess() {
      mayManage = false;
      const { data, error } = await client.rpc('his_opd_queue_can_manage');
      if (error && !missingRpc(error) && error.code !== '42501') throw error;
      mayManage = !error && data === true;
      return mayManage;
    },
    async listStaff() {
      const { data, error } = await client.rpc('his_opd_queue_staff_list');
      if (!error) return data ?? [];
      if (!missingRpc(error)) throw error;

      const start = new Date(queueDay.format(now()) + 'T00:00:00+07:00');
      const end = new Date(start.getTime() + 86400000);
      const result = await client.from(visitsTable)
        .select('Visit_ID,Patient_ID,Patient_Name,Department,Date,Site')
        .eq('Status', 'Waiting OPD')
        .gte('Date', start.toISOString()).lt('Date', end.toISOString()).order('Date').limit(200);
      if (result.error) throw result.error;
      return (result.data ?? []).map(visit => ({
        visit_id: visit.Visit_ID, patient_id: visit.Patient_ID, patient_name: visit.Patient_Name,
        department: visit.Department, triaged_at: visit.Date, site: visit.Site, queue_status: 'pending'
      }));
    },

    async listRooms() {
      const { data, error } = await client.rpc('his_opd_queue_rooms');
      if (error) throw error;
      return data ?? [];
    },

    async listHistory(day, offset) {
      const { data, error } = await client.rpc('his_opd_queue_history', { p_service_day: day, p_offset: offset });
      if (missingRpc(error)) return null;
      if (error) throw error;
      return data ?? [];
    },

    async listDisplay(ticketNumber) {
      if (patientsTable) {
        const query = client.rpc('his_opd_queue_staff_list')
          .select('ticket_number,room,patient_id,patient_name,called_at')
          .eq('queue_status', 'called')
          .order('called_at', { ascending: false })
          .order('ticket_number', { ascending: false })
          .limit(tvQueueLimit);
        if (ticketNumber) query.eq('ticket_number', ticketNumber);
        const { data: called } = await query;
        if (called?.length) {
          const patientIds = [...new Set(called.map(row => row.patient_id))];
          const { data: patients } = await client.from(patientsTable)
            .select('Patient_ID,Title,First_Name,Last_Name').in('Patient_ID', patientIds);
          const names = new Map((patients ?? []).map(({ Patient_ID, Title, First_Name, Last_Name }) => {
            const name = [First_Name?.trim(), Last_Name?.trim()].filter(Boolean).join(' ');
            return [Patient_ID, name && [Title?.trim(), name].filter(Boolean).join(' ')];
          }));
          return called.map(({ ticket_number, room, patient_id, patient_name }) => ({
            ticket_number, room, patient_id, patient_name: names.get(patient_id) || patient_name
          }));
        }
      }
      const { data, error } = await client.rpc('his_opd_queue_display');
      if (missingRpc(error)) return null;
      if (error) throw error;
      return (data ?? []).map(({ ticket_number, room }) => ({ ticket_number, room }));
    },

    async act(visit, action, room = null) {
      if (!mayManage) throw new Error('QUEUE_READ_ONLY');
      const { data, error } = await client.rpc('his_opd_queue_action', {
        p_visit_id: visit.visit_id, p_patient_id: visit.patient_id, p_action: action, p_room: room,
        p_expected_room: action === 'change_room' ? visit.room : null, p_service_day: visit.service_day
      });
      if (error) throw error;
      return data;
    }
  };
}

function addCell(row, value, tag = 'td') {
  const cell = document.createElement(tag);
  cell.textContent = value;
  row.append(cell);
  return cell;
}

function actionButton(label, onClick, primary = false, icon) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn btn-sm ' + (primary ? 'btn-primary' : 'btn-outline-secondary');
  button.textContent = label;
  if (icon) {
    const glyph = document.createElement('i');
    glyph.className = 'fas ' + icon;
    glyph.setAttribute('aria-hidden', 'true');
    button.prepend(glyph);
  }
  button.addEventListener('click', onClick);
  return button;
}

function mountQueueHistory(section, backend, active, replayCall, selectCalledRoom) {
  const by = selector => section.querySelector(selector);
  const date = by('[data-queue-history-date]');
  const todayButton = by('[data-queue-history-day="today"]');
  const yesterdayButton = by('[data-queue-history-day="yesterday"]');
  const table = by('table');
  const actionHeader = by('[data-queue-history-actions]');
  const body = by('[data-queue-history-rows]');
  const status = by('[data-queue-history-status]');
  const pagination = by('[data-queue-history-pagination]');
  const previous = by('[data-queue-history-prev]');
  const next = by('[data-queue-history-next]');
  const range = by('[data-queue-history-range]');
  const pageSize = 50;
  let today = queueDay.format(new Date());
  let liveCalls = [];
  let access;
  let offset = 0;
  let request = 0;
  date.value = date.max = today;
  const yesterday = () => new Date(Date.parse(today) - 86400000).toISOString().slice(0, 10);

  function draw(entries, notice = '') {
    const manageToday = access && date.value === today;
    actionHeader.hidden = !manageToday;
    body.replaceChildren();
    for (const call of entries.slice(0, pageSize)) {
      const row = body.insertRow();
      addCell(row, ticketLabel(call.ticket_number), 'th').scope = 'row';
      const time = Date.parse(call.called_at);
      addCell(row, Number.isFinite(time) ? queueCallTime.format(time) : '—');
      addCell(row, call.patient_id || '—');
      addCell(row, call.patient_name || '—');
      addCell(row, call.room ?? '—');
      if (manageToday) {
        const label = ticketLabel(call.ticket_number);
        const actions = document.createElement('div');
        actions.className = 'queue-staff-group';
        const replay = actionButton('ເອີ້ນຄືນ', () => replayCall(call));
        replay.setAttribute('aria-label', 'ເອີ້ນຄືນ ' + label);
        const change = actionButton('ປ່ຽນຫ້ອງກວດ', () => selectCalledRoom(call));
        change.setAttribute('aria-label', 'ປ່ຽນຫ້ອງກວດ ' + label);
        actions.append(replay, change);
        row.insertCell().append(actions);
      }
    }
    table.hidden = !entries.length;
    status.textContent = notice || 'ບໍ່ມີການເອີ້ນຄິວໃນວັນທີນີ້';
    status.hidden = Boolean(entries.length);
    pagination.hidden = Boolean(notice) || (offset === 0 && entries.length <= pageSize);
    range.textContent = entries.length ? (offset + 1) + '–' + (offset + Math.min(pageSize, entries.length)) : '';
    previous.disabled = offset === 0;
    next.disabled = entries.length <= pageSize;
  }

  async function refresh() {
    const turn = ++request;
    const day = date.value;
    todayButton.setAttribute('aria-pressed', String(day === today));
    yesterdayButton.setAttribute('aria-pressed', String(day === yesterday()));
    if (access === undefined) return draw([], 'ກຳລັງໂຫຼດປະຫວັດ…');
    if (!access) return draw([], 'ຕ້ອງມີສິດຈັດການຄິວເພື່ອເບິ່ງປະຫວັດ');
    if (!day || !date.validity.valid) return draw([], 'ກະລຸນາເລືອກວັນທີທີ່ຖືກຕ້ອງ');
    if (day === today) {
      if (offset >= liveCalls.length) offset = Math.max(0, Math.floor((liveCalls.length - 1) / pageSize) * pageSize);
      return draw(liveCalls.slice(offset, offset + pageSize + 1));
    }
    draw([], 'ກຳລັງໂຫຼດປະຫວັດ…');
    try {
      const entries = await backend.listHistory(day, offset);
      if (!active() || turn !== request) return;
      if (entries === null) draw([], 'HIS ຍັງບໍ່ເປີດການເບິ່ງປະຫວັດຍ້ອນຫຼັງ');
      else draw(entries);
    } catch {
      if (active() && turn === request) draw([], 'ໂຫຼດປະຫວັດບໍ່ສຳເລັດ · ກະລຸນາໂຫຼດໜ້ານີ້ໃໝ່');
    }
  }

  function selectDay(day) {
    date.value = day;
    offset = 0;
    refresh();
  }
  date.onchange = () => selectDay(date.value);
  todayButton.onclick = () => selectDay(today);
  yesterdayButton.onclick = () => selectDay(yesterday());
  previous.onclick = () => { offset = Math.max(0, offset - pageSize); refresh(); };
  next.onclick = () => { offset += pageSize; refresh(); };

  return {
    update(calls, allowed) {
      const previousAccess = access;
      const newToday = queueDay.format(new Date());
      if (newToday !== today && date.value === today) {
        date.value = newToday;
        offset = 0;
      }
      today = date.max = newToday;
      access = allowed;
      liveCalls = calls;
      if (date.value === today || previousAccess !== access) refresh();
      yesterdayButton.setAttribute('aria-pressed', String(date.value === yesterday()));
    },
    stop() {
      request++;
      body.replaceChildren();
      table.hidden = pagination.hidden = true;
      status.hidden = false;
      status.textContent = 'ກຳລັງໂຫຼດປະຫວັດ…';
      date.onchange = todayButton.onclick = yesterdayButton.onclick = previous.onclick = next.onclick = null;
    }
  };
}

export function mountOpdTicketWorkspace(root, { backend, allowed, display, confirmExclude, fullscreen }) {
  const by = selector => root.querySelector(selector);
  const body = by('[data-queue-rows]');
  const status = by('[data-queue-status]');
  const queueChoice = by('[data-queue-choice]');
  const choiceDetails = by('[data-queue-choice-details]');
  const choiceActions = by('[data-queue-choice-actions]');
  let canManage;
  const drafts = new Map();
  let rows = [];
  let rooms;
  let signature;
  let stopped = false;
  let reading = null;
  let busy = false;
  let printFrame;
  let latestError = '';
  let displayConnected = false;
  const displayPulses = new Map();
  const tvCalls = typeof BroadcastChannel === 'function' ? new BroadcastChannel('his-opd-tv-calls') : null;
  let selectedVisitKey = '';

  const active = () => !stopped && allowed();
  if (display && tvCalls) tvCalls.onmessage = ({ data }) => {
    if (!active() || data?.service_day !== queueDay.format(new Date()) ||
      !Number.isSafeInteger(data.ticket_number) || data.ticket_number < 1 ||
      !Number.isSafeInteger(data.room) || data.room < 1) return;
    const matchesCall = row => row.ticket_number === data.ticket_number && row.room === data.room;
    const current = rows.find(matchesCall);
    if (current) {
      pulseDisplay(current, data.replay === true);
      return;
    }
    void backend.listDisplay(data.ticket_number).then(entries => {
      const entry = entries?.find(matchesCall);
      if (entry && active() && data.service_day === queueDay.format(new Date())) {
        pulseDisplay(entry, data.replay === true);
      }
    }).catch(() => {});
  };
  const history = display ? null : mountQueueHistory(by('[data-queue-history]'), backend, active, replayCall, selectCalledRoom);
  const voiceEnabled = !display && Boolean(by('[data-queue-voice-settings]:not([hidden])'));
  const voice = voiceEnabled ? createQueueVoice(by('[data-queue-voice-status]')) : null;
  const stopVoiceSettings = voice && mountQueueVoiceSettings(root, voice, active);
  const stopDisplay = display ? mountQueueTvFullscreen(root, fullscreen) : mountQueueTvPicker(root);
  const stopMedia = mountOpdTicketMedia(root, display, active);
  const clock = by('[data-queue-clock]');
  const updateClock = () => {
    const now = new Date();
    clock.dateTime = now.toISOString();
    clock.textContent = queueDay.format(now).split('-').reverse().join('/') + ' · ' + clockTime.format(now);
  };
  if (clock) updateClock();
  const clockInterval = clock ? setInterval(updateClock, 1000) : undefined;
  const offlineStatus = 'ໂຫຼດຄິວບໍ່ສຳເລັດ · ກຳລັງລອງໃໝ່';
  function message(value) {
    status.textContent = value;
    status.hidden = !value;
  }

  function empty(label, columns) {
    const row = body.insertRow();
    const cell = addCell(row, label);
    cell.colSpan = columns;
    cell.className = 'text-center text-body-secondary';
  }

  async function printTicket(visit) {
    if (!active() || busy) return;
    latestError = '';
    message('');
    let printable = visit;
    if (visit.queue_status === 'pending') {
      await mutate(async () => {
        const ticket = await backend.act(visit, 'admit');
        printable = { ...ticket, queue_status: ticket.status };
      });
    }
    const html = active() && buildOpdTicketPrintDocument(printable);
    if (!html) return;

    const frame = document.createElement('iframe');
    frame.hidden = true;
    frame.title = 'ພິມບັດຄິວ';
    frame.srcdoc = html;
    frame.addEventListener('load', async () => {
      try {
        const printWindow = frame.contentWindow;
        const printDocument = printWindow.document;
        const logo = printDocument.querySelector('img');
        if (!logo.naturalWidth) logo.remove();
        await printDocument.fonts.ready;
        if (!active() || !frame.isConnected) return;
        printWindow.addEventListener('afterprint', () => frame.remove(), { once: true });
        printWindow.print();
      } catch {
        frame.remove();
        if (active() && printFrame === frame) {
          latestError = 'ເປີດໜ້າພິມບໍ່ໄດ້ · ກະລຸນາລອງໃໝ່';
          message(latestError);
        }
      }
    }, { once: true });
    printFrame?.remove();
    printFrame = frame;
    root.append(frame);
  }

  const visitKey = visit => JSON.stringify([visit.visit_id, visit.patient_id]);

  function announceCall(call, audio, replay = false) {
    void voice?.announce(call, audio);
    tvCalls?.postMessage({ ticket_number: call.ticket_number, room: call.room,
      service_day: call.service_day ?? queueDay.format(new Date()), replay });
  }

  function replayCall(visit) {
    if (!active() || !canManage || busy) return;
    const audio = voice?.prepare();
    mutate(async () => {
      const current = (await backend.listStaff()).find(item => item.queue_status === 'called' &&
        item.service_day === visit.service_day && visitKey(item) === visitKey(visit));
      if (!current) throw new Error('QUEUE_CALL_EXPIRED');
      if (active()) announceCall(current, audio, true);
    }, 'ເອີ້ນຄືນບໍ່ສຳເລັດ · ກວດຄິວຂອງມື້ນີ້ແລ້ວລອງໃໝ່');
  }

  function selectCalledRoom(visit) {
    if (!active() || !canManage || busy) return;
    selectedVisitKey = visitKey(visit);
    drawStaff();
    choiceActions.querySelector('select')?.focus();
  }

  function drawQueueChoice(called) {
    const waiting = rows.filter(visit => visit.queue_status === 'waiting')
      .sort((left, right) => left.ticket_number - right.ticket_number);
    const pending = rows.filter(visit => visit.queue_status === 'pending');
    const groups = canManage ? [['ຄິວລໍຖ້າ', waiting], ['ລໍຖ້າເລືອກ', pending], ['ເອີ້ນແລ້ວ', called]]
      : [['ລໍຖ້າເລືອກ', pending]];
    const candidates = groups.flatMap(([, visits]) => visits);
    const selected = candidates.find(visit => visitKey(visit) === selectedVisitKey);
    if (!selected) selectedVisitKey = '';
    queueChoice.replaceChildren(new Option(candidates.length ? 'ເລືອກຄົນເຈັບ' : 'ບໍ່ມີຄິວໃຫ້ເລືອກ', ''));
    for (const [label, visits] of groups) {
      if (!visits.length) continue;
      const group = document.createElement('optgroup');
      group.label = label;
      for (const visit of visits) {
        const prefix = visit.ticket_number ? ticketLabel(visit.ticket_number) : visit.patient_id;
        group.append(new Option([prefix, visit.patient_name].filter(Boolean).join(' · '), visitKey(visit)));
      }
      queueChoice.append(group);
    }
    queueChoice.value = selectedVisitKey;
    queueChoice.disabled = busy || candidates.length === 0;
    const room = selected?.room ?? selected?.suggested_room;
    const destination = selected?.room ? 'ຫ້ອງກວດ ' + room : selected?.department || (room ? 'ຫ້ອງກວດ ' + room : '');
    const site = selected?.site?.trim();
    const details = selected ? [selected.patient_id && 'HN ' + selected.patient_id, destination,
      site && site.toLowerCase() !== 'in-site' ? site : ''].filter(Boolean).join(' · ') : '';
    if (choiceDetails.textContent !== details) choiceDetails.textContent = details;
    choiceDetails.hidden = !details;
    choiceActions.replaceChildren();
    choiceActions.hidden = !selected;
    if (!selected) return;
    if (canManage) {
      choiceActions.append(visitActions(selected));
      return;
    }
    choiceActions.textContent = 'ຂໍ້ມູນ HIS · ເບິ່ງຢ່າງດຽວ';
  }

  function visitActions(visit) {
    const group = document.createElement('div');
    group.className = 'queue-staff-actions';
    const pending = visit.queue_status === 'pending';
    const calling = visit.queue_status !== 'called';
    const ticket = pending ? '' : ticketLabel(visit.ticket_number);
    const key = visitKey(visit);
    const room = document.createElement('select');
    room.className = 'form-select form-select-sm';
    room.setAttribute('aria-label', ticket ? 'ຫ້ອງກວດ ' + ticket : 'ຫ້ອງກວດ');
    room.append(new Option(rooms.length ? 'ເລືອກຫ້ອງກວດ' : 'ບໍ່ພົບຫ້ອງກວດ', ''));
    for (const option of rooms) room.append(new Option(option.label, String(option.room)));
    if (visit.room && !rooms.some(option => option.room === visit.room)) {
      room.append(new Option(String(visit.room), String(visit.room)));
    }
    const draft = drafts.get(key);
    room.value = draft && draft.previous === visit.room ? draft.value : String(visit.room ?? visit.suggested_room ?? '');
    const label = calling ? (ticket ? 'ເອີ້ນ ' + ticket : 'ເອີ້ນຄິວ') : 'ບັນທຶກຫ້ອງໃໝ່';
    const button = actionButton(label, () => {
      if (!active() || busy) return;
      const selectedRoom = Number(room.value);
      const audio = voice?.prepare();
      mutate(async () => {
        if (pending) await backend.act(visit, 'admit');
        if (!active()) return;
        const saved = await backend.act(visit, calling ? 'call' : 'change_room', selectedRoom);
        if (active() && saved?.status === 'called') announceCall(saved, audio);
        drafts.delete(key);
      });
    }, calling);
    const updateButton = () => { button.disabled = !room.value || Number(room.value) === visit.room; };
    room.addEventListener('change', () => {
      drafts.set(key, { previous: visit.room, value: room.value });
      updateButton();
    });
    updateButton();
    const roomField = document.createElement('label');
    roomField.className = 'queue-room-field';
    const roomLabel = document.createElement('span');
    roomLabel.textContent = 'ຫ້ອງກວດ';
    roomField.append(roomLabel, room);
    const buttons = document.createElement('div');
    buttons.className = 'queue-staff-action-buttons';
    if (!calling) {
      const recallIcon = voiceEnabled ? 'fa-volume-up' : 'fa-redo';
      buttons.append(actionButton('ເອີ້ນຄືນ ' + ticket, () => replayCall(visit), true, recallIcon));
    }
    buttons.append(button, actionButton('ພິມບັດຄິວ', () => printTicket(visit), false, 'fa-print'));
    if (pending) buttons.append(actionButton('ບໍ່ເຂົ້າຄິວກວດ', () => mutate(async () => {
      if (await confirmExclude() && active()) await backend.act(visit, 'exclude');
    })));
    group.append(roomField, buttons);
    return group;
  }

  function drawStaff() {
    const called = rows.filter(row => row.queue_status === 'called')
      .sort((left, right) => Date.parse(right.called_at) - Date.parse(left.called_at) || right.ticket_number - left.ticket_number);
    drawQueueChoice(called);
    const latest = called[0];
    by('[data-queue-latest-summary]').hidden = !latest;
    by('[data-queue-latest-empty]').hidden = Boolean(latest);
    by('[data-queue-latest-number]').textContent = latest ? ticketLabel(latest.ticket_number) : '';
    by('[data-queue-latest-room]').textContent = latest?.room ?? '—';
    by('[data-queue-latest-name]').textContent = latest?.patient_name || '';
    by('[data-queue-latest-hn]').textContent = latest?.patient_id ? 'HN ' + latest.patient_id : '';
    by('[data-queue-latest-details]').hidden = !(latest?.patient_name || latest?.patient_id);
    history.update(called, canManage);
  }

  function pulseDisplay(call, replay = false) {
    const previous = displayPulses.get(call.ticket_number);
    if (previous?.room === call.room && !replay) {
      drawDisplay();
      return;
    }
    clearTimeout(previous?.timer);
    const timer = setTimeout(() => {
      displayPulses.delete(call.ticket_number);
      drawDisplay();
    }, tvPulseDuration);
    const pulse = { ...call, started: performance.now(), timer };
    displayPulses.set(call.ticket_number, pulse);
    drawDisplay();
  }

  function drawDisplay() {
    body.replaceChildren();
    const otherCalls = [...displayPulses.values()].filter(call => !rows.some(row => row.ticket_number === call.ticket_number));
    const visibleCalls = [...otherCalls.reverse(), ...rows].slice(0, tvQueueLimit);
    for (const [index, visit] of visibleCalls.entries()) {
      const row = body.insertRow();
      const pulse = displayPulses.get(visit.ticket_number);
      addCell(row, ticketLabel(visit.ticket_number), 'th').scope = 'row';
      addCell(row, visit.patient_id || '—');
      const name = addCell(row, visit.patient_name || '—');
      name.title = visit.patient_name || '';
      addCell(row, pulse?.room ?? visit.room);
      if (index === 0) row.classList.add('queue-tv-latest');
      if (pulse) {
        row.classList.add('queue-tv-pulse');
        // Polling can redraw the row without restarting an announcement already on screen.
        row.style.animationDelay = `-${performance.now() - pulse.started}ms`;
      }
    }
    if (!visibleCalls.length) empty(displayConnected ? 'ຍັງບໍ່ມີຄິວທີ່ເອີ້ນ' : 'ລໍຖ້າເຊື່ອມຄິວ HIS', 4);
  }

  function refresh() {
    if (!active()) return;
    if (reading) return reading;
    reading = (async () => {
      try {
        const [next, access] = await Promise.all([
          display ? backend.listDisplay() : backend.listStaff(),
          display ? false : canManage ?? backend.checkManagementAccess()
        ]);
        const roomOptions = access ? rooms ?? await backend.listRooms() : [];
        if (!active()) return;
        canManage = access;
        rooms = roomOptions;
        const localDay = queueDay.format(new Date());
        const nextSignature = JSON.stringify(display ? next : [next, access, roomOptions, localDay]);
        if (nextSignature !== signature) {
          const highlight = Boolean(signature && next?.length &&
            (rows[0]?.ticket_number !== next[0].ticket_number || rows[0]?.room !== next[0].room));
          rows = next ?? [];
          signature = nextSignature;
          if (display) {
            displayConnected = next !== null;
            if (highlight) pulseDisplay(rows[0]);
            else drawDisplay();
          } else {
            for (const key of drafts.keys()) {
              if (!rows.some(visit => visitKey(visit) === key)) drafts.delete(key);
            }
            drawStaff();
          }
        }
        message(latestError);
      } catch {
        if (!active()) return;
        if (display) {
          signature = undefined;
          rows = [];
          displayConnected = false;
          drawDisplay();
        }
        message(offlineStatus);
      } finally {
        reading = null;
      }
    })();
    return reading;
  }

  async function mutate(action, errorMessage = 'ບັນທຶກຄິວບໍ່ສຳເລັດ · ກວດລາຍການ ແລະ ລອງໃໝ່') {
    if (!active() || busy) return;
    busy = true;
    queueChoice.disabled = true;
    choiceActions.disabled = true;
    latestError = '';
    try {
      await reading;
      if (!active()) return;
      await action();
    } catch {
      rooms = undefined;
      canManage = undefined;
      latestError = errorMessage;
    } finally {
      if (active()) {
        signature = undefined;
        await refresh();
        if (active()) {
          queueChoice.disabled = queueChoice.options.length < 2;
          choiceActions.disabled = false;
        }
      }
      busy = false;
    }
  }

  if (!display) {
    choiceActions.disabled = false;
    queueChoice.onchange = () => {
      if (!active() || busy) {
        queueChoice.value = selectedVisitKey;
        return;
      }
      selectedVisitKey = queueChoice.value;
      drawStaff();
    };
  }
  message('ກຳລັງໂຫຼດຄິວ…');
  const interval = setInterval(() => {
    if (!active()) return stop();
    if (!busy && !document.hidden) refresh();
  }, display ? 3000 : 6000);
  refresh();

  function stop() {
    stopped = true;
    printFrame?.remove();
    clearInterval(interval);
    clearInterval(clockInterval);
    for (const pulse of displayPulses.values()) clearTimeout(pulse.timer);
    displayPulses.clear();
    tvCalls?.close();
    stopMedia();
    stopDisplay();
    stopVoiceSettings?.();
    voice?.stop();
    history?.stop();
    body?.replaceChildren();
    if (queueChoice) {
      queueChoice.onchange = null;
      rows = [];
      drawQueueChoice([]);
    }
  }
  return stop;
}
