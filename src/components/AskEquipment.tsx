import { useEffect, useState } from 'react';

import type { WorkoutExercise } from '@/data/types';
import { assignEquipment, countUnrecordedSessions } from '@/data/workouts';
import { useDb } from '@/db/DbContext';
import { EquipmentSheet } from './EquipmentSheet';

/**
 * Asks what a lift with no equipment recorded is done with today. Saving ties it, and the earlier
 * sessions logged with none, to that equipment (`assignEquipment`).
 */
export function AskEquipment({ exercise, onDone }: {
  exercise: WorkoutExercise;
  /** Called once it's over: `saved` is false when put off. Reload to show the change. */
  onDone: (saved: boolean) => void;
}) {
  const db = useDb();
  const [earlier, setEarlier] = useState<number | null>(null);
  useEffect(() => {
    countUnrecordedSessions(db, exercise.exerciseId, exercise.id).then(setEarlier);
  }, [db, exercise.exerciseId, exercise.id]);
  if (earlier === null) return null;
  const name = exercise.exerciseName;
  const note = earlier
    ? `Your ${earlier} earlier ${name} session${earlier === 1 ? '' : 's'} with no equipment will be set to it too, so ${earlier === 1 ? "it's" : "they're"} compared with today.`
    : undefined;
  return (
    <EquipmentSheet
      exerciseName={name}
      choices={exercise.equipmentChoices}
      initial={null}
      title="What are you using?"
      note={note}
      confirmLabel="Save"
      confirmA11yLabel="Save equipment"
      cancelLabel="Not now"
      requirePick
      onConfirm={async (equipment) => {
        if (equipment) await assignEquipment(db, exercise.id, equipment);
        onDone(!!equipment);
      }}
      onClose={() => onDone(false)}
    />
  );
}

/** Whether a day's lift could record its equipment but has none. */
export const needsEquipment = (e: WorkoutExercise) => e.equipment === null && e.equipmentChoices.length > 0;
