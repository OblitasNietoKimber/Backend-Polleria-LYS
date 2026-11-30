import { createClient } from '@insforge/sdk';
import { getConfigurationError } from './insforgeConfig';
import { createBackendFetch } from './backendFetch';

const baseUrl = import.meta.env.VITE_INSFORGE_BASE_URL;
const anonKey = import.meta.env.VITE_INSFORGE_ANON_KEY;
export const configurationError = getConfigurationError(baseUrl, anonKey, {
  localPort: import.meta.env.VITE_LOCAL_FLOW_BACKEND_PORT,
  localPreview: import.meta.env.DEV && import.meta.env.MODE === 'flujo-local',
});
export const backendUsage = createBackendFetch(globalThis.fetch.bind(globalThis));
if (import.meta.env.DEV && typeof window !== 'undefined') window.lysBackendUsage = backendUsage;
export const insforge = configurationError ? null : createClient({ baseUrl, anonKey,
  fetch: backendUsage.fetch, retryCount: 1, retryDelay: 1000 });
export function requireInsforge() {
  if (configurationError) throw new Error(configurationError);
  return insforge;
}
