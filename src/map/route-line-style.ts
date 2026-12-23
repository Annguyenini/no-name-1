export interface RouteLineStyle {
  color: string;
  width: number;
  opacity: number;
  border_color: string;
  border_width: number;
  border_opacity: number;
  dasharray?: number[];
  animated: boolean;
  animation_duration_ms: number;
}

export const default_route_line_style: RouteLineStyle = {
  color: '#8b80ff',
  width: 4.5,
  opacity: 0.95,
  border_color: '#fffdf9',
  border_width: 8,
  border_opacity: 0.9,
  animated: true,
  animation_duration_ms: 1200,
};

/**
 * Returns the prefix of a polyline at normalized `progress` (0..1) so the
 * route line animates smoothly from the first memory to the last memory.
 */
export function sliceLineByProgress(
  coordinates: [number, number][],
  progress: number,
): [number, number][] {
  if (coordinates.length < 2) return coordinates;
  const clamped = Math.max(0, Math.min(1, progress));
  if (clamped >= 1) return coordinates;
  if (clamped <= 0) return [coordinates[0], coordinates[0]];

  const segment_lengths: number[] = [];
  let total_length = 0;
  for (let i = 1; i < coordinates.length; i += 1) {
    const dx = coordinates[i][0] - coordinates[i - 1][0];
    const dy = coordinates[i][1] - coordinates[i - 1][1];
    const len = Math.hypot(dx, dy);
    segment_lengths.push(len);
    total_length += len;
  }
  if (total_length === 0) return coordinates;

  const target = clamped * total_length;
  let traversed = 0;
  const sliced: [number, number][] = [coordinates[0]];

  for (let i = 0; i < segment_lengths.length; i += 1) {
    const seg = segment_lengths[i];
    if (traversed + seg <= target) {
      sliced.push(coordinates[i + 1]);
      traversed += seg;
    } else {
      const ratio = seg > 0 ? (target - traversed) / seg : 0;
      const start = coordinates[i];
      const end = coordinates[i + 1];
      sliced.push([
        start[0] + (end[0] - start[0]) * ratio,
        start[1] + (end[1] - start[1]) * ratio,
      ]);
      break;
    }
  }

  return sliced;
}
