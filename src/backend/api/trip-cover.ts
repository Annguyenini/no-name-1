import { ApiError, request } from './client';

export interface TripCoverUploadUrlResponse {
  url: string;
  tag: string;
}

const uuid_pattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class TripCoverApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TripCoverApiError';
  }
}

function assertUuid(value: string, label: string): string {
  const trimmed = value.trim();
  if (!uuid_pattern.test(trimmed)) {
    throw new TripCoverApiError(`Invalid ${label} UUID.`);
  }
  return trimmed;
}

function parseSignedUrlResponse(value: unknown): string {
  if (typeof value === 'object' && value !== null) {
    const candidate =
      'url' in value && typeof value.url === 'string'
        ? value.url
        : 'signed_url' in value && typeof value.signed_url === 'string'
          ? value.signed_url
          : null;
    if (candidate) {
      try {
        const parsed = new URL(candidate);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          return candidate;
        }
      } catch {
        // Avoid logging signed URLs.
      }
    }
  }
  throw new TripCoverApiError('The server returned an invalid trip cover signed URL.');
}

function parseUploadUrlResponse(value: unknown): TripCoverUploadUrlResponse {
  if (
    typeof value === 'object' &&
    value !== null &&
    'url' in value &&
    typeof value.url === 'string' &&
    'tag' in value &&
    typeof value.tag === 'string' &&
    value.tag.trim()
  ) {
    try {
      const parsed = new URL(value.url);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return { url: value.url, tag: value.tag };
      }
    } catch {
      // Avoid logging signed URLs.
    }
  }
  throw new TripCoverApiError('The server returned an invalid trip cover upload URL.');
}

export const trip_cover_api = {
  async getCoverAccessUrl(
    trip_id: string,
    signal?: AbortSignal,
  ): Promise<string> {
    const valid_trip_id = assertUuid(trip_id, 'trip');
    const data = await request<unknown>(
      `/trip/cover/${encodeURIComponent(valid_trip_id)}`,
      { method: 'GET', authenticated: true, signal },
    );
    return parseSignedUrlResponse(data);
  },

  async getCoverUploadUrl(
    trip_id: string,
    signal?: AbortSignal,
  ): Promise<TripCoverUploadUrlResponse> {
    const valid_trip_id = assertUuid(trip_id, 'trip');
    const data = await request<unknown>('/trip/cover/upload-url', {
      method: 'POST',
      authenticated: true,
      body: { trip_id: valid_trip_id },
      signal,
    });
    return parseUploadUrlResponse(data);
  },

  async validateCoverUpload(
    trip_id: string,
    tag: string,
    signal?: AbortSignal,
  ): Promise<unknown> {
    const valid_trip_id = assertUuid(trip_id, 'trip');
    if (!tag.trim()) {
      throw new TripCoverApiError('Missing trip cover upload tag.');
    }
    return request<unknown>('/trip/cover/validate', {
      method: 'POST',
      authenticated: true,
      body: { trip_id: valid_trip_id, tag },
      signal,
    });
  },
};

export function tripCoverErrorMessage(error: unknown): string {
  if (error instanceof TripCoverApiError) return error.message;
  if (error instanceof ApiError) {
    if (error.status === 400) return 'The trip cover request was invalid.';
    if (error.status === 401) return 'Your session expired. Please sign in again.';
    if (error.status === 403) return 'Only a trip owner or admin can update the cover.';
    if (error.status === 404) return 'The trip or uploaded cover was not found.';
    if (error.status >= 500) return 'The server could not update the trip cover. Please retry.';
  }
  return 'Unable to reach the server. Check your connection and try again.';
}
