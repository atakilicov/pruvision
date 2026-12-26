import { isIP } from 'node:net';
import { DomainError } from '../../../shared/errors/domain-error.js';

const API_PATH = '/api/integration/v1';

/**
 * The address an admin types, reduced to `scheme://host[:port][/path]` without
 * the API path. Outside development the address must be HTTPS and must not
 * point at this machine or a private network, because the API calls it with
 * the institution's key.
 */
export function normaliseBaseUrl(
  input: string,
  allowInsecure: boolean,
): string {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw invalid('The address is not a valid URL');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:')
    throw invalid('The address must start with https://');
  if (url.username || url.password || url.search || url.hash)
    throw invalid('The address must not contain credentials or a query');
  if (!allowInsecure) {
    if (url.protocol !== 'https:')
      throw invalid('The address must start with https://');
    if (isLocalHost(url.hostname))
      throw invalid('The address must be a public host name');
  }
  let path = url.pathname.replace(/\/+$/, '');
  if (path.endsWith(API_PATH)) path = path.slice(0, -API_PATH.length);
  return `${url.protocol}//${url.host}${path}`;
}

export function apiUrl(baseUrl: string, path: string): string {
  return `${baseUrl}${API_PATH}${path}`;
}

function isLocalHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  const version = isIP(host);
  if (version === 6) {
    return (
      host === '::1' ||
      host === '::' ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe80') ||
      host.startsWith('::ffff:')
    );
  }
  if (version !== 4) return false;
  const [a, b] = host.split('.').map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

function invalid(message: string): DomainError {
  return DomainError.invalid('SIS_BASE_URL_INVALID', message);
}
