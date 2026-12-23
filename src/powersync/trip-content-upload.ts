import { File } from 'expo-file-system';
import { fetch as expoFetch } from 'expo/fetch';
import { ApiError } from '@/backend/api/client';
import { trip_content_api, type TripContentMimeType } from '@/backend/api/trip-content';
import { mediaUri } from '@/local/media';
import { powersync_db } from './db';
import {
  mapTripContentFile,
  updateTripContentFileUploadState,
  type PowerSyncTripContentFileRow,
} from './trip-content';

export interface UploadTripContentFileInput {
  trip_id: string;
  file_id: string;
  local_uri: string;
  content_type: TripContentMimeType;
  signal?: AbortSignal;
}

export class TripContentUploadError extends Error {
  constructor(
    message: string,
    public readonly confirmation_uncertain = false,
  ) {
    super(message);
    this.name = 'TripContentUploadError';
  }
}

export async function getTripContentFileAccessUrl(
  trip_id: string,
  file_id: string,
  content_type: TripContentMimeType,
  signal?: AbortSignal,
): Promise<string> {
  return trip_content_api.getFileAccessUrl(trip_id, { id: file_id, content_type }, signal);
}

/**
 * Uploads a local file to S3 via the backend's signed upload URL, validates it
 * with the backend, and marks the local PowerSync row complete only after the
 * backend confirms the object exists and returns its storage key.
 */
export async function uploadTripContentFile(
  input: UploadTripContentFileInput,
): Promise<string> {
  const local_file = new File(input.local_uri);
  if (!local_file.exists || local_file.size <= 0) {
    throw new TripContentUploadError('The local file is missing or empty.');
  }

  const file_payload = { id: input.file_id, content_type: input.content_type };

  // Step 1: ensure the local row is marked pending while upload starts.
  await updateTripContentFileUploadState({
    id: input.file_id,
    upload_status: 'pending',
  });

  // Step 2: request a signed PUT URL from the backend.
  let upload_url: string;
  try {
    upload_url = await trip_content_api.getFileUploadUrl(
      input.trip_id,
      file_payload,
      input.signal,
    );
  } catch (error) {
    await updateTripContentFileUploadState({
      id: input.file_id,
      upload_status: 'failed',
    });
    throw error;
  }

  // Step 3: upload the local file bytes directly to object storage (no app auth headers).
  try {
    // Signed storage URL already supplies authorization. Never attach app tokens.
    const response = await expoFetch(upload_url, {
      method: 'PUT',
      headers: { 'Content-Type': input.content_type },
      body: local_file,
      credentials: 'omit',
      signal: input.signal,
    });
    if (!response.ok) {
      await updateTripContentFileUploadState({
        id: input.file_id,
        upload_status: 'failed',
      });
      throw new TripContentUploadError('Storage rejected the file upload. Retry when ready.');
    }
  } catch (error) {
    await updateTripContentFileUploadState({
      id: input.file_id,
      upload_status: 'failed',
    });
    if (error instanceof TripContentUploadError) throw error;
    throw new TripContentUploadError('File upload could not be confirmed. Check your connection and retry.');
  }

  // Step 4: ask the backend to verify the object exists, then store the returned storage_key and mark completed.
  try {
    const storage_key = await trip_content_api.validateFileUpload(
      input.trip_id,
      file_payload,
      input.signal,
    );
    await updateTripContentFileUploadState({
      id: input.file_id,
      storage_key,
      upload_status: 'completed',
    });
    return storage_key;
  } catch (error) {
    await updateTripContentFileUploadState({
      id: input.file_id,
      upload_status: 'failed',
    });
    throw new TripContentUploadError(
      error instanceof Error
        ? error.message
        : 'The server could not confirm the uploaded file. Retry validation before re-uploading.',
      true,
    );
  }
}

interface PendingUploadRow extends PowerSyncTripContentFileRow {
  trip_id: string | null;
}

const pending_uploads_sql =
  "SELECT f.id, f.content_id, f.storage_key, f.upload_time, f.last_modify_time, f.meta_data, f.upload_status, f.file_type, f.mime_type, c.trip_id FROM trip_content_files f INNER JOIN trip_content_card c ON c.id = f.content_id WHERE f.upload_status IN ('pending', 'failed') ORDER BY f.upload_time ASC";

let retry_queue_running = false;

/**
 * Sequentially retries any trip_content_files rows still in 'pending' or 'failed'
 * status that have a local file on this device. Stops early on network errors so
 * offline retries do not hammer the backend.
 */
export async function retryPendingTripContentUploads(scope: string): Promise<void> {
  if (retry_queue_running) return;
  retry_queue_running = true;
  try {
    const rows = await powersync_db.getAll<PendingUploadRow>(pending_uploads_sql);
    for (const row of rows) {
      if (!row.trip_id) continue;
      const file = mapTripContentFile(row);
      const local_file_name = file.meta_data.local_file_name;
      if (!local_file_name) continue;
      let local_uri: string | null = null;
      try {
        local_uri = mediaUri(scope, local_file_name);
      } catch {
        continue;
      }
      if (!local_uri) continue;
      try {
        await uploadTripContentFile({
          trip_id: row.trip_id,
          file_id: file.id,
          local_uri,
          content_type: file.mime_type,
        });
      } catch (error) {
        if (error instanceof ApiError && error.code === 'NETWORK_ERROR') {
          break;
        }
        console.warn('Retry upload failed for file:', file.id, error);
      }
    }
  } finally {
    retry_queue_running = false;
  }
}
