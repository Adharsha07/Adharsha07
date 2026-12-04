/**
 * Synthetic corpus for the RAG example. "Kestrel" is a fictional payments-style API.
 * Nothing here describes a real product.
 */
export interface DocSource {
  id: string;
  path: string;
  title: string;
  updated: string;
  commit: string;
  body: string;
}

export const DOCS: DocSource[] = [
  {
    id: 'api-keys',
    path: 'docs/api-keys.md',
    title: 'API keys and rotation',
    updated: '2026-02-11',
    commit: '7c1e5a2',
    body:
      'API keys authenticate every request to the Kestrel API. Create a key in the dashboard under Settings, then API keys. ' +
      'Each key has a name, a scope, and an expiry date. Keys expire after 90 days. ' +
      'Rotate a key before it expires by choosing Rotate key on its row. Kestrel issues a new secret straight away. ' +
      'The previous secret keeps working for a 24 hour grace period so deployed services can switch over without downtime. ' +
      'After the grace period the old secret is rejected with error ERR_KEY_EXPIRED. ' +
      'To revoke a key immediately, choose Revoke key. Revoked keys stop working within 60 seconds and cannot be restored. ' +
      'Never commit secrets to source control. Store them in a secrets manager and load them at start up.',
  },
  {
    id: 'rate-limits',
    path: 'docs/rate-limits.md',
    title: 'Rate limits',
    updated: '2026-01-20',
    commit: '3fd9b10',
    body:
      'Kestrel limits how many requests an account can make per minute. ' +
      'The Starter plan allows 60 requests per minute, Growth allows 600, and Scale allows 6,000. ' +
      'Short bursts up to twice the limit are tolerated for ten seconds. ' +
      'When an account goes over its limit, the API answers with HTTP 429 and a Retry-After header that says how many seconds to wait. ' +
      'Clients should back off and retry after that delay instead of retrying immediately. ' +
      'Limits apply per account, not per key, so rotating keys does not reset the counter. ' +
      'Limits for the Batch API are separate and are counted in jobs per hour.',
  },
  {
    id: 'webhooks',
    path: 'docs/webhooks.md',
    title: 'Webhooks',
    updated: '2026-02-02',
    commit: '91ab4e7',
    body:
      'Webhooks send an event to your server when something changes, such as an invoice being paid. ' +
      'Every delivery carries an X-Kestrel-Signature header, an HMAC of the body signed with your webhook secret. ' +
      'Verify the signature before you trust the payload. ' +
      'Your endpoint must answer with a 2xx status within 5 seconds. ' +
      'If it does not, Kestrel retries up to 5 times with exponential backoff: 1 minute, 5 minutes, 30 minutes, 2 hours and 12 hours. ' +
      'After the final attempt the event is marked failed and can be replayed from the dashboard for 14 days. ' +
      'Webhook secrets are separate from API keys, and rotating an API key does not change them.',
  },
  {
    id: 'billing',
    path: 'docs/billing.md',
    title: 'Billing and invoices',
    updated: '2025-12-09',
    commit: 'd04c6b8',
    body:
      'Kestrel bills monthly in advance for your plan. Usage above the plan allowance is billed in arrears on the first day of the next month. ' +
      'If you upgrade mid-cycle, the price difference is prorated by the day and charged immediately. ' +
      'Downgrades take effect at the next renewal date. ' +
      'Invoices are emailed to the billing contact and are available as PDF in the dashboard for 24 months. ' +
      'Payment is taken by card or bank transfer. Failed payments are retried 3 times over 7 days before the account is paused. ' +
      'Taxes are added at checkout according to the billing country.',
  },
];

/** The docs repository after a later edit, used by the "updates propagate" and operations walkthroughs. */
export const EDITED_KEYS_SENTENCE = {
  before: 'The previous secret keeps working for a 24 hour grace period',
  after: 'The previous secret keeps working for a 48 hour grace period',
  commit: 'e19f0aa',
  date: '2026-03-02',
};
