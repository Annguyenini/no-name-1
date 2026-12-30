import { buildDeviceExtra, getOrCreateDeviceId } from '../utils/device-id';
import { ApiError, request } from './client';

export interface UserDeviceRecord {
  device_id: string;
  user_id: string;
  extra: Record<string, unknown>;
}

export interface UserDevicePayload {
  device_id: string;
  extra?: Record<string, unknown>;
}

export type EnsureUserDeviceResult =
  | { status: 'created'; device_id: string; device: UserDeviceRecord }
  | { status: 'exists'; device_id: string };

function sanitizeDeviceBody(input: UserDevicePayload): UserDevicePayload {
  const body: UserDevicePayload = { device_id: input.device_id };
  if (input.extra && typeof input.extra === 'object' && !Array.isArray(input.extra)) {
    body.extra = input.extra;
  }
  return body;
}

export async function registerUserDevice(
  input: UserDevicePayload,
  signal?: AbortSignal,
): Promise<UserDeviceRecord> {
  return request<UserDeviceRecord>('/user-devices/device', {
    method: 'POST',
    body: sanitizeDeviceBody(input),
    authenticated: true,
    signal,
  });
}

export async function updateUserDevice(
  input: UserDevicePayload,
  signal?: AbortSignal,
): Promise<UserDeviceRecord> {
  return request<UserDeviceRecord>('/user-devices/device', {
    method: 'PATCH',
    body: sanitizeDeviceBody(input),
    authenticated: true,
    signal,
  });
}

/**
 * Registers the current device on the backend for the authenticated user.
 * If the backend responds with 409 (device_id or user_id already exists),
 * returns peacefully without throwing.
 */
export async function ensureUserDeviceRegistered(
  extra_override?: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<EnsureUserDeviceResult> {
  const device_id = await getOrCreateDeviceId();
  const extra: Record<string, unknown> = {
    ...buildDeviceExtra(),
    ...(extra_override && !Array.isArray(extra_override) ? extra_override : {}),
  };

  try {
    const device = await registerUserDevice({ device_id, extra }, signal);
    return { status: 'created', device_id, device };
  } catch (error: unknown) {
    if (error instanceof ApiError && error.status === 409) {
      return { status: 'exists', device_id };
    }
    throw error;
  }
}

export const user_devices_api = {
  registerUserDevice,
  updateUserDevice,
  ensureUserDeviceRegistered,
};
