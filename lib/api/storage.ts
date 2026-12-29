import * as ImagePicker from 'expo-image-picker';
import { getSupabase } from './client';

const SALON_BUCKET = 'salon-images';
const CATEGORY_BUCKET = 'category-images';
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MIME_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/webp': 'webp',
};

const assertSize = (bytes?: number) => {
  if (bytes && bytes > MAX_IMAGE_BYTES) {
    throw new Error('Salon image must be 5MB or smaller.');
  }
};

export function getCategoryImageUrl(imagePath?: string | null): string {
  const path = imagePath?.trim();
  if (!path) return '';
  if (/^https?:\/\//.test(path)) return path;
  try {
    return (
      getSupabase().storage.from(CATEGORY_BUCKET).getPublicUrl(path).data
        ?.publicUrl ?? ''
    );
  } catch {
    return '';
  }
}

export async function pickAndUploadSalonCover(): Promise<string | null> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    throw new Error('Photo library permission is required to upload a cover.');
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [16, 10],
    quality: 0.85,
  });
  const asset = !result.canceled ? result.assets[0] : null;
  if (!asset) return null;

  assertSize(asset.fileSize);
  const mime = asset.mimeType ?? 'image/jpeg';
  const ext = MIME_EXT[mime] ?? 'jpg';

  const sb = getSupabase();
  const { data: sessionData, error: sessionErr } = await sb.auth.getSession();
  if (sessionErr || !sessionData.session?.user) {
    throw new Error('Sign in as a salon manager before uploading an image.');
  }

  const uid = sessionData.session.user.id;
  const targetPath = `${uid}/cover.${ext}`;
  const buffer = await (await fetch(asset.uri)).arrayBuffer();
  assertSize(buffer.byteLength);

  const stale = ['jpg', 'jpeg', 'png', 'webp']
    .filter((e) => e !== ext)
    .map((e) => `${uid}/cover.${e}`);
  await sb.storage
    .from(SALON_BUCKET)
    .remove(stale)
    .catch(() => undefined);

  const { error: uploadError } = await sb.storage
    .from(SALON_BUCKET)
    .upload(targetPath, buffer, {
      upsert: true,
      contentType: mime,
      cacheControl: '3600',
    });
  if (uploadError)
    throw new Error(uploadError.message || 'Could not upload salon image.');

  const { data } = sb.storage.from(SALON_BUCKET).getPublicUrl(targetPath);
  if (!data?.publicUrl)
    throw new Error('Could not resolve uploaded salon image URL.');
  return `${data.publicUrl}?v=${Date.now()}`;
}
