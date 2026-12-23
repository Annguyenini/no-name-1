import { Directory, File, Paths } from 'expo-file-system';
import { fetch as expoFetch } from 'expo/fetch';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { trip_cover_api } from '@/backend/api/trip-cover';

function tripCoverDirectory(scope: string) {
  return new Directory(Paths.document, 'trip-covers', encodeURIComponent(scope));
}

export function getLocalTripCoverUri(scope: string, trip_id: string): string | null {
  if (!/^[a-f0-9-]+$/i.test(trip_id)) return null;
  const file = new File(tripCoverDirectory(scope), `${trip_id}.jpg`);
  return file.exists ? file.uri : null;
}

const in_flight_cover_downloads = new Map<string, Promise<string>>();

/**
 * Checks local disk first; if missing, fetches a signed read URL from
 * `GET /trip/cover/:trip_id` and caches it under `trip-covers/<scope>/<trip_id>.jpg`.
 */
export async function downloadTripCover(
  scope: string,
  trip_id: string,
  signal?: AbortSignal,
): Promise<string> {
  const existing = getLocalTripCoverUri(scope, trip_id);
  if (existing) return existing;
  if (!/^[a-f0-9-]+$/i.test(trip_id)) {
    throw new TripCoverUploadError('Invalid trip ID for cover image.');
  }

  const key = `${scope}|${trip_id}`;
  const pending = in_flight_cover_downloads.get(key);
  if (pending) return pending;

  const task = (async () => {
    const signed_url = await trip_cover_api.getCoverAccessUrl(trip_id, signal);
    const dir = tripCoverDirectory(scope);
    dir.create({ intermediates: true, idempotent: true });
    const temp_file = new File(dir, `${trip_id}.jpg.tmp`);
    const target_file = new File(dir, `${trip_id}.jpg`);
    let moved = false;
    try {
      // Signed storage URL already supplies authorization. Never attach app tokens.
      await File.downloadFileAsync(signed_url, temp_file, { idempotent: true });
      if (!temp_file.exists || temp_file.size <= 0) {
        throw new TripCoverUploadError('The downloaded cover image was empty.');
      }
      temp_file.moveSync(target_file, { overwrite: true });
      moved = true;
      if (!target_file.exists || target_file.size <= 0) {
        throw new TripCoverUploadError('The downloaded cover image could not be saved.');
      }
      return target_file.uri;
    } catch (error) {
      console.warn('Trip cover download failed:', trip_id, error);
      if (moved && target_file.exists) {
        try { target_file.delete(); } catch { /* Best-effort cleanup. */ }
      }
      if (error instanceof TripCoverUploadError) throw error;
      throw new TripCoverUploadError(
        error instanceof Error ? error.message : 'Could not download the trip cover.',
      );
    } finally {
      // moveSync updates temp_file.uri to the destination in expo-file-system v58.
      if (!moved && temp_file.exists) {
        try { temp_file.delete(); } catch { /* Best-effort temp cleanup. */ }
      }
    }
  })();

  in_flight_cover_downloads.set(key, task);
  try {
    return await task;
  } finally {
    in_flight_cover_downloads.delete(key);
  }
}

export async function saveLocalTripCover(
  scope: string,
  trip_id: string,
  source_uri: string,
): Promise<string> {
  if (!/^[a-f0-9-]+$/i.test(trip_id)) {
    throw new TripCoverUploadError('Invalid trip ID for cover image.');
  }
  const dir = tripCoverDirectory(scope);
  dir.create({ intermediates: true, idempotent: true });
  const target = new File(dir, `${trip_id}.jpg`);
  const rendered = await ImageManipulator.manipulate(source_uri).renderAsync();
  const jpeg = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.85 });
  const generated = new File(jpeg.uri);
  try {
    if (target.exists) target.delete();
    await generated.copy(target);
    if (!target.exists || target.size <= 0) {
      throw new TripCoverUploadError('The cover image could not be saved.');
    }
    return target.uri;
  } finally {
    if (generated.exists) {
      try { generated.delete(); } catch { /* Temporary conversion file only. */ }
    }
  }
}

export class TripCoverUploadError extends Error {
  constructor(
    message: string,
    public readonly confirmation_uncertain = false,
  ) {
    super(message);
    this.name = 'TripCoverUploadError';
  }
}

export interface UploadTripCoverInput {
  trip_id: string;
  local_uri: string;
  content_type?: string;
  signal?: AbortSignal;
}

/**
 * Uploads a trip cover image using the backend's signed upload URL + tag, then
 * calls /trip/cover/validate so the backend verifies the object and updates the
 * trip's image_cover_key (synced back to the client by PowerSync).
 */
export async function uploadTripCover(input: UploadTripCoverInput): Promise<unknown> {
  const local_file = new File(input.local_uri);
  if (!local_file.exists || local_file.size <= 0) {
    throw new TripCoverUploadError('The selected cover image is missing or empty.');
  }

  // Step 1: request a signed PUT URL and tag from the backend.
  const { url, tag } = await trip_cover_api.getCoverUploadUrl(input.trip_id, input.signal);

  // Step 2: upload the image bytes directly to object storage (never attach app tokens).
  let response: Awaited<ReturnType<typeof expoFetch>>;
  try {
    response = await expoFetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': input.content_type ?? 'image/jpeg' },
      body: local_file,
      credentials: 'omit',
      signal: input.signal,
    });
  } catch {
    throw new TripCoverUploadError('Cover upload could not be confirmed. Check your connection and retry.');
  }

  if (!response.ok) {
    throw new TripCoverUploadError('Storage rejected the cover upload. Please retry.');
  }

  // Step 3: confirm with the backend using { trip_id, tag }.
  try {
    return await trip_cover_api.validateCoverUpload(input.trip_id, tag, input.signal);
  } catch (error) {
    throw new TripCoverUploadError(
      error instanceof Error
        ? error.message
        : 'The server could not confirm the cover upload. Reload the trip before retrying.',
      true,
    );
  }
}
