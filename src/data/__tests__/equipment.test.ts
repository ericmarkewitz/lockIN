import { findByName } from '@/test/helpers';
import { createTestDb } from '@/test/testDb';
import type { Db } from '@/db/types';
import {
  EQUIPMENT, EQUIPMENT_IDS, equipmentChoices, resolveEquipment, variantName,
} from '../equipment';
import { addExercise, findExercise, listCategoriesWithExercises, setDefaultEquipment } from '../exercises';
import { getExerciseHistory, listLoggedExercises } from '../history';
import { getPlan, setPlanDay } from '../plan';
import { getLiftTrend, listTrackedLifts } from '../stats';
import {
  addExerciseToWorkout, assignEquipment, countUnrecordedSessions, ensureWorkout, getLastPerformance, getWorkout, loadDay, replaceWorkoutExercise,
  setWorkoutExerciseEquipment, updateSet,
} from '../workouts';

// 2026-11-02 is a Monday (weekday 1)
const MON1 = '2026-10-26';
const MON2 = '2026-11-02';
const MON3 = '2026-11-09';

async function benchOnMondays(equipment?: 'barbell' | 'dumbbell' | null) {
  const db = await createTestDb();
  const bench = await findByName(db, 'Bench Press');
  await setPlanDay(db, 1, { isRest: false, items: [{ exerciseId: bench, targetSets: 1, targetReps: 5, equipment }] });
  return { db, bench };
}

/** Logs one done set of the day's first exercise, after switching it to `equipment` when given. */
async function logBench(db: Db, date: string, weight: number, equipment?: 'barbell' | 'dumbbell' | null) {
  const we = (await ensureWorkout(db, date)).exercises[0];
  if (equipment !== undefined) await setWorkoutExerciseEquipment(db, we.id, equipment);
  await updateSet(db, we.sets[0].id, { weight, reps: 5, completed: true });
}

const lifts = async (db: Db) => (await listCategoriesWithExercises(db)).find((c) => c.name === 'Lifts')!.exercises;

describe('equipment helpers', () => {
  it('labels every kind of equipment', () => {
    for (const id of EQUIPMENT_IDS) expect(EQUIPMENT[id].label).toBeTruthy();
  });

  it('calls a weight plate a plate', () => {
    expect(EQUIPMENT.plate.label).toBe('Plate');
  });

  it('offers a built-in lift what its catalog entry lists, and a custom lift everything', () => {
    expect(equipmentChoices({ kind: 'strength', isCustom: false, builtin: 'barbell,dumbbell' })).toEqual(['barbell', 'dumbbell']);
    expect(equipmentChoices({ kind: 'strength', isCustom: false, builtin: null })).toEqual([]);
    expect(equipmentChoices({ kind: 'strength', isCustom: true, builtin: null })).toEqual([...EQUIPMENT_IDS]);
  });

  it('offers nothing outside lifts', () => {
    expect(equipmentChoices({ kind: 'cardio', isCustom: true, builtin: null })).toEqual([]);
    expect(equipmentChoices({ kind: 'mindbody', isCustom: false, builtin: 'barbell' })).toEqual([]);
  });

  it("defaults to the user's pick, else a built-in's first, never a custom lift's first", () => {
    const builtIn = { kind: 'strength' as const, isCustom: false, builtin: 'barbell,dumbbell' };
    expect(resolveEquipment(builtIn, null)).toBe('barbell');
    expect(resolveEquipment(builtIn, 'dumbbell')).toBe('dumbbell');
    expect(resolveEquipment(builtIn, null, 'dumbbell')).toBe('dumbbell');
    expect(resolveEquipment({ kind: 'strength', isCustom: true, builtin: null }, null)).toBeNull();
    // A stored pick the lift no longer offers is passed over.
    expect(resolveEquipment(builtIn, 'cable')).toBe('barbell');
  });

  it('names a variant after its equipment, and leaves one without any as it is', () => {
    expect(variantName('Bench Press', 'dumbbell')).toBe('Bench Press · Dumbbell');
    expect(variantName('Bench Press', null)).toBe('Bench Press');
  });
});

describe('exercises', () => {
  it("gives a built-in lift its catalog's equipment, defaulting to the first", async () => {
    const db = await createTestDb();
    const bench = (await lifts(db)).find((e) => e.name === 'Bench Press')!;
    expect(bench.equipmentChoices).toEqual(expect.arrayContaining(['barbell', 'dumbbell', 'smith', 'machine']));
    expect(bench.equipment).toBe('barbell');
    expect((await lifts(db)).find((e) => e.name === 'Bicep Curl')!.equipment).toBe('dumbbell');
  });

  it('gives a lift that is only done one way no equipment to pick', async () => {
    const db = await createTestDb();
    expect((await lifts(db)).find((e) => e.name === 'Push-up')).toMatchObject({ equipment: null, equipmentChoices: [] });
  });

  it('gives cardio and mind and body exercises no equipment', async () => {
    const db = await createTestDb();
    expect(await findExercise(db, await findByName(db, 'Running'))).toMatchObject({ equipment: null, equipmentChoices: [] });
  });

  it('lets a custom lift pick any equipment, with none until the user sets a default', async () => {
    const db = await createTestDb();
    const liftsId = (await listCategoriesWithExercises(db)).find((c) => c.name === 'Lifts')!.id;
    const ex = await addExercise(db, liftsId, 'Landmine Press', 'Shoulders');
    expect(ex).toMatchObject({ equipment: null, equipmentChoices: [...EQUIPMENT_IDS] });
    expect((await setDefaultEquipment(db, ex.id, 'band')).equipment).toBe('band');
  });

  it('changes and resets the default equipment', async () => {
    const db = await createTestDb();
    const bench = await findByName(db, 'Bench Press');
    expect((await setDefaultEquipment(db, bench, 'dumbbell')).equipment).toBe('dumbbell');
    expect((await setDefaultEquipment(db, bench, null)).equipment).toBe('barbell');
  });

  it("refuses equipment the lift doesn't offer", async () => {
    const db = await createTestDb();
    await expect(setDefaultEquipment(db, await findByName(db, 'Bench Press'), 'band')).rejects.toThrow(/Band/);
    await expect(setDefaultEquipment(db, await findByName(db, 'Running'), 'barbell')).rejects.toThrow();
  });
});

describe('the plan', () => {
  it("follows the exercise's default until an item picks its own", async () => {
    const { db, bench } = await benchOnMondays();
    expect((await getPlan(db))[1].items[0]).toMatchObject({ equipment: 'barbell', ownEquipment: null });
    await setDefaultEquipment(db, bench, 'smith');
    expect((await getPlan(db))[1].items[0]).toMatchObject({ equipment: 'smith', ownEquipment: null });
    await setPlanDay(db, 1, { isRest: false, items: [{ exerciseId: bench, equipment: 'dumbbell' }] });
    expect((await getPlan(db))[1].items[0]).toMatchObject({ equipment: 'dumbbell', ownEquipment: 'dumbbell' });
  });

  it("refuses equipment the lift doesn't offer, leaving the day as it was", async () => {
    const { db, bench } = await benchOnMondays();
    await expect(setPlanDay(db, 1, { isRest: false, items: [{ exerciseId: bench, equipment: 'band' }] })).rejects.toThrow();
    expect((await getPlan(db))[1].items).toHaveLength(1);
  });
});

describe('a dated workout', () => {
  it("takes its plan item's equipment, and keeps it when the plan or default changes", async () => {
    const { db, bench } = await benchOnMondays('dumbbell');
    const we = (await ensureWorkout(db, MON2)).exercises[0];
    expect(we).toMatchObject({ equipment: 'dumbbell', defaultEquipment: 'barbell' });
    expect(we.equipmentChoices).toContain('smith');
    await setDefaultEquipment(db, bench, 'smith');
    await setPlanDay(db, 1, { isRest: false, items: [{ exerciseId: bench, equipment: 'machine' }] });
    expect((await getWorkout(db, MON2))!.exercises[0].equipment).toBe('dumbbell');
  });

  it("takes the exercise's default when added by hand or swapped in", async () => {
    const { db, bench } = await benchOnMondays('dumbbell');
    const w = await ensureWorkout(db, MON2);
    await addExerciseToWorkout(db, w.id, bench);
    await replaceWorkoutExercise(db, w.exercises[0].id, await findByName(db, 'Incline Bench Press'));
    const exercises = (await getWorkout(db, MON2))!.exercises;
    expect(exercises.map((e) => [e.exerciseName, e.equipment])).toEqual([
      ['Incline Bench Press', 'barbell'], ['Bench Press', 'barbell'],
    ]);
  });

  it('takes the equipment picked when added by hand', async () => {
    const { db, bench } = await benchOnMondays();
    const w = await ensureWorkout(db, MON2);
    await addExerciseToWorkout(db, w.id, bench, {}, 'smith');
    await addExerciseToWorkout(db, w.id, bench, {}, null);
    expect((await getWorkout(db, MON2))!.exercises.map((e) => e.equipment)).toEqual(['barbell', 'smith', null]);
    await expect(addExerciseToWorkout(db, w.id, bench, {}, 'band')).rejects.toThrow();
  });

  it('changes for one day only, and counts as a change by hand', async () => {
    const { db } = await benchOnMondays();
    const we = (await ensureWorkout(db, MON2)).exercises[0];
    await setWorkoutExerciseEquipment(db, we.id, 'smith');
    expect((await getWorkout(db, MON2))!.exercises[0].equipment).toBe('smith');
    expect((await getPlan(db))[1].items[0].equipment).toBe('barbell');
    expect(await db.getFirstAsync('SELECT is_customized FROM workouts WHERE date = ?', [MON2])).toEqual({ is_customized: 1 });
  });

  it('can go back to no equipment, and refuses what the lift does not offer', async () => {
    const { db } = await benchOnMondays();
    const we = (await ensureWorkout(db, MON2)).exercises[0];
    await setWorkoutExerciseEquipment(db, we.id, null);
    expect((await getWorkout(db, MON2))!.exercises[0].equipment).toBeNull();
    await expect(setWorkoutExerciseEquipment(db, we.id, 'band')).rejects.toThrow();
  });
});

describe('comparing past performance', () => {
  it('shows the last time with the same equipment only', async () => {
    const { db, bench } = await benchOnMondays();
    await logBench(db, MON1, 135);
    await logBench(db, MON2, 50, 'dumbbell');
    expect(await getLastPerformance(db, bench, 'barbell', MON3)).toMatchObject({ date: MON1 });
    expect(await getLastPerformance(db, bench, 'dumbbell', MON3)).toMatchObject({ date: MON2 });
    expect(await getLastPerformance(db, bench, 'smith', MON3)).toBeNull();
  });

  it('keeps sets logged before equipment was recorded apart from every variant', async () => {
    const { db, bench } = await benchOnMondays();
    await logBench(db, MON1, 135, null);
    expect(await getLastPerformance(db, bench, null, MON3)).toMatchObject({ date: MON1 });
    expect(await getLastPerformance(db, bench, 'barbell', MON3)).toBeNull();
  });

  it("gives each exercise on a day its own variant's last performance", async () => {
    const { db, bench } = await benchOnMondays();
    await logBench(db, MON1, 135);
    const w = await ensureWorkout(db, MON2);
    const { id } = await addExerciseToWorkout(db, w.id, bench);
    await setWorkoutExerciseEquipment(db, id, 'dumbbell');
    const { workout, last } = await loadDay(db, MON2);
    expect(last[workout.exercises[0].id]).toMatchObject({ date: MON1 });
    expect(last[workout.exercises[1].id]).toBeNull();
  });

  it('lists each variant as its own exercise in history', async () => {
    const { db, bench } = await benchOnMondays();
    await logBench(db, MON1, 135);
    await logBench(db, MON2, 50, 'dumbbell');
    await logBench(db, MON3, 140);
    expect((await listLoggedExercises(db)).map((e) => [e.id, e.equipment, e.sessions, e.lastDate])).toEqual([
      [bench, 'barbell', 2, MON3], [bench, 'dumbbell', 1, MON2],
    ]);
    expect((await getExerciseHistory(db, bench, 'barbell')).map((s) => s.date)).toEqual([MON3, MON1]);
    expect((await getExerciseHistory(db, bench, 'dumbbell')).map((s) => s.best)).toEqual([{ weight: 50, reps: 5 }]);
  });

  it('charts and tracks each variant on its own', async () => {
    const { db, bench } = await benchOnMondays();
    await logBench(db, MON1, 135);
    await logBench(db, MON2, 50, 'dumbbell');
    await logBench(db, MON3, 140);
    expect(await listTrackedLifts(db)).toEqual([{ id: bench, name: 'Bench Press', equipment: 'barbell', sessions: 2 }]);
    const trend = await getLiftTrend(db, bench, 'barbell', { range: '1m', today: MON3 });
    expect(trend.map((p) => p.date)).toEqual([MON1, MON3]);
    expect(await getLiftTrend(db, bench, 'dumbbell', { range: '1m', today: MON3 })).toHaveLength(1);
  });
});

describe('a lift done with no equipment recorded', () => {
  /** Bench on three Mondays, the first two logged before equipment was recorded; the third not logged yet. */
  async function unrecorded() {
    const { db, bench } = await benchOnMondays();
    await logBench(db, MON1, 135, null);
    await logBench(db, MON2, 140, null);
    const today = (await ensureWorkout(db, MON3)).exercises[0];
    await setWorkoutExerciseEquipment(db, today.id, null);
    return { db, bench, today };
  }

  it('counts the other sessions logged with none', async () => {
    const { db, bench, today } = await unrecorded();
    expect(await countUnrecordedSessions(db, bench, today.id)).toBe(2);
    await logBench(db, '2026-10-19', 130);
    expect(await countUnrecordedSessions(db, bench, today.id)).toBe(2);
  });

  it('takes the equipment picked for it, and so do the sessions logged with none before it', async () => {
    const { db, bench, today } = await unrecorded();
    await logBench(db, '2026-10-19', 60, 'dumbbell');
    await assignEquipment(db, today.id, 'barbell');
    const equipmentOn = async (date: string) => (await getWorkout(db, date))!.exercises[0].equipment;
    expect(await equipmentOn(MON3)).toBe('barbell');
    expect(await equipmentOn(MON1)).toBe('barbell');
    expect(await equipmentOn(MON2)).toBe('barbell');
    expect(await equipmentOn('2026-10-19')).toBe('dumbbell');
    expect(await getLastPerformance(db, bench, 'barbell', MON3)).toMatchObject({ date: MON2 });
    expect(await countUnrecordedSessions(db, bench, today.id)).toBe(0);
  });

  it("leaves other exercises' sessions alone", async () => {
    const { db, today } = await unrecorded();
    const squat = await findByName(db, 'Squat');
    const w = await ensureWorkout(db, MON1);
    const { id } = await addExerciseToWorkout(db, w.id, squat, {}, null);
    await assignEquipment(db, today.id, 'dumbbell');
    expect((await getWorkout(db, MON1))!.exercises.find((e) => e.id === id)!.equipment).toBeNull();
  });

  it("makes it a custom lift's default when it has none, but leaves a built-in's alone", async () => {
    const db = await createTestDb();
    const liftsId = (await listCategoriesWithExercises(db)).find((c) => c.name === 'Lifts')!.id;
    const custom = await addExercise(db, liftsId, 'Landmine Press', 'Shoulders');
    const w = await ensureWorkout(db, MON2);
    const { id } = await addExerciseToWorkout(db, w.id, custom.id);
    await assignEquipment(db, id, 'barbell');
    expect((await findExercise(db, custom.id))!.equipment).toBe('barbell');

    const { db: db2, bench, today } = await unrecorded();
    await assignEquipment(db2, today.id, 'dumbbell');
    expect((await findExercise(db2, bench))!.equipment).toBe('barbell');
  });

  it("refuses equipment the lift doesn't offer, changing nothing", async () => {
    const { db, bench, today } = await unrecorded();
    await expect(assignEquipment(db, today.id, 'band')).rejects.toThrow();
    expect(await countUnrecordedSessions(db, bench, today.id)).toBe(2);
  });
});
