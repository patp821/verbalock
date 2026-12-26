import { LANGUAGES, getLanguageByCode } from './languages.js';
import {
  DEFAULT_DICTIONARY,
  FORMAT_MODES,
  countWords,
  formatTranscript
} from './formatter.js';
import {
  clearVault,
  deleteRecording,
  formatBytes,
  formatDuration,
  listRecordings,
  saveRecording,
  updateRecording
} from './vault.js';
import {
  LocalWhisperEngine,
  createLockedSpeechSession,
  getSpeechRecognitionCtor
} from './engines.js';
import { BILLING_CONFIG, isLiveBillingConfigured, isPayPalActive } from './config.js';
import {
  checkUnlockRedirect,
  clearProState,
  getProState,
  launchCheckout,
  refreshProToken,
  restoreProByEmail
} from './billing.js';

const STORAGE_KEYS = {
  slotA: 'steadyvoice_slot_a_v2',
  slotB: 'steadyvoice_slot_b_v2',
  slotBPicked: 'steadyvoice_slot_b_picked_v2',
  activeSlot: 'steadyvoice_active_slot_v2',
  engine: 'steadyvoice_engine',
  mode: 'steadyvoice_mode',
  dictionary: 'steadyvoice_dictionary',
  stripFillers: 'steadyvoice_strip_fillers'
};

const whisperEngine = new LocalWhisperEngine();

const state = {
  slotA: localStorage.getItem(STORAGE_KEYS.slotA) || 'en-US',
  slotB: localStorage.getItem(STORAGE_KEYS.slotB) || 'es-ES',
  slotBPicked: localStorage.getItem(STORAGE_KEYS.slotBPicked) === 'true',
  activeSlot: localStorage.getItem(STORAGE_KEYS.activeSlot) || 'a',
  rollerTimer: null,
  rollerIndex: 0,
  rollerPaused: false,
  engine: localStorage.getItem(STORAGE_KEYS.engine) || 'whisper',
  mode: localStorage.getItem(STORAGE_KEYS.mode) || 'raw',
  stripFillers: localStorage.getItem(STORAGE_KEYS.stripFillers) !== 'false',
  dictionary: loadDictionary(),
  rawTranscript: '',
  isRecording: false,
  holdActive: false,
  recordStartedAt: 0,
  timerId: null,
  chunks: [],
  chunkBytes: 0,
  mediaRecorder: null,
  mediaStream: null,
  audioContext: null,
  analyser: null,
  waveformFrame: null,
  speechSession: null,
  liveCommitted: '',
  liveInterim: '',
  objectUrls: new Map(),
  pro: getProState()
};

const els = {
  slotAWrap: document.getElementById('lang-slot-a'),
  slotBWrap: document.getElementById('lang-slot-b'),
  btnSelectA: document.getElementById('btn-select-slot-a'),
  btnSelectB: document.getElementById('btn-select-slot-b'),
  slotALabel: document.getElementById('slot-a-label'),
  slotACode: document.getElementById('slot-a-code'),
  slotBLabel: document.getElementById('slot-b-label'),
  slotBCode: document.getElementById('slot-b-code'),
  slotBRoller: document.getElementById('slot-b-roller'),
  selectA: document.getElementById('select-lang-a'),
  selectB: document.getElementById('select-lang-b'),
  btnSwap: document.getElementById('btn-swap-lang'),
  lockText: document.getElementById('lock-indicator-text'),
  headerPrivacy: document.getElementById('header-privacy-status'),
  btnOpenPro: document.getElementById('btn-open-pro'),

  engineWhisper: document.getElementById('engine-whisper'),
  engineBrowser: document.getElementById('engine-browser'),
  whisperControls: document.getElementById('whisper-controls'),
  whisperModelSelect: document.getElementById('whisper-model-select'),
  btnLoadModel: document.getElementById('btn-load-model'),
  engineNote: document.getElementById('engine-note'),
  progressWrap: document.getElementById('model-progress-wrap'),
  progressFill: document.getElementById('model-progress-fill'),
  progressLabel: document.getElementById('model-progress-label'),

  btnRecord: document.getElementById('btn-record'),
  btnRecordLabel: document.getElementById('btn-record-label'),
  btnHold: document.getElementById('btn-hold-talk'),
  audioFileInput: document.getElementById('audio-file-input'),
  waveformCanvas: document.getElementById('waveform-canvas'),
  recTimer: document.getElementById('rec-timer'),
  recBytes: document.getElementById('rec-bytes'),
  statusBanner: document.getElementById('status-banner'),
  statusMessage: document.getElementById('status-message'),

  modeButtons: Array.from(document.querySelectorAll('.mode-btn')),
  btnToggleDict: document.getElementById('btn-toggle-dict'),
  dictDrawer: document.getElementById('dict-drawer'),
  dictCount: document.getElementById('dict-count'),
  toggleFillers: document.getElementById('toggle-fillers'),
  dictForm: document.getElementById('dict-form'),
  dictFrom: document.getElementById('dict-from'),
  dictTo: document.getElementById('dict-to'),
  dictList: document.getElementById('dict-list'),
  btnLoadSample: document.getElementById('btn-load-sample'),
  btnClearText: document.getElementById('btn-clear-text'),

  transcriptOutput: document.getElementById('transcript-output'),
  interimBar: document.getElementById('interim-bar'),
  interimText: document.getElementById('interim-text'),
  wordCount: document.getElementById('word-count'),
  activeModeHint: document.getElementById('active-mode-hint'),
  btnDownloadTxt: document.getElementById('btn-download-txt'),
  btnDownloadMd: document.getElementById('btn-download-md'),
  btnCopyText: document.getElementById('btn-copy-text'),

  vaultSummary: document.getElementById('vault-summary'),
  vaultList: document.getElementById('vault-list'),
  btnBatchExport: document.getElementById('btn-batch-export'),
  btnClearVault: document.getElementById('btn-clear-vault'),

  btnPricingBuyPro: document.getElementById('btn-pricing-buy-pro'),
  btnPricingRestore: document.getElementById('btn-pricing-restore'),
  proModal: document.getElementById('pro-modal'),
  btnClosePro: document.getElementById('btn-close-pro'),
  proModeNote: document.getElementById('pro-mode-note'),
  proActivePanel: document.getElementById('pro-active-panel'),
  proActiveBadge: document.getElementById('pro-active-badge'),
  proActiveEmail: document.getElementById('pro-active-email'),
  btnDeactivatePro: document.getElementById('btn-deactivate-pro'),
  proCheckoutPanel: document.getElementById('pro-checkout-panel'),
  proEmailInput: document.getElementById('pro-email-input'),
  btnLaunchCheckout: document.getElementById('btn-launch-checkout'),
  btnRestoreEmail: document.getElementById('btn-restore-email'),
  proModalStatus: document.getElementById('pro-modal-status'),

  toast: document.getElementById('toast')
};

function loadDictionary() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.dictionary);
    if (!raw) return [...DEFAULT_DICTIONARY];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [...DEFAULT_DICTIONARY];
  } catch {
    return [...DEFAULT_DICTIONARY];
  }
}

function saveDictionary() {
  localStorage.setItem(STORAGE_KEYS.dictionary, JSON.stringify(state.dictionary));
}

function getActiveLanguage() {
  const code = state.activeSlot === 'a' ? state.slotA : state.slotB;
  return getLanguageByCode(code);
}

function showToast(message) {
  els.toast.textContent = message;
  els.toast.hidden = false;
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    els.toast.hidden = true;
  }, 2400);
}

function setStatus(message, tone = 'neutral') {
  els.statusMessage.textContent = message;
  els.statusBanner.classList.remove('error', 'success');
  if (tone === 'error' || tone === 'success') {
    els.statusBanner.classList.add(tone);
  }
}

function populateLanguageSelects() {
  for (const select of [els.selectA, els.selectB]) {
    select.innerHTML = '';
    for (const lang of LANGUAGES) {
      const option = document.createElement('option');
      option.value = lang.bcp47;
      option.textContent = `${lang.label} — ${lang.native} (${lang.bcp47})`;
      select.appendChild(option);
    }
  }
  els.selectA.value = state.slotA;
  els.selectB.value = state.slotB;
}

function getRollerLanguages() {
  return LANGUAGES.filter((lang) => lang.bcp47 !== state.slotA);
}

function setSlotBDisplay(lang, animate = false) {
  const roller = els.slotBRoller;
  if (!roller) return;
  const current = roller.querySelector('.lang-roller-item.is-current');

  if (!animate || !current) {
    roller.innerHTML = '';
    const item = document.createElement('span');
    item.className = 'lang-roller-item is-current';
    item.id = 'slot-b-item';
    item.innerHTML = `<span class="slot-label" id="slot-b-label">${escapeHtml(lang.native)}</span><span class="slot-code mono" id="slot-b-code">${escapeHtml(lang.bcp47)}</span>`;
    roller.appendChild(item);
    return;
  }

  const next = document.createElement('span');
  next.className = 'lang-roller-item entering';
  next.innerHTML = `<span class="slot-label">${escapeHtml(lang.native)}</span><span class="slot-code mono">${escapeHtml(lang.bcp47)}</span>`;
  roller.appendChild(next);

  // Trigger smooth vertical roll on next frame
  requestAnimationFrame(() => {
    current.classList.remove('is-current');
    current.classList.add('exiting');
    next.classList.remove('entering');
    next.classList.add('is-current');
    next.id = 'slot-b-item';
  });

  setTimeout(() => {
    current.remove();
  }, 560);
}

function stopLanguageRoller() {
  if (state.rollerTimer) {
    clearInterval(state.rollerTimer);
    state.rollerTimer = null;
  }
}

function startLanguageRoller() {
  stopLanguageRoller();
  if (state.slotBPicked || state.activeSlot === 'b') return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

  const list = getRollerLanguages();
  if (list.length < 2) return;
  const currentIdx = list.findIndex((l) => l.bcp47 === state.slotB);
  state.rollerIndex = currentIdx >= 0 ? currentIdx : 0;

  state.rollerTimer = setInterval(() => {
    if (state.rollerPaused || state.slotBPicked || state.activeSlot === 'b' || document.hidden) return;
    const pool = getRollerLanguages();
    if (pool.length < 2) return;
    state.rollerIndex = (state.rollerIndex + 1) % pool.length;
    const nextLang = pool[state.rollerIndex];
    state.slotB = nextLang.bcp47;
    els.selectB.value = nextLang.bcp47;
    setSlotBDisplay(nextLang, true);
  }, 2200);
}

function lockSlotB(code = state.slotB) {
  state.slotB = code;
  state.slotBPicked = true;
  localStorage.setItem(STORAGE_KEYS.slotB, code);
  localStorage.setItem(STORAGE_KEYS.slotBPicked, 'true');
  els.selectB.value = code;
  stopLanguageRoller();
}

function renderLanguageState() {
  const langA = getLanguageByCode(state.slotA);
  const langB = getLanguageByCode(state.slotB);
  const active = getActiveLanguage();

  els.slotALabel.textContent = langA.label;
  els.slotACode.textContent = langA.bcp47;
  setSlotBDisplay(langB, false);

  const isA = state.activeSlot === 'a';
  els.btnSelectA.classList.toggle('active', isA);
  els.btnSelectA.setAttribute('aria-pressed', String(isA));
  els.slotAWrap.classList.toggle('active-slot', isA);

  els.btnSelectB.classList.toggle('active', !isA);
  els.btnSelectB.setAttribute('aria-pressed', String(!isA));
  els.slotBWrap.classList.toggle('active-slot', !isA);

  els.lockText.textContent = `LOCKED: ${active.bcp47}`;
}

function renderEngineState() {
  const isWhisper = state.engine === 'whisper';
  els.engineWhisper.classList.toggle('active', isWhisper);
  els.engineWhisper.setAttribute('aria-selected', String(isWhisper));
  els.engineBrowser.classList.toggle('active', !isWhisper);
  els.engineBrowser.setAttribute('aria-selected', String(!isWhisper));

  els.whisperControls.hidden = !isWhisper;
  els.engineNote.classList.toggle('warning', !isWhisper);

  if (isWhisper) {
    els.engineNote.textContent = whisperEngine.ready
      ? `Local Whisper ready (${whisperEngine.modelId.split('/').pop()} on ${whisperEngine.device?.toUpperCase() || 'WASM'}). Zero audio leaves this device.`
      : 'Audio stays strictly on your device. Click "Load model locally" once to cache Whisper in your browser.';
    els.headerPrivacy.innerHTML = '<span class="status-dot local" aria-hidden="true"></span><span class="mono">ON-DEVICE</span>';
  } else {
    const supported = Boolean(getSpeechRecognitionCtor());
    els.engineNote.textContent = supported
      ? 'Instant streaming dictation with hard BCP-47 language lock. Note: Chrome’s built-in SpeechRecognition uses Google servers for audio, though recordings are still saved locally in your Vault.'
      : 'This browser does not support Web SpeechRecognition. Switch to Local Whisper (100% on-device) for universal support.';
    els.headerPrivacy.innerHTML = '<span class="status-dot" aria-hidden="true"></span><span class="mono">BROWSER LIVE</span>';
  }
}

function renderDictionary() {
  els.dictCount.textContent = String(state.dictionary.length);
  els.toggleFillers.checked = state.stripFillers;
  els.dictList.innerHTML = '';

  state.dictionary.forEach((entry, index) => {
    const chip = document.createElement('span');
    chip.className = 'dict-chip';
    chip.innerHTML = `<span class="mono">${escapeHtml(entry.from)}</span> → <strong>${escapeHtml(entry.to)}</strong>`;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('aria-label', `Remove ${entry.from}`);
    btn.textContent = '×';
    btn.addEventListener('click', () => {
      state.dictionary.splice(index, 1);
      saveDictionary();
      renderDictionary();
      applyCurrentFormat();
    });
    chip.appendChild(btn);
    els.dictList.appendChild(chip);
  });
}

function renderModes() {
  for (const btn of els.modeButtons) {
    btn.classList.toggle('active', btn.dataset.mode === state.mode);
  }
  const activeMode = FORMAT_MODES.find((m) => m.id === state.mode) || FORMAT_MODES[0];
  els.activeModeHint.textContent = activeMode.hint;
}

function applyCurrentFormat() {
  if (!state.rawTranscript.trim()) {
    updateWordCount();
    return;
  }
  const active = getActiveLanguage();
  els.transcriptOutput.value = formatTranscript(state.rawTranscript, state.mode, state.dictionary, {
    stripFillers: state.stripFillers,
    langCode: active.bcp47
  });
  updateWordCount();
}

function updateWordCount() {
  const words = countWords(els.transcriptOutput.value);
  els.wordCount.textContent = `${words} ${words === 1 ? 'word' : 'words'}`;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* Waveform drawing (live Web Audio API analyser + calm resting baseline) */
function drawIdleWaveform() {
  const canvas = els.waveformCanvas;
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  ctx.clearRect(0, 0, width, height);
  ctx.strokeStyle = 'rgba(22, 21, 19, 0.16)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  const mid = height / 2;
  for (let x = 0; x < width; x += 6) {
    const barH = 3;
    ctx.moveTo(x, mid - barH);
    ctx.lineTo(x, mid + barH);
  }
  ctx.stroke();
}

function startWaveformLoop() {
  const canvas = els.waveformCanvas;
  const ctx = canvas.getContext('2d');
  const bufferLength = state.analyser.frequencyBinCount;
  const dataArray = new Uint8Array(bufferLength);

  const render = () => {
    if (!state.isRecording) {
      drawIdleWaveform();
      return;
    }
    state.waveformFrame = requestAnimationFrame(render);
    state.analyser.getByteTimeDomainData(dataArray);

    const { width, height } = canvas;
    ctx.clearRect(0, 0, width, height);
    const barCount = Math.floor(width / 6);
    const mid = height / 2;
    const step = Math.max(1, Math.floor(bufferLength / barCount));

    ctx.strokeStyle = '#d94126';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();

    for (let i = 0; i < barCount; i++) {
      let peak = 0;
      for (let j = 0; j < step; j++) {
        const idx = i * step + j;
        if (idx >= bufferLength) break;
        const deviation = Math.abs(dataArray[idx] - 128) / 128;
        if (deviation > peak) peak = deviation;
      }
      const barH = Math.max(3, Math.min(mid - 3, peak * height * 1.45));
      const x = i * 6 + 3;
      ctx.moveTo(x, mid - barH);
      ctx.lineTo(x, mid + barH);
    }
    ctx.stroke();
  };

  render();
}

function pickSupportedMimeType() {
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus'
  ];
  if (typeof MediaRecorder === 'undefined') return '';
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return '';
}

async function handleLoadModel() {
  const modelId = els.whisperModelSelect.value;
  els.btnLoadModel.disabled = true;
  els.btnLoadModel.textContent = 'Loading…';
  els.progressWrap.hidden = false;
  els.progressFill.style.width = '5%';
  els.progressLabel.textContent = 'Downloading & caching Whisper locally…';
  setStatus('Loading on-device Whisper model into browser cache…');

  try {
    const info = await whisperEngine.loadModel(modelId, {
      onStatus: (msg) => {
        els.progressLabel.textContent = msg;
      },
      onProgress: (p) => {
        if (p && typeof p.progress === 'number') {
          const pct = Math.min(100, Math.max(2, Math.round(p.progress)));
          els.progressFill.style.width = `${pct}%`;
          const fileName = p.file ? ` · ${p.file.split('/').pop()}` : '';
          els.progressLabel.textContent = `${pct}%${fileName}`;
        }
      }
    });

    els.progressFill.style.width = '100%';
    els.progressLabel.textContent = `Cached locally (${info.device.toUpperCase()})`;
    els.btnLoadModel.textContent = 'Model ready';
    setStatus(`Local Whisper ready on ${info.device.toUpperCase()}. All transcription now runs 100% offline.`, 'success');
    renderEngineState();
    setTimeout(() => {
      els.progressWrap.hidden = true;
    }, 1800);
  } catch (err) {
    els.progressWrap.hidden = true;
    els.btnLoadModel.disabled = false;
    els.btnLoadModel.textContent = 'Retry load';
    setStatus(`Could not load Local Whisper: ${err.message}. You can switch to Browser Live or check your connection.`, 'error');
  }
}

async function startRecording() {
  if (state.isRecording) return;
  const active = getActiveLanguage();

  if (state.engine === 'whisper' && !whisperEngine.ready) {
    setStatus('Tip: Click "Load model locally" first for on-device Whisper. Your audio will still be safely saved to the Vault.', 'neutral');
  }

  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (err) {
    setStatus(
      `Microphone access unavailable (${err.message || 'permission denied'}). You can still import an audio file or click "Try sample".`,
      'error'
    );
    return;
  }

  state.mediaStream = stream;
  state.chunks = [];
  state.chunkBytes = 0;
  state.liveCommitted = '';
  state.liveInterim = '';
  state.isRecording = true;
  state.recordStartedAt = Date.now();

  // Set up Web Audio waveform
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  state.audioContext = new AudioCtx();
  const source = state.audioContext.createMediaStreamSource(stream);
  state.analyser = state.audioContext.createAnalyser();
  state.analyser.fftSize = 1024;
  source.connect(state.analyser);
  startWaveformLoop();

  // Always buffer audio locally in chunks (Zero-Lost-Audio safety)
  const mimeType = pickSupportedMimeType();
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
  state.mediaRecorder = recorder;
  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      state.chunks.push(event.data);
      state.chunkBytes += event.data.size;
      els.recBytes.textContent = `${formatBytes(state.chunkBytes)} local`;
    }
  };
  recorder.start(500);

  // If Browser Live mode selected, stream live locked SpeechRecognition alongside backup recorder
  if (state.engine === 'browser' && getSpeechRecognitionCtor()) {
    const baseText = state.rawTranscript.trim();
    state.speechSession = createLockedSpeechSession(active.bcp47, {
      onFinal: (chunk) => {
        if (!chunk) return;
        state.liveCommitted = state.liveCommitted ? `${state.liveCommitted} ${chunk}` : chunk;
        state.rawTranscript = baseText ? `${baseText} ${state.liveCommitted}` : state.liveCommitted;
        applyCurrentFormat();
      },
      onInterim: (interim) => {
        state.liveInterim = interim;
        els.interimBar.hidden = !interim;
        els.interimText.textContent = interim;
      },
      onError: (code) => {
        setStatus(`Browser speech notice: ${code}. Audio is still safely buffered locally in the Vault.`, 'error');
      }
    });
    try {
      state.speechSession.start();
    } catch {
      // Ignore duplicate start
    }
  }

  // Timer
  els.recTimer.textContent = '00:00';
  els.recBytes.textContent = '0 KB local';
  state.timerId = setInterval(() => {
    const elapsed = (Date.now() - state.recordStartedAt) / 1000;
    els.recTimer.textContent = formatDuration(elapsed);
  }, 250);

  els.btnRecord.classList.add('recording');
  els.btnRecord.setAttribute('aria-pressed', 'true');
  els.btnRecordLabel.textContent = 'Stop & Save';
  setStatus(`Recording locked to ${active.label} (${active.bcp47}) — buffering audio locally…`);
}

async function stopRecording() {
  if (!state.isRecording) return;
  state.isRecording = false;
  clearInterval(state.timerId);
  cancelAnimationFrame(state.waveformFrame);

  if (state.speechSession) {
    state.speechSession.stop();
    state.speechSession = null;
  }
  els.interimBar.hidden = true;
  els.interimText.textContent = '';

  const durationSec = (Date.now() - state.recordStartedAt) / 1000;
  const active = getActiveLanguage();

  const audioBlob = await new Promise((resolve) => {
    const recorder = state.mediaRecorder;
    if (!recorder || recorder.state === 'inactive') {
      resolve(state.chunks.length ? new Blob(state.chunks, { type: 'audio/webm' }) : null);
      return;
    }
    recorder.onstop = () => {
      resolve(new Blob(state.chunks, { type: recorder.mimeType || 'audio/webm' }));
    };
    recorder.stop();
  });

  if (state.mediaStream) {
    state.mediaStream.getTracks().forEach((track) => track.stop());
    state.mediaStream = null;
  }
  if (state.audioContext) {
    await state.audioContext.close().catch(() => {});
    state.audioContext = null;
  }

  els.btnRecord.classList.remove('recording');
  els.btnRecord.setAttribute('aria-pressed', 'false');
  els.btnRecordLabel.textContent = 'Start Dictation';
  drawIdleWaveform();

  if (!audioBlob || audioBlob.size === 0) {
    setStatus('Stopped. No audio captured.');
    return;
  }

  // Save audio immediately to IndexedDB Vault BEFORE transcription finishes!
  let savedEntry = await saveRecording({
    langCode: active.bcp47,
    engine: state.engine,
    mode: state.mode,
    durationSec,
    audioBlob,
    transcript: state.engine === 'browser' ? state.liveCommitted : '',
    rawTranscript: state.engine === 'browser' ? state.liveCommitted : '',
    status: state.engine === 'whisper' ? 'buffered' : 'transcribed'
  });

  await renderVault();

  if (state.engine === 'whisper') {
    if (!whisperEngine.ready) {
      setStatus(
        `Audio safely saved to Vault (${formatBytes(audioBlob.size)}). Load Local Whisper above, then click "Re-transcribe" on the clip.`,
        'success'
      );
      return;
    }
    await transcribeBlobAndAttach(audioBlob, active, savedEntry.id);
  } else {
    const formatted = formatTranscript(savedEntry.rawTranscript || '', state.mode, state.dictionary, {
      stripFillers: state.stripFillers,
      langCode: active.bcp47
    });
    if (savedEntry.rawTranscript) {
      await updateRecording(savedEntry.id, { transcript: formatted });
      await renderVault();
    }
    setStatus(`Saved locally (${formatBytes(audioBlob.size)}) with ${active.bcp47} lock.`, 'success');
  }
}

async function transcribeBlobAndAttach(blob, lang, vaultId) {
  try {
    setStatus(`Transcribing locally in ${lang.label} (${lang.bcp47} locked)…`);
    const text = await whisperEngine.transcribeBlob(blob, lang.whisper, {
      onStatus: (msg) => setStatus(msg)
    });

    if (text) {
      const existing = state.rawTranscript.trim();
      state.rawTranscript = existing ? `${existing} ${text}` : text;
      applyCurrentFormat();
      const formatted = formatTranscript(text, state.mode, state.dictionary, {
        stripFillers: state.stripFillers,
        langCode: lang.bcp47
      });
      await updateRecording(vaultId, {
        rawTranscript: text,
        transcript: formatted,
        engine: 'whisper',
        langCode: lang.bcp47,
        status: 'transcribed'
      });
      await renderVault();
      setStatus(`Transcribed 100% locally (${lang.bcp47} locked). Audio safely archived in Vault.`, 'success');
    } else {
      setStatus('No speech detected in that clip. Audio remains safely stored in your Vault.', 'neutral');
    }
  } catch (err) {
    setStatus(`Transcription paused (${err.message}). Your audio is still safe in the Vault for retry.`, 'error');
  }
}

async function handleAudioImport(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;

  const active = getActiveLanguage();
  const saved = await saveRecording({
    langCode: active.bcp47,
    engine: 'whisper',
    mode: state.mode,
    durationSec: 0,
    audioBlob: file,
    transcript: '',
    rawTranscript: '',
    status: 'imported'
  });
  await renderVault();

  if (whisperEngine.ready) {
    await transcribeBlobAndAttach(file, active, saved.id);
  } else {
    setStatus(
      `Imported "${file.name}" into your local Vault. Click "Load model locally" above, then hit "Re-transcribe" on the clip.`,
      'success'
    );
  }
}

async function renderVault() {
  // Revoke previous object URLs cleanly
  for (const url of state.objectUrls.values()) {
    URL.revokeObjectURL(url);
  }
  state.objectUrls.clear();

  let records = [];
  try {
    const limit = state.pro.active ? 200 : BILLING_CONFIG.freeVaultLimit;
    records = await listRecordings(limit);
  } catch {
    els.vaultSummary.textContent = 'IndexedDB unavailable';
    return;
  }

  const totalBytes = records.reduce((sum, r) => sum + (r.sizeBytes || 0), 0);
  els.vaultSummary.textContent = state.pro.active
    ? `${records.length} saved · ${formatBytes(totalBytes)} · PRO`
    : `${records.length}/${BILLING_CONFIG.freeVaultLimit} free · ${formatBytes(totalBytes)}`;
  els.vaultList.innerHTML = '';

  if (records.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'vault-empty';
    empty.innerHTML = '<p>No local recordings saved yet. Record or import an audio clip above—it will stay right here even after a refresh.</p>';
    els.vaultList.appendChild(empty);
    return;
  }

  for (const rec of records) {
    const card = document.createElement('article');
    card.className = 'vault-item';

    const top = document.createElement('div');
    top.className = 'vault-item-top';

    const meta = document.createElement('div');
    meta.className = 'vault-meta mono';
    const timeStr = new Date(rec.createdAt).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
    meta.innerHTML = `
      <span class="vault-lang">${escapeHtml(rec.langCode)}</span>
      <span>${escapeHtml(timeStr)}</span>
      <span>${formatDuration(rec.durationSec)}</span>
      <span>${formatBytes(rec.sizeBytes)}</span>
      <span>${escapeHtml(rec.engine === 'whisper' ? 'LOCAL WHISPER' : 'BROWSER LIVE')}</span>
    `;
    top.appendChild(meta);
    card.appendChild(top);

    const preview = document.createElement('p');
    preview.className = 'vault-item-text';
    preview.textContent = rec.transcript || rec.rawTranscript || 'Audio buffered locally — ready to transcribe.';
    card.appendChild(preview);

    const controls = document.createElement('div');
    controls.className = 'vault-item-controls';

    let blobUrl = null;
    if (rec.audioBlob) {
      blobUrl = URL.createObjectURL(rec.audioBlob);
      state.objectUrls.set(rec.id, blobUrl);
      const audio = document.createElement('audio');
      audio.controls = true;
      audio.preload = 'metadata';
      audio.src = blobUrl;
      controls.appendChild(audio);
    }

    const btns = document.createElement('div');
    btns.className = 'vault-btns';

    if (rec.rawTranscript || rec.transcript) {
      const btnRestore = document.createElement('button');
      btnRestore.type = 'button';
      btnRestore.className = 'btn-ghost';
      btnRestore.textContent = 'Load into editor';
      btnRestore.addEventListener('click', () => {
        state.rawTranscript = rec.rawTranscript || rec.transcript;
        applyCurrentFormat();
        showToast('Loaded transcript into editor');
      });
      btns.appendChild(btnRestore);
    }

    if (rec.audioBlob) {
      const btnRetry = document.createElement('button');
      btnRetry.type = 'button';
      btnRetry.className = 'btn-secondary';
      btnRetry.textContent = 'Re-transcribe';
      btnRetry.addEventListener('click', async () => {
        const active = getActiveLanguage();
        if (!whisperEngine.ready) {
          setStatus('Click "Load model locally" first to re-transcribe on-device with Whisper.', 'error');
          els.btnLoadModel.focus();
          return;
        }
        await transcribeBlobAndAttach(rec.audioBlob, active, rec.id);
      });
      btns.appendChild(btnRetry);

      const btnDownload = document.createElement('a');
      btnDownload.className = 'btn-ghost';
      btnDownload.href = blobUrl;
      btnDownload.download = `steadyvoice-${rec.langCode}-${rec.id}.webm`;
      btnDownload.textContent = 'Download audio';
      btnDownload.style.textDecoration = 'none';
      btns.appendChild(btnDownload);
    }

    const btnDel = document.createElement('button');
    btnDel.type = 'button';
    btnDel.className = 'btn-ghost';
    btnDel.textContent = 'Delete';
    btnDel.addEventListener('click', async () => {
      await deleteRecording(rec.id);
      await renderVault();
      showToast('Removed from local vault');
    });
    btns.appendChild(btnDel);

    controls.appendChild(btns);
    card.appendChild(controls);
    els.vaultList.appendChild(card);
  }
}

function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 500);
}

function swapLanguages() {
  if (!state.slotBPicked && state.activeSlot === 'a') {
    lockSlotB(state.slotB);
  }
  state.activeSlot = state.activeSlot === 'a' ? 'b' : 'a';
  localStorage.setItem(STORAGE_KEYS.activeSlot, state.activeSlot);
  renderLanguageState();
  const active = getActiveLanguage();
  showToast(`Locked to ${active.label} (${active.bcp47})`);
  applyCurrentFormat();
}

function loadFormattingSample() {
  const active = getActiveLanguage();
  if (active.bcp47.startsWith('sk')) {
    state.rawTranscript =
      'dobrý deň, chcel som len potvrdiť, že steady voice drží slovenčinu pevne zamknutú a neprepína ju na angličtinu. um toto je lokálny prepis cez whisper bez posielania nahrávok do cloudu. môžeme poslať novú verziu api key kolegom zajtra ráno';
  } else {
    state.rawTranscript =
      'hi, um I wanted to test how steady voice keeps my language locked without guessing. uh everything runs locally with whisper so private client notes stay on this machine. let us send the updated api key and demo link before friday afternoon';
  }
  applyCurrentFormat();
  setStatus(`Loaded sample ${active.label} transcript to test local formatting & Custom Dictionary (no mic needed).`, 'success');
}

function bindEvents() {
  els.btnSelectA.addEventListener('click', () => {
    state.activeSlot = 'a';
    localStorage.setItem(STORAGE_KEYS.activeSlot, 'a');
    renderLanguageState();
  });

  els.btnSelectB.addEventListener('click', () => {
    state.activeSlot = 'b';
    localStorage.setItem(STORAGE_KEYS.activeSlot, 'b');
    renderLanguageState();
  });

  els.selectA.addEventListener('change', (e) => {
    state.slotA = e.target.value;
    localStorage.setItem(STORAGE_KEYS.slotA, state.slotA);
    renderLanguageState();
  });

  els.selectB.addEventListener('change', (e) => {
    state.slotB = e.target.value;
    localStorage.setItem(STORAGE_KEYS.slotB, state.slotB);
    renderLanguageState();
  });

  els.btnSwap.addEventListener('click', swapLanguages);

  els.engineWhisper.addEventListener('click', () => {
    state.engine = 'whisper';
    localStorage.setItem(STORAGE_KEYS.engine, 'whisper');
    renderEngineState();
  });

  els.engineBrowser.addEventListener('click', () => {
    state.engine = 'browser';
    localStorage.setItem(STORAGE_KEYS.engine, 'browser');
    renderEngineState();
  });

  els.btnLoadModel.addEventListener('click', handleLoadModel);
  els.whisperModelSelect.addEventListener('change', () => {
    if (whisperEngine.ready && whisperEngine.modelId !== els.whisperModelSelect.value) {
      els.btnLoadModel.disabled = false;
      els.btnLoadModel.textContent = 'Switch & load';
    }
  });

  els.btnRecord.addEventListener('click', () => {
    if (state.isRecording) stopRecording();
    else startRecording();
  });

  // Mouse/touch hold-to-talk
  const holdStart = (e) => {
    e.preventDefault();
    if (state.isRecording) return;
    state.holdActive = true;
    els.btnHold.classList.add('holding');
    startRecording();
  };
  const holdEnd = () => {
    if (!state.holdActive) return;
    state.holdActive = false;
    els.btnHold.classList.remove('holding');
    stopRecording();
  };
  els.btnHold.addEventListener('pointerdown', holdStart);
  window.addEventListener('pointerup', holdEnd);
  window.addEventListener('pointercancel', holdEnd);

  // Keyboard shortcuts: Alt+L swap language, Hold Space to talk (outside inputs)
  window.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    const isEditing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

    if (e.altKey && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      swapLanguages();
      return;
    }

    if (e.code === 'Space' && !e.repeat && !isEditing && !state.isRecording) {
      e.preventDefault();
      state.holdActive = true;
      els.btnHold.classList.add('holding');
      startRecording();
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space' && state.holdActive) {
      e.preventDefault();
      state.holdActive = false;
      els.btnHold.classList.remove('holding');
      stopRecording();
    }
  });

  els.audioFileInput.addEventListener('change', handleAudioImport);

  for (const btn of els.modeButtons) {
    btn.addEventListener('click', () => {
      state.mode = btn.dataset.mode;
      localStorage.setItem(STORAGE_KEYS.mode, state.mode);
      renderModes();
      if (!state.rawTranscript && els.transcriptOutput.value.trim()) {
        state.rawTranscript = els.transcriptOutput.value;
      }
      applyCurrentFormat();
    });
  }

  els.btnToggleDict.addEventListener('click', () => {
    const expanded = els.btnToggleDict.getAttribute('aria-expanded') === 'true';
    els.btnToggleDict.setAttribute('aria-expanded', String(!expanded));
    els.dictDrawer.hidden = expanded;
  });

  els.toggleFillers.addEventListener('change', (e) => {
    state.stripFillers = e.target.checked;
    localStorage.setItem(STORAGE_KEYS.stripFillers, String(state.stripFillers));
    applyCurrentFormat();
  });

  els.dictForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const from = els.dictFrom.value.trim();
    const to = els.dictTo.value.trim();
    if (!from || !to) return;
    state.dictionary.push({ from, to });
    saveDictionary();
    els.dictFrom.value = '';
    els.dictTo.value = '';
    renderDictionary();
    applyCurrentFormat();
    showToast(`Added "${from}" → "${to}"`);
  });

  els.btnLoadSample.addEventListener('click', loadFormattingSample);

  els.btnClearText.addEventListener('click', () => {
    state.rawTranscript = '';
    els.transcriptOutput.value = '';
    updateWordCount();
    setStatus('Editor cleared.');
  });

  els.transcriptOutput.addEventListener('input', () => {
    state.rawTranscript = els.transcriptOutput.value;
    updateWordCount();
  });

  els.btnCopyText.addEventListener('click', async () => {
    const text = els.transcriptOutput.value;
    if (!text.trim()) {
      showToast('Nothing to copy yet');
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      showToast('Copied to clipboard');
    } catch {
      els.transcriptOutput.select();
      document.execCommand('copy');
      showToast('Copied to clipboard');
    }
  });

  els.btnDownloadTxt.addEventListener('click', () => {
    const text = els.transcriptOutput.value;
    if (!text.trim()) return showToast('Nothing to export yet');
    downloadFile(`steadyvoice-${getActiveLanguage().bcp47}.txt`, text, 'text/plain;charset=utf-8');
  });

  els.btnDownloadMd.addEventListener('click', () => {
    const text = els.transcriptOutput.value;
    if (!text.trim()) return showToast('Nothing to export yet');
    downloadFile(`steadyvoice-${getActiveLanguage().bcp47}.md`, text, 'text/markdown;charset=utf-8');
  });

  els.btnClearVault.addEventListener('click', async () => {
    await clearVault();
    await renderVault();
    showToast('Local vault cleared');
  });

  els.btnBatchExport.addEventListener('click', handleBatchExport);
  els.btnOpenPro.addEventListener('click', () => openProModal());
  els.btnPricingBuyPro.addEventListener('click', () => openProModal());
  els.btnPricingRestore.addEventListener('click', () => openProModal({ focusEmail: true }));
  els.btnClosePro.addEventListener('click', closeProModal);

  els.proModal.addEventListener('click', (e) => {
    if (e.target === els.proModal) closeProModal();
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !els.proModal.hidden) closeProModal();
  });

  els.btnLaunchCheckout.addEventListener('click', handleLaunchCheckout);
  els.btnRestoreEmail.addEventListener('click', handleRestoreEmail);
  els.btnDeactivatePro.addEventListener('click', () => {
    clearProState();
    state.pro = getProState();
    renderProState();
    renderVault();
    setModalStatus('Local Pro status cleared. Restore anytime with your receipt email.', 'neutral');
    showToast('Switched to Free Core');
  });
}

function setModalStatus(message, tone = 'neutral') {
  els.proModalStatus.textContent = message;
  els.proModalStatus.classList.remove('error', 'success');
  if (tone === 'error' || tone === 'success') {
    els.proModalStatus.classList.add(tone);
  }
}

function renderProState() {
  const isPro = Boolean(state.pro.active);
  const usingPayPal = isPayPalActive();
  const live = isLiveBillingConfigured();

  els.btnOpenPro.classList.toggle('is-pro', isPro);
  els.btnOpenPro.textContent = isPro ? 'Pro Active' : 'Unlock Pro';

  els.btnPricingBuyPro.textContent = isPro
    ? 'Pro v1 Unlocked — Manage'
    : `Unlock Pro v1 — ${BILLING_CONFIG.displayPrice} once`;

  els.proActivePanel.hidden = !isPro;
  els.proCheckoutPanel.hidden = isPro;

  if (isPro) {
    els.proActiveBadge.textContent = 'PRO V1 ACTIVE';
    els.proActiveEmail.textContent = state.pro.email || 'Unlocked on this device';
  }

  const paypalBox = document.getElementById('paypal-embed-box');
  els.proModeNote.classList.remove('preview');
  if (usingPayPal) {
    if (paypalBox) paypalBox.hidden = false;
    els.btnLaunchCheckout.hidden = true;
    els.proModeNote.textContent =
      'Pay safely with PayPal, Venmo, or debit/credit card. No subscription or password—click "Unlock on this device" (or return automatically) once done.';
    els.btnRestoreEmail.textContent = 'Already paid on PayPal? Unlock on this device';
  } else if (live) {
    if (paypalBox) paypalBox.hidden = true;
    els.btnLaunchCheckout.hidden = false;
    els.proModeNote.textContent =
      'No account or license key needed. Pay with Apple Pay, Google Pay, PayPal, or card—Pro unlocks automatically.';
    els.btnLaunchCheckout.textContent = `Continue to checkout — ${BILLING_CONFIG.displayPrice} once`;
    els.btnRestoreEmail.textContent = 'Already bought? Restore with email';
  }
}

function openProModal({ focusEmail = false } = {}) {
  renderProState();
  setModalStatus('');
  if (state.pro.email && !els.proEmailInput.value) {
    els.proEmailInput.value = state.pro.email;
  }
  els.proModal.hidden = false;
  if (focusEmail && !state.pro.active) {
    setTimeout(() => els.proEmailInput.focus(), 40);
  }
}

function closeProModal() {
  els.proModal.hidden = true;
}

async function handleLaunchCheckout() {
  const email = els.proEmailInput.value.trim().toLowerCase();
  els.btnLaunchCheckout.disabled = true;
  try {
    await launchCheckout({
      email,
      onStatus: (msg) => setModalStatus(msg),
      onUnlocked: (pro) => {
        state.pro = pro;
        renderProState();
        renderVault();
        showToast('Pro v1 unlocked!');
      },
      onClose: () => {
        els.btnLaunchCheckout.disabled = false;
        setModalStatus('Checkout closed. Nothing was charged.');
      }
    });
  } catch (err) {
    setModalStatus(err.message || 'Could not open checkout.', 'error');
    els.btnLaunchCheckout.disabled = false;
  }
}

async function handleRestoreEmail() {
  const email = els.proEmailInput.value.trim();
  els.btnRestoreEmail.disabled = true;
  setModalStatus(isPayPalActive() ? 'Unlocking SteadyVoice Pro v1 on this device…' : 'Checking purchase record…');
  try {
    state.pro = await restoreProByEmail(email);
    renderProState();
    renderVault();
    showToast('SteadyVoice Pro v1 unlocked on this device!');
  } catch (err) {
    setModalStatus(err.message || 'Could not restore Pro.', 'error');
  } finally {
    els.btnRestoreEmail.disabled = false;
  }
}

async function handleBatchExport() {
  if (!state.pro.active) {
    openProModal();
    setModalStatus('Batch Markdown export is included with Pro v1 ($29 one-time).');
    return;
  }

  const records = await listRecordings(200);
  if (!records.length) {
    showToast('No recordings in the vault to export yet');
    return;
  }

  const sections = records.map((rec, i) => {
    const stamp = new Date(rec.createdAt).toISOString();
    const body = (rec.transcript || rec.rawTranscript || '_Audio buffered only_').trim();
    return `## ${i + 1}. ${rec.langCode} — ${stamp}\n\n${body}`;
  });
  downloadFile(
    `steadyvoice-vault-export-${new Date().toISOString().slice(0, 10)}.md`,
    `# SteadyVoice Vault Export\n\n${sections.join('\n\n---\n\n')}\n`,
    'text/markdown;charset=utf-8'
  );
  showToast(`Exported ${records.length} vault entries`);
}

async function init() {
  const redirectResult = checkUnlockRedirect();
  state.pro = redirectResult.pro;

  populateLanguageSelects();
  renderLanguageState();
  renderEngineState();
  renderDictionary();
  renderModes();
  renderProState();
  drawIdleWaveform();
  bindEvents();
  startLanguageRoller();
  await renderVault();

  if (redirectResult.unlocked) {
    showToast('Thank you! SteadyVoice Pro v1 is unlocked.');
    setStatus('Payment complete — SteadyVoice Pro v1 (unlimited Vault & batch export) is unlocked in this browser.', 'success');
  }

  state.pro = await refreshProToken();
  renderProState();
}

init();
