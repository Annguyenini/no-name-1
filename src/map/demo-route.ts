// Synthetic preview only. Never represented as the user's recorded trip or GPS history.
export const demo_route: [number, number][] = [
  [-122.475, 37.801], [-122.474, 37.803], [-122.471, 37.804],
  [-122.470, 37.806], [-122.468, 37.807], [-122.466, 37.808],
];
export function routePosition(progress: number): [number, number] {
  const index = Math.min(1, Math.max(0, progress)) * (demo_route.length - 1);
  const start = Math.min(demo_route.length - 2, Math.floor(index));
  const fraction = index - start;
  return [demo_route[start][0] + (demo_route[start + 1][0] - demo_route[start][0]) * fraction,
    demo_route[start][1] + (demo_route[start + 1][1] - demo_route[start][1]) * fraction];
}
