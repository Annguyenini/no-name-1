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
