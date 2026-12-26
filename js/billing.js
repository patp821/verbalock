import { BILLING_CONFIG, isLiveBillingConfigured, isPayPalActive } from './config.js';

const PRO_STORAGE_KEY = 'steadyvoice_pro_state_v1';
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
      mode: parsed?.mode || 'paypal',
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
    mode: next?.mode || 'paypal',
    activatedAt: next?.activatedAt || Date.now()
  };
  localStorage.setItem(PRO_STORAGE_KEY, JSON.stringify(normalized));
  return normalized;
}

export function clearProState() {
  localStorage.removeItem(PRO_STORAGE_KEY);
}

/**
 * Checks URL params after PayPal redirects back to `?unlocked=1`, unlocks
 * SteadyVoice Pro v1 locally, and tidies up the address bar.
 */
export function checkUnlockRedirect() {
  try {
    const url = new URL(window.location.href);
    const unlocked = url.searchParams.get('unlocked') || url.searchParams.get('unlock');
    if (unlocked === '1' || unlocked === 'true' || unlocked === 'pro') {
      const email = (url.searchParams.get('email') || getProState().email || '').trim().toLowerCase();
      const saved = saveProState({
        active: true,
        email,
        token: 'paypal_redirect_v1',
        mode: 'paypal'
      });
      url.searchParams.delete('unlocked');
      url.searchParams.delete('unlock');
      url.searchParams.delete('email');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      return { unlocked: true, pro: saved };
    }
  } catch {
    // Ignore URL parsing edge cases
  }
  return { unlocked: false, pro: getProState() };
}

/**
 * Redirects buyer to the live PayPal Business Payment Link (supports PayPal,
 * Venmo, and cards) and preserves optional receipt email locally.
 */
export function launchPayPalCheckout(email = '') {
  const cleaned = (email || '').trim().toLowerCase();
  if (cleaned && cleaned.includes('@')) {
    try {
      sessionStorage.setItem('steadyvoice_pending_email', cleaned);
    } catch {
      // Ignore storage errors
    }
  }
  const form = document.createElement('form');
  form.method = 'post';
  form.action = BILLING_CONFIG.paypalPaymentUrl;
  form.target = '_blank';
  document.body.appendChild(form);
  form.submit();
  form.remove();
}

/**
 * Lazily loads Paddle Billing v2 JS only if Paddle mode is enabled later.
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

export async function launchCheckout({ email = '', onUnlocked, onStatus, onClose } = {}) {
  if (isPayPalActive()) {
    onStatus?.('Redirecting to secure PayPal checkout…');
    launchPayPalCheckout(email);
    return;
  }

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
        onStatus?.(
          `Payment complete! If Pro does not unlock in a moment, enter ${buyerEmail || 'your receipt email'} below. (${err.message})`
        );
      }
    } else if (event?.name === 'checkout.closed' && !completedHandlerFired) {
      onClose?.();
    }
  });

  const checkoutOptions = {
    settings: { displayMode: 'overlay', theme: 'light', locale: 'en' },
    items: [{ priceId: BILLING_CONFIG.paddlePriceId, quantity: 1 }]
  };

  if (email && email.includes('@')) {
    checkoutOptions.customer = { email: email.trim().toLowerCase() };
  }

  paddle.Checkout.open(checkoutOptions);
}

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
 * Restores Pro access locally for PayPal redirect buyers (zero broken server calls)
 * or verifies remotely via Cloudflare Worker if Paddle mode is active later.
 */
export async function restoreProByEmail(email) {
  const cleaned = (email || '').trim().toLowerCase();

  if (isPayPalActive()) {
    return saveProState({
      active: true,
      email: cleaned && cleaned.includes('@') ? cleaned : '',
      token: 'paypal_manual_v1',
      mode: 'paypal'
    });
  }

  if (!cleaned || !cleaned.includes('@')) {
    throw new Error('Please enter the email address from your receipt.');
  }

  if (!isLiveBillingConfigured()) {
    throw new Error('Live verification is not connected yet.');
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

export async function refreshProToken() {
  const current = getProState();
  if (!current.active || current.mode !== 'live' || !current.token || !BILLING_CONFIG.apiBaseUrl) {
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
    // Offline-first: keep cached Pro entitlement when offline
  }
  return current;
}
