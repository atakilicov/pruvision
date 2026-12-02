import Constants from 'expo-constants';

/**
 * API origin without the `/api/v1` prefix (the contract paths carry it).
 * `EXPO_PUBLIC_API_URL` wins; in development the app talks to the Mac that
 * serves Metro, where `make up` runs the API on port 3000.
 */
function apiOrigin(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL;
  if (configured) return configured.replace(/\/+$/, '');
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  return `http://${host ?? 'localhost'}:3000`;
}

export const API_ORIGIN = apiOrigin();
