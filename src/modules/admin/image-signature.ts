import "server-only";

import type { MediaMimeType } from "@/modules/admin/media-contract";

export const imageExtensionByMime: Readonly<Record<MediaMimeType, string>> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
};

function bytesMatch(
  bytes: Uint8Array,
  signature: readonly number[],
  offset = 0,
) {
  return signature.every((byte, index) => bytes[offset + index] === byte);
}

export function hasImageSignature(
  mimeType: MediaMimeType,
  bytes: Uint8Array,
) {
  switch (mimeType) {
    case "image/jpeg":
      return bytesMatch(bytes, [0xff, 0xd8, 0xff]);
    case "image/png":
      return bytesMatch(bytes, [
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      ]);
    case "image/webp":
      return (
        bytesMatch(bytes, [0x52, 0x49, 0x46, 0x46]) &&
        bytesMatch(bytes, [0x57, 0x45, 0x42, 0x50], 8)
      );
    case "image/avif":
      return (
        bytesMatch(bytes, [0x66, 0x74, 0x79, 0x70], 4) &&
        findAvifBrand(bytes)
      );
  }
}

function findAvifBrand(bytes: Uint8Array) {
  if (bytes.length < 16) {
    return false;
  }
  const boxSize =
    bytes[0] * 0x1000000 +
    bytes[1] * 0x10000 +
    bytes[2] * 0x100 +
    bytes[3];
  if (boxSize < 16) {
    return false;
  }
  const limit = Math.min(boxSize, bytes.length, 64);
  for (let offset = 8; offset + 4 <= limit; offset += offset === 8 ? 8 : 4) {
    const brand = String.fromCharCode(...bytes.slice(offset, offset + 4));
    if (brand === "avif" || brand === "avis") {
      return true;
    }
  }
  return false;
}
