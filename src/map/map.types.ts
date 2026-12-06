export interface MapViewportProps {
  onError: () => void; onReady: () => void;
  three_d_enabled?: boolean;
  recenter_key?: number; avatar_uri?: string | null; name?: string;
  demo_progress?: number | null; onProfile?: () => void;
  onLocationStatus?: (message: string) => void;
}
