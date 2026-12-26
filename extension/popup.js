import { LANGUAGES, getLanguageByCode } from './languages.js';
import { DEFAULT_DICTIONARY, formatTranscript } from './formatter.js';

const els = {
  pill: document.getElementById('lock-pill'),
  btnA: document.getElementById('btn-a'),
  btnB: document.getElementById('btn-b'),
  selA: document.getElementById('sel-a'),
  selB: document.getElementById('sel-b'),
  btnSwap: document.getElementById('btn-swap'),
  btnRec: document.getElementById('btn-rec'),
  recLabel: document.getElementById('rec-label'),
  timer: document.getElementById('timer'),
  permBanner: document.getElementById('perm-banner'),
  btnEnableMic: document.getElementById('btn-enable-mic'),
  status: document.getElementById('status'),
  modes: Array.from(document.querySelectorAll('.mode-btn')),
  output: document.getElementById('output'),
  btnClear: document.getElementById('btn-clear'),
  btnCopy: document.getElementById('btn-copy'),
  btnInsert: document.getElementById('btn-insert'),
  btnOpenStudio: document.getElementById('btn-open-studio')
};

const STUDIO_URL = 'https://patp821.github.io/verbalock/';

const state = {
  slotA: 'en-US',
  slotB: 'es-ES',
  activeSlot: 'a',
  mode: 'raw',
  stripFillers: true,
  dictionary: [...DEFAULT_DICTIONARY],
  rawTranscript: '',
  recording: false,
  startedAt: 0,
  timerId: null,
  recognition: null
};

function activeLang() {
  return getLanguageByCode(state.activeSlot === 'a' ? state.slotA : state.slotB);
}

function populateSelects() {
  for (const sel of [els.selA, els.selB]) {
    sel.innerHTML = '';
    for (const lang of LANGUAGES) {
      const opt = document.createElement('option');
      opt.value = lang.bcp47;
      opt.textContent = `${lang.label} (${lang.bcp47})`;
      sel.appendChild(opt);
    }
  }
  els.selA.value = state.slotA;
  els.selB.value = state.slotB;
}

function render() {
  const langA = getLanguageByCode(state.slotA);
  const langB = getLanguageByCode(state.slotB);
  const current = activeLang();
  els.btnA.textContent = `A · ${langA.short}`;
  els.btnB.textContent = `B · ${langB.short}`;
  els.btnA.classList.toggle('active', state.activeSlot === 'a');
  els.btnB.classList.toggle('active', state.activeSlot === 'b');
  els.pill.textContent = current.bcp47.toUpperCase();
  for (const btn of els.modes) {
    btn.classList.toggle('active', btn.dataset.mode === state.mode);
  }
}

function persist() {
  chrome.storage.local.set({
    slotA: state.slotA,
    slotB: state.slotB,
    activeSlot: state.activeSlot,
    mode: state.mode,
    stripFillers: state.stripFillers
  });
}

function applyFormat() {
  if (!state.rawTranscript.trim()) return;
  els.output.value = formatTranscript(state.rawTranscript, state.mode, state.dictionary, {
    stripFillers: state.stripFillers,
    langCode: activeLang().bcp47
  });
}

function openPermissionPage() {
  if (chrome?.tabs?.create && chrome?.runtime?.getURL) {
    chrome.tabs.create({ url: chrome.runtime.getURL('permission.html') });
  }
}

async function getMicPermissionState() {
  try {
    if (!navigator.permissions?.query) return 'unknown';
    const res = await navigator.permissions.query({ name: 'microphone' });
    return res.state || 'unknown';
  } catch {
    return 'unknown';
  }
}

function setPermBannerVisible(visible) {
  if (els.permBanner) els.permBanner.hidden = !visible;
}

function stopDictation(statusOverride = '') {
  state.recording = false;
  clearInterval(state.timerId);
  if (state.recognition) {
    state.recognition.onend = null;
    try {
      state.recognition.stop();
    } catch {
      // ignore
    }
    state.recognition = null;
  }
  els.btnRec.classList.remove('recording');
  els.recLabel.textContent = 'Start Dictation';
  els.status.textContent = statusOverride || 'Stopped. Click Insert into page or Copy.';
}

async function startDictation() {
  const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Ctor) {
    els.status.textContent = 'SpeechRecognition unavailable here. Open the VoiceKeep web studio for local Whisper.';
    return;
  }

  // Chrome popups cannot show the mic permission prompt — route to permission.html once.
  const perm = await getMicPermissionState();
  if (perm === 'prompt' || perm === 'denied') {
    setPermBannerVisible(true);
    els.status.textContent =
      perm === 'denied'
        ? 'Microphone blocked for VoiceKeep. Click "Allow Microphone →" to fix it.'
        : 'One-time setup: opening a tab so Chrome can ask for microphone access…';
    if (perm === 'prompt') {
      openPermissionPage();
    }
    return;
  }

  setPermBannerVisible(false);
  const current = activeLang();
  const base = state.rawTranscript.trim();
  let committed = '';

  const rec = new Ctor();
  rec.lang = current.bcp47;
  rec.continuous = true;
  rec.interimResults = true;
  rec.maxAlternatives = 1;

  rec.onresult = (event) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const part = event.results[i][0]?.transcript || '';
      if (event.results[i].isFinal) {
        committed = committed ? `${committed} ${part.trim()}` : part.trim();
        state.rawTranscript = base ? `${base} ${committed}` : committed;
        applyFormat();
      } else {
        interim += part;
      }
    }
    els.status.textContent = interim ? `Listening (${current.bcp47}): ${interim}` : `Locked to ${current.label} (${current.bcp47})`;
  };

  rec.onerror = (e) => {
    if (e.error === 'no-speech' || e.error === 'aborted') return;
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
      setPermBannerVisible(true);
      stopDictation('Chrome blocked microphone inside the popup. Click "Allow Microphone →" above once.');
      return;
    }
    if (e.error === 'audio-capture') {
      stopDictation('No working microphone found. Check your input device and try again.');
      return;
    }
    els.status.textContent = `Speech notice: ${e.error}`;
  };

  rec.onend = () => {
    if (state.recording) {
      try {
        rec.start();
      } catch {
        stopDictation();
      }
    }
  };

  state.recognition = rec;
  state.recording = true;
  state.startedAt = Date.now();
  els.timer.textContent = '00:00';
  state.timerId = setInterval(() => {
    const s = Math.floor((Date.now() - state.startedAt) / 1000);
    els.timer.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }, 250);

  els.btnRec.classList.add('recording');
  els.recLabel.textContent = 'Stop';
  els.status.textContent = `Locked to ${current.label} (${current.bcp47}) — speaking…`;
  try {
    rec.start();
  } catch (err) {
    setPermBannerVisible(true);
    stopDictation(`Could not start mic (${err?.message || 'permission needed'}). Click "Allow Microphone →" above.`);
  }
}

async function insertIntoActiveTab() {
  const text = els.output.value.trim();
  if (!text) {
    els.status.textContent = 'Nothing to insert yet.';
    return;
  }
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error('No active tab');

    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['content.js']
    });
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (payload) => window.__voicekeepInsertText?.(payload),
      args: [text]
    });

    if (result?.ok) {
      els.status.textContent = `Inserted into ${result.target}.`;
    } else {
      await navigator.clipboard.writeText(text);
      els.status.textContent = 'No focused text box found — copied to clipboard instead.';
    }
  } catch {
    await navigator.clipboard.writeText(text);
    els.status.textContent = 'Page restricted — copied to clipboard instead.';
  }
}

function bind() {
  els.btnA.addEventListener('click', () => {
    state.activeSlot = 'a';
    persist();
    render();
  });
  els.btnB.addEventListener('click', () => {
    state.activeSlot = 'b';
    persist();
    render();
  });
  els.selA.addEventListener('change', (e) => {
    state.slotA = e.target.value;
    persist();
    render();
  });
  els.selB.addEventListener('change', (e) => {
    state.slotB = e.target.value;
    persist();
    render();
  });
  els.btnSwap.addEventListener('click', () => {
    state.activeSlot = state.activeSlot === 'a' ? 'b' : 'a';
    persist();
    render();
    applyFormat();
  });
  els.btnRec.addEventListener('click', () => {
    if (state.recording) stopDictation();
    else startDictation();
  });
  for (const btn of els.modes) {
    btn.addEventListener('click', () => {
      state.mode = btn.dataset.mode;
      persist();
      render();
      applyFormat();
    });
  }
  els.output.addEventListener('input', () => {
    state.rawTranscript = els.output.value;
  });
  els.btnClear.addEventListener('click', () => {
    state.rawTranscript = '';
    els.output.value = '';
    els.status.textContent = 'Cleared.';
  });
  els.btnCopy.addEventListener('click', async () => {
    await navigator.clipboard.writeText(els.output.value || '');
    els.status.textContent = 'Copied to clipboard.';
  });
  els.btnInsert.addEventListener('click', insertIntoActiveTab);
  els.btnEnableMic?.addEventListener('click', openPermissionPage);
  els.btnOpenStudio?.addEventListener('click', () => {
    chrome.tabs.create({ url: STUDIO_URL });
  });
}

chrome.storage.local.get(['slotA', 'slotB', 'activeSlot', 'mode', 'stripFillers'], async (stored) => {
  Object.assign(state, stored);
  populateSelects();
  render();
  bind();
  const perm = await getMicPermissionState();
  if (perm === 'prompt' || perm === 'denied') {
    setPermBannerVisible(true);
  }
});
