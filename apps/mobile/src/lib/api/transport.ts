// openapi-fetch hands every call over as a Request. Expo SDK 58 installs its
// native fetch (expo/fetch) globally, and that reads a Request's body through
// a private field of React Native's fetch polyfill. Requests therefore go out
// as (url, init) with the body as text: the form expo/fetch supports best, and
// one that can be sent again after a token refresh.

export type Outgoing = { url: string; init: RequestInit & { headers: Record<string, string> } };

export async function unpack(request: Request): Promise<Outgoing> {
  const headers: Record<string, string> = {};
  request.headers.forEach((value, key) => {
    headers[key] = value;
  });
  const body = request.method === 'GET' || request.method === 'HEAD' ? '' : await request.text();
  return {
    url: request.url,
    init: { method: request.method, headers, body: body || undefined, signal: request.signal },
  };
}

/** Sends with the global fetch of the moment, plus extra headers. */
export function send({ url, init }: Outgoing, extra?: Record<string, string>): Promise<Response> {
  return fetch(url, extra ? { ...init, headers: { ...init.headers, ...extra } } : init);
}
