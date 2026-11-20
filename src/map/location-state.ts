import type { LocationPhase, MapPosition } from './map.types';

export function permissionPhase(permission: { granted: boolean; canAskAgain: boolean; status: string }): LocationPhase {
  if (permission.granted) return 'locating';
  if (!permission.canAskAgain) return 'blocked';
  return permission.status === 'undetermined' ? 'prompt' : 'denied';
}
export function validPosition(position: MapPosition): boolean {
  return Number.isFinite(position.latitude) && Math.abs(position.latitude) <= 90
    && Number.isFinite(position.longitude) && Math.abs(position.longitude) <= 180;
}
