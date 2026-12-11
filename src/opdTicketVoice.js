export const queueVoicePhrases = Object.freeze({
  ticket: 'ຂໍເຊີນຄິວ ເອ',
  0: 'ສູນ', 1: 'ໜຶ່ງ', 2: 'ສອງ', 3: 'ສາມ', 4: 'ສີ່', 5: 'ຫ້າ',
  6: 'ຫົກ', 7: 'ເຈັດ', 8: 'ແປດ', 9: 'ເກົ້າ',
  room: 'ເຂົ້າຫ້ອງກວດເບີ',
  thanks: 'ຂອບໃຈ'
});

export function queueVoiceClips({ ticket_number, room }) {
  if (!Number.isSafeInteger(ticket_number) || ticket_number < 1 || !Number.isSafeInteger(room) || room < 1) return [];
  return ['ticket', ...String(ticket_number).padStart(3, '0'), 'room', ...String(room), 'thanks'];
}

const voiceStyleKey = 'his.opd.queueVoiceStyle';
const voiceStyles = {
  standard: {},
  gentle: { rate: 0.9 },
  brisk: { rate: 1.1 },
  clear: { digitGap: 0.12, phraseGap: 0.28 },
  chime: { tones: [523, 659, 784] }
};
const voiceProfiles = Object.freeze({
  ...voiceStyles,
  ...Object.fromEntries(Object.entries(voiceStyles).map(([key, style]) =>
    [`chanthavong-${key}`, { ...style, directory: 'lo-chanthavong' }])),
  formal: {
    clips: { ticket: 'formal-ticket', room: 'formal-room' },
    tones: [660, 880], bellWave: 'triangle', digitRate: 1.03, digitGap: 0.045, phraseGap: 0.32
  }
});

function selectedVoiceStyle() {
  try {
    const style = localStorage.getItem(voiceStyleKey);
    if (Object.hasOwn(voiceProfiles, style)) return style;
  } catch {
    // Audio remains available when browser storage is disabled.
  }
  return 'standard';
}

function message(status, text = '') {
  status.textContent = text;
  status.hidden = !text;
}

export function createQueueVoice(status) {
  let context;
  const clipCache = new Map();
  let nextStart = 0;
  let preview;

  function stopPreview() {
    preview?.output?.disconnect();
    preview = undefined;
  }

  function stop() {
    stopPreview();
    const audio = context;
    context = undefined;
    clipCache.clear();
    nextStart = 0;
    audio?.close().catch(() => {});
  }

  function chime(start, output, tones, wave) {
    for (const [index, pitch] of tones.entries()) {
      const at = start + index * 0.19;
      const note = context.createOscillator();
      const gain = context.createGain();
      note.type = wave;
      note.frequency.value = pitch;
      gain.gain.setValueAtTime(0.001, at);
      gain.gain.exponentialRampToValueAtTime(0.12, at + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.25);
      note.connect(gain).connect(output);
      note.start(at);
      note.stop(at + 0.26);
    }
  }

  async function prepare(style = selectedVoiceStyle()) {
    try {
      const profile = voiceProfiles[style];
      const directory = profile.directory ?? 'lo';
      const audio = context ??= new AudioContext();
      const running = audio.resume();
      const buffers = Promise.all(Object.keys(queueVoicePhrases).map(async key => {
        const url = `/queue-voice/${directory}/${profile.clips?.[key] ?? key}.mp3`;
        if (!clipCache.has(url)) {
          const loading = fetch(url, { signal: AbortSignal.timeout(4000) }).then(async response => {
            if (!response.ok) throw new Error('Queue voice clip unavailable');
            return audio.decodeAudioData(await response.arrayBuffer());
          }).catch(error => {
            if (context === audio) clipCache.delete(url);
            throw error;
          });
          clipCache.set(url, loading);
        }
        return [key, await clipCache.get(url)];
      })).then(Object.fromEntries).catch(() => null);
      await running;
      return { audio, buffers, profile };
    } catch {
      return null;
    }
  }

  async function play(call, prepared, feedback, sample) {
    const clips = queueVoiceClips(call);
    if (!clips.length) return;
    try {
      const ready = await prepared;
      if (!ready) throw new Error('Audio unavailable');
      const { rate = 1, digitRate = 1.08, digitGap = 0.02, phraseGap = 0.18,
        tones = [784, 587], bellWave = 'sine' } = ready.profile;
      const buffers = await ready.buffers;
      if (ready.audio !== context || (sample && preview !== sample)) return;
      if (sample && nextStart > context.currentTime) {
        message(feedback, 'ກຳລັງເອີ້ນຄິວ · ລໍຖ້າສຽງຈົບແລ້ວລອງໃໝ່');
        return;
      }
      const output = sample ? context.createGain() : context.destination;
      if (sample) {
        sample.output = output;
        output.connect(context.destination);
      }
      const start = Math.max(context.currentTime + 0.03, nextStart);
      chime(start, output, tones, bellWave);
      let at = start + 0.38 + (tones.length - 1) * 0.19;
      for (const [index, key] of (buffers ? clips : []).entries()) {
        const source = context.createBufferSource();
        source.buffer = buffers[key];
        source.playbackRate.value = rate * (key.length === 1 ? digitRate : 1);
        source.connect(output);
        source.start(at);
        const next = clips[index + 1];
        const gap = ['room', 'thanks'].includes(next) ? phraseGap : digitGap;
        at += source.buffer.duration / source.playbackRate.value + gap;
      }
      if (!sample) nextStart = at + 0.28;
      message(feedback, buffers ? '' : 'ມີສຽງກະດິ່ງ · ຊຸດສຽງອ່ານໂຫຼດບໍ່ໄດ້');
    } catch {
      if (!sample || preview === sample) {
        message(feedback, 'ຫຼິ້ນສຽງເອີ້ນຄິວບໍ່ໄດ້ · ກວດສຽງຂອງບຣາວເຊີ');
      }
    }
  }

  function announce(call, prepared) {
    stopPreview();
    return play(call, prepared, status);
  }

  function testVoice(style, feedback) {
    stopPreview();
    const sample = preview = {};
    message(feedback, 'ກຳລັງກຽມສຽງຕົວຢ່າງ…');
    void play({ ticket_number: 1, room: 2 }, prepare(style), feedback, sample);
  }

  return { prepare, announce, testVoice, stopPreview, stop };
}

export function mountQueueVoiceSettings(root, voice, active) {
  const open = root.querySelector('[data-queue-voice-settings]');
  const dialog = root.querySelector('[data-queue-voice-dialog]');
  const form = dialog.querySelector('[data-queue-voice-form]');
  const select = form.elements.namedItem('voiceStyle');
  const test = form.querySelector('[data-queue-voice-preview]');
  const status = form.querySelector('[data-queue-voice-preview-status]');

  open.onclick = () => {
    if (!active()) return;
    select.value = selectedVoiceStyle();
    message(status);
    dialog.showModal();
  };
  select.onchange = () => {
    voice.stopPreview();
    message(status);
  };
  test.onclick = () => {
    if (active() && Object.hasOwn(voiceProfiles, select.value)) voice.testVoice(select.value, status);
  };
  form.onsubmit = event => {
    event.preventDefault();
    if (!active() || !Object.hasOwn(voiceProfiles, select.value)) return;
    try {
      localStorage.setItem(voiceStyleKey, select.value);
      voice.stopPreview();
      dialog.close();
    } catch {
      message(status, 'ບັນທຶກສຽງບໍ່ໄດ້ · ກວດການຕັ້ງຄ່າບຣາວເຊີ');
    }
  };
  dialog.onclose = voice.stopPreview;

  return () => {
    open.onclick = form.onsubmit = test.onclick = select.onchange = dialog.onclose = null;
    dialog.close();
  };
}
