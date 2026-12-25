/**
 * Dedicated Web Worker for 100% on-device Whisper transcription
 * using Transformers.js (ONNX Runtime Web / WebGPU or WASM).
 * Runs off the main UI thread so the waveform and editor never freeze.
 */

let transcriber = null;
let loadedModelId = null;

async function ensureTransformers() {
  const mod = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1/dist/transformers.min.js');
  if (mod.env) {
    mod.env.allowLocalModels = false;
    mod.env.useBrowserCache = true;
  }
  return mod;
}

self.addEventListener('message', async (event) => {
  const { type, id, modelId, audio, language } = event.data || {};

  if (type === 'load') {
    const targetModel = modelId || 'onnx-community/whisper-tiny';
    try {
      if (transcriber && loadedModelId === targetModel) {
        self.postMessage({ type: 'ready', id, modelId: targetModel });
        return;
      }

      self.postMessage({ type: 'status', id, message: 'Initializing local ONNX runtime…' });
      const { pipeline } = await ensureTransformers();

      const hasWebGpu = typeof navigator !== 'undefined' && 'gpu' in navigator;
      const attemptDevices = hasWebGpu ? ['webgpu', 'wasm'] : ['wasm'];
      let lastError = null;

      for (const device of attemptDevices) {
        try {
          self.postMessage({
            type: 'status',
            id,
            message: `Loading ${targetModel.split('/').pop()} on ${device.toUpperCase()}…`
          });

          transcriber = await pipeline('automatic-speech-recognition', targetModel, {
            device,
            progress_callback: (progress) => {
              self.postMessage({
                type: 'progress',
                id,
                progress
              });
            }
          });
          loadedModelId = targetModel;
          self.postMessage({ type: 'ready', id, modelId: targetModel, device });
          return;
        } catch (err) {
          lastError = err;
        }
      }

      throw lastError || new Error('Could not initialize local Whisper model.');
    } catch (error) {
      self.postMessage({
        type: 'error',
        id,
        message: error?.message || 'Failed to load local Whisper model.'
      });
    }
    return;
  }

  if (type === 'transcribe') {
    try {
      if (!transcriber) {
        throw new Error('Local Whisper model is not loaded yet.');
      }
      self.postMessage({ type: 'status', id, message: `Transcribing locally (${language} locked)…` });

      const result = await transcriber(audio, {
        language: language || 'english',
        task: 'transcribe',
        chunk_length_s: 30,
        stride_length_s: 5,
        return_timestamps: false
      });

      const text = typeof result === 'string' ? result : (result?.text || '');
      self.postMessage({ type: 'result', id, text: text.trim() });
    } catch (error) {
      self.postMessage({
        type: 'error',
        id,
        message: error?.message || 'Local transcription failed.'
      });
    }
  }
});
