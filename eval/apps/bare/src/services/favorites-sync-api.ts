export type FavoritesPayload = {
  order: number[];
  updatedAt: number;
};

const SYNC_URL = process.env.EXPO_PUBLIC_SYNC_URL ?? 'http://localhost:4000';

export async function fetchRemoteFavorites(): Promise<FavoritesPayload | null> {
  const response = await fetch(`${SYNC_URL}/favorites`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Sync server returned ${response.status}`);
  return (await response.json()) as FavoritesPayload;
}

/**
 * Returns the record the server actually ended up storing. The server rejects
 * writes older than what it already has (see server/index.js), so this can
 * come back different from `payload` if another device's write already won —
 * the caller uses that to adopt the winning state instead of assuming its own
 * write landed.
 */
export async function pushRemoteFavorites(payload: FavoritesPayload): Promise<FavoritesPayload> {
  const response = await fetch(`${SYNC_URL}/favorites`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw new Error(`Sync server returned ${response.status}`);
  return (await response.json()) as FavoritesPayload;
}
