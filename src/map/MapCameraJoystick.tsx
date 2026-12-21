import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

type JoystickVector = { x: number; y: number };
type MapCameraJoystickProps = {
  onStart: () => void;
  onEnd: () => void;
  onMove: (x: number, y: number, delta_seconds: number) => void;
};

const stick_radius = 34;
const update_interval_ms = 1000 / 30;

export function MapCameraJoystick({ onStart, onEnd, onMove }: MapCameraJoystickProps) {
  const [stick_position, setStickPosition] = useState<JoystickVector>({ x: 0, y: 0 });
  const stick_position_ref = useRef<JoystickVector>({ x: 0, y: 0 });
  const touch_origin_ref = useRef<JoystickVector>({ x: 0, y: 0 });
  const frame_ref = useRef<number | null>(null);
  const previous_frame_time_ref = useRef<number | null>(null);

  const stopLoop = useCallback(() => {
    if (frame_ref.current !== null) cancelAnimationFrame(frame_ref.current);
    frame_ref.current = null;
    previous_frame_time_ref.current = null;
  }, []);

  const startLoop = useCallback(() => {
    if (frame_ref.current !== null) return;
    const tick = (timestamp: number) => {
      frame_ref.current = null;
      const vector = stick_position_ref.current;
      if (vector.x === 0 && vector.y === 0) return;

      if (previous_frame_time_ref.current === null) {
        previous_frame_time_ref.current = timestamp;
      }
      if (timestamp - previous_frame_time_ref.current >= update_interval_ms) {
        const delta_seconds = Math.min((timestamp - previous_frame_time_ref.current) / 1000, 0.05);
        previous_frame_time_ref.current = timestamp;
        onMove(vector.x, vector.y, delta_seconds);
      }
      frame_ref.current = requestAnimationFrame(tick);
    };
    frame_ref.current = requestAnimationFrame(tick);
  }, [onMove]);

  const updateStick = useCallback((dx: number, dy: number) => {
    const distance = Math.hypot(dx, dy);
    const scale = distance > stick_radius ? stick_radius / distance : 1;
    const next_position = distance === 0
      ? { x: 0, y: 0 }
      : { x: (dx * scale) / stick_radius, y: (dy * scale) / stick_radius };
    stick_position_ref.current = next_position;
    setStickPosition(next_position);
    if (next_position.x === 0 && next_position.y === 0) stopLoop();
    else startLoop();
  }, [startLoop, stopLoop]);

  useEffect(() => () => stopLoop(), [stopLoop]);

  return <View accessible accessibilityLabel="Map camera joystick" accessibilityHint="Drag to pan the map. Release to stop." style={styles.container}
    onStartShouldSetResponder={() => true}
    onMoveShouldSetResponder={() => true}
    onResponderGrant={event => {
      touch_origin_ref.current = { x: event.nativeEvent.locationX, y: event.nativeEvent.locationY };
      onStart();
      updateStick(0, 0);
    }}
    onResponderMove={event => updateStick(
      event.nativeEvent.locationX - touch_origin_ref.current.x,
      event.nativeEvent.locationY - touch_origin_ref.current.y,
    )}
    onResponderRelease={() => { updateStick(0, 0); onEnd(); }}
    onResponderTerminate={() => { updateStick(0, 0); onEnd(); }}>
    <View style={styles.base} />
    <View style={[styles.stick, { transform: [{ translateX: stick_position.x * stick_radius }, { translateY: stick_position.y * stick_radius }] }]} />
  </View>;
}

const styles = StyleSheet.create({
  container: { position: 'absolute', left: 24, bottom: 54, width: 112, height: 112, alignItems: 'center', justifyContent: 'center' },
  base: { width: 112, height: 112, borderRadius: 56, backgroundColor: '#202b5338', borderWidth: 1, borderColor: '#ffffffcc' },
  stick: { position: 'absolute', width: 40, height: 40, borderRadius: 20, backgroundColor: '#202b53', borderWidth: 3, borderColor: '#fff' },
});
