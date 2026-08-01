export type AvatarCrop = {
  scale: number;
  offsetX: number;
  offsetY: number;
};

export type AvatarImageSize = { width: number; height: number };

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

export function cropGeometry(size: AvatarImageSize, crop: AvatarCrop) {
  const scale = clamp(crop.scale, 1, 2.5);
  const side = Math.min(size.width, size.height) / scale;
  const travelX = Math.max(0, (size.width - side) / 2);
  const travelY = Math.max(0, (size.height - side) / 2);
  const sx = (size.width - side) / 2 + clamp(crop.offsetX, -1, 1) * travelX;
  const sy = (size.height - side) / 2 + clamp(crop.offsetY, -1, 1) * travelY;
  return { side, travelX, travelY, sx, sy };
}
