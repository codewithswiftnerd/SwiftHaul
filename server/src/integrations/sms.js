// SMS provider adapters, chosen by SMS_PROVIDER. Each has send({ to, body }) -> { ref }; failures throw.
// "none" never sends: the notification service logs those messages as "skipped" and never claims they were sent.
import { config } from '../config/index.js';

const noneProvider = { name: 'none', configured: false, async send() { throw new Error('No SMS provider configured'); } };

/** Termii: POST {BASE_URL}/api/sms/send per https://developers.termii.com/messaging-api. BASE_URL is account-specific. */
export function createTermiiProvider({ apiKey, senderId, baseUrl, channel = 'dnd', fetchImpl = globalThis.fetch, timeoutMs = 10000 }) {
  return {
    name: 'termii', configured: true,
    async send({ to, body }) {
      const res = await fetchImpl(`${baseUrl}/api/sms/send`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(timeoutMs),
        body: JSON.stringify({ api_key: apiKey, to: to.replace(/^\+/, ''), from: senderId, sms: body, type: 'plain', channel }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || (json.code && json.code !== 'ok') || !(json.message_id || json.message_id_str)) {
        throw new Error(`Termii: ${json.message || `HTTP ${res.status}`}`.slice(0, 300));
      }
      return { ref: String(json.message_id_str || json.message_id) };
    },
  };
}

let provider = config.sms.provider === 'termii' ? createTermiiProvider(config.sms.termii) : noneProvider;
export const getSmsProvider = () => provider;
/** Tests only. */
export const setSmsProvider = (p) => { provider = p ?? noneProvider; };
