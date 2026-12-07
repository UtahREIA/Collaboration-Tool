export const AVATAR_MAX_BYTES = 2 * 1024 * 1024; // 2 MB
export const AVATAR_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;
export const AVATAR_EXT: Record<string, string> = {
  "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif",
};
/** Returns an error string, or null if the file is an acceptable avatar. */
export function validateAvatar(file: { size: number; type: string } | null): string | null {
  if (!file || file.size === 0) return "Choose an image to upload.";
  if (!Object.prototype.hasOwnProperty.call(AVATAR_EXT, file.type)) return "Use a PNG, JPG, WEBP, or GIF image.";
  if (file.size > AVATAR_MAX_BYTES) return "Image must be 2 MB or smaller.";
  return null;
}
