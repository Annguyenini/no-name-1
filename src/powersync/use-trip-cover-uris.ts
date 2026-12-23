import { useEffect, useMemo, useRef, useState } from 'react';
import { downloadTripCover, getLocalTripCoverUri } from './trip-cover-upload';

export interface TripCoverLookupItem {
  id: string;
  image_cover_key?: string | null;
}

/**
 * Resolves cover image URIs local-first for a list of trips, falling back to
 * `GET /trip/cover/:trip_id` and caching the downloaded image locally when
 * `image_cover_key` is present but the file is missing on this device.
 */
export function useTripCoverUris(
  scope: string,
  trips: readonly TripCoverLookupItem[],
): Record<string, string> {
  const [downloaded_uris, setDownloadedUris] = useState<Record<string, string>>({});
  const requested_ids = useRef<Set<string>>(new Set());

  const local_uris = useMemo(() => {
    const map: Record<string, string> = {};
    for (const trip of trips) {
      const local_uri = getLocalTripCoverUri(scope, trip.id);
      if (local_uri) map[trip.id] = local_uri;
    }
    return map;
  }, [scope, trips]);

  useEffect(() => {
    const missing = trips.filter((trip) => {
      if (local_uris[trip.id]) return false;
      if (!trip.image_cover_key) return false;
      if (requested_ids.current.has(trip.id)) return false;
      requested_ids.current.add(trip.id);
      return true;
    });
    if (missing.length === 0) return;

    const controller = new AbortController();
    void Promise.all(
      missing.map(async (trip) => {
        try {
          const uri = await downloadTripCover(scope, trip.id, controller.signal);
          return [trip.id, uri] as const;
        } catch (error) {
          console.warn('Trip cover fetch failed:', trip.id, error);
          requested_ids.current.delete(trip.id);
          return null;
        }
      }),
    ).then((results) => {
      if (controller.signal.aborted) return;
      const updates: Record<string, string> = {};
      for (const entry of results) {
        if (entry) updates[entry[0]] = entry[1];
      }
      if (Object.keys(updates).length > 0) {
        setDownloadedUris((prev) => ({ ...prev, ...updates }));
      }
    });

    return () => controller.abort();
  }, [local_uris, scope, trips]);

  return useMemo(
    () => ({ ...downloaded_uris, ...local_uris }),
    [downloaded_uris, local_uris],
  );
}
