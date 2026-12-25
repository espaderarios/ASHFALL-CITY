/** Written by the 3D scene every frame and read by the minimap (no React renders). */
export const mapState = {
  image: null as HTMLImageElement | null,
  objectUrl: null as string | null,
  // World-space square covered by the image.
  minX: 0,
  minZ: 0,
  size: 1,
  x: 0,
  z: 0,
  heading: 0,
};
