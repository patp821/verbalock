# VerbaLock (Working Name)

Language-locked, local-first dictation built directly from verified 2–3 star complaints about Voicy and competing voice-to-text tools.

## What's Included

- **Web App Studio** (`index.html`, `styles.css`, `js/`):
  - Hard 2-slot language lock (`sk-SK` / `en-US` by default, 27 languages, `Alt+L` instant swap) — never guesses or flips languages mid-session.
  - Dual engine toggle:
    - **Local Whisper (100% On-Device):** Dedicated Web Worker running `onnx-community/whisper-tiny` or `whisper-base` via Transformers.js (WebGPU / WASM) with explicit language locking.
    - **Browser Live (Zero Download):** Instant streaming dictation via Web Speech API with strict BCP-47 tag lock (honestly labeled that Chrome uses Google's speech endpoint).
  - **Zero-Lost-Audio Vault:** Every recording is buffered locally in `IndexedDB` so audio can be replayed, downloaded (`.webm`), restored to the editor, or re-transcribed in another locked language.
  - **Hold-to-Talk (`Space` or button) + Live Waveform (`AnalyserNode`).**
  - **100% Local Formatting Modes:** `Raw`, `Clean Email`, `Bullet Notes`, `AI Prompt`, plus a **Custom Jargon Dictionary** and filler-word cleanup.
- **Chrome Extension (Manifest V3)** (`extension/`):
  - Compact popup sharing the same 2-slot language lock, formatting modes, and dictionary rules.
  - Active-tab injection (`content.js`) into `<input>`, `<textarea>`, and `contenteditable` fields (Gmail, Slack, ChatGPT, Notion, etc.) with safe clipboard fallback.
  - Global hotkeys: `Alt+Shift+D` opens dictation, `Alt+Shift+L` swaps active locked language and updates the toolbar badge.

## Run Locally

```bash
python3 -m http.server 4173 --directory /home/antigravity/verbalock
```

Then open `http://localhost:4173` in a modern browser.

## Load the Chrome Extension

1. Open `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked** and select `/home/antigravity/verbalock/extension`
4. Pin **VerbaLock** and test `Alt+Shift+L` (swap language) or `Alt+Shift+D` (open popup)

## Suggested Next Steps to Launch & Monetize

1. Bundle local Whisper assets inside the extension or use an offscreen document if you want 100% offline extension transcription (zero CDN dependency).
2. Add a simple one-time checkout (Lemon Squeezy / Stripe Payment Link) for a `$29` lifetime license unlocking team dictionaries, larger local Whisper models, and unlimited vault export.
3. Publish a tight 15-second demo showing **Slovak dictation staying locked in Slovak** (no auto-detect misfire) + zero-network airplane-mode transcription.
