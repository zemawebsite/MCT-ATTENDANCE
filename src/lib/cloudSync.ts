import type { AppState } from '../types/sync';

export const CLOUDFLARE_MCT_API =
  (import.meta.env.VITE_MCT_API_URL as string | undefined) ||
  'https://mct.rojel-nigeria.workers.dev';

export async function fetchCloudState(): Promise<AppState | null> {
  try {
    const res = await fetch(`${CLOUDFLARE_MCT_API}/api/state`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { ok?: boolean; state?: AppState };
    if (!data.ok || !data.state) return null;
    return data.state;
  } catch {
    return null;
  }
}

export async function pushCloudState(state: AppState): Promise<boolean> {
  try {
    const res = await fetch(`${CLOUDFLARE_MCT_API}/api/state`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(state),
    });
    return res.ok;
  } catch {
    return false;
  }
}
