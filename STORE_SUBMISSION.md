# VoiceKeep — Chrome Web Store & Microsoft Edge Add-ons Submission Kit

Everything you need to copy-paste when submitting **[voicekeep-extension.zip](./voicekeep-extension.zip)** to both stores.

---

## Pre-Submit Check (1 minute)
1. **Update contact email in [privacy.html](./privacy.html):** Replace the placeholder (`support@yourdomain.com`) with your real support email and push to `main`.
2. **Pay \$5 once** on Chrome Web Store (requires **2-Step Verification** on your Google account). Edge Add-ons is **\$0**.

---

## Store Assets (in [`store-assets/`](./store-assets/))
All images are **24-bit RGB PNG (no alpha channel)** at the exact pixel dimensions required:

| File | Size | Where to Upload |
| :--- | :--- | :--- |
| `screenshot-1-hero.png` | `1280×800` | Chrome & Edge Screenshot #1 (main studio & locked bar) |
| `screenshot-2-multilingual.png` | `1280×800` | Chrome & Edge Screenshot #2 (27 languages & Slot B roller) |
| `screenshot-3-vault.png` | `1280×800` | Chrome & Edge Screenshot #3 (Zero-Lost-Audio Vault & privacy) |
| `screenshot-4-extension.png` | `1280×800` | Chrome & Edge Screenshot #4 (popup + Gmail text injection) |
| `promo-tile-small.png` | `440×280` | Chrome Small Promo Tile *(recommended)* |
| `promo-tile-marquee.png` | `1400×560` | Chrome Marquee Promo Tile *(optional featured banner)* |
| `edge-logo-300.png` | `300×300` | Microsoft Edge Add-ons Store Logo |

*(Extension icons `16×16`, `48×48`, and `128×128` are already inside `voicekeep-extension.zip`.)*

---

## Listing Details (Copy-Paste)

- **Package file:** `voicekeep-extension.zip`
- **Title (37/75 chars):**
  ```
  VoiceKeep — Language-Locked Dictation
  ```
- **Short Summary / Description (119/132 chars):**
  ```
  Hard language-locked, local-first dictation with 2-slot bilingual swap and one-click text injection into any web field.
  ```
- **Category:** `Productivity` → `Tools` *(or `Workflow & Planning`)*
- **Language:** `English`
- **Homepage URL:**
  ```
  https://patp821.github.io/verbalock/
  ```
- **Privacy Policy URL:**
  ```
  https://patp821.github.io/verbalock/privacy.html
  ```
- **Pricing / Monetization disclosure:**
  - Select **Free** (the extension itself is free to install and use with zero login wall).
  - Note clearly in the store listing / Edge notes that an optional **\$29 one-time Pro (v1)** upgrade is available on the companion web studio (`https://patp821.github.io/verbalock/`).

### Full Store Description (Copy-Paste)
```
Dictate in your language—not the one auto-detect guesses.

VoiceKeep is a clean, lightweight voice typing and multilingual dictation extension built for people tired of apps randomly switching languages, losing long recordings, or forcing $82–$144/year subscriptions.

KEY FEATURES
• Hard Language Lock (27 Languages): Explicitly lock your BCP-47 language tag (English, Spanish, French, German, Slovak, Czech, Polish, Italian, Portuguese, Dutch, Ukrainian, Japanese, Korean, Chinese, Arabic, Hindi, and more). No auto-detect misfires.
• 2-Slot Bilingual Swap: Keep your two favorite languages ready and swap instantly with Alt+Shift+L. The toolbar badge always shows your active language.
• Local Formatting Modes: Clean up transcripts into Raw, Email, Bullet Notes, or AI Prompt format directly in your browser—no cloud LLM calls.
• One-Click Text Injection: Insert dictated text straight into focused inputs, textareas, Gmail, Slack, Google Docs, Notion, or ChatGPT (with automatic clipboard fallback on restricted pages).
• Honest Privacy Architecture: The popup clearly discloses that Browser Live dictation uses Chrome's built-in SpeechRecognition API. Need 100% on-device offline Whisper transcription and the IndexedDB Audio Safety Vault? Open the companion VoiceKeep Web Studio in one click.

KEYBOARD SHORTCUTS
• Alt+Shift+D — Open VoiceKeep dictation popup
• Alt+Shift+L — Swap between locked Language Slot A and Slot B

PRIVACY
• Zero user accounts, zero sign-up wall, zero analytics or ad trackers.
• Preferences stay locally inside chrome.storage.local.
• Companion Web Studio (optional): https://patp821.github.io/verbalock/
• Privacy Policy: https://patp821.github.io/verbalock/privacy.html

PRICING
Free core extension with no subscription required. Optional $29 one-time Pro (v1) upgrade on the companion Web Studio unlocks unlimited local Audio Safety Vault storage and batch Markdown export.
```

---

## Chrome Web Store **Privacy Practices** Tab (Exact Review Answers)

### Single Purpose Description
```
VoiceKeep provides language-locked voice dictation and local text formatting so users can speak in a chosen language and insert the resulting text into the currently focused field on a web page.
```

### Permission Justifications
- **`activeTab`:**
  ```
  Used solely when the user clicks "Insert into page" to access the active tab and paste their dictated text into the currently focused input, textarea, or contenteditable field.
  ```
- **`scripting`:**
  ```
  Used only on demand when the user clicks "Insert into page" to run the lightweight text-insertion script on the active tab (never runs automatically in the background on all pages).
  ```
- **`storage`:**
  ```
  Used to store the user's two locked language slots, active slot, formatting mode, and filler-word toggle locally via chrome.storage.local. No data is synced to external servers.
  ```

### Remote Code Checkbox
- Select: **No, I am not using remote code.**
  *(All extension JS, CSS, and HTML are bundled inside `voicekeep-extension.zip`.)*

### Data Usage Checkboxes
- **Do you collect or transmit any user data?**
  - **VoiceKeep itself collects ZERO data** (no accounts, no analytics, no telemetry, no remote server uploads).
  - Be transparent in the **Reviewer Notes** box (if shown):
    ```
    The extension popup uses the browser's built-in SpeechRecognition API (webkitSpeechRecognition) with an explicit BCP-47 language tag. VoiceKeep does not operate a backend server or transmit user audio/text to developer-owned servers. All settings stay in chrome.storage.local, and content.js is injected only on user click ("Insert into page").
    ```
- **Certifications:** Check all 3 boxes:
  - Do not sell or transfer user data to third parties outside approved use cases.
  - Do not use or transfer user data for purposes unrelated to the single purpose.
  - Do not use or transfer user data to determine creditworthiness or for lending purposes.

---

## Microsoft Edge Add-ons Notes
- Upload the **exact same `voicekeep-extension.zip`** and the same 4 screenshots + `edge-logo-300.png` (`300×300`).
- Copy-paste the exact same Title, Short Description, Full Description, and Privacy Policy URL above.
- **Test notes for reviewers:**
  ```
  Click the VoiceKeep toolbar icon (or press Alt+Shift+D). Use Slot A/B to choose a locked language (Alt+Shift+L swaps them and updates the toolbar badge). Speak into the microphone, optionally pick Email/Bullets/Prompt formatting, then click "Insert into page" to insert text into a focused input/textarea.
  ```
