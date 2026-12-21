import { ApiError, request } from './client';

export interface PublicProfile {
  id: string;
  username: string;
  display_name: string;
}

export interface Profile extends PublicProfile {
  status: string;
  avatar_properties: unknown;
}

export class ProfileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProfileError';
  }
}

export function parsePublicProfile(value: unknown): PublicProfile {
  if (typeof value !== 'object' || value === null
    || !('id' in value) || typeof value.id !== 'string'
    || !('username' in value) || typeof value.username !== 'string'
    || !('display_name' in value) || typeof value.display_name !== 'string') {
    throw new ProfileError('The server returned an invalid profile.');
  }
  return value as PublicProfile;
}

export function parseProfile(value: unknown): Profile {
  parsePublicProfile(value);
  if (typeof value !== 'object' || value === null
    || !('status' in value) || typeof value.status !== 'string'
    || !('avatar_properties' in value)) {
    throw new ProfileError('The server returned an incomplete profile.');
  }
  return value as Profile;
}

function parseAvatarUrl(value: unknown): string {
  if (typeof value === 'object' && value !== null && 'url' in value && typeof value.url === 'string') {
    try {
      const url = new URL(value.url);
      if (url.protocol === 'http:' || url.protocol === 'https:') return value.url;
    } catch { /* Report a safe message without logging the signed URL. */ }
  }
  throw new ProfileError('The server returned an invalid avatar URL.');
}

export const users_api = {
  async getMe(signal?: AbortSignal): Promise<Profile> {
    return parseProfile(await request<unknown>('/users/me', { method: 'GET', authenticated: true, signal }));
  },
  async getUser(user_id: string, signal?: AbortSignal): Promise<PublicProfile> {
    return parsePublicProfile(await request<unknown>(`/users/user?user_id=${encodeURIComponent(user_id)}`, {
      method: 'GET', authenticated: true, signal,
    }));
  },
  async createProfile(username: string, display_name: string): Promise<Profile> {
    return parseProfile(await request<unknown>('/users/create-profile', {
      method: 'POST', authenticated: true, body: { username, display_name },
    }));
  },
  async updateDisplayName(display_name: string): Promise<Profile> {
    return parseProfile(await request<unknown>('/users/update-display-name', {
      method: 'PATCH', authenticated: true, body: { display_name },
    }));
  },
  async getMyAvatar(signal?: AbortSignal): Promise<string> {
    return parseAvatarUrl(await request<unknown>('/users/me/avatar', { method: 'GET', authenticated: true, signal }));
  },
  async getUserAvatar(user_id: string, signal?: AbortSignal): Promise<string> {
    return parseAvatarUrl(await request<unknown>(`/users/avatar?user_id=${encodeURIComponent(user_id)}`, {
      method: 'GET', authenticated: true, signal,
    }));
  },
  async getAvatarUploadUrl(): Promise<string> {
    return parseAvatarUrl(await request<unknown>('/users/avatar/upload-url', { method: 'GET', authenticated: true }));
  },
  async validateAvatarUpload(avatar_properties: unknown): Promise<Profile> {
    if (avatar_properties === undefined) throw new ProfileError('Reload your profile before confirming the avatar.');
    avatar_properties ={"test":"test"}
    return parseProfile(await request<unknown>('/users/avatar/validate-upload', {
      method: 'PATCH', authenticated: true, body: avatar_properties,
    }));
  },
};

export function profileErrorMessage(error: unknown): string {
  if (error instanceof ProfileError) return error.message;
  if (error instanceof ApiError) {
    if (['REFRESH_REJECTED', 'NO_REFRESH_TOKEN', 'AUTH_RETRY_LIMIT', 'AUTH_REQUIRED'].includes(error.code ?? '')) {
      return 'Your session could not be verified. Use the account controls below to sign in again.';
    }
    if (error.status === 400) return 'The server rejected the submitted values. Check your input and retry.';
    if (error.status === 404) return 'The profile was not found. Reload to check its current state.';
    if (error.status === 409) return 'A profile already exists or this username is taken. Reload or choose another username.';
    if (error.status >= 500) return 'The server could not complete this operation. Please retry later.';
  }
  return 'Unable to complete this operation. Check your connection and try again.';
}
