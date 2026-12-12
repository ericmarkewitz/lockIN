import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme';
import { figureShapes, type FigureShape, type FigureTone } from './figure';
import { CANVAS, motionFor, type Motion } from './motions';

/** One shape, drawn as a view: a bar is a rounded view turned about its center, a disc a circle. */
function ShapeView({ shape, k, color }: { shape: FigureShape; k: number; color: string }) {
  if (shape.kind === 'bar') {
    const length = shape.length * k;
    const width = shape.width * k;
    return (
      <View
        style={[styles.abs, {
          width: length,
          height: width,
          borderRadius: width / 2,
          backgroundColor: color,
          transform: [{ translateX: shape.x * k - length / 2 }, { translateY: shape.y * k - width / 2 }, { rotate: `${shape.angle}deg` }],
        }]}
      />
    );
  }
  const size = shape.r * 2 * k;
  return (
    <View
      style={[
        styles.abs,
        { width: size, height: size, borderRadius: size / 2 },
        shape.hollow ? { borderWidth: Math.max(1, 1.2 * k), borderColor: color } : { backgroundColor: color },
        { transform: [{ translateX: (shape.x - shape.r) * k }, { translateY: (shape.y - shape.r) * k }] },
      ]}
    />
  );
}

/** A stick figure holding the still pose of an exercise. */
export function ExerciseMotion({ motion, size = 64, testID }: { motion: Motion; size?: number; testID?: string }) {
  const t = useTheme();
  const k = size / CANVAS;
  const colors: Record<FigureTone, string> = { floor: t.border, scene: t.muted, body: t.text, gear: t.primary };
  return (
    <View testID={testID} accessible={false} importantForAccessibility="no-hide-descendants" style={{ width: size, height: size }}>
      {figureShapes(motion).map((shape, i) => <ShapeView key={i} shape={shape} k={k} color={colors[shape.tone]} />)}
    </View>
  );
}

/** The stick figure for a built-in exercise, or nothing for a custom one. */
export function ExerciseMotionFor({ name, isCustom, size }: { name: string; isCustom: boolean; size?: number }) {
  const motion = motionFor({ name, isCustom });
  return motion ? <ExerciseMotion motion={motion} size={size} testID={`motion-${name}`} /> : null;
}

const styles = StyleSheet.create({
  abs: { position: 'absolute', left: 0, top: 0 },
});
