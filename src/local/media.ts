import { Directory, File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as Crypto from 'expo-crypto';
import type { ImagePickerAsset } from 'expo-image-picker';
export class StorageFullError extends Error {
    constructor() { super('Not enough storage. Nothing saved. Free up space on your phone and try again.'); this.name = 'StorageFullError'; }
}
export class PhotoPermissionError extends Error {
    constructor(message: string, readonly can_open_settings: boolean) { super(message); this.name = 'PhotoPermissionError'; }
}
export function assertStorage(bytes = 0) {
    // Small reserve for SQL/WAL metadata; actual writes must still catch disk-full races.
    if (Paths.availableDiskSpace < bytes + 512 * 1024)
        throw new StorageFullError();
}
export function saveErrorMessage(error: unknown): string {
    const message = error instanceof Error ? error.message : String(error);
    if (error instanceof StorageFullError || /SQLITE_FULL|ENOSPC|disk.*full|no space left|not enough (storage|space)/i.test(message))
        return new StorageFullError().message;
    return error instanceof Error ? error.message : 'Unable to save. Nothing saved. Please try again.';
}
export function mediaDirectory(scope: string) { return new Directory(Paths.document, 'trip-media', encodeURIComponent(scope)); }
export function mediaUri(scope: string, file_name: string) {
    if (!/^[a-f0-9-]+\.(jpg|mp4|mov|m4v)$/i.test(file_name))
        throw new Error('Invalid photo path.');
    const file = new File(mediaDirectory(scope), file_name);
    return file.exists ? file.uri : null;
}
export async function chooseTripMedia(source: 'library' | 'camera', media_type: 'images' | 'videos'): Promise<ImagePickerAsset | null> {
    let result: ImagePicker.ImagePickerResult;
    if (source === 'camera') {
      let permission = await ImagePicker.getCameraPermissionsAsync();
        if (!permission.granted && permission.canAskAgain)
            permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted)
            throw new PhotoPermissionError('Allow camera access to capture trip media.', !permission.canAskAgain);
        assertStorage();
        result = await ImagePicker.launchCameraAsync({ mediaTypes: [media_type], quality: 1, allowsEditing: false, ...(media_type === 'videos' ? { videoMaxDuration: 15 } : {}) });
    }
    else {
        // The OS photo picker grants access only to selected images; no full-library permission is required.
        result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: [media_type], quality: 1, allowsEditing: false, allowsMultipleSelection: false });
    }
    if (result.canceled) return null;
    const asset = result.assets[0] ?? null;
    if (media_type === 'videos' && asset && (asset.duration === null || asset.duration === undefined || asset.duration > 16_000))
        throw new Error('Trip videos must be 15 seconds or shorter. Choose a shorter clip.');
    return asset;
}
export const chooseTripPhoto = (source: 'library' | 'camera') => chooseTripMedia(source, 'images');
export function isVideoFile(file_name: string) { return /\.(mp4|mov|m4v)$/i.test(file_name); }
export async function persistTripMedia(scope: string, asset_uri: string, is_video = false) {
    assertStorage(new File(asset_uri).size ?? 0);
    const dir = mediaDirectory(scope);
    dir.create({ intermediates: true, idempotent: true });
    const extension = is_video ? (/\.(mov|m4v)(?:[?#].*)?$/i.exec(asset_uri)?.[1]?.toLowerCase() ?? 'mp4') : 'jpg';
    const name = `${Crypto.randomUUID()}.${extension}`;
    const target = new File(dir, name);
    let generated: File | null = null;
    try {
        if (is_video) {
            await new File(asset_uri).copy(target);
        } else {
            const rendered = await ImageManipulator.manipulate(asset_uri).renderAsync();
            const jpeg = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.88 });
            generated = new File(jpeg.uri);
            assertStorage(generated.size);
            await generated.copy(target);
        }
        if (!target.exists || target.size <= 0)
            throw new Error('The photo could not be saved. Nothing saved.');
        return { file_name: name, uri: target.uri };
    }
    catch (error) {
        if (target.exists)
            target.delete();
        throw error;
    }
    finally {
        if (generated?.exists) {
            try {
                generated.delete();
            }
            catch { /* Temporary conversion only. */ }
        }
    }
}
export const persistTripPhoto = (scope: string, asset_uri: string) => persistTripMedia(scope, asset_uri);
export function discardUncommittedPhoto(scope: string, file_name: string) { try {
    const file = new File(mediaDirectory(scope), file_name);
    if (file.exists)
        file.delete();
}
catch { /* Retry orphan cleanup on next startup. */ } }
export function cleanupOrphanPhotos(scope: string, referenced: Set<string>) {
    const dir = mediaDirectory(scope);
    if (!dir.exists)
        return;
    for (const item of dir.list())
        if (item instanceof File && /^[a-f0-9-]+\.(jpg|mp4|mov|m4v)$/i.test(item.name) && !referenced.has(item.name))
            item.delete();
}
