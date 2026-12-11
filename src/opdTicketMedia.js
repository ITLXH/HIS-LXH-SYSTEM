const promoKey = 'luckxay-queue-promo';
const isMedia = file => file instanceof Blob && file.size > 0 && /^(image|video)\//.test(file.type);
const slideSeconds = value => Math.min(120, Math.max(1, Math.round(Number(value) || 6)));

// Reuse the playlist stored by the previous queue screen on this browser origin.
function promoStorage(entries) {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open(promoKey, 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore('media');
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const transaction = db.transaction('media', entries ? 'readwrite' : 'readonly');
      const store = transaction.objectStore('media');
      const operation = entries ? store.put(entries, 'active') : store.get('active');
      transaction.oncomplete = () => { db.close(); resolve(operation.result); };
      transaction.onabort = () => { db.close(); reject(transaction.error); };
    };
  });
}

async function readPlaylist() {
  const value = await promoStorage();
  return (Array.isArray(value) ? value : [value])
    .map(entry => ({ file: entry?.file ?? entry, seconds: slideSeconds(entry?.seconds) }))
    .filter(entry => isMedia(entry.file));
}

function mediaElement(file) {
  if (file.type.startsWith('video/')) return Object.assign(document.createElement('video'), { muted: true });
  return Object.assign(document.createElement('img'), { alt: file.name || 'ສື່ໂຮງໝໍ' });
}

function mountPlaylist(mediaPanel, poster, active) {
  let generation = 0;
  let timer;
  let url;
  const clear = () => {
    clearTimeout(timer);
    mediaPanel.replaceChildren();
    mediaPanel.hidden = true;
    poster.hidden = false;
    if (url) URL.revokeObjectURL(url);
    url = undefined;
  };
  function show(entries, index, request, failures = 0) {
    if (request !== generation || !active()) return;
    clear();
    if (failures >= entries.length) return;
    const { file, seconds } = entries[index];
    const media = mediaElement(file);
    const current = () => active() && request === generation && media.parentNode === mediaPanel;
    const next = (failed = false) => {
      if (current()) show(entries, (index + 1) % entries.length, request, failed ? failures + 1 : 0);
    };
    const ready = () => {
      if (!current()) return;
      clearTimeout(timer);
      poster.hidden = true;
      mediaPanel.style.visibility = 'visible';
      if (media.tagName === 'IMG' && entries.length > 1) timer = setTimeout(next, seconds * 1000);
    };
    media.onerror = () => next(true);
    if (media.tagName === 'VIDEO') {
      media.autoplay = true;
      media.playsInline = true;
      media.loop = entries.length === 1;
      media.onplaying = ready;
      media.onended = () => next();
    } else {
      media.onload = ready;
    }
    timer = setTimeout(() => next(true), 12000);
    mediaPanel.style.visibility = 'hidden';
    mediaPanel.hidden = false;
    url = URL.createObjectURL(file);
    mediaPanel.append(media);
    media.src = url;
  }
  async function reload() {
    const request = ++generation;
    try { show(await readPlaylist(), 0, request); }
    catch { if (request === generation) clear(); }
  }
  const onStorage = event => { if (event.key === promoKey) reload(); };
  window.addEventListener('storage', onStorage);
  reload();
  return () => {
    generation++;
    window.removeEventListener('storage', onStorage);
    clear();
  };
}

export function mountOpdTicketMedia(root, display, active) {
  const find = id => root.querySelector('#' + id);
  if (display) return mountPlaylist(find('promoMedia'), find('promoPlaceholder'), active);

  const dialog = find('promoDialog');
  const open = find('promoSettings');
  const input = find('promoFile');
  const list = find('promoList');
  const preview = find('promoPreview');
  const prev = find('promoPrev');
  const next = find('promoNext');
  const publish = find('publishPromo');
  const status = find('promoStatus');
  let draft = [];
  let selected = 0;
  let previewUrl;
  let saving = false;

  function clearPreview() {
    preview.replaceChildren();
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = undefined;
  }

  function render() {
    clearPreview();
    selected = Math.max(0, Math.min(selected, draft.length - 1));
    const file = draft[selected]?.file;
    find('promoPreviewCount').textContent = file ? (selected + 1) + ' / ' + draft.length : '';
    find('promoPreviewName').textContent = file?.name ?? 'ຍັງບໍ່ມີສື່';
    prev.disabled = next.disabled = draft.length < 2;
    status.textContent = draft.length + ' ໄຟລ໌';
    publish.disabled = saving;
    list.replaceChildren(...draft.map((entry, index) => {
      const row = document.createElement('li');
      const title = document.createElement('strong');
      title.textContent = entry.file.name;
      const actions = document.createElement('div');
      actions.className = 'actions';
      function move(offset) {
        const to = index + offset;
        const [item] = draft.splice(index, 1);
        draft.splice(to, 0, item);
        selected = to;
      }
      for (const [symbol, label, action, disabled] of [
        ['▶', 'ລອງເບິ່ງ', () => { selected = index; }, false],
        ['↑', 'ຂຶ້ນ', () => move(-1), index === 0],
        ['↓', 'ລົງ', () => move(1), index === draft.length - 1],
        ['×', 'ເອົາອອກ', () => draft.splice(index, 1), false]
      ]) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn btn-sm btn-outline-primary';
        button.textContent = symbol;
        button.setAttribute('aria-label', label + ' ' + entry.file.name);
        if (symbol === '▶') button.setAttribute('aria-pressed', String(selected === index));
        button.disabled = disabled;
        button.onclick = () => { action(); render(); };
        actions.append(button);
      }
      if (entry.file.type.startsWith('image/')) {
        const label = document.createElement('label');
        label.textContent = 'ວິນາທີ ';
        const duration = document.createElement('input');
        Object.assign(duration, { type: 'number', min: 1, max: 120, value: entry.seconds });
        duration.onchange = () => { duration.value = entry.seconds = slideSeconds(duration.value); };
        label.append(duration);
        actions.append(label);
      }
      row.append(title, actions);
      return row;
    }));
    if (!file) return;
    const media = mediaElement(file);
    if (media.tagName === 'VIDEO') media.controls = true;
    media.onerror = () => { if (preview.contains(media)) status.textContent = 'ເປີດໄຟລ໌ບໍ່ໄດ້'; };
    previewUrl = URL.createObjectURL(file);
    preview.append(media);
    media.src = previewUrl;
  }

  open.onclick = async () => {
    open.disabled = true;
    try {
      const entries = await readPlaylist();
      if (!active()) return;
      draft = entries;
      selected = 0;
      render();
      dialog.showModal();
    } catch {
      if (active()) {
        status.textContent = 'ເປີດສື່ບໍ່ສຳເລັດ';
        publish.disabled = true;
        dialog.showModal();
      }
    } finally { open.disabled = false; }
  };
  dialog.onclose = clearPreview;
  input.onchange = () => {
    draft.push(...Array.from(input.files).filter(isMedia).map(file => ({ file, seconds: 6 })));
    input.value = '';
    render();
  };
  prev.onclick = () => { selected = (selected + draft.length - 1) % draft.length; render(); };
  next.onclick = () => { selected = (selected + 1) % draft.length; render(); };
  publish.onclick = async () => {
    if (!active() || saving) return;
    saving = true;
    publish.disabled = true;
    try {
      await promoStorage(draft.map(entry => ({ ...entry })));
      localStorage.setItem(promoKey, crypto.randomUUID());
      status.textContent = 'ບັນທຶກຊຸດສື່ສຳເລັດ';
    } catch { status.textContent = 'ບັນທຶກສື່ບໍ່ສຳເລັດ'; }
    finally { saving = publish.disabled = false; }
  };
  return () => {
    dialog.close();
    dialog.onclose = input.onchange = open.onclick = prev.onclick = next.onclick = publish.onclick = null;
    clearPreview();
    list.replaceChildren();
  };
}
