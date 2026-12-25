/**
 * Single configuration file for going live with VerbaLock Pro ($29 one-time).
 *
 * Leave these blank while testing locally to use the clearly labeled
 * Preview Checkout flow. Once your Paddle account and Cloudflare Worker are
 * deployed, paste your real values below.
 */
export const BILLING_CONFIG = {
  // 'sandbox' while testing with Paddle test cards, 'production' when live
  paddleEnvironment: 'sandbox',

  // Client-side token from Paddle -> Developer Tools -> Authentication
  paddleClientToken: '',

  // One-time $29 Pro Lifetime price ID (starts with "pri_")
  paddlePriceId: '',

  // Deployed Cloudflare Worker URL (no trailing slash)
  // Example: 'https://verbalock-billing.yourname.workers.dev'
  apiBaseUrl: '',

  // Optional hosted URL of your VerbaLock web studio (used by extension)
  hostedStudioUrl: 'https://patp821.github.io/verbalock/',

  // Display price shown inside the UI (Paddle automatically shows local currency & tax at checkout)
  displayPrice: '$29',

  // Free tier vault soft cap (Pro unlocks unlimited local recordings + batch export)
  freeVaultLimit: 10
};

export function isLiveBillingConfigured() {
  return Boolean(
    BILLING_CONFIG.paddleClientToken &&
    BILLING_CONFIG.paddlePriceId &&
    BILLING_CONFIG.apiBaseUrl
  );
}
