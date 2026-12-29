'use no memo';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { Image } from 'expo-image';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import {
  Canvas,
  Fill,
  ImageShader,
  Shader,
  useImage,
} from '@shopify/react-native-skia';
import {
  buildLensUniformObject,
  clean_lens_params,
  formatCcdDateStamp,
  formatQuartzDateStamp,
  formatShortPrintDate,
  getLensPreset,
} from './lens-presets';
import { resolveInstantSticker } from './instant-stickers';
import {
  clampStickerCenterPx,
  clampStickerScale,
  isValidStickerPlacement,
  max_sticker_scale,
  min_sticker_scale,
} from './sticker-placement';
import { getLensRuntimeEffect } from './lens-shader';
import type {
  CameraLensId,
  InstantStickerId,
  InstantStickerOption,
  LensParams,
  StickerPlacement,
} from './lens-types';

const preview_sticker_size = 56;
const preview_sticker_hit_size = 72;

interface LensPreviewProps {
  uri: string;
  lens_id: CameraLensId;
  params: LensParams;
  captured_at?: string;
  caption?: string;
  trip_name?: string;
  instant_sticker?: InstantStickerId;
  custom_stickers?: readonly InstantStickerOption[];
  sticker_placement?: StickerPlacement | null;
  onStickerPlacementChange?: (placement: StickerPlacement) => void;
  comparing: boolean;
  disabled?: boolean;
  onComparingChange: (comparing: boolean) => void;
}

export function LensPreview({
  uri,
  lens_id,
  params,
  captured_at,
  caption,
  trip_name,
  instant_sticker = 'none',
  custom_stickers = [],
  sticker_placement = null,
  onStickerPlacementChange,
  comparing,
  disabled = false,
  onComparingChange,
}: LensPreviewProps) {
  const [outer_size, setOuterSize] = useState({ width: 0, height: 0 });
  const [size, setSize] = useState({ width: 0, height: 0 });
  const skia_image = useImage(uri);
  const effect = useMemo(() => getLensRuntimeEffect(), []);
  const preset = useMemo(() => getLensPreset(lens_id), [lens_id]);

  const effective_params = comparing ? clean_lens_params : params;
  const show_polaroid = Boolean(preset.has_polaroid_frame && !comparing);
  const show_date_stamp = Boolean(preset.has_date_stamp && !comparing);
  const show_ccd_hud = Boolean(preset.has_ccd_hud && !comparing);

  const uniforms = useMemo(
    () => buildLensUniformObject(size.width || 1, size.height || 1, effective_params),
    [size.width, size.height, effective_params],
  );

  const rect = useMemo(
    () => ({ x: 0, y: 0, width: size.width, height: size.height }),
    [size.width, size.height],
  );

  const handleOuterLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (
      width > 0 &&
      height > 0 &&
      (Math.abs(width - outer_size.width) > 1 || Math.abs(height - outer_size.height) > 1)
    ) {
      setOuterSize({ width, height });
    }
  };

  const handleLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width > 0 && height > 0 && (Math.abs(width - size.width) > 1 || Math.abs(height - size.height) > 1)) {
      setSize({ width, height });
    }
  };

  const can_render_shader = Boolean(effect && skia_image && size.width > 0 && size.height > 0 && !comparing);
  const is_photo_landscape = Boolean(skia_image && skia_image.width() > skia_image.height());
  const preview_fit = is_photo_landscape ? 'contain' : 'cover';
  const stamp_text = useMemo(() => formatQuartzDateStamp(captured_at), [captured_at]);
  const ccd_stamp_text = useMemo(() => formatCcdDateStamp(captured_at), [captured_at]);
  const trimmed_note = caption?.trim() || '';
  const trimmed_trip = trip_name?.trim() || '';
  const formatted_date = useMemo(() => formatShortPrintDate(captured_at), [captured_at]);
  const print_footer_title = trimmed_note || formatted_date;
  const print_footer_subtitle = trimmed_trip || (trimmed_note ? formatted_date : '');
  const selected_sticker = useMemo(
    () => resolveInstantSticker(instant_sticker, custom_stickers),
    [instant_sticker, custom_stickers],
  );

  const saved_sticker_scale = clampStickerScale(sticker_placement?.scale);

  const sticker_center = useMemo(() => {
    if (outer_size.width <= 0 || outer_size.height <= 0) {
      return { x: 0, y: 0 };
    }
    const raw_cx = isValidStickerPlacement(sticker_placement)
      ? sticker_placement.x * outer_size.width
      : outer_size.width - 6 - preview_sticker_size / 2;
    const raw_cy = isValidStickerPlacement(sticker_placement)
      ? sticker_placement.y * outer_size.height
      : outer_size.height - 2 - preview_sticker_size / 2;
    return clampStickerCenterPx(
      raw_cx,
      raw_cy,
      outer_size.width,
      outer_size.height,
      preview_sticker_size * saved_sticker_scale,
    );
  }, [outer_size.width, outer_size.height, sticker_placement, saved_sticker_scale]);

  const sticker_x = useSharedValue(sticker_center.x);
  const sticker_y = useSharedValue(sticker_center.y);
  const sticker_scale = useSharedValue(1);
  const user_scale = useSharedValue(saved_sticker_scale);
  const pinch_start_dist = useSharedValue(0);
  const pinch_start_scale = useSharedValue(saved_sticker_scale);
  const is_dragging = useSharedValue(false);
  const start_x = useSharedValue(sticker_center.x);
  const start_y = useSharedValue(sticker_center.y);

  useEffect(() => {
    if (!is_dragging.get() && outer_size.width > 0 && outer_size.height > 0) {
      sticker_x.set(sticker_center.x);
      sticker_y.set(sticker_center.y);
      user_scale.set(saved_sticker_scale);
    }
  }, [
    sticker_center.x,
    sticker_center.y,
    saved_sticker_scale,
    outer_size.width,
    outer_size.height,
    is_dragging,
    sticker_x,
    sticker_y,
    user_scale,
  ]);

  const commitPlacement = useCallback(
    (norm_x: number, norm_y: number, scale: number) => {
      onStickerPlacementChange?.({
        x: norm_x,
        y: norm_y,
        scale: Number(clampStickerScale(scale).toFixed(3)),
      });
    },
    [onStickerPlacementChange],
  );

  const can_drag_sticker = Boolean(
    show_polaroid &&
      selected_sticker.source &&
      !disabled &&
      outer_size.width > 0 &&
      outer_size.height > 0 &&
      onStickerPlacementChange,
  );

  const box_width = outer_size.width;
  const box_height = outer_size.height;

  // Use PanResponder (window-space dx/dy) driving Reanimated shared values directly.
  // Avoids RNGH v3 GestureDetector/rotation coordinate bugs on iOS while keeping 60/120fps
  // UI-thread motion (zero React setState calls during drag) and locking out ScrollView/compare.
  const pan_responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => can_drag_sticker,
        onStartShouldSetPanResponderCapture: () => can_drag_sticker,
        onMoveShouldSetPanResponder: () => can_drag_sticker,
        onMoveShouldSetPanResponderCapture: () => can_drag_sticker,
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
        onPanResponderGrant: (event) => {
          is_dragging.set(true);
          onComparingChange(false);
          start_x.set(sticker_x.get());
          start_y.set(sticker_y.get());
          pinch_start_scale.set(user_scale.get());
          const touches = event.nativeEvent.touches;
          if (touches && touches.length >= 2) {
            pinch_start_dist.set(
              Math.hypot(
                touches[1].pageX - touches[0].pageX,
                touches[1].pageY - touches[0].pageY,
              ),
            );
          } else {
            pinch_start_dist.set(0);
          }
          sticker_scale.set(
            withSpring(1.12, { damping: 16, stiffness: 360, reduceMotion: ReduceMotion.System }),
          );
        },
        onPanResponderMove: (event, gesture) => {
          if (box_width <= 0 || box_height <= 0) return;
          const touches = event.nativeEvent.touches;
          if (touches && touches.length >= 2) {
            const dist = Math.hypot(
              touches[1].pageX - touches[0].pageX,
              touches[1].pageY - touches[0].pageY,
            );
            if (pinch_start_dist.get() <= 0) {
              pinch_start_dist.set(dist);
              pinch_start_scale.set(user_scale.get());
              return;
            }
            const next_scale = clampStickerScale(
              pinch_start_scale.get() * (dist / Math.max(1, pinch_start_dist.get())),
            );
            user_scale.set(next_scale);
            const clamped = clampStickerCenterPx(
              sticker_x.get(),
              sticker_y.get(),
              box_width,
              box_height,
              preview_sticker_size * next_scale,
            );
            sticker_x.set(clamped.x);
            sticker_y.set(clamped.y);
            return;
          }
          pinch_start_dist.set(0);
          const clamped = clampStickerCenterPx(
            start_x.get() + gesture.dx,
            start_y.get() + gesture.dy,
            box_width,
            box_height,
            preview_sticker_size * user_scale.get(),
          );
          sticker_x.set(clamped.x);
          sticker_y.set(clamped.y);
        },
        onPanResponderRelease: () => {
          is_dragging.set(false);
          pinch_start_dist.set(0);
          sticker_scale.set(
            withSpring(1, { damping: 16, stiffness: 340, reduceMotion: ReduceMotion.System }),
          );
          if (box_width > 0 && box_height > 0) {
            const norm_x = Math.max(0, Math.min(1, sticker_x.get() / box_width));
            const norm_y = Math.max(0, Math.min(1, sticker_y.get() / box_height));
            commitPlacement(norm_x, norm_y, user_scale.get());
          }
        },
        onPanResponderTerminate: () => {
          is_dragging.set(false);
          pinch_start_dist.set(0);
          sticker_scale.set(
            withSpring(1, { damping: 16, stiffness: 340, reduceMotion: ReduceMotion.System }),
          );
          if (box_width > 0 && box_height > 0) {
            const norm_x = Math.max(0, Math.min(1, sticker_x.get() / box_width));
            const norm_y = Math.max(0, Math.min(1, sticker_y.get() / box_height));
            commitPlacement(norm_x, norm_y, user_scale.get());
          }
        },
      }),
    [
      can_drag_sticker,
      box_width,
      box_height,
      commitPlacement,
      onComparingChange,
      is_dragging,
      start_x,
      start_y,
      sticker_x,
      sticker_y,
      sticker_scale,
      user_scale,
      pinch_start_dist,
      pinch_start_scale,
    ],
  );

  const stepStickerScale = useCallback(
    (delta: number) => {
      if (box_width <= 0 || box_height <= 0) return;
      const next_scale = clampStickerScale(Number((saved_sticker_scale + delta).toFixed(2)));
      const clamped = clampStickerCenterPx(
        sticker_x.get(),
        sticker_y.get(),
        box_width,
        box_height,
        preview_sticker_size * next_scale,
      );
      user_scale.set(next_scale);
      sticker_x.set(clamped.x);
      sticker_y.set(clamped.y);
      commitPlacement(
        Math.max(0, Math.min(1, clamped.x / box_width)),
        Math.max(0, Math.min(1, clamped.y / box_height)),
        next_scale,
      );
    },
    [box_width, box_height, saved_sticker_scale, sticker_x, sticker_y, user_scale, commitPlacement],
  );

  const sticker_position_style = useAnimatedStyle(() => ({
    transform: [
      { translateX: sticker_x.get() - preview_sticker_hit_size / 2 },
      { translateY: sticker_y.get() - preview_sticker_hit_size / 2 },
    ],
  }));

  const sticker_visual_style = useAnimatedStyle(() => ({
    transform: [
      { rotate: '-8deg' },
      { scale: user_scale.get() * sticker_scale.get() },
    ],
  }));

  return (
    <View
      onLayout={handleOuterLayout}
      style={[styles.outer, show_polaroid && styles.polaroid_outer]}
    >
      <Pressable
        accessible
        accessibilityRole="image"
        accessibilityLabel="Captured photo preview. Press and hold to compare with original."
        disabled={disabled}
        onPressIn={() => {
          if (!is_dragging.get()) onComparingChange(true);
        }}
        onPressOut={() => onComparingChange(false)}
        style={styles.pressable_fill}
      >
        <View style={styles.canvas_wrap} onLayout={handleLayout}>
          {can_render_shader && effect && skia_image ? (
            <Canvas style={StyleSheet.absoluteFill}>
              <Fill>
                <Shader source={effect} uniforms={uniforms}>
                  <ImageShader
                    image={skia_image}
                    fit={preview_fit}
                    rect={rect}
                    tx="clamp"
                    ty="clamp"
                  />
                </Shader>
              </Fill>
            </Canvas>
          ) : (
            <Image
              source={{ uri }}
              contentFit={preview_fit}
              style={StyleSheet.absoluteFill}
            />
          )}

          {show_ccd_hud && (
            <View pointerEvents="none" style={styles.ccd_hud}>
              <Text style={styles.ccd_text}>● CCD 3.2MP</Text>
              <Text style={styles.ccd_text}>{ccd_stamp_text}</Text>
            </View>
          )}

          {show_date_stamp && (
            <Text pointerEvents="none" style={styles.quartz_stamp}>
              {stamp_text}
            </Text>
          )}

          {comparing ? (
            <View pointerEvents="none" style={styles.compare_badge}>
              <Text style={styles.badge_text}>Standard (Clean)</Text>
            </View>
          ) : (
            lens_id !== 'clean' && (
              <View pointerEvents="none" style={styles.active_badge}>
                <Text style={styles.badge_text}>{preset.label}</Text>
              </View>
            )
          )}

          {!comparing && lens_id !== 'clean' && (
            <View pointerEvents="none" style={styles.hint_badge}>
              <Text style={styles.hint_text}>Hold to compare</Text>
            </View>
          )}
        </View>

        {show_polaroid && (
          <View style={styles.polaroid_footer}>
            <Text numberOfLines={1} style={styles.polaroid_title}>
              {print_footer_title}
            </Text>
            {!!print_footer_subtitle && (
              <Text numberOfLines={1} style={styles.polaroid_subtitle}>
                {print_footer_subtitle}
              </Text>
            )}
          </View>
        )}
      </Pressable>

      {can_drag_sticker && (
        <View style={styles.sticker_zoom_pill}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Shrink sticker"
            disabled={saved_sticker_scale <= min_sticker_scale}
            onPress={() => stepStickerScale(-0.25)}
            style={[
              styles.sticker_zoom_btn,
              saved_sticker_scale <= min_sticker_scale && styles.sticker_zoom_btn_disabled,
            ]}
          >
            <Text style={styles.sticker_zoom_text}>−</Text>
          </Pressable>
          <Text style={styles.sticker_zoom_value}>{saved_sticker_scale.toFixed(2).replace(/\.?0+$/, '')}×</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Enlarge sticker"
            disabled={saved_sticker_scale >= max_sticker_scale}
            onPress={() => stepStickerScale(0.25)}
            style={[
              styles.sticker_zoom_btn,
              saved_sticker_scale >= max_sticker_scale && styles.sticker_zoom_btn_disabled,
            ]}
          >
            <Text style={styles.sticker_zoom_text}>+</Text>
          </Pressable>
        </View>
      )}
      {show_polaroid && selected_sticker.source && outer_size.width > 0 && outer_size.height > 0 && (
        <Animated.View
          {...pan_responder.panHandlers}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={`${selected_sticker.label} sticker. Drag to move anywhere on the photo.`}
          pointerEvents={can_drag_sticker ? 'auto' : 'none'}
          style={[styles.polaroid_sticker_hit, sticker_position_style]}
        >
          <Animated.View style={sticker_visual_style}>
            <Image
              source={selected_sticker.source}
              contentFit="contain"
              style={styles.polaroid_sticker_image}
            />
          </Animated.View>
        </Animated.View>
      )}
    </View>
  );
}

const mono_font = Platform.select({
  ios: 'Courier',
  android: 'monospace',
  default: 'monospace',
});

const styles = StyleSheet.create({
  outer: {
    flex: 1,
    minHeight: 240,
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: '#141715',
  },
  pressable_fill: {
    flex: 1,
  },
  polaroid_outer: {
    backgroundColor: '#FFFDF9',
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 0,
  },
  canvas_wrap: {
    flex: 1,
    minHeight: 180,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#141715',
  },
  polaroid_footer: {
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 10,
    backgroundColor: '#FFFDF9',
    gap: 2,
  },
  polaroid_title: {
    fontFamily: 'Nunito',
    fontSize: 13,
    fontWeight: '800',
    color: '#2B241F',
  },
  polaroid_subtitle: {
    fontSize: 11,
    fontWeight: '600',
    color: '#75685D',
  },
  polaroid_sticker_hit: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: preview_sticker_hit_size,
    height: preview_sticker_hit_size,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 20,
    elevation: 6,
  },
  polaroid_sticker_image: {
    width: preview_sticker_size,
    height: preview_sticker_size,
  },
  sticker_zoom_pill: {
    position: 'absolute',
    top: 20,
    left: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 4,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(20, 23, 21, 0.72)',
    zIndex: 25,
    elevation: 7,
  },
  sticker_zoom_btn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sticker_zoom_btn_disabled: {
    opacity: 0.35,
  },
  sticker_zoom_text: {
    fontSize: 15,
    fontWeight: '700',
    color: '#F7F1E8',
    lineHeight: 17,
  },
  sticker_zoom_value: {
    fontSize: 11,
    fontWeight: '700',
    color: '#F7F1E8',
    minWidth: 30,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  ccd_hud: {
    position: 'absolute',
    top: 10,
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  ccd_text: {
    fontFamily: mono_font,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: 'rgba(242, 248, 255, 0.9)',
    textShadowColor: 'rgba(0,0,0,0.8)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  quartz_stamp: {
    position: 'absolute',
    bottom: 12,
    right: 14,
    fontFamily: mono_font,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.4,
    color: '#FFB862',
    textShadowColor: 'rgba(235, 96, 28, 0.8)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 6,
  },
  compare_badge: {
    position: 'absolute',
    top: 10,
    left: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(20,23,21,0.78)',
  },
  active_badge: {
    position: 'absolute',
    top: 10,
    right: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(20,23,21,0.62)',
  },
  badge_text: {
    fontSize: 12,
    fontWeight: '700',
    color: '#F7F1E8',
  },
  hint_badge: {
    position: 'absolute',
    bottom: 10,
    left: 10,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(20,23,21,0.52)',
  },
  hint_text: {
    fontSize: 11,
    fontWeight: '600',
    color: 'rgba(247,241,232,0.9)',
  },
});
