export interface AxialCoord {
  q: number;
  r: number;
}

export interface PixelCoord {
  x: number;
  y: number;
}

export function hexKey(coord: AxialCoord): string {
  return `${coord.q},${coord.r}`;
}

export function hexToPixel(q: number, r: number, size: number): PixelCoord {
  return {
    x: size * 1.5 * q,
    y: size * Math.sqrt(3) * (r + q / 2),
  };
}

export function isoProject(x: number, y: number, tilt: number): PixelCoord {
  return { x, y: y * tilt };
}

export function hexCorners(x: number, y: number, size: number, tilt: number): PixelCoord[] {
  const points: PixelCoord[] = [];

  for (let i = 0; i < 6; i += 1) {
    const angle = (Math.PI / 180) * 60 * i;
    points.push({
      x: x + Math.cos(angle) * size,
      y: y + Math.sin(angle) * size * tilt,
    });
  }

  return points;
}
