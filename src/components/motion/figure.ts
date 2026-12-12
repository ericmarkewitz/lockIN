import { CANVAS, FLOOR_Y, type Anchor, type Motion, type Prop } from './motions';
import { HEAD_RADIUS, skeleton, type Joint, type Point, type Skeleton } from './skeleton';

/** What a shape is part of, which decides its color: the ground, the scenery, the figure or its gear. */
export type FigureTone = 'floor' | 'scene' | 'body' | 'gear';

/**
 * One piece of a stick figure, in canvas units (0 to `CANVAS`). A bar is a rounded bar centered on
 * (x, y), `length` long including its round ends and turned `angle` degrees clockwise from
 * pointing right. A disc is a circle centered on (x, y).
 */
export type FigureShape =
  | { kind: 'bar'; x: number; y: number; length: number; width: number; angle: number; tone: FigureTone }
  | { kind: 'disc'; x: number; y: number; r: number; hollow: boolean; tone: FigureTone };

const LIMB = 2.6;
const TORSO = LIMB * 1.2;
const PROP_LINE = 1.5;

/** To a tenth: plenty for drawing, and it keeps a figure small enough to send to a Live Activity. */
const round = (n: number) => Math.round(n * 10) / 10;

function resolve(a: Anchor, joints: Skeleton): Point {
  if (Array.isArray(a)) return a;
  const p = joints[a.joint];
  return [p[0] + (a.dx ?? 0), p[1] + (a.dy ?? 0)];
}

function bar(a: Point, b: Point, width: number, tone: FigureTone): FigureShape {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  return {
    kind: 'bar',
    x: round((a[0] + b[0]) / 2),
    y: round((a[1] + b[1]) / 2),
    // + width so the round ends meet at the joints.
    length: round(Math.sqrt(dx * dx + dy * dy) + width),
    width: round(width),
    angle: round((Math.atan2(dy, dx) * 180) / Math.PI),
    tone,
  };
}

function disc(c: Point, r: number, hollow: boolean, tone: FigureTone): FigureShape {
  return { kind: 'disc', x: round(c[0]), y: round(c[1]), r: round(r), hollow, tone };
}

function prop(p: Prop, joints: Skeleton, tone: FigureTone): FigureShape {
  return p.kind === 'line'
    ? bar(resolve(p.from, joints), resolve(p.to, joints), p.width ?? PROP_LINE, tone)
    : disc(resolve(p.at, joints), p.r, !!p.hollow, tone);
}

const BONES: [Joint, Joint][] = [
  ['neck', 'elbow1'], ['elbow1', 'hand1'], ['neck', 'elbow2'], ['elbow2', 'hand2'],
  ['hip', 'knee1'], ['knee1', 'foot1'], ['hip', 'knee2'], ['knee2', 'foot2'],
];

/**
 * The shapes that draw a motion's still pose, back to front: the floor, the scenery, the torso,
 * limbs and head, then the gear. The app draws them with views (`ExerciseMotion`) and the rest
 * Live Activity with SwiftUI shapes, so both show the same figure.
 */
export function figureShapes(motion: Motion): FigureShape[] {
  const joints = skeleton(motion.pose);
  return [
    ...(motion.floor === false ? [] : [bar([3, FLOOR_Y + 1.5], [CANVAS - 3, FLOOR_Y + 1.5], 1, 'floor')]),
    ...(motion.scene ?? []).map((p) => prop(p, joints, 'scene')),
    bar(joints.hip, joints.neck, TORSO, 'body'),
    ...BONES.map(([a, b]) => bar(joints[a], joints[b], LIMB, 'body')),
    disc(joints.head, HEAD_RADIUS, false, 'body'),
    ...(motion.gear ?? []).map((p) => prop(p, joints, 'gear')),
  ];
}
