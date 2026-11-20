export type LocationPhase = 'checking' | 'prompt' | 'denied' | 'blocked' | 'locating' | 'services-off' | 'timeout' | 'error' | 'ready';
export interface MapPosition { longitude: number; latitude: number; accuracy: number | null; }
export interface MapViewportProps { position: MapPosition | null; onError: () => void; onReady: () => void; }
