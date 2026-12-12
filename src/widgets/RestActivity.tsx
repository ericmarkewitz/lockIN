import { Capsule, Circle, HStack, Image, ProgressView, RoundedRectangle, Spacer, Text, VStack, ZStack } from '@expo/ui/swift-ui';
import {
  activityBackgroundTint, clipShape, clipped, font, foregroundStyle, frame, kerning, labelsHidden, lineLimit, minimumScaleFactor,
  monospacedDigit, offset, opacity, padding, resizable, rotationEffect, scaleEffect, strokeBorder, tint,
} from '@expo/ui/swift-ui/modifiers';
import { requireOptionalNativeModule } from 'expo';
import type { LiveActivityEnvironment, LiveActivityFactory, LiveActivityLayout } from 'expo-widgets';

import type { FigureShape } from '@/components/motion/figure';

/** What the rest's Live Activity shows. */
export type RestActivityProps = {
  /** When the rest started and ends, epoch ms. */
  startedAt: number;
  endsAt: number;
  /** The exercise after the rest, and its set ("Set 3 of 4"), or '' when it logs one entry. */
  exercise: string;
  detail: string;
  /** Its stick figure (`figureShapes`), or null for a custom exercise, which shows `initial`. */
  figure: FigureShape[] | null;
  initial: string;
  /** The theme's accent (dark-mode primary, to suit the dark card), and the app icon's file URL. */
  accent: string;
  icon: string | null;
};

/**
 * The rest on the Lock Screen and in the Dynamic Island: the next exercise's stick figure, its
 * name and set, and a countdown with a bar that tick on their own, so the app doesn't need to
 * run. Once the rest ends the activity goes stale (its `staleDate` is the end) and says "Go"
 * until the app comes back and ends it.
 *
 * It runs in the widget runtime: no hooks, imports or module values inside, only the
 * `@expo/ui/swift-ui` components and modifiers, which are globals there.
 */
function RestCountdown(props: RestActivityProps, environment: LiveActivityEnvironment): LiveActivityLayout {
  'widget';
  const accent = props.accent;
  const ink = '#F5F7FA';
  const dim = '#A0A8B6';
  const tones = { floor: '#3A414D', scene: dim, body: ink, gear: accent };
  const range = { lower: new Date(props.startedAt), upper: new Date(props.endsAt) };
  const over = environment.isStale === true;

  /** The stick figure, drawn from its shapes on a `size` square. */
  const figure = (shapes: FigureShape[], size: number) => {
    const k = size / 64;
    return (
      /* Pinned top-left: offsets don't size a ZStack, so centered it would sit wherever its children's frames end up. */
      <ZStack alignment="topLeading" modifiers={[frame({ width: size, height: size, alignment: 'topLeading' })]}>
        {shapes.map((s, i) => s.kind === 'bar'
          ? (
            <Capsule
              key={i}
              modifiers={[
                foregroundStyle(tones[s.tone]),
                frame({ width: s.length * k, height: s.width * k }),
                rotationEffect(s.angle),
                offset({ x: s.x * k - (s.length * k) / 2, y: s.y * k - (s.width * k) / 2 }),
              ]}
            />
          )
          : (
            <Circle
              key={i}
              modifiers={[
                s.hollow ? strokeBorder({ content: tones[s.tone], style: { lineWidth: Math.max(1, 1.2 * k) } }) : foregroundStyle(tones[s.tone]),
                frame({ width: s.r * 2 * k, height: s.r * 2 * k }),
                offset({ x: (s.x - s.r) * k, y: (s.y - s.r) * k }),
              ]}
            />
          ))}
      </ZStack>
    );
  };

  /** The next exercise on a soft accent tile: its figure, or its initial. */
  const tile = (size: number) => (
    <ZStack modifiers={[frame({ width: size, height: size })]}>
      <RoundedRectangle cornerRadius={size * 0.28} modifiers={[foregroundStyle(accent), opacity(0.2)]} />
      {props.figure
        ? figure(props.figure, size * 0.9)
        : <Text modifiers={[font({ size: size * 0.45, weight: 'heavy', design: 'rounded' }), foregroundStyle(accent)]}>{props.initial}</Text>}
    </ZStack>
  );

  const brand = (
    <HStack spacing={5}>
      {props.icon
        ? <Image uiImage={props.icon} modifiers={[resizable(), frame({ width: 15, height: 15 }), clipShape('roundedRectangle', 4)]} />
        : null}
      <Text modifiers={[font({ size: 11, weight: 'heavy' }), kerning(1), foregroundStyle(accent)]}>
        {over ? "REST'S OVER" : 'RESTING'}
      </Text>
    </HStack>
  );

  const clock = (size: number) => over
    ? <Text modifiers={[font({ size, weight: 'black', design: 'rounded' }), foregroundStyle(accent)]}>Go</Text>
    : (
      <Text
        timerInterval={range}
        countsDown
        modifiers={[
          font({ size, weight: 'heavy', design: 'rounded' }), monospacedDigit(), foregroundStyle(ink),
          frame({ maxWidth: size * 2.6, alignment: 'trailing' }),
        ]}
      />
    );

  /* The timer bar draws the time left under itself; clipped to the bar, the big clock says it once. */
  const bar = over
    ? null
    : (
      <ProgressView
        timerInterval={range}
        countsDown
        modifiers={[tint(accent), labelsHidden(), frame({ height: 4, alignment: 'top' }), clipped(), scaleEffect({ x: 1, y: 1.8 })]}
      />
    );

  const titles = (size: number) => (
    <VStack alignment="leading" spacing={2}>
      <Text modifiers={[font({ size, weight: 'bold' }), foregroundStyle(ink), lineLimit(2), minimumScaleFactor(0.85)]}>{props.exercise}</Text>
      {props.detail ? <Text modifiers={[font({ size: size * 0.82, weight: 'medium' }), foregroundStyle(dim)]}>{props.detail}</Text> : null}
    </VStack>
  );

  const mark = props.figure
    ? figure(props.figure, 24)
    : <Text modifiers={[font({ size: 14, weight: 'heavy', design: 'rounded' }), foregroundStyle(accent)]}>{props.initial}</Text>;

  return {
    banner: (
      <VStack spacing={12} modifiers={[padding({ all: 16 }), activityBackgroundTint('#0E1117')]}>
        <HStack spacing={14}>
          {tile(58)}
          <VStack alignment="leading" spacing={4}>
            {brand}
            {titles(17)}
          </VStack>
          <Spacer />
          {clock(34)}
        </HStack>
        {bar}
      </VStack>
    ),
    compactLeading: mark,
    compactTrailing: over
      ? <Text modifiers={[font({ weight: 'heavy', design: 'rounded' }), foregroundStyle(accent)]}>Go</Text>
      : (
        <Text
          timerInterval={range}
          countsDown
          modifiers={[font({ weight: 'semibold', design: 'rounded' }), monospacedDigit(), foregroundStyle(accent), frame({ maxWidth: 46 })]}
        />
      ),
    minimal: mark,
    expandedLeading: <VStack modifiers={[padding({ leading: 4, top: 4 })]}>{tile(52)}</VStack>,
    expandedTrailing: <VStack modifiers={[padding({ trailing: 4, top: 4 })]}>{clock(36)}</VStack>,
    expandedCenter: <VStack alignment="leading" spacing={4} modifiers={[padding({ top: 6 })]}>{brand}{titles(16)}</VStack>,
    expandedBottom: bar ?? undefined,
  };
}

let factory: LiveActivityFactory<RestActivityProps> | null | undefined;

/**
 * The rest's Live Activity type, or null where the app has no Live Activities (Expo Go, or a
 * build without the widget extension). `expo-widgets` throws as soon as it loads without its
 * native module, and in development Metro shows that as a crash even when it's caught. So it's
 * never imported at the top, and only loaded once its native module is known to be there.
 */
export function restActivity(): LiveActivityFactory<RestActivityProps> | null {
  if (factory === undefined) {
    if (!requireOptionalNativeModule('ExpoWidgets')) {
      if (__DEV__ && process.env.NODE_ENV !== 'test') console.warn('No ExpoWidgets native module: rest countdown off (Expo Go?)');
      factory = null;
    } else {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { createLiveActivity } = require('expo-widgets') as typeof import('expo-widgets');
      factory = createLiveActivity('RestCountdown', RestCountdown);
    }
  }
  return factory;
}
