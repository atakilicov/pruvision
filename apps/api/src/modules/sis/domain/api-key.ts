/** The key EduMetrics prints once (`php api/bin/integration-key.php create …`). */
const API_KEY = /^emk_[A-Za-z0-9_-]{20,200}$/;

export function isApiKey(value: string): boolean {
  return API_KEY.test(value);
}

/** The part of the key that may be shown, to recognise it. */
export function apiKeyPrefix(key: string): string {
  return key.slice(0, 12);
}
