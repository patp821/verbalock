/**
 * Single configuration file for SteadyVoice Pro (v1 — One-Time, $29).
 *
 * Currently wired to your live PayPal Business Payment Link so buyers can
 * pay with PayPal, Venmo, or card — zero monthly subscriptions, zero server bill.
 */
export const BILLING_CONFIG = {
  // 'paypal' (active live payment link) or 'paddle' (optional future upgrade with webhook auto-verify)
  billingProvider: 'paypal',

  // Live PayPal Business Payment Link ($29 one-time for SteadyVoice Pro v1)
  paypalPaymentUrl: 'https://www.paypal.com/ncp/payment/2JF4ME63LGEFJ',

  // Optional future Paddle Billing v2 settings (unused while billingProvider === 'paypal')
  paddleEnvironment: 'sandbox',
  paddleClientToken: '',
  paddlePriceId: '',
  apiBaseUrl: '',

  // Hosted URL of the SteadyVoice web studio (used by the Chrome extension)
  hostedStudioUrl: 'https://patp821.github.io/verbalock/',

  // Display price shown inside the UI
  displayPrice: '$29',

  // Free tier vault soft cap (Pro unlocks unlimited local recordings + batch export)
  freeVaultLimit: 10
};

export function isPayPalActive() {
  return BILLING_CONFIG.billingProvider === 'paypal' && Boolean(BILLING_CONFIG.paypalPaymentUrl);
}

export function isLiveBillingConfigured() {
  if (isPayPalActive()) return true;
  return Boolean(
    BILLING_CONFIG.paddleClientToken &&
    BILLING_CONFIG.paddlePriceId &&
    BILLING_CONFIG.apiBaseUrl
  );
}
