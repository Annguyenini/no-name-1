import { Directory, File, Paths } from 'expo-file-system';
import { parseProfile } from '@/backend/api/users';
import type { Profile } from '@/backend/api/users';
import { backend_url } from '@/backend/config';

export interface CachedProfile { profile: Profile; avatar_file: string | null; cached_at: string; }
const generations = new Map<string, number>();
let sequence = 0;

function directory(user_id: string) {
  if (!/^[a-zA-Z0-9_-]+$/.test(user_id)) throw new Error('Invalid cache identity');
  return new Directory(Paths.document, 'profiles', encodeURIComponent(backend_url.replace(/\/+$/, '')), user_id);
}
export function readProfileCache(user_id: string): CachedProfile | null {
  try {
    const file = new File(directory(user_id), 'profile.json');
    if (!file.exists) return null;
    const data = JSON.parse(file.textSync());
    const profile = parseProfile(data.profile);
    if (profile.id !== user_id || typeof data.cached_at !== 'string') return null;
    const avatar_file = typeof data.avatar_file === 'string' && /^avatar-[a-zA-Z0-9-]+\.jpg$/.test(data.avatar_file)
      ? data.avatar_file : null;
    return { profile, cached_at: data.cached_at, avatar_file };
  } catch { return null; } // A missing/corrupt cache never invalidates authentication.
}
export function avatarCacheUri(user_id: string, avatar_file: string | null): string | null {
  if (!avatar_file || !/^avatar-[a-zA-Z0-9-]+\.jpg$/.test(avatar_file)) return null;
  const file = new File(directory(user_id), avatar_file);
  return file.exists ? file.uri : null;
}
export function saveProfileCache(profile: Profile, avatar_file = readProfileCache(profile.id)?.avatar_file ?? null): CachedProfile {
  const dir = directory(profile.id);
  dir.create({ intermediates: true, idempotent: true });
  const record = { profile, avatar_file, cached_at: new Date().toISOString() };
  const temporary = new File(dir, 'profile.tmp');
  temporary.writeSync(JSON.stringify(record));
  temporary.moveSync(new File(dir, 'profile.json'), { overwrite: true });
  return record;
}
export async function saveAvatarCache(user_id: string, source: string, isCurrent: () => boolean = () => true): Promise<string | null> {
  const generation = generations.get(user_id) ?? 0;
  const dir = directory(user_id);
  dir.create({ intermediates: true, idempotent: true });
  const filename = `avatar-${Date.now()}-${sequence++}.jpg`;
  const target = new File(dir, filename);
  try {
    if (source.startsWith('file://')) await new File(source).copy(target);
    else await File.downloadFileAsync(source, target); // Signed URL: never attach access tokens.
    if (!isCurrent() || generation !== (generations.get(user_id) ?? 0)) return null;
    if (!target.exists || target.size <= 0 || target.size > 5 * 1024 * 1024) throw new Error('Invalid avatar download');
    const previous = readProfileCache(user_id);
    if (!previous) return null;
    saveProfileCache(previous.profile, filename);
    if (previous.avatar_file) {
      try { new File(dir, previous.avatar_file).delete(); } catch { /* Already absent. */ }
    }
    return target.uri;
  } finally {
    if (readProfileCache(user_id)?.avatar_file !== filename && target.exists) target.delete();
  }
}
export function clearProfileCache(user_id: string): void {
  generations.set(user_id, (generations.get(user_id) ?? 0) + 1);
  const dir = directory(user_id);
  if (dir.exists) dir.delete();
}
