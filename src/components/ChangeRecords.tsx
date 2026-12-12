import { useState } from 'react';

import { EQUIPMENT, type EquipmentId } from '@/data/equipment';
import { setDefaultEquipment, setDefaultFields } from '@/data/exercises';
import type { FieldId } from '@/data/fields';
import type { WorkoutExercise } from '@/data/types';
import { setWorkoutExerciseEquipment, setWorkoutExerciseFields } from '@/data/workouts';
import { useDb } from '@/db/DbContext';
import { ConfirmDialog } from './ConfirmDialog';
import { describeFields } from './FieldChips';
import { RecordSheet } from './RecordSheet';

const same = (a: readonly FieldId[], b: readonly FieldId[]) => a.length === b.length && a.every((f, i) => f === b[i]);

/** What differs from the exercise's defaults, to offer as new ones; null for what doesn't. */
type NewDefaults = { fields: FieldId[] | null; equipment: EquipmentId | null };

/** "use Dumbbell and record weight and reps". */
function describeDefaults(d: NewDefaults): string {
  const parts = [
    d.equipment && `use ${EQUIPMENT[d.equipment].label}`,
    d.fields && `record ${describeFields(d.fields)}`,
  ].filter(Boolean);
  return parts.join(' and ');
}

/**
 * Changes what a day records for one of its exercises, and what it's done with. When that differs
 * from the exercise's default it then asks whether to make it the default, so new plans and days
 * start from it.
 */
export function ChangeRecords({ exercise, onDone }: {
  exercise: WorkoutExercise;
  /** Called once it's over, saved or not; reload to show the change. */
  onDone: () => void;
}) {
  const db = useDb();
  const [asking, setAsking] = useState<NewDefaults | null>(null);
  const name = exercise.exerciseName;

  const save = async (fields: FieldId[], equipment: EquipmentId | null) => {
    await setWorkoutExerciseFields(db, exercise.id, fields);
    if (equipment !== exercise.equipment) await setWorkoutExerciseEquipment(db, exercise.id, equipment);
    const offer: NewDefaults = {
      fields: same(fields, exercise.defaultFields) ? null : fields,
      // Going back to none isn't a default to offer.
      equipment: equipment !== null && equipment !== exercise.defaultEquipment ? equipment : null,
    };
    if (!offer.fields && !offer.equipment) onDone();
    else setAsking(offer);
  };

  if (asking) {
    return (
      <ConfirmDialog
        title={`Make this the default for ${name}?`}
        message={`${name} will ${describeDefaults(asking)} from now on, wherever you haven't picked something else. Workouts you've logged keep what they recorded.`}
        cancelLabel="Just this workout"
        confirmLabel="Make default"
        tone="primary"
        onCancel={onDone}
        onConfirm={async () => {
          if (asking.fields) await setDefaultFields(db, exercise.exerciseId, asking.fields);
          if (asking.equipment) await setDefaultEquipment(db, exercise.exerciseId, asking.equipment);
          onDone();
        }}
      />
    );
  }
  return (
    <RecordSheet
      exerciseName={name}
      kind={exercise.categoryKind}
      initial={exercise.fields}
      equipment={{ choices: exercise.equipmentChoices, initial: exercise.equipment }}
      confirmLabel="Save"
      onConfirm={save}
      onClose={onDone}
    />
  );
}
