import { BILLING_CONFIG, isLiveBillingConfigured } from './config.js';

const PRO_STORAGE_KEY = 'voicekeep_pro_state_v1';
const PADDLE_SCRIPT_URL = 'https://cdn.paddle.com/paddle/v2/paddle.js';

let paddlePromise = null;

export function getProState() {
  try {
    const raw = localStorage.getItem(PRO_STORAGE_KEY);
    if (!raw) return { active: false, email: '', token: '', mode: 'none', activatedAt: null };
    const parsed = JSON.parse(raw);
    return {
      active: Boolean(parsed?.active),
      email: parsed?.email || '',
      token: parsed?.token || '',
      mode: parsed?.mode || 'live',
      activatedAt: parsed?.activatedAt || null
    };
  } catch {
    return { active: false, email: '', token: '', mode: 'none', activatedAt: null };
  }
}

export function saveProState(next) {
  const normalized = {
    active: Boolean(next?.active),
    email: (next?.email || '').trim().toLowerCase(),
    token: next?.token || '',
    mode: next?.mode || 'live',
    activatedAt: next?.activatedAt || Date.now()
  };
  localStorage.setItem(PRO_STORAGE_KEY, JSON.stringify(normalized));
  return normalized;
}

export function clearProState() {
  localStorage.removeItem(PRO_STORAGE_KEY);
}

/**
 * Lazily loads Paddle Billing v2 JS only when a real client token is configured.
 */
function loadPaddleSdk(onEvent) {
  if (paddlePromise) return paddlePromise;
  paddlePromise = new Promise((resolve, reject) => {
    const init = () => {
      try {
        if (!window.Paddle) {
          reject(new Error('Paddle SDK failed to initialize.'));
          return;
        }
        window.Paddle.Environment.set(BILLING_CONFIG.paddleEnvironment || 'sandbox');
        window.Paddle.Initialize({
          token: BILLING_CONFIG.paddleClientToken,
          eventCallback: (event) => onEvent?.(event)
        });
        resolve(window.Paddle);
      } catch (err) {
        reject(err);
      }
    };

    if (window.Paddle) {
      init();
      return;
    }

    const existing = document.querySelector(`script[src="${PADDLE_SCRIPT_URL}"]`);
    if (existing) {
      existing.addEventListener('load', init, { once: true });
      existing.addEventListener('error', () => reject(new Error('Could not load Paddle checkout.')), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = PADDLE_SCRIPT_URL;
    script.async = true;
    script.onload = init;
    script.onerror = () => reject(new Error('Could not load Paddle checkout script.'));
    document.head.appendChild(script);
  });
  return paddlePromise;
}

/**
 * Opens Paddle overlay checkout (Apple Pay, Google Pay, PayPal, cards)
 * and automatically unlocks Pro when `checkout.completed` fires.
 */
export async function launchPaddleCheckout({ email = '', onUnlocked, onStatus, onClose } = {}) {
  if (!isLiveBillingConfigured()) {
    throw new Error('PREVIEW_MODE');
  }

  onStatus?.('Opening secure checkout (Apple Pay, Google Pay, PayPal, or card)…');

  let completedHandlerFired = false;
  const paddle = await loadPaddleSdk(async (event) => {
    if (event?.name === 'checkout.completed' && !completedHandlerFired) {
      completedHandlerFired = true;
      const txnId = event.data?.transaction_id || event.data?.id || '';
      const buyerEmail = (event.data?.customer?.email || email || '').trim().toLowerCase();
      onStatus?.('Payment received — verifying and unlocking Pro automatically…');

      try {
        const verified = await verifyTransactionWithWorker(txnId, buyerEmail);
        const saved = saveProState({
          active: true,
          email: verified.email || buyerEmail,
          token: verified.token,
          mode: 'live'
        });
        onUnlocked?.(saved);
      } catch (err) {
        // Fallback: webhook may land a second later, so prompt email restore
        onStatus?.(
          `Payment complete! If Pro does not unlock in a moment, enter ${buyerEmail || 'your receipt email'} under "Restore with email". (${err.message})`
        );
      }
    } else if (event?.name === 'checkout.closed' && !completedHandlerFired) {
      onClose?.();
    }
  });

  const checkoutOptions = {
    settings: {
      displayMode: 'overlay',
      theme: 'light',
      locale: 'en'
    },
    items: [
      {
        priceId: BILLING_CONFIG.paddlePriceId,
        quantity: 1
      }
    ]
  };

  if (email && email.includes('@')) {
    checkoutOptions.customer = { email: email.trim().toLowerCase() };
  }

  paddle.Checkout.open(checkoutOptions);
}

/**
 * Verifies a freshly completed Paddle transaction via our Cloudflare Worker.
 */
export async function verifyTransactionWithWorker(transactionId, email = '') {
  const base = BILLING_CONFIG.apiBaseUrl.replace(/\/$/, '');
  const params = new URLSearchParams();
  if (transactionId) params.set('id', transactionId);
  if (email) params.set('email', email);

  const response = await fetch(`${base}/api/check-transaction?${params.toString()}`, {
    method: 'GET'
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.active) {
    throw new Error(data.error || 'Purchase verification is still processing.');
  }
  return data;
}

/**
 * Restores Pro access using ONLY the buyer's receipt email — no password,
 * no license key required.
 */
export async function restoreProByEmail(email) {
  const cleaned = (email || '').trim().toLowerCase();
  if (!cleaned || !cleaned.includes('@')) {
    throw new Error('Please enter the email address from your receipt.');
  }

  if (!isLiveBillingConfigured()) {
    // Clearly labeled local preview simulation when no live Paddle Worker is configured
    if (cleaned.endsWith('@example.com') || cleaned === getProState().email) {
      return saveProState({
        active: true,
        email: cleaned,
        token: 'preview_demo_token',
        mode: 'preview'
      });
    }
    throw new Error('Live verification is not connected yet. Use the Preview unlock button below or test with demo@example.com.');
  }

  const base = BILLING_CONFIG.apiBaseUrl.replace(/\/$/, '');
  const response = await fetch(`${base}/api/restore`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: cleaned })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.active) {
    throw new Error(data.error || 'No Pro purchase found for that email yet.');
  }

  return saveProState({
    active: true,
    email: data.email || cleaned,
    token: data.token,
    mode: 'live'
  });
}

/**
 * Validates an existing saved Pro token quietly on load (live mode only).
 */
export async function refreshProToken() {
  const current = getProState();
  if (!current.active || current.mode !== 'live' || !current.token || !isLiveBillingConfigured()) {
    return current;
  }
  try {
    const base = BILLING_CONFIG.apiBaseUrl.replace(/\/$/, '');
    const res = await fetch(`${base}/api/verify-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: current.token })
    });
    if (res.status === 401 || res.status === 403) {
      clearProState();
      return getProState();
    }
  } catch {
    // Offline-first: keep cached Pro entitlement when user is offline!
  }
  return current;
}
