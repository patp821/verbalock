# VerbaLock Launch Guide (Cheapest + Easiest Buyer Experience)

Total upfront cost: **\$5 one-time** (Chrome Web Store developer registration). Ongoing cost: **\$0/month**.

## 1. Host the Web Studio + Privacy Policy (\$0/month)
Deploy `/home/antigravity/verbalock/` (excluding `worker/` and `extension/`) to **Cloudflare Pages** or **GitHub Pages**.
You get two free URLs immediately:
- Live demo studio: `https://<your-site>/`
- Chrome Web Store Privacy Policy URL: `https://<your-site>/privacy.html`

Before publishing, replace the placeholder email inside `privacy.html` and set `STUDIO_URL` in `extension/popup.js` to your live URL.

## 2. Set Up Paddle Billing (\$0/month, 5% + \$0.50 per sale)
1. Create a **Paddle** account (handles Apple Pay, Google Pay, PayPal, cards, global currencies, sales tax/VAT automatically).
2. Create one Product: **VerbaLock Pro Lifetime** — **\$29 one-time**.
3. Copy:
   - Your **Client-side token** (`Developer Tools → Authentication`)
   - Your **Price ID** (`pri_...`)
   - *(Optional)* An **API Key** for instant pre-webhook checkout verification.
4. Keep `paddleEnvironment: 'sandbox'` while testing with Paddle test cards, then switch to `'production'` when approved.

## 3. Deploy the Auto-Unlock Cloudflare Worker (\$0/month free tier)
```bash
cd /home/antigravity/verbalock/worker
npx wrangler login
npx wrangler kv namespace create PRO_LICENSES
# Paste the returned KV id into wrangler.toml and uncomment [[kv_namespaces]]

npx wrangler secret put PADDLE_WEBHOOK_SECRET   # pdl_ntfset_... from Paddle Notifications
npx wrangler secret put TOKEN_SIGNING_SECRET    # any random 32+ char string
npx wrangler secret put PADDLE_API_KEY          # optional (for instant pre-webhook unlock)
npx wrangler deploy
```
In **Paddle → Events → Notifications**, add a new destination:
- URL: `https://verbalock-billing.<your-subdomain>.workers.dev/webhook/paddle`
- Events: `transaction.completed`, `adjustment.created`, `adjustment.updated`

Copy the Worker URL, your Paddle client token, and your Price ID into `js/config.js`.

## 4. Publish the Chrome Extension (\$5 once) & Edge (\$0)
1. Update `STUDIO_URL` in `extension/popup.js` and re-zip:
   ```bash
   cd /home/antigravity/verbalock/extension && zip -r ../verbalock-extension.zip .
   ```
2. Turn on **2-Step Verification** on your Google account.
3. Pay the **\$5 one-time** registration fee in the Chrome Web Store Developer Dashboard.
4. Upload `verbalock-extension.zip`, paste your `privacy.html` URL, and disclose that the extension is free with an optional **\$29 one-time Pro upgrade**.
5. Upload the exact same `.zip` to **Microsoft Edge Add-ons (\$0)**.

## Suggested Store Listing Copy
- **Name:** `VerbaLock — Language-Locked Dictation`
- **Short description:** `Stop auto-detect from switching your language. Lock 2 favorite languages, swap with Alt+Shift+L, format locally, and insert into any text box.`
- **Screenshot ideas (3–4):**
  1. Slovak `sk-SK` locked + Clean Email formatting (`Dobrý deň, ... S pozdravom,`)
  2. Bilingual `Alt+L` instant slot swap (`SK ⇄ EN`)
  3. Zero-Lost-Audio local Vault with replay & `.webm` download
  4. Privacy-first `Local Whisper` vs `Browser Live` honest engine toggle
