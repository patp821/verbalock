/**
 * Dual local dictation engine manager:
 * 1. Local Whisper (100% on-device ONNX/WebGPU/WASM in Web Worker)
 * 2. Instant Browser Speech (zero-download live streaming with explicit BCP-47 lock)
 */

export class LocalWhisperEngine {
  constructor() {
    this.worker = null;
    this.ready = false;
    this.loading = false;
    this.modelId = 'onnx-community/whisper-tiny';
    this.device = null;
    this.pending = new Map();
    this.seq = 0;
  }

  ensureWorker() {
    if (this.worker) return this.worker;
    this.worker = new Worker('./js/whisper-worker.js', { type: 'module' });
    this.worker.addEventListener('message', (event) => {
      const msg = event.data || {};
      const entry = this.pending.get(msg.id);
      if (!entry) return;

      if (msg.type === 'status') {
        entry.onStatus?.(msg.message);
      } else if (msg.type === 'progress') {
        entry.onProgress?.(msg.progress);
      } else if (msg.type === 'ready') {
        this.ready = true;
        this.loading = false;
        this.modelId = msg.modelId || this.modelId;
        this.device = msg.device || 'wasm';
        this.pending.delete(msg.id);
        entry.resolve({ modelId: this.modelId, device: this.device });
      } else if (msg.type === 'result') {
        this.pending.delete(msg.id);
        entry.resolve(msg.text || '');
      } else if (msg.type === 'error') {
        this.loading = false;
        this.pending.delete(msg.id);
        entry.reject(new Error(msg.message || 'Whisper worker error.'));
      }
    });
    this.worker.addEventListener('error', (err) => {
      this.loading = false;
      for (const [, entry] of this.pending.entries()) {
        entry.reject(new Error(err.message || 'Whisper worker crashed.'));
      }
      this.pending.clear();
    });
    return this.worker;
  }

  loadModel(modelId = this.modelId, { onStatus, onProgress } = {}) {
    if (this.ready && this.modelId === modelId) {
      return Promise.resolve({ modelId: this.modelId, device: this.device });
    }
    this.loading = true;
    const id = ++this.seq;
    const worker = this.ensureWorker();
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, onStatus, onProgress });
      worker.postMessage({ type: 'load', id, modelId });
    });
  }

  async transcribeBlob(blob, whisperLanguage, { onStatus } = {}) {
    if (!this.ready) {
      throw new Error('Load the Local Whisper model first to transcribe 100% on-device.');
    }
    onStatus?.('Decoding audio to 16 kHz mono locally…');
    const pcm = await decodeBlobToFloat32Mono16k(blob);
    const id = ++this.seq;
    const worker = this.ensureWorker();
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, onStatus });
      worker.postMessage(
        { type: 'transcribe', id, audio: pcm, language: whisperLanguage },
        [pcm.buffer]
      );
    });
  }
}

/**
 * Decodes any recorded/uploaded audio blob locally into 16kHz mono Float32Array
 * expected by Whisper.
 */
export async function decodeBlobToFloat32Mono16k(blob) {
  const arrayBuffer = await blob.arrayBuffer();
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const decodeCtx = new AudioCtx();
  let audioBuffer;
  try {
    audioBuffer = await decodeCtx.decodeAudioData(arrayBuffer.slice(0));
  } finally {
    await decodeCtx.close().catch(() => {});
  }

  const targetRate = 16000;
  const frameCount = Math.ceil(audioBuffer.duration * targetRate);
  const offlineCtx = new OfflineAudioContext(1, frameCount, targetRate);
  const source = offlineCtx.createBufferSource();
  source.buffer = audioBuffer;
  source.connect(offlineCtx.destination);
  source.start(0);
  const rendered = await offlineCtx.startRendering();
  return new Float32Array(rendered.getChannelData(0));
}

/**
 * Checks whether the browser's built-in SpeechRecognition API is available.
 */
export function getSpeechRecognitionCtor() {
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

/**
 * Creates a strictly language-locked browser SpeechRecognition session.
 */
export function createLockedSpeechSession(langBcp47, { onFinal, onInterim, onError, onEnd } = {}) {
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) return null;

  const recognition = new Ctor();
  recognition.lang = langBcp47; // HARD LOCK: explicit BCP-47 tag
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  let shouldRestart = true;
  let lastFinalIndex = -1;

  recognition.onresult = (event) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i];
      const transcript = result[0]?.transcript || '';
      if (result.isFinal) {
        if (i > lastFinalIndex) {
          lastFinalIndex = i;
          onFinal?.(transcript.trim());
        }
      } else {
        interim += transcript;
      }
    }
    onInterim?.(interim.trim());
  };

  recognition.onerror = (event) => {
    if (event.error === 'no-speech' || event.error === 'aborted') return;
    onError?.(event.error || 'speech_error');
  };

  recognition.onend = () => {
    if (shouldRestart) {
      lastFinalIndex = -1;
      try {
        recognition.start();
        return;
      } catch {
        // Ignore rapid restart race
      }
    }
    onEnd?.();
  };

  return {
    start() {
      shouldRestart = true;
      lastFinalIndex = -1;
      recognition.start();
    },
    stop() {
      shouldRestart = false;
      try {
        recognition.stop();
      } catch {
        // Already stopped
      }
    }
  };
}
