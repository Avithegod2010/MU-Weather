import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  BlurMask,
  BlurStyle,
  Canvas,
  Circle,
  Group,
  Image as SkiaImage,
  LinearGradient as SkiaLinearGradient,
  Points,
  Rect,
  Shader,
  Skia,
  useCanvasRef,
  useImage,
  vec,
  type SkImage,
  type SkRuntimeEffect,
} from '@shopify/react-native-skia';
import Animated, {
  Easing,
  useAnimatedStyle,
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { ParticleLayer, type ParticleKind } from './WeatherParticles';
import { useReducedMotion } from '../utils/reduceMotion';
import { hasSkia } from '../utils/skiaWeb';
import { isBatterySaver } from '../utils/performanceSettings';
import { setSkyBackdrop } from '../utils/skyBackdrop';
import { luminance, toRgb } from '../utils/contrast';
import { mixHex } from '../utils/color';
import type { WeatherCondition } from '../theme/palettes';

interface AnimatedBackgroundProps {
  gradient: readonly [string, string, string];
  particles?: { kind: ParticleKind; intensity: number } | null;
  /**
   * Current sky condition. When set, the sky draws condition effects:
   * sun or stars, drifting clouds, fog banks and lightning.
   */
  condition?: WeatherCondition | null;
  /** Day or night. Chooses the sun or the stars. Defaults to day. */
  isDay?: boolean;
  /** False keeps the sky still: no sun, star, cloud, fog or lightning motion, and no rain or snow. */
  animated?: boolean;
  /** Wind speed in km/h. Drives how fast the clouds travel. */
  wind?: number;
  /** Simple mode: slower, quieter sky motion. */
  calm?: boolean;
}

type GradientTuple = [string, string, string];

/**
 * How visible the cloud deck is for each condition, 0 to 1. A small floor keeps
 * some sky texture everywhere, so a weather change fades between densities
 * instead of popping a layer in or out.
 */
const CLOUD_OPACITY: Partial<Record<WeatherCondition, number>> = {
  clear: 0.12,
  partlyCloudy: 0.28,
  cloudy: 0.52,
  fog: 0.3,
  drizzle: 0.56,
  rain: 0.6,
  showers: 0.58,
  freezing: 0.58,
  snow: 0.52,
  thunder: 0.66,
};

/** Shown while the first forecast loads, before a condition is known. */
const CLOUD_OPACITY_UNKNOWN = 0.2;

/**
 * A bright sky already carries the brightness, and text over it is dark ink; a
 * full-strength deck there would eat that contrast. Dark skies take it as is.
 */
function cloudStrength(topColor: string): number {
  let luma: number;
  try {
    luma = luminance(toRgb(topColor));
  } catch {
    return 1;
  }
  if (luma <= 0.38) return 1;
  return Math.max(0.45, 1 - (luma - 0.38) * 1.4);
}

/**
 * Cloud shape and density per condition. 'coverage' is the noise threshold and
 * the values were measured from the shader itself: 0.30 covers ~80% of the
 * frame, 0.42 ~50%, 0.54 ~15%. So an overcast deck sits near 0.35 and a clear
 * sky near 0.53.
 */
interface CloudProfile {
  coverage: number;
  softness: number;
  alpha: number;
  shade: number;
  scale: number;
}

const CLOUD_PROFILE: Record<WeatherCondition, CloudProfile> = {
  clear: { coverage: 0.54, softness: 0.28, alpha: 0.22, shade: 0.8, scale: 3.0 },
  partlyCloudy: { coverage: 0.48, softness: 0.3, alpha: 0.3, shade: 0.76, scale: 2.8 },
  cloudy: { coverage: 0.37, softness: 0.34, alpha: 0.4, shade: 0.68, scale: 2.4 },
  fog: { coverage: 0.39, softness: 0.38, alpha: 0.24, shade: 0.82, scale: 2.6 },
  drizzle: { coverage: 0.33, softness: 0.34, alpha: 0.42, shade: 0.64, scale: 2.3 },
  rain: { coverage: 0.32, softness: 0.34, alpha: 0.44, shade: 0.62, scale: 2.3 },
  showers: { coverage: 0.33, softness: 0.34, alpha: 0.42, shade: 0.64, scale: 2.35 },
  freezing: { coverage: 0.34, softness: 0.34, alpha: 0.42, shade: 0.66, scale: 2.4 },
  snow: { coverage: 0.35, softness: 0.36, alpha: 0.4, shade: 0.72, scale: 2.5 },
  thunder: { coverage: 0.29, softness: 0.36, alpha: 0.48, shade: 0.54, scale: 2.2 },
};

const CLOUD_PROFILE_UNKNOWN: CloudProfile = {
  coverage: 0.46,
  softness: 0.32,
  alpha: 0.3,
  shade: 0.7,
  scale: 2.7,
};

/**
 * The sky's clouds, as a fragment shader. Two fractal fields drift at different
 * rates; the difference between them is what makes the shapes grow and dissolve
 * instead of sliding as one picture. Coverage is the weather: a high threshold
 * leaves a clear sky, a low one closes it over.
 */
const CLOUD_SKSL = `
uniform float2 uSize;
uniform float uTime;
uniform float2 uOffset;
uniform float uScale;
uniform float uCoverage;
uniform float uSoftness;
uniform float uAlpha;
uniform float uShade;
uniform float4 uColor;

float hash21(float2 p) {
  p = fract(p * float2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(float2 p) {
  float2 i = floor(p);
  float2 f = fract(p);
  float2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + float2(1.0, 0.0));
  float c = hash21(i + float2(0.0, 1.0));
  float d = hash21(i + float2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(float2 p) {
  float v = 0.0;
  float amp = 0.55;
  for (int i = 0; i < 4; i++) {
    v += amp * vnoise(p);
    p = p * 2.02 + float2(17.3, 9.1);
    amp *= 0.5;
  }
  return v;
}

half4 main(float2 xy) {
  float2 uv = xy / uSize.y;
  float2 p = uv * uScale + uOffset;
  p.y *= 1.15;

  float2 driftA = float2(uTime * 0.014, uTime * 0.005);
  float2 driftB = float2(uTime * 0.030, uTime * 0.012);
  float mass = fbm(p * 0.5 + driftA);
  float billow = fbm(p * 1.2 - driftB + mass * 1.4);
  float field = billow * 0.66 + mass * 0.34;
  field += 0.02 * vnoise(p * 5.0 - driftB);

  // Patches where the deck thins, but never a fully empty sky.
  float gap = fbm(p * 0.28 - driftA * 0.5);

  float cut = smoothstep(uCoverage, uCoverage + uSoftness, field);
  cut *= mix(0.5, 1.0, smoothstep(0.25, 0.75, gap));

  // Lit from above: crests catch the light, hollows stay heavy.
  float shade = uShade + (1.0 - uShade) * smoothstep(0.1, 0.95, field);
  float a = cut * uAlpha;
  // SkSL shaders return premultiplied colour.
  return half4(uColor.rgb * shade * a, a);
}
`;

let compiledCloudEffect: SkRuntimeEffect | null | undefined;

/** Compiled once per process; null when the device cannot build the effect. */
function cloudEffect(): SkRuntimeEffect | null {
  if (compiledCloudEffect === undefined) {
    try {
      compiledCloudEffect = Skia.RuntimeEffect.Make(CLOUD_SKSL);
    } catch {
      compiledCloudEffect = null;
    }
  }
  return compiledCloudEffect;
}

/** '#RRGGBB' to premultiplied-ready channel values in 0..1. */
function hexToUnit(hex: string): number[] {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match) return [1, 1, 1, 1];
  const value = parseInt(match[1], 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255, 1];
}



/** One lightning cycle, in ms. The flash fires at FLASH_AT inside each cycle. */
const LIGHTNING_PERIOD_MS = 5200;
const LIGHTNING_FLASH_AT_MS = 3200;

function sameColors(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((color, index) => color === b[index]);
}

/** Small deterministic PRNG so the sky layout is identical on every render. */
export function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/**
 * The single clock for the whole sky. One frame callback advances it, and every
 * element in the canvas derives its position or opacity from it on the UI thread.
 * When inactive, the clock stays put and the sky is drawn once, still.
 */
export function useSkyClock(active: boolean): SharedValue<number> {
  const clock = useSharedValue(0);
  const frame = useFrameCallback((info) => {
    'worklet';
    clock.value = info.timeSinceFirstFrame;
  }, false);
  useEffect(() => {
    frame.setActive(active);
  }, [active, frame]);
  return clock;
}

export function AnimatedBackground({
  gradient,
  particles = null,
  condition = null,
  isDay = true,
  animated = true,
  wind = 0,
  calm = false,
}: AnimatedBackgroundProps) {
  // Still when the OS asks for less motion or the sky animation is switched off.
  // Decorative rain and snow are skipped entirely in that case.
  const reducedMotion = useReducedMotion() || !animated || isBatterySaver();
  const { width, height } = useWindowDimensions();
  // The sky is published to the liquid-glass highlight as a snapshot. Taken once shortly after
  // mount, then every 1.5 s while the sky moves. Under reduced motion the first snapshot stands.
  const skiaReady = hasSkia();
  const skyRef = useCanvasRef();
  useEffect(() => {
    if (!skiaReady || width <= 0 || height <= 0) return;
    let cancelled = false;
    const publish = () => {
      if (cancelled) return;
      const image = skyRef.current?.makeImageSnapshot();
      if (image) setSkyBackdrop({ image, width, height });
    };
    const first = setTimeout(publish, 300);
    const timer = reducedMotion ? null : setInterval(publish, 1500);
    return () => {
      cancelled = true;
      clearTimeout(first);
      if (timer) clearInterval(timer);
    };
  }, [skiaReady, width, height, reducedMotion, skyRef]);
  useEffect(() => () => setSkyBackdrop(null), []);
  const [layerA, setLayerA] = useState<GradientTuple>([...gradient] as GradientTuple);
  const [layerB, setLayerB] = useState<GradientTuple | null>(null);
  const frontIsA = useRef(true);

  const opacityA = useSharedValue(1);
  const opacityB = useSharedValue(0);

  useEffect(() => {
    const current = frontIsA.current ? layerA : layerB;
    if (current && sameColors(current, gradient)) return;

    if (frontIsA.current) {
      setLayerB([...gradient] as GradientTuple);
      frontIsA.current = false;
      opacityB.value = 0;
      opacityB.value = withTiming(1, { duration: 700, easing: Easing.inOut(Easing.quad) });
    } else {
      setLayerA([...gradient] as GradientTuple);
      frontIsA.current = true;
      opacityA.value = 0;
      opacityA.value = withTiming(1, { duration: 700, easing: Easing.inOut(Easing.quad) });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gradient]);

  const styleA = useAnimatedStyle(() => ({ opacity: opacityA.value }));
  const styleB = useAnimatedStyle(() => ({ opacity: opacityB.value }));

  // Skipped entirely when still: the clock never starts, so the canvas draws one frame.
  const clock = useSkyClock(!reducedMotion);
  // Two baked sheets with different noise seeds: they drift at different speeds
  // and thicknesses, so the deck has depth and never repeats on one screen.
  const cloudsA = useImage(require('../assets/cloud-deck.png'));
  const cloudsB = useImage(require('../assets/cloud-deck-b.png'));
  // The shader is the sky; the sheets above are only a fallback for a device
  // where the runtime effect cannot be built.
  const effect = useMemo(() => cloudEffect(), []);

  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.View style={[StyleSheet.absoluteFill, styleA]}>
        <LinearGradient
          colors={layerA}
          locations={[0, 0.52, 1]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      {layerB ? (
        <Animated.View style={[StyleSheet.absoluteFill, styleB]}>
          <LinearGradient
            colors={layerB}
            locations={[0, 0.52, 1]}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      ) : null}
      {skiaReady ? (
        <Canvas ref={skyRef} style={StyleSheet.absoluteFill} pointerEvents="none">
          <SkyEffects
            condition={condition}
            isDay={isDay}
            width={width}
            height={height}
            clock={clock}
            reducedMotion={reducedMotion}
            cloudsA={cloudsA}
            cloudsB={cloudsB}
            effect={effect}
            sky={gradient}
            wind={wind}
            calm={calm}
            cloudStrength={cloudStrength(gradient[0])}
          />
          {particles && !reducedMotion ? (
            <ParticleLayer
              kind={particles.kind}
              intensity={particles.intensity}
              width={width}
              height={height}
              clock={clock}
              wind={wind}
            />
          ) : null}
        </Canvas>
      ) : null}
    </View>
  );
}

interface LayerProps {
  width: number;
  height: number;
  clock: SharedValue<number>;
  reducedMotion: boolean;
}

/** Time the effects read from: frozen at 0 when still, so the layout is the same every frame. */
function timeOf(clock: SharedValue<number>, reducedMotion: boolean): number {
  'worklet';
  return reducedMotion ? 0 : clock.value;
}

/**
 * A shared value that eases to its target, so a new forecast morphs the sky
 * instead of swapping its parameters between frames.
 */
function useTimed(target: number, duration = 1400): SharedValue<number> {
  const value = useSharedValue(target);
  useEffect(() => {
    value.value = withTiming(target, { duration, easing: Easing.inOut(Easing.quad) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, duration]);
  return value;
}



function SkyEffects({
  condition,
  isDay,
  width,
  height,
  clock,
  reducedMotion,
  cloudsA,
  cloudsB,
  effect,
  sky,
  wind,
  calm,
  cloudStrength: strength,
}: LayerProps & {
  condition: WeatherCondition | null;
  isDay: boolean;
  cloudsA: SkImage | null;
  cloudsB: SkImage | null;
  effect: SkRuntimeEffect | null;
  sky: readonly [string, string, string];
  wind: number;
  calm: boolean;
  cloudStrength: number;
}) {
  const clearSky = condition === 'clear' || condition === 'partlyCloudy';
  return (
    <>
      {clearSky && isDay ? (
        <SunLayer width={width} height={height} clock={clock} reducedMotion={reducedMotion} />
      ) : null}
      {clearSky && !isDay ? (
        <StarLayer width={width} height={height} clock={clock} reducedMotion={reducedMotion} />
      ) : null}
      {effect ? (
        <CloudField
          effect={effect}
          condition={condition}
          isDay={isDay}
          sky={sky}
          wind={wind}
          calm={calm}
          strength={strength}
          width={width}
          height={height}
          clock={clock}
          reducedMotion={reducedMotion}
        />
      ) : cloudsA ? (
        <CloudDeck
          images={[cloudsA, cloudsB]}
          condition={condition}
          isDay={isDay}
          wind={wind}
          strength={strength}
          width={width}
          height={height}
          clock={clock}
          reducedMotion={reducedMotion}
        />
      ) : null}
      {condition === 'fog' ? (
        <FogLayer width={width} height={height} clock={clock} reducedMotion={reducedMotion} />
      ) : null}
      {condition === 'thunder' ? (
        <Lightning width={width} height={height} clock={clock} reducedMotion={reducedMotion} />
      ) : null}
    </>
  );
}

/** Warm sun glow in the upper right, blurred with a Skia mask, with slowly turning rays. */
/**
 * The sun's glow is two large blurred discs. Their blur does not change over time (only the
 * group opacity breathes), so they are drawn once into an offscreen image per size and blitted
 * each frame. Blurring them live every frame was the most expensive part of the clear-sky scene.
 */
function useSunGlowImage(
  width: number,
  height: number,
  centerX: number,
  centerY: number,
  glowRadius: number,
): SkImage | null {
  return useMemo(() => {
    if (width <= 0 || height <= 0) return null;
    const surface = Skia.Surface.MakeOffscreen(Math.ceil(width), Math.ceil(height));
    if (!surface) return null;
    const canvas = surface.getCanvas();
    const soft = Skia.Paint();
    soft.setColor(Skia.Color('rgba(255,244,214,0.42)'));
    soft.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, glowRadius * 0.32, true));
    canvas.drawCircle(centerX, centerY, glowRadius * 0.55, soft);
    const core = Skia.Paint();
    core.setColor(Skia.Color('rgba(255,255,255,0.55)'));
    core.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, glowRadius * 0.08, true));
    canvas.drawCircle(centerX, centerY, glowRadius * 0.16, core);
    surface.flush();
    return surface.makeImageSnapshot();
  }, [width, height, centerX, centerY, glowRadius]);
}

function SunLayer({ width, height, clock, reducedMotion }: LayerProps) {
  const extent = Math.max(width, height);
  const glowRadius = extent * 0.45;
  const rayInner = extent * 0.8 * 0.2;
  const centerX = width * 0.8;
  const centerY = height * 0.12;
  const glowImage = useSunGlowImage(width, height, centerX, centerY, glowRadius);

  // Breathing glow: 0.82 to 1.0 over an 8.4 s cycle.
  const glowOpacity = useDerivedValue(() => {
    const breathe = 0.5 - 0.5 * Math.cos((2 * Math.PI * timeOf(clock, reducedMotion)) / 8400);
    return 0.82 + breathe * 0.18;
  });
  // One full turn every 90 s.
  const rayTransform = useDerivedValue(() => [
    { rotate: ((timeOf(clock, reducedMotion) / 90000) % 1) * Math.PI * 2 },
  ]);

  const rays = useMemo(() => {
    const even: { x: number; y: number }[] = [];
    const odd: { x: number; y: number }[] = [];
    const outerFor = (index: number) => extent * 0.8 * (index % 2 === 0 ? 0.5 : 0.42);
    for (let index = 0; index < 16; index++) {
      const angle = (index / 16) * Math.PI * 2;
      const target = index % 2 === 0 ? even : odd;
      const outer = outerFor(index);
      target.push(
        { x: centerX + Math.cos(angle) * rayInner, y: centerY + Math.sin(angle) * rayInner },
        { x: centerX + Math.cos(angle) * outer, y: centerY + Math.sin(angle) * outer },
      );
    }
    return { even, odd };
  }, [extent, centerX, centerY, rayInner]);

  return (
    <>
      {glowImage ? (
        // The breathing alpha goes on the image itself. A group opacity over a full-screen child
        // would force an offscreen layer every frame.
        <SkiaImage image={glowImage} x={0} y={0} width={width} height={height} fit="fill" opacity={glowOpacity} />
      ) : (
        // Fallback when an offscreen surface is unavailable: the same discs, drawn live.
        <Group opacity={glowOpacity}>
          <Circle cx={centerX} cy={centerY} r={glowRadius * 0.55} color="rgba(255,244,214,0.42)">
            <BlurMask blur={glowRadius * 0.32} style="normal" />
          </Circle>
          <Circle cx={centerX} cy={centerY} r={glowRadius * 0.16} color="rgba(255,255,255,0.55)">
            <BlurMask blur={glowRadius * 0.08} style="normal" />
          </Circle>
        </Group>
      )}
      <Group origin={vec(centerX, centerY)} transform={rayTransform}>
        <Points points={rays.even} mode="lines" color="rgba(255,255,255,0.17)" style="stroke" strokeWidth={3} strokeCap="round" />
        <Points points={rays.odd} mode="lines" color="rgba(255,255,255,0.17)" style="stroke" strokeWidth={2} strokeCap="round" />
      </Group>
    </>
  );
}

/** Night sky: stars that twinkle at their own pace. */
function StarLayer({ width, height, clock, reducedMotion }: LayerProps) {
  const stars = useMemo(() => {
    const random = seeded(7);
    return Array.from({ length: 28 }, () => ({
      x: random() * width,
      y: random() * height * 0.62,
      size: 1.4 + random() * 2.2,
      duration: 1800 + random() * 2600,
      delay: random() * 3000,
    }));
  }, [width, height]);

  return (
    <>
      {stars.map((star, index) => (
        <Star key={index} {...star} clock={clock} reducedMotion={reducedMotion} />
      ))}
    </>
  );
}

function Star({
  x,
  y,
  size,
  duration,
  delay,
  clock,
  reducedMotion,
}: { x: number; y: number; size: number; duration: number; delay: number } & Pick<LayerProps, 'clock' | 'reducedMotion'>) {
  // Ping-pong between 0.25 and 1, starting after the star's own delay.
  const opacity = useDerivedValue(() => {
    if (reducedMotion) return 0.8;
    const elapsed = clock.value - delay;
    if (elapsed <= 0) return 0.25;
    const phase = (elapsed % (duration * 2)) / duration;
    const ease = phase <= 1 ? phase : 2 - phase;
    return 0.25 + 0.75 * (0.5 - 0.5 * Math.cos(Math.PI * ease));
  });
  return (
    <Group opacity={opacity}>
      <Circle cx={x + size / 2} cy={y + size / 2} r={size / 2} color="#FFFFFF" />
    </Group>
  );
}


/**
 * Live clouds. Two shader layers drift at different speeds and opacities, and
 * the noise itself evolves: shapes grow, thin and close up instead of a picture
 * sliding past. Coverage, tint, shading and drift all come from the current
 * weather, wind sets how fast it travels, and a new forecast eases in.
 */
function CloudField({
  effect,
  condition,
  isDay,
  sky,
  wind,
  calm,
  strength,
  width,
  height,
  clock,
  reducedMotion,
}: LayerProps & {
  effect: SkRuntimeEffect;
  condition: WeatherCondition | null;
  isDay: boolean;
  sky: readonly [string, string, string];
  wind: number;
  calm: boolean;
  strength: number;
}) {
  const profile = (condition && CLOUD_PROFILE[condition]) || CLOUD_PROFILE_UNKNOWN;
  // Rain and thunder clouds read heavier: the tint stays nearer the sky's own
  // dark end instead of lifting toward white.
  const lift =
    condition === 'thunder' ? 0.3 : condition === 'rain' || condition === 'showers' ? 0.44 : 0.55;
  const tint = useMemo(() => mixHex(sky[2], '#FFFFFF', lift), [sky, lift]);
  const color = useMemo(() => hexToUnit(tint), [tint]);
  // 0 km/h still drifts; a gale roughly triples the speed.
  const drift = 0.026 + Math.min(60, Math.max(0, wind)) * 0.0014;

  const coverage = useTimed(profile.coverage);
  const softness = useTimed(profile.softness);
  const alpha = useTimed(profile.alpha * (isDay ? 0.9 : 1) * strength);
  const shade = useTimed(profile.shade);
  const scale = useTimed(profile.scale);

  const calmScale = calm ? 0.55 : 1;
  const calmAlpha = calm ? 0.85 : 1;
  const nearUniforms = useDerivedValue(() => {
    const t = (timeOf(clock, reducedMotion) / 1000) * calmScale;
    return {
      uSize: vec(width, height),
      uTime: t,
      uOffset: vec(t * drift, t * drift * 0.22),
      uScale: scale.value,
      uCoverage: coverage.value,
      uSoftness: softness.value,
      uAlpha: alpha.value * calmAlpha,
      uShade: shade.value,
      uColor: color,
    };
  });
  // The far layer is larger, fainter and slower: parallax without a second scene.
  const farUniforms = useDerivedValue(() => {
    const t = (timeOf(clock, reducedMotion) / 1000) * calmScale;
    return {
      uSize: vec(width, height),
      uTime: t * 0.8,
      uOffset: vec(t * drift * 0.55, t * drift * 0.14),
      uScale: scale.value * 0.72,
      uCoverage: Math.min(0.62, coverage.value + 0.04),
      uSoftness: softness.value + 0.06,
      uAlpha: alpha.value * 0.34 * calmAlpha,
      uShade: Math.min(0.92, shade.value + 0.06),
      uColor: color,
    };
  });

  return (
    <>
      <Rect x={0} y={0} width={width} height={height}>
        <Shader source={effect} uniforms={farUniforms} />
      </Rect>
      <Rect x={0} y={0} width={width} height={height}>
        <Shader source={effect} uniforms={nearUniforms} />
      </Rect>
    </>
  );
}

/**
 * The cloud deck. Two baked sheets with different noise seeds scroll past at
 * different speeds and thicknesses, wrapping seamlessly, so the sky is always in
 * motion and rarely shows the same layout twice. The weather sets how thick the
 * deck is, the wind sets how fast it travels, and a slow breathing between the
 * two sheets makes the clouds gather and thin like a real deck.
 */
function CloudDeck({
  images,
  condition,
  isDay,
  wind,
  strength,
  width,
  height,
  clock,
  reducedMotion,
}: LayerProps & {
  images: readonly (SkImage | null)[];
  condition: WeatherCondition | null;
  isDay: boolean;
  wind: number;
  strength: number;
}) {
  const base =
    (condition ? CLOUD_OPACITY[condition] ?? CLOUD_OPACITY_UNKNOWN : CLOUD_OPACITY_UNKNOWN) *
    (isDay ? 0.92 : 1) *
    strength;
  // Wind adds up to ~2.5x the drift; a dead calm still moves.
  const speedUp = 1 + Math.min(60, Math.max(0, wind)) / 34;
  const near = images[0];
  const far = images[1] ?? images[0];

  return (
    <>
      {far ? (
        <CloudSheet
          image={far}
          width={width}
          height={height}
          clock={clock}
          reducedMotion={reducedMotion}
          speed={6 * speedUp}
          scale={1.3}
          y={-height * 0.05}
          opacity={base * 0.42}
          period={31}
          from={0.78}
        />
      ) : null}
      {near ? (
        <CloudSheet
          image={near}
          width={width}
          height={height}
          clock={clock}
          reducedMotion={reducedMotion}
          speed={12 * speedUp}
          scale={1.08}
          y={0}
          opacity={base}
          period={23}
          from={0.9}
        />
      ) : null}
    </>
  );
}

/**
 * One cloud sheet: two copies of the same horizontally seamless texture, so the
 * deck can scroll forever without a seam or a jump. Opacity breathes between
 * the from value and 1 over the period, in seconds.
 */
function CloudSheet({
  image,
  width,
  height,
  clock,
  reducedMotion,
  speed,
  scale,
  y,
  opacity,
  period,
  from,
}: LayerProps & {
  image: SkImage;
  speed: number;
  scale: number;
  y: number;
  opacity: number;
  period: number;
  from: number;
}) {
  const tile = width * scale;
  const transform = useDerivedValue(() => {
    const t = timeOf(clock, reducedMotion) / 1000;
    return [{ translateX: -((t * speed) % tile) }];
  });
  const alpha = useDerivedValue(() => {
    const t = timeOf(clock, reducedMotion) / 1000;
    const k = 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / period);
    return opacity * (from + (1 - from) * k);
  });
  const size = { width: tile, height: height * 1.08 };

  return (
    <>
      <SkiaImage image={image} x={0} y={y} {...size} fit="fill" opacity={alpha} transform={transform} />
      <SkiaImage image={image} x={tile} y={y} {...size} fit="fill" opacity={alpha} transform={transform} />
    </>
  );
}


/** Two slow fog banks that sway back and forth across the sky. */
function FogLayer({ width, height, clock, reducedMotion }: LayerProps) {
  return (
    <>
      {[0.2, 0.45, 0.7].map((fraction, index) => (
        <FogBand
          key={index}
          top={height * fraction}
          width={width}
          index={index}
          clock={clock}
          reducedMotion={reducedMotion}
        />
      ))}
    </>
  );
}

function FogBand({
  top,
  width,
  index,
  clock,
  reducedMotion,
}: { top: number; index: number } & Pick<LayerProps, 'clock' | 'reducedMotion'> & { width: number }) {
  const period = 11000 + index * 2600;
  const bandWidth = width * 1.4;
  const transform = useDerivedValue(() => {
    // Ping-pong sway over one period, from -12% to 0 of the width.
    const t = timeOf(clock, reducedMotion) / period;
    const pingPong = 0.5 - 0.5 * Math.cos(Math.PI * (t % 2));
    return [{ translateX: -width * 0.12 + pingPong * width * 0.12 }];
  });
  return (
    <Group transform={transform}>
      <Rect x={-width * 0.2} y={top} width={bandWidth} height={150}>
        <SkiaLinearGradient
          start={vec(-width * 0.2, 0)}
          end={vec(-width * 0.2 + bandWidth, 0)}
          colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.22)', 'rgba(255,255,255,0)']}
          positions={[0, 0.5, 1]}
        />
      </Rect>
    </Group>
  );
}

/** Piecewise-linear flash envelope: sharp rise, dip, second rise, then fade. */
const FLASH_KEYS: [number, number][] = [
  [0, 0],
  [60, 0.32],
  [150, 0.05],
  [220, 0.22],
  [600, 0],
];

function flashEnvelope(localMs: number): number {
  'worklet';
  if (localMs < 0) return 0;
  for (let i = 0; i < FLASH_KEYS.length - 1; i++) {
    const [t0, v0] = FLASH_KEYS[i];
    const [t1, v1] = FLASH_KEYS[i + 1];
    if (localMs <= t1) return v0 + ((localMs - t0) / (t1 - t0)) * (v1 - v0);
  }
  return 0;
}

/** Occasional white flashes for thunderstorms. */
function Lightning({ width, height, clock, reducedMotion }: LayerProps) {
  const opacity = useDerivedValue(() => {
    if (reducedMotion) return 0;
    const inCycle = clock.value % LIGHTNING_PERIOD_MS;
    return flashEnvelope(inCycle - LIGHTNING_FLASH_AT_MS);
  });
  return (
    <Rect x={0} y={0} width={width} height={height} color="#FFFFFF" opacity={opacity} />
  );
}
