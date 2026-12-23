import { ApiError, request } from './client';

export type TripContentMimeType = 'image/jpeg' | 'video/mp4';

export interface TripContentFileRequest {
  id: string;
  content_type: TripContentMimeType;
}

const uuid_pattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const allowed_mime_types: ReadonlySet<string> = new Set(['image/jpeg', 'video/mp4']);

export class TripContentApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TripContentApiError';
  }
}

function assertUuid(value: string, label: string): string {
  const trimmed = value.trim();
  if (!uuid_pattern.test(trimmed)) {
    throw new TripContentApiError(`Invalid ${label} UUID.`);
  }
  return trimmed;
}

function assertContentType(value: string): TripContentMimeType {
  if (!allowed_mime_types.has(value)) {
    throw new TripContentApiError('File content_type must be image/jpeg or video/mp4.');
  }
  return value as TripContentMimeType;
}

function parseSignedUrl(value: unknown): string {
  if (typeof value === 'object' && value !== null && 'url' in value && typeof value.url === 'string') {
    try {
      const parsed = new URL(value.url);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return value.url;
      }
    } catch {
      // Avoid logging signed URLs.
    }
  }
  throw new TripContentApiError('The server returned an invalid signed file URL.');
}

// /validate may return either a plain-text key, a JSON string, or { storage_key: string }.
function parseStorageKey(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new TripContentApiError('The server returned an empty storage key.');
  }
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (typeof parsed === 'string' && parsed.trim()) {
      return parsed.trim();
    }
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      'storage_key' in parsed &&
      typeof parsed.storage_key === 'string' &&
      parsed.storage_key.trim()
    ) {
      return parsed.storage_key.trim();
    }
  } catch {
    // Plain-text storage key response from NestJS.
  }
  return trimmed;
}

function buildFileBody(payload: TripContentFileRequest): TripContentFileRequest {
  return {
    id: assertUuid(payload.id, 'file'),
    content_type: assertContentType(payload.content_type),
  };
}

export const trip_content_api = {
  async getFileAccessUrl(
    trip_id: string,
    payload: TripContentFileRequest,
    signal?: AbortSignal,
  ): Promise<string> {
    const valid_trip_id = assertUuid(trip_id, 'trip');
    const body = buildFileBody(payload);
    const data = await request<unknown>(
      `/trip-content-cards/${encodeURIComponent(valid_trip_id)}/files/access-url`,
      { method: 'POST', authenticated: true, body, signal },
    );
    return parseSignedUrl(data);
  },

  async getFileUploadUrl(
    trip_id: string,
    payload: TripContentFileRequest,
    signal?: AbortSignal,
  ): Promise<string> {
    const valid_trip_id = assertUuid(trip_id, 'trip');
    const body = buildFileBody(payload);
    const data = await request<unknown>(
      `/trip-content-cards/${encodeURIComponent(valid_trip_id)}/files/upload-url`,
      { method: 'POST', authenticated: true, body, signal },
    );
    return parseSignedUrl(data);
  },

  async validateFileUpload(
    trip_id: string,
    payload: TripContentFileRequest,
    signal?: AbortSignal,
  ): Promise<string> {
    const valid_trip_id = assertUuid(trip_id, 'trip');
    const body = buildFileBody(payload);
    const raw = await request<string>(
      `/trip-content-cards/${encodeURIComponent(valid_trip_id)}/files/validate`,
      { method: 'POST', authenticated: true, body, signal, response_type: 'text' },
    );
    return parseStorageKey(raw);
  },
};

export function tripContentErrorMessage(error: unknown): string {
  if (error instanceof TripContentApiError) return error.message;
  if (error instanceof ApiError) {
    if (error.status === 400) return 'The trip or file request was invalid.';
    if (error.status === 401) return 'Your session expired. Please sign in again.';
    if (error.status === 403) return 'You do not have permission for this trip.';
    if (error.status === 404) return 'The trip membership or uploaded file was not found.';
    if (error.status >= 500) return 'The server could not complete this file request. Please retry.';
  }
  return 'Unable to reach the server. Check your connection and try again.';
}
