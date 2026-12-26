/**
 * SteadyVoice Billing Worker (Cloudflare Workers — free tier friendly, zero npm deps).
 *
 * Endpoints:
 *   POST /webhook/paddle        — Verifies Paddle-Signature (HMAC-SHA256, constant-time)
 *                                 and records paid buyer emails in KV on transaction.completed.
 *   GET  /api/check-transaction — Immediately verifies a completed checkout transaction
 *                                 (via KV or Paddle API) and returns a signed Pro token.
 *   POST /api/restore           — Passwordless, no-license-key restore by receipt email.
 *   POST /api/verify-token      — Verifies a signed Pro token offline-safely.
 *   GET  /health                — Health check.
 */

const SIGNATURE_MAX_AGE_SECONDS = 300; // 5-minute window for retries/clock skew

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const corsHeaders = buildCorsHeaders(request, env);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    try {
      if (url.pathname === '/health' && request.method === 'GET') {
        return jsonResponse({ ok: true, service: 'steadyvoice-billing' }, 200, corsHeaders);
      }

      if (url.pathname === '/webhook/paddle' && request.method === 'POST') {
        return await handlePaddleWebhook(request, env);
      }

      if (url.pathname === '/api/check-transaction' && request.method === 'GET') {
        return await handleCheckTransaction(url, env, corsHeaders);
      }

      if (url.pathname === '/api/restore' && request.method === 'POST') {
        return await handleRestoreByEmail(request, env, corsHeaders);
      }

      if (url.pathname === '/api/verify-token' && request.method === 'POST') {
        return await handleVerifyToken(request, env, corsHeaders);
      }

      return jsonResponse({ error: 'Not found' }, 404, corsHeaders);
    } catch (err) {
      return jsonResponse({ error: err?.message || 'Internal error' }, 500, corsHeaders);
    }
  }
};

function buildCorsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = (env.ALLOWED_ORIGINS || '*').split(',').map((s) => s.trim());
  const allowOrigin = allowed.includes('*')
    ? '*'
    : (allowed.includes(origin) ? origin : allowed[0] || '*');

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Paddle-Signature',
    'Vary': 'Origin'
  };
}

function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json;charset=utf-8',
      ...extraHeaders
    }
  });
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

/**
 * Constant-time string comparison (mitigates HMAC timing oracle attacks).
 */
export function timingSafeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i++) {
    const ca = i < a.length ? a.charCodeAt(i) : 0;
    const cb = i < b.length ? b.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

function bufferToHex(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

async function hmacSha256Hex(secret, message) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return bufferToHex(sig);
}

/**
 * Verifies Paddle Billing `Paddle-Signature` header (`ts=<unix>;h1=<hex>`).
 * Supports multiple `h1` entries during secret rotation.
 */
export async function verifyPaddleSignature(rawBody, signatureHeader, webhookSecret, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (!signatureHeader || !webhookSecret) return false;

  let ts = '';
  const candidates = [];

  for (const part of signatureHeader.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex === -1) continue;
    const key = part.slice(0, eqIndex).trim();
    const val = part.slice(eqIndex + 1).trim();
    if (key === 'ts') ts = val;
    if (key === 'h1' && val) candidates.push(val.toLowerCase());
  }

  if (!ts || candidates.length === 0) return false;
  const tsNum = Number(ts);
  if (!Number.isFinite(tsNum)) return false;
  if (Math.abs(nowSeconds - tsNum) > SIGNATURE_MAX_AGE_SECONDS) return false;

  const expected = await hmacSha256Hex(webhookSecret, `${ts}:${rawBody}`);
  return candidates.some((candidate) => timingSafeEqualHex(candidate, expected));
}

function base64UrlEncode(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlDecode(b64) {
  const padded = b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export async function signProToken(payload, signingSecret) {
  const data = base64UrlEncode(JSON.stringify({
    email: normalizeEmail(payload.email),
    transactionId: payload.transactionId || '',
    plan: 'pro_lifetime',
    iat: Math.floor(Date.now() / 1000)
  }));
  const sig = await hmacSha256Hex(signingSecret, data);
  return `${data}.${sig}`;
}

export async function verifyProToken(token, signingSecret) {
  if (!token || !signingSecret || !token.includes('.')) return null;
  const [data, sig] = token.split('.');
  if (!data || !sig) return null;
  const expected = await hmacSha256Hex(signingSecret, data);
  if (!timingSafeEqualHex(sig.toLowerCase(), expected)) return null;
  try {
    return JSON.parse(base64UrlDecode(data));
  } catch {
    return null;
  }
}

async function handlePaddleWebhook(request, env) {
  // Always read the exact raw request body string BEFORE parsing JSON.
  const rawBody = await request.text();
  const signatureHeader = request.headers.get('Paddle-Signature') || '';

  const valid = await verifyPaddleSignature(rawBody, signatureHeader, env.PADDLE_WEBHOOK_SECRET);
  if (!valid) {
    return new Response('Invalid signature', { status: 401 });
  }

  const event = JSON.parse(rawBody);
  const eventType = event.event_type || '';
  const data = event.data || {};

  if (eventType === 'transaction.completed') {
    const email = normalizeEmail(data.customer?.email || data.billing_details?.email || '');
    const transactionId = data.id || '';
    const record = {
      active: true,
      email,
      transactionId,
      plan: 'pro_lifetime',
      status: 'completed',
      purchasedAt: event.occurred_at || new Date().toISOString()
    };

    if (env.PRO_LICENSES) {
      if (transactionId) {
        await env.PRO_LICENSES.put(`txn:${transactionId}`, JSON.stringify(record));
      }
      if (email) {
        await env.PRO_LICENSES.put(`email:${email}`, JSON.stringify(record));
      }
    }
  } else if (eventType === 'adjustment.updated' || eventType === 'adjustment.created') {
    // Handle full refunds cleanly by revoking entitlement
    if (data.action === 'refund' && data.status === 'approved' && data.transaction_id && env.PRO_LICENSES) {
      const existingRaw = await env.PRO_LICENSES.get(`txn:${data.transaction_id}`);
      if (existingRaw) {
        const existing = JSON.parse(existingRaw);
        existing.active = false;
        existing.status = 'refunded';
        await env.PRO_LICENSES.put(`txn:${data.transaction_id}`, JSON.stringify(existing));
        if (existing.email) {
          await env.PRO_LICENSES.put(`email:${existing.email}`, JSON.stringify(existing));
        }
      }
    }
  }

  // Paddle requires HTTP 200 within 5 seconds
  return jsonResponse({ received: true }, 200);
}

async function fetchPaddleTransaction(transactionId, env) {
  if (!env.PADDLE_API_KEY || !transactionId) return null;
  const host = env.PADDLE_ENVIRONMENT === 'production'
    ? 'https://api.paddle.com'
    : 'https://sandbox-api.paddle.com';

  const res = await fetch(`${host}/transactions/${encodeURIComponent(transactionId)}?include=customer`, {
    headers: {
      Authorization: `Bearer ${env.PADDLE_API_KEY}`,
      Accept: 'application/json'
    }
  });
  if (!res.ok) return null;
  const body = await res.json();
  return body?.data || null;
}

async function handleCheckTransaction(url, env, corsHeaders) {
  const transactionId = (url.searchParams.get('id') || '').trim();
  const fallbackEmail = normalizeEmail(url.searchParams.get('email') || '');

  if (!transactionId && !fallbackEmail) {
    return jsonResponse({ active: false, error: 'Missing transaction id or email.' }, 400, corsHeaders);
  }

  let record = null;
  if (env.PRO_LICENSES && transactionId) {
    const raw = await env.PRO_LICENSES.get(`txn:${transactionId}`);
    if (raw) record = JSON.parse(raw);
  }

  // Instant fallback before webhook arrives: query Paddle API directly if API key is configured
  if (!record && transactionId && env.PADDLE_API_KEY) {
    const txn = await fetchPaddleTransaction(transactionId, env);
    if (txn && (txn.status === 'completed' || txn.status === 'paid')) {
      const email = normalizeEmail(txn.customer?.email || fallbackEmail);
      record = {
        active: true,
        email,
        transactionId: txn.id,
        plan: 'pro_lifetime',
        status: txn.status,
        purchasedAt: txn.updated_at || new Date().toISOString()
      };
      if (env.PRO_LICENSES) {
        await env.PRO_LICENSES.put(`txn:${txn.id}`, JSON.stringify(record));
        if (email) await env.PRO_LICENSES.put(`email:${email}`, JSON.stringify(record));
      }
    }
  }

  // Last fallback: check by email if webhook already indexed it
  if (!record && env.PRO_LICENSES && fallbackEmail) {
    const raw = await env.PRO_LICENSES.get(`email:${fallbackEmail}`);
    if (raw) record = JSON.parse(raw);
  }

  if (!record || !record.active) {
    return jsonResponse({ active: false, error: 'Transaction not finalized yet.' }, 404, corsHeaders);
  }

  const token = await signProToken(record, env.TOKEN_SIGNING_SECRET);
  return jsonResponse({
    active: true,
    email: record.email,
    plan: record.plan || 'pro_lifetime',
    token
  }, 200, corsHeaders);
}

async function handleRestoreByEmail(request, env, corsHeaders) {
  const body = await request.json().catch(() => ({}));
  const email = normalizeEmail(body.email);

  if (!email || !email.includes('@')) {
    return jsonResponse({ active: false, error: 'Enter a valid email address.' }, 400, corsHeaders);
  }

  if (!env.PRO_LICENSES) {
    return jsonResponse({ active: false, error: 'License store is not configured yet.' }, 503, corsHeaders);
  }

  const raw = await env.PRO_LICENSES.get(`email:${email}`);
  if (!raw) {
    return jsonResponse({ active: false, error: 'No Pro purchase found for that email.' }, 404, corsHeaders);
  }

  const record = JSON.parse(raw);
  if (!record.active) {
    return jsonResponse({ active: false, error: 'This purchase is no longer active.' }, 403, corsHeaders);
  }

  const token = await signProToken(record, env.TOKEN_SIGNING_SECRET);
  return jsonResponse({
    active: true,
    email: record.email,
    plan: record.plan || 'pro_lifetime',
    token
  }, 200, corsHeaders);
}

async function handleVerifyToken(request, env, corsHeaders) {
  const body = await request.json().catch(() => ({}));
  const decoded = await verifyProToken(body.token, env.TOKEN_SIGNING_SECRET);
  if (!decoded) {
    return jsonResponse({ active: false, error: 'Invalid token.' }, 401, corsHeaders);
  }

  // Re-check revocation status in KV if available
  if (env.PRO_LICENSES && decoded.email) {
    const raw = await env.PRO_LICENSES.get(`email:${decoded.email}`);
    if (raw) {
      const record = JSON.parse(raw);
      if (!record.active) {
        return jsonResponse({ active: false, error: 'License refunded or revoked.' }, 403, corsHeaders);
      }
    }
  }

  return jsonResponse({ active: true, email: decoded.email, plan: decoded.plan }, 200, corsHeaders);
}
