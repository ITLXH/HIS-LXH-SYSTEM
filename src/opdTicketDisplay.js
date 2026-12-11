export function mountQueueTvPicker(root) {
  const open = root.querySelector('[data-queue-tv-link]');
  const dialog = root.querySelector('[data-queue-tv-picker]');
  const sources = dialog.querySelector('[data-queue-tv-screens]');
  const detect = dialog.querySelector('[data-queue-tv-detect]');
  const newWindow = dialog.querySelector('[data-queue-tv-new-window]');
  const status = dialog.querySelector('[data-queue-tv-picker-status]');
  let details;
  let stopped = false;

  function message(text) {
    status.textContent = text;
    status.hidden = !text;
  }

  function updateScreens() {
    const screens = (details?.screens ?? []).filter(screen => screen !== details.currentScreen);
    sources.replaceChildren(...screens.map((screen, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'queue-screen-source';
      const icon = document.createElement('i');
      icon.className = 'fas fa-tv';
      icon.setAttribute('aria-hidden', 'true');
      const label = document.createElement('span');
      label.textContent = screen.label || `ຈໍເສີມ ${index + 1}`;
      button.append(icon, label);
      button.onclick = () => openTv(screen);
      return button;
    }));
    message(screens.length ? '' : 'ຍັງບໍ່ພົບຈໍເສີມ');
  }

  async function detectScreens() {
    if (detect.disabled) return;
    if (!window.getScreenDetails) {
      message('ບຣາວເຊີນີ້ກວດຫາຈໍບໍ່ໄດ້ · ເປີດໜ້າຕ່າງແຍກເພື່ອຍ້າຍຈໍເອງ');
      return;
    }
    detect.disabled = true;
    message('ກຳລັງກວດຫາຈໍ…');
    try {
      const found = await window.getScreenDetails();
      if (stopped) return;
      if (details !== found) {
        details?.removeEventListener('screenschange', updateScreens);
        details?.removeEventListener('currentscreenchange', updateScreens);
        details = found;
        details.addEventListener('screenschange', updateScreens);
        details.addEventListener('currentscreenchange', updateScreens);
      }
      updateScreens();
    } catch {
      if (!stopped) message('ກວດຫາຈໍບໍ່ໄດ້ · ກວດສິດຂອງ Edge ຫຼືເປີດໜ້າຕ່າງແຍກ');
    } finally {
      if (!stopped) detect.disabled = false;
    }
  }

  detect.disabled = false;
  open.onclick = event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    updateScreens();
    dialog.showModal();
    if (!details && window.screen.isExtended) detectScreens();
  };
  detect.onclick = detectScreens;
  newWindow.onclick = () => openTv();

  function openTv(screen) {
    if (screen && (!details.screens.includes(screen) || screen === details.currentScreen)) return updateScreens();
    const url = new URL(open.href);
    url.searchParams.set('fullscreen', '1');
    const features = screen
      ? `popup,left=${screen.availLeft},top=${screen.availTop},width=${screen.availWidth},height=${screen.availHeight}`
      : 'popup';
    const preview = window.open(url.href, '_blank', features);
    if (!preview) {
      message('ເປີດຈໍບໍ່ໄດ້ · ອະນຸຍາດ pop-up ໃນ Edge ແລ້ວລອງໃໝ່');
      return;
    }
    preview.opener = null;
    dialog.close();
  }

  return () => {
    stopped = true;
    details?.removeEventListener('screenschange', updateScreens);
    details?.removeEventListener('currentscreenchange', updateScreens);
    open.onclick = detect.onclick = newWindow.onclick = null;
    sources.replaceChildren();
    dialog.close();
  };
}

export function mountQueueTvFullscreen(root, auto) {
  const button = root.querySelector('[data-queue-tv-fullscreen]');
  const enter = () => {
    if (document.fullscreenEnabled && document.fullscreenElement !== root) {
      root.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
    }
  };
  button.hidden = !document.fullscreenEnabled;
  button.onclick = enter;
  if (auto) enter();

  return () => {
    button.onclick = null;
    if (document.fullscreenElement === root) document.exitFullscreen().catch(() => {});
  };
}
