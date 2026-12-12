import type { EquipmentId } from './equipment';
import { LIFT_SUBCATEGORIES, MINDBODY_SUBCATEGORIES } from './exercises';
import type { FieldId } from './fields';
import type { CategoryKind } from './types';

export type LiftSubcategory = (typeof LIFT_SUBCATEGORIES)[number];
export type MindBodySubcategory = (typeof MINDBODY_SUBCATEGORIES)[number];
export type CatalogExercise = {
  name: string;
  /** The subcategory (a lift's muscle group, or a mind and body type) it is filed under; it labels the exercise everywhere it is shown. */
  subcategory?: LiftSubcategory | MindBodySubcategory;
  /** More muscle groups the lift works, so the picker lists it under those too. */
  also?: LiftSubcategory[];
  /** What it records, when not its category's default (`DEFAULT_FIELDS`). In standard order. */
  fields?: FieldId[];
  /** Ask what to record when it's added to the plan, since its fields aren't an obvious default. */
  asks?: true;
  /**
   * The equipment a lift can be done with, its default first. Sets are only compared with sets
   * done with the same equipment. Left out for a lift done one way only.
   */
  equipment?: EquipmentId[];
};
export type CatalogCategory = { name: string; kind: CategoryKind; exercises: CatalogExercise[] };

/** A lift, written `'Squat'`, `['Deadlift', 'Legs']` for one that also works other groups, or in full to set its fields. */
type LiftEntry = string | [string, ...LiftSubcategory[]] | Omit<CatalogExercise, 'subcategory'>;
/** Lifts in one muscle group. Write `['Deadlift', 'Legs']` for a lift that also works other groups. */
const lifts = (subcategory: LiftSubcategory, ...entries: LiftEntry[]): CatalogExercise[] =>
  entries.map((n) => (typeof n === 'string' ? { name: n, subcategory }
    : Array.isArray(n) ? { name: n[0], subcategory, also: n.slice(1) as LiftSubcategory[] }
    : { ...n, subcategory }));
/** A lift done with any of `equipment`, its default first: `kit('Squat', 'barbell', 'smith')`, or `kit(['Deadlift', 'Legs'], …)`. */
const kit = (entry: string | [string, ...LiftSubcategory[]], ...equipment: EquipmentId[]): Omit<CatalogExercise, 'subcategory'> =>
  typeof entry === 'string' ? { name: entry, equipment } : { name: entry[0], also: entry.slice(1) as LiftSubcategory[], equipment };
/** Exercises with no subcategory: a name, or `{ name, fields }` for one that records something else. */
const plain = (...entries: (string | CatalogExercise)[]): CatalogExercise[] =>
  entries.map((n) => (typeof n === 'string' ? { name: n } : n));

/** Cardio that climbs: time, distance and elevation gain. */
const uphill = (name: string): CatalogExercise => ({ name, fields: ['duration', 'distance', 'elevation'] });

/** Yoga, pilates, mobility or mindfulness exercises. */
const mindBody = (subcategory: MindBodySubcategory, ...names: string[]): CatalogExercise[] =>
  names.map((name) => ({ name, subcategory }));

/**
 * Every built-in category and exercise. `syncCatalog` adds whatever is missing on each launch,
 * so adding an exercise is one line here plus its figure in `MOTIONS`
 * (`src/components/motion/motions.ts`); a test fails until the figure exists.
 *
 * `fields` (what an exercise records) is synced too, so a built-in's can be changed here. Logged
 * values stay in the database either way; a field taken away just stops being shown.
 *
 * Muscle groups in `also` and a lift's `equipment` are synced the same way, so they can be changed here too.
 *
 * Only add here. Renaming, moving or removing a built-in changes rows people have logged
 * against, so it needs a migration (`src/db/migrations.ts`), and this list updated to match.
 */
export const CATALOG: CatalogCategory[] = [
  {
    name: 'Lifts',
    kind: 'strength',
    exercises: [
      ...lifts('Chest', kit('Bench Press', 'barbell', 'dumbbell', 'smith', 'machine'),
        kit('Incline Bench Press', 'barbell', 'dumbbell', 'smith', 'machine'),
        kit(['Close-Grip Bench Press', 'Arms'], 'barbell', 'smith', 'dumbbell'), kit('Pec Fly', 'dumbbell', 'cable', 'machine'),
        ['Push-up', 'Arms'], kit(['Dip', 'Arms'], 'bodyweight', 'machine'), 'Chest Press'),
      ...lifts('Back', kit(['Deadlift', 'Legs'], 'barbell', 'trapBar', 'dumbbell', 'kettlebell'),
        kit('Bent-Over Row', 'barbell', 'dumbbell', 'cable', 'smith'), kit(['Pull-up', 'Arms'], 'bodyweight', 'machine', 'band'),
        'Lat Pulldown', 'Seated Cable Row',
        kit('Chest-Supported Row', 'dumbbell', 'machine', 'barbell'), kit(['Lat Pullover', 'Chest'], 'dumbbell', 'cable', 'machine'),
        kit('Kelso Shrug', 'dumbbell', 'barbell', 'machine'), ['Back Extension', 'Legs']),
      ...lifts('Shoulders', kit('Overhead Press', 'barbell', 'dumbbell', 'smith', 'machine', 'kettlebell'),
        kit('Lateral Raise', 'dumbbell', 'cable', 'machine', 'band'), 'Arnold Press',
        kit(['Rear Delt Fly', 'Back'], 'dumbbell', 'cable', 'machine'), ['Face Pull', 'Back'],
        kit('Seated Shoulder Press', 'dumbbell', 'machine', 'barbell', 'smith')),
      ...lifts('Arms', kit('Bicep Curl', 'dumbbell', 'barbell', 'ezBar', 'cable', 'band'), 'Tricep Pushdown',
        kit('Tricep Extension', 'dumbbell', 'cable', 'ezBar'), kit('Skull Crusher', 'ezBar', 'barbell', 'dumbbell'),
        kit('Preacher Curl', 'ezBar', 'dumbbell', 'machine'), 'Cable Curl', 'Incline Curl', 'Hammer Curl'),
      ...lifts('Legs', kit('Squat', 'barbell', 'smith'), kit('Front Squat', 'barbell', 'smith'),
        kit(['Romanian Deadlift', 'Back'], 'barbell', 'dumbbell', 'kettlebell', 'smith'), 'Leg Press',
        kit('Lunge', 'dumbbell', 'barbell', 'bodyweight', 'smith'), kit('Goblet Squat', 'dumbbell', 'kettlebell', 'plate'),
        kit('Bulgarian Split Squat', 'dumbbell', 'barbell', 'smith', 'bodyweight'),
        kit('Single-Leg Romanian Deadlift', 'dumbbell', 'kettlebell', 'barbell'), 'Step-up',
        kit('Hip Thrust', 'barbell', 'machine', 'smith', 'dumbbell'), 'Glute Bridge', 'Hamstring Curl', 'Leg Extension',
        'Standing Calf Raise', 'Seated Calf Raise', 'Tibialis Raise', 'Hack Squat'),
      ...lifts('Core', { name: 'Weighted Plank', fields: ['weight', 'duration'] },
        { name: 'Farmer Carry', also: ['Arms'], fields: ['weight', 'shortDistance'], equipment: ['dumbbell', 'kettlebell', 'trapBar', 'plate'] },
        'Russian Twist', 'Crunch', 'Cable Crunch', 'Straight-Leg Sit-up', 'Ab Wheel Rollout', 'Bird Dog', 'Dead Bug', 'Pallof Press'),
    ],
  },
  {
    name: 'Cardio',
    kind: 'cardio',
    exercises: plain(
      'Running', uphill('Biking'), uphill('Hiking'),
      { name: 'Downhill Skiing', fields: ['duration', 'elevation', 'runs'], asks: true },
      { name: 'Swimming', fields: ['duration', 'shortDistance'], asks: true },
      { name: 'Rowing', fields: ['duration', 'shortDistance'] },
      { name: 'Walking', fields: ['duration', 'distance', 'steps'], asks: true },
      uphill('Ski Touring'), 'Cross-Country Skiing', uphill('Snowshoeing'),
      { name: 'Climbing', fields: ['duration', 'routes', 'difficulty'] },
      { name: 'Stair Stepper', fields: ['duration', 'floors'], asks: true },
      'Elliptical',
      { name: 'HIIT', fields: ['duration', 'rounds'] },
      { name: 'Golf', fields: ['duration', 'holes', 'score'], asks: true },
    ),
  },
  {
    name: 'Mind & Body',
    kind: 'mindbody',
    exercises: [
      ...mindBody('Yoga', 'Vinyasa', 'Hatha', 'Yin', 'Power Yoga'),
      ...mindBody('Pilates', 'Mat Pilates', 'Reformer Pilates'),
      ...mindBody('Mobility', 'Stretching', 'Foam Rolling'),
      ...mindBody('Mindfulness', 'Meditation'),
    ],
  },
];
