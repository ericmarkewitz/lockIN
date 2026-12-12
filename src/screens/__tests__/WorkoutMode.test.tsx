import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { AppState, Keyboard, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { setPlanDay } from '@/data/plan';
import { setRestAlerts, setRestSeconds, setWeightUnit } from '@/data/settings';
import { ensureWorkout, getWorkout, setWorkoutExerciseEquipment, updateSet } from '@/data/workouts';
import { findByName } from '@/test/helpers';
import { renderWithDb } from '@/test/render';
import { createTestDb } from '@/test/testDb';
import { WorkoutMode } from '../WorkoutMode';

const mockBack = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ back: mockBack }) }));

// The rest alerts' native side: a scheduled notification and an iOS Live Activity.
const mockSchedule = jest.fn(async (_request: { content: { body: string }; trigger: { date: number } }) => 'rest-note');
const mockCancel = jest.fn(async (_id: string) => {});
jest.mock('expo-notifications', () => ({
  getPermissionsAsync: async () => ({ granted: true, canAskAgain: true }),
  requestPermissionsAsync: async () => ({ granted: true, canAskAgain: true }),
  scheduleNotificationAsync: (request: never) => mockSchedule(request),
  cancelScheduledNotificationAsync: (id: string) => mockCancel(id),
  setNotificationChannelAsync: async () => null,
  setNotificationHandler: () => {},
  SchedulableTriggerInputTypes: { DATE: 'date' },
  AndroidImportance: { HIGH: 6 },
}));
jest.mock('expo', () => ({
  ...jest.requireActual('expo'),
  requireOptionalNativeModule: (name: string) => (name === 'ExpoWidgets' ? {} : jest.requireActual('expo').requireOptionalNativeModule(name)),
}));
const mockEndActivity = jest.fn(async () => {});
const mockStartActivity = jest.fn((_props: unknown) => ({ update: async () => {}, end: mockEndActivity }));
jest.mock('expo-widgets', () => ({
  createLiveActivity: () => ({ start: (props: unknown) => mockStartActivity(props), getInstances: () => [] }),
}));

const MON = '2026-11-02';

async function setup() {
  const db = await createTestDb();
  const bench = await findByName(db, 'Bench Press');
  const squat = await findByName(db, 'Squat');
  await setPlanDay(db, 1, {
    isRest: false,
    items: [{ exerciseId: bench, targetSets: 2, targetReps: 10 }, { exerciseId: squat, targetSets: 1, targetReps: 5 }],
  });
  return db;
}

const open = async (db: Awaited<ReturnType<typeof createTestDb>>) => {
  await renderWithDb(<WorkoutMode date={MON} />, db);
  await screen.findByText('Set 1 of 2');
};
const sets = async (db: Awaited<ReturnType<typeof createTestDb>>) => (await getWorkout(db, MON))!.exercises.flatMap((e) => e.sets);

describe('WorkoutMode', () => {
  beforeEach(() => jest.clearAllMocks());

  it('opens on the first set with the target reps filled in', async () => {
    const db = await setup();
    await open(db);
    expect(screen.getByText('Bench Press')).toBeTruthy();
    expect(screen.getByText('Exercise 1 of 2')).toBeTruthy();
    expect(screen.getByLabelText('Weight').props.value).toBe('');
    expect(screen.getByLabelText('Reps').props.value).toBe('10');
    expect(screen.getByLabelText('On set 1 of 3, 0 done')).toBeTruthy();
    expect(screen.getByLabelText('Next: Squat')).toBeTruthy();
  });

  it('shows the stick figure for a built-in exercise', async () => {
    await open(await setup());
    expect(screen.getByTestId('motion-Bench Press', { includeHiddenElements: true })).toBeTruthy();
  });

  it('logs the set on Done and moves on with the same weight', async () => {
    const db = await setup();
    await setRestSeconds(db, 0);
    await open(db);
    await fireEvent.changeText(screen.getByLabelText('Weight'), '135');
    await fireEvent.press(screen.getByLabelText('Done with set 1'));
    expect(await screen.findByText('Set 2 of 2')).toBeTruthy();
    expect((await sets(db))[0]).toMatchObject({ weight: 135, reps: 10, completed: true });
    expect(screen.getByLabelText('Weight').props.value).toBe('135');
    expect(screen.getByLabelText('On set 2 of 3, 1 done')).toBeTruthy();
  });

  it('counts the set you are on in the progress at the top, so the last set reads 3/3', async () => {
    const db = await setup();
    await setRestSeconds(db, 0);
    await open(db);
    expect(screen.getByText('1/3', { includeHiddenElements: true })).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Done with set 1'));
    await fireEvent.press(await screen.findByLabelText('Done with set 2'));
    await screen.findByText('Set 1 of 1');
    expect(screen.getByText('3/3', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByLabelText('On set 3 of 3, 2 done')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Done with set 1'));
    await screen.findByText('Workout complete');
    expect(screen.getByLabelText('3 of 3 sets done')).toBeTruthy();
  });

  describe("previewing the set you're on in the top bar", () => {
    const preview = () => screen.queryAllByTestId('capsule-preview', { includeHiddenElements: true });
    const fill = (exercise: string) => screen.getByTestId(`capsule-fill-${exercise}`, { includeHiddenElements: true });
    const styleOf = (el: { props: Record<string, any> }) => StyleSheet.flatten(el.props.style);
    const widthOf = (el: { props: Record<string, any> }) => styleOf(el).width;

    it("extends the current exercise's fill, see-through, by the set you're on", async () => {
      const db = await setup(); // Bench Press 2 sets, Squat 1
      await setRestSeconds(db, 0);
      await open(db);
      expect(preview()).toHaveLength(1);
      expect(widthOf(preview()[0])).toBe('50%');

      await fireEvent.press(screen.getByLabelText('Done with set 1'));
      await screen.findByText('Set 2 of 2');
      expect(widthOf(fill('Bench Press'))).toBe('50%');
      // One bar from the start, under the solid fill, so the two read as one line.
      expect(styleOf(preview()[0]).left).toBe(0);
      expect(widthOf(preview()[0])).toBe('100%');
    });

    it('shows no preview while resting or once the workout is finished', async () => {
      const db = await setup();
      await open(db);
      await fireEvent.press(screen.getByLabelText('Done with set 1'));
      await screen.findByLabelText('Rest, 1:30 left');
      expect(preview()).toHaveLength(0);
      await fireEvent.press(screen.getByLabelText('Skip rest'));
      await fireEvent.press(await screen.findByLabelText('Done with set 2'));
      await fireEvent.press(await screen.findByLabelText('Skip rest'));
      await fireEvent.press(await screen.findByLabelText('Done with set 1'));
      await screen.findByText('Workout complete');
      expect(preview()).toHaveLength(0);
    });

    it('shows no preview on a set that is already done', async () => {
      const db = await setup();
      await setRestSeconds(db, 0);
      await open(db);
      await fireEvent.press(screen.getByLabelText('Done with set 1'));
      await fireEvent.press(await screen.findByLabelText('Previous set'));
      await screen.findByText('Set 1 of 2');
      expect(preview()).toHaveLength(0);
    });
  });

  it('does not count a skipped set as one you are on', async () => {
    const db = await setup();
    await setRestSeconds(db, 0);
    await open(db);
    await fireEvent.press(screen.getByLabelText('Skip set 1'));
    await screen.findByText('Set 2 of 2');
    expect(screen.getByLabelText('On set 1 of 3, 0 done')).toBeTruthy();
  });

  it('logs fewer reps when you did fewer', async () => {
    const db = await setup();
    await setRestSeconds(db, 0);
    await open(db);
    await fireEvent.press(screen.getByLabelText('Fewer reps'));
    await fireEvent.press(screen.getByLabelText('Fewer reps'));
    await fireEvent.press(screen.getByLabelText('Done with set 1'));
    await screen.findByText('Set 2 of 2');
    expect((await sets(db))[0]).toMatchObject({ reps: 8, completed: true });
  });

  it('steps the weight by 5 lb, or 2.5 kg', async () => {
    const db = await setup();
    await open(db);
    await fireEvent.press(screen.getByLabelText('More weight'));
    await fireEvent.press(screen.getByLabelText('More weight'));
    expect(screen.getByLabelText('Weight').props.value).toBe('10');
    await fireEvent.press(screen.getByLabelText('Less weight'));
    expect(screen.getByLabelText('Weight').props.value).toBe('5');
    await fireEvent.press(screen.getByLabelText('Weight unit'));
    expect(screen.getByText('kg')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('More weight'));
    expect(screen.getByLabelText('Weight').props.value).toBe('7.5');
  });

  it('stores a kg entry in pounds, in the unit it was entered', async () => {
    const db = await setup();
    await setRestSeconds(db, 0);
    await setWeightUnit(db, 'kg');
    await open(db);
    await fireEvent.changeText(screen.getByLabelText('Weight'), '60');
    await fireEvent.press(screen.getByLabelText('Done with set 1'));
    await screen.findByText('Set 2 of 2');
    const s = (await sets(db))[0];
    expect(s.weight).toBeCloseTo(132.28, 1);
    expect(screen.getByLabelText('Weight').props.value).toBe('60');
  });

  it('suggests the weight from last time', async () => {
    const db = await setup();
    const prev = await ensureWorkout(db, '2026-10-26');
    await updateSet(db, prev.exercises[0].sets[0].id, { weight: 125, reps: 10, completed: true });
    await open(db);
    expect(screen.getByLabelText('Weight').props.value).toBe('125');
    expect(screen.getByText('Last time: 125×10')).toBeTruthy();
  });

  it('names the equipment, and only suggests from last time with the same equipment', async () => {
    const db = await setup();
    const prev = await ensureWorkout(db, '2026-10-26');
    await setWorkoutExerciseEquipment(db, prev.exercises[0].id, 'dumbbell');
    await updateSet(db, prev.exercises[0].sets[0].id, { weight: 50, reps: 10, completed: true });
    await open(db);
    expect(screen.getByText('Lifts · Chest · Barbell')).toBeTruthy();
    expect(screen.getByLabelText('Weight').props.value).toBe('');
    expect(screen.queryByText(/^Last time/)).toBeNull();
  });

  describe('a lift with no equipment recorded', () => {
    /** Bench Press logged last week and planned today, both from before equipment was recorded. */
    async function unrecorded() {
      const db = await setup();
      const prev = await ensureWorkout(db, '2026-10-26');
      await setWorkoutExerciseEquipment(db, prev.exercises[0].id, null);
      await updateSet(db, prev.exercises[0].sets[0].id, { weight: 135, reps: 10, completed: true });
      const today = await ensureWorkout(db, MON);
      await setWorkoutExerciseEquipment(db, today.exercises[0].id, null);
      await setRestSeconds(db, 0);
      await open(db);
      return db;
    }

    it('asks what you are using, and ties the earlier sessions to it too', async () => {
      const db = await unrecorded();
      expect(await screen.findByText('What are you using?')).toBeTruthy();
      expect(screen.getByText(/Your 1 earlier Bench Press session with no equipment will be set to it too/)).toBeTruthy();
      expect(screen.getByLabelText('Save equipment').props.accessibilityState).toMatchObject({ disabled: true });
      await fireEvent.press(screen.getByLabelText('Equipment Dumbbell'));
      await fireEvent.press(screen.getByLabelText('Save equipment'));
      expect(await screen.findByText('Lifts · Chest · Dumbbell')).toBeTruthy();
      expect(screen.queryByText('What are you using?')).toBeNull();
      expect(screen.getByText('Last time: 135×10')).toBeTruthy();
      expect((await getWorkout(db, '2026-10-26'))!.exercises[0].equipment).toBe('dumbbell');
      expect((await getWorkout(db, MON))!.exercises[0].equipment).toBe('dumbbell');
    });

    it('lets you log without picking, and stops asking for that lift', async () => {
      const db = await unrecorded();
      await fireEvent.press(await screen.findByText('Not now'));
      await waitFor(() => expect(screen.queryByText('What are you using?')).toBeNull());
      await fireEvent.press(screen.getByLabelText('Done with set 1'));
      expect(await screen.findByText('Set 2 of 2')).toBeTruthy();
      expect(screen.queryByText('What are you using?')).toBeNull();
      expect((await getWorkout(db, MON))!.exercises[0].equipment).toBeNull();
    });
  });

  it('skips a set without logging it', async () => {
    const db = await setup();
    await open(db);
    await fireEvent.press(screen.getByLabelText('Skip set 1'));
    expect(await screen.findByText('Set 2 of 2')).toBeTruthy();
    expect((await sets(db))[0]).toMatchObject({ completed: false, weight: null, reps: null });
  });

  it('moves to the next exercise after its last set', async () => {
    const db = await setup();
    await setRestSeconds(db, 0);
    await open(db);
    await fireEvent.press(screen.getByLabelText('Done with set 1'));
    await fireEvent.press(await screen.findByLabelText('Done with set 2'));
    expect(await screen.findByText('Squat')).toBeTruthy();
    expect(screen.getByText('Exercise 2 of 2')).toBeTruthy();
    expect(screen.getByText('Set 1 of 1')).toBeTruthy();
    expect(screen.getByLabelText('Reps').props.value).toBe('5');
    expect(screen.queryByLabelText(/^Next:/)).toBeNull();
  });

  it('resumes at the first set not done', async () => {
    const db = await setup();
    const w = await ensureWorkout(db, MON);
    await updateSet(db, w.exercises[0].sets[0].id, { weight: 135, reps: 10, completed: true });
    await renderWithDb(<WorkoutMode date={MON} />, db);
    expect(await screen.findByText('Set 2 of 2')).toBeTruthy();
  });

  it('goes back to a finished set to fix it, keeping it done', async () => {
    const db = await setup();
    await setRestSeconds(db, 0);
    await open(db);
    await fireEvent.changeText(screen.getByLabelText('Weight'), '135');
    await fireEvent.press(screen.getByLabelText('Done with set 1'));
    await fireEvent.press(await screen.findByLabelText('Previous set'));
    expect(await screen.findByText('Set 1 of 2')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Weight'), '130');
    await fireEvent.press(screen.getByLabelText('Save set 1'));
    expect(await screen.findByText('Set 2 of 2')).toBeTruthy();
    expect((await sets(db))[0]).toMatchObject({ weight: 130, completed: true });
  });

  describe('rest timer', () => {
    it('starts after a set when another follows', async () => {
      const db = await setup();
      await open(db);
      await fireEvent.press(screen.getByLabelText('Done with set 1'));
      expect(await screen.findByLabelText('Rest, 1:30 left')).toBeTruthy();
      await fireEvent.press(screen.getByLabelText('Skip rest'));
      expect(screen.queryByLabelText(/^Rest,/)).toBeNull();
    });

    it('takes the place of the set until it is over', async () => {
      const db = await setup();
      await open(db);
      await fireEvent.changeText(screen.getByLabelText('Weight'), '135');
      await fireEvent.press(screen.getByLabelText('Done with set 1'));
      await screen.findByLabelText('Rest, 1:30 left');
      expect(screen.queryByLabelText('Weight')).toBeNull();
      expect(screen.queryByLabelText('Done with set 2')).toBeNull();
      expect(screen.queryByLabelText('Skip set 2')).toBeNull();
      expect(screen.getByText('Up next: Set 2 of 2 · 135 lb × 10')).toBeTruthy();
      await fireEvent.press(screen.getByLabelText('Skip rest'));
      expect(screen.getByLabelText('Weight').props.value).toBe('135');
      expect(screen.getByLabelText('Done with set 2')).toBeTruthy();
    });

    it('names the next exercise when resting between lifts', async () => {
      const db = await setup();
      await open(db);
      await fireEvent.press(screen.getByLabelText('Done with set 1'));
      await fireEvent.press(await screen.findByLabelText('Skip rest'));
      await fireEvent.press(screen.getByLabelText('Done with set 2'));
      await screen.findByLabelText('Rest, 1:30 left');
      expect(screen.getByText('Up next: Squat · Set 1 of 1 · 5 reps')).toBeTruthy();
    });

    it('uses the rest from settings, and none when it is off', async () => {
      const db = await setup();
      await setRestSeconds(db, 0);
      await open(db);
      await fireEvent.press(screen.getByLabelText('Done with set 1'));
      await screen.findByText('Set 2 of 2');
      expect(screen.queryByLabelText(/^Rest,/)).toBeNull();
    });

    it('does not start after a skipped set', async () => {
      const db = await setup();
      await open(db);
      await fireEvent.press(screen.getByLabelText('Skip set 1'));
      await screen.findByText('Set 2 of 2');
      expect(screen.queryByLabelText(/^Rest,/)).toBeNull();
    });
  });

  describe('rest alerts', () => {
    it('schedules a notification for the end of the rest, naming what is next', async () => {
      const db = await setup();
      await open(db);
      const before = Date.now();
      await fireEvent.press(screen.getByLabelText('Done with set 1'));
      await screen.findByLabelText('Rest, 1:30 left');
      await waitFor(() => expect(mockSchedule).toHaveBeenCalledTimes(1));
      const [request] = mockSchedule.mock.calls[0];
      expect(request.content.body).toBe('Up next: Bench Press · Set 2 of 2');
      expect(request.trigger.date).toBeGreaterThanOrEqual(before + 90_000);
      expect(request.trigger.date).toBeLessThan(before + 100_000);
    });

    it('cancels the notification and countdown when the rest is skipped', async () => {
      const db = await setup();
      await open(db);
      await fireEvent.press(screen.getByLabelText('Done with set 1'));
      await waitFor(() => expect(mockSchedule).toHaveBeenCalled());
      await fireEvent.press(screen.getByLabelText('Skip rest'));
      await waitFor(() => expect(mockCancel).toHaveBeenCalledWith('rest-note'));
      expect(mockEndActivity).toHaveBeenCalled();
    });

    it('moves the notification when time is added', async () => {
      const db = await setup();
      await open(db);
      await fireEvent.press(screen.getByLabelText('Done with set 1'));
      await waitFor(() => expect(mockSchedule).toHaveBeenCalledTimes(1));
      await fireEvent.press(screen.getByLabelText('Add 15 seconds'));
      await waitFor(() => expect(mockSchedule).toHaveBeenCalledTimes(2));
      expect(mockCancel).toHaveBeenCalledWith('rest-note');
      expect(mockSchedule.mock.calls[1][0].trigger.date - mockSchedule.mock.calls[0][0].trigger.date).toBeGreaterThanOrEqual(15_000);
    });

    it('cancels the notification when workout mode is left mid-rest', async () => {
      const db = await setup();
      await open(db);
      await fireEvent.press(screen.getByLabelText('Done with set 1'));
      await waitFor(() => expect(mockSchedule).toHaveBeenCalled());
      await screen.unmount();
      await waitFor(() => expect(mockCancel).toHaveBeenCalledWith('rest-note'));
    });

    it('starts the countdown when the app comes back, if it could not start in the background', async () => {
      let onAppState: (state: string) => void = () => {};
      // jest-expo's AppState is already a mock, so it's swapped in and put back rather than spied on.
      const original = AppState.addEventListener;
      AppState.addEventListener = ((_type: string, handler: (state: string) => void) => {
        onAppState = handler;
        return { remove: () => {} };
      }) as typeof AppState.addEventListener;
      try {
        mockStartActivity.mockImplementationOnce(() => { throw new Error('Target is not foreground'); });
        const db = await setup();
        await open(db);
        await fireEvent.press(screen.getByLabelText('Done with set 1'));
        await waitFor(() => expect(mockStartActivity).toHaveBeenCalledTimes(1));
        await act(async () => onAppState('active'));
        await waitFor(() => expect(mockStartActivity).toHaveBeenCalledTimes(2));
      } finally {
        AppState.addEventListener = original;
      }
    });

    it('sends none when rest alerts are turned off', async () => {
      const db = await setup();
      await setRestAlerts(db, false);
      await open(db);
      await fireEvent.press(screen.getByLabelText('Done with set 1'));
      await screen.findByLabelText('Rest, 1:30 left');
      await new Promise((r) => setTimeout(r, 50));
      expect(mockSchedule).not.toHaveBeenCalled();
    });
  });

  describe('finishing', () => {
    it('celebrates a finished workout and returns to the day', async () => {
      const db = await setup();
      await setRestSeconds(db, 0);
      await open(db);
      await fireEvent.changeText(screen.getByLabelText('Weight'), '100');
      await fireEvent.press(screen.getByLabelText('Done with set 1'));
      await fireEvent.press(await screen.findByLabelText('Done with set 2'));
      await fireEvent.press(await screen.findByLabelText('Done with set 1'));
      expect(await screen.findByText('Workout complete')).toBeTruthy();
      expect(screen.getByLabelText('Sets: 3/3')).toBeTruthy();
      expect(screen.getByLabelText('Volume (lb): 2,000')).toBeTruthy();
      expect(screen.getByLabelText('Exercises: 2')).toBeTruthy();
      expect(screen.queryByLabelText(/^Rest,/)).toBeNull();
      await fireEvent.press(screen.getByLabelText('Finish workout'));
      expect(mockBack).toHaveBeenCalled();
    });

    it('offers to go back to skipped sets', async () => {
      const db = await setup();
      await setRestSeconds(db, 0);
      await open(db);
      await fireEvent.press(screen.getByLabelText('Skip set 1'));
      await fireEvent.press(await screen.findByLabelText('Done with set 2'));
      await fireEvent.press(await screen.findByLabelText('Done with set 1'));
      expect(await screen.findByText('1 set not done')).toBeTruthy();
      await fireEvent.press(screen.getByLabelText('Go to skipped sets'));
      expect(await screen.findByText('Set 1 of 2')).toBeTruthy();
      expect(screen.getByText('Bench Press')).toBeTruthy();
    });

    it('saves workout notes', async () => {
      const db = await setup();
      const w = await ensureWorkout(db, MON);
      for (const e of w.exercises) for (const s of e.sets) await updateSet(db, s.id, { completed: true });
      await renderWithDb(<WorkoutMode date={MON} />, db);
      const notes = await screen.findByLabelText('Workout notes');
      await fireEvent(notes, 'endEditing', { nativeEvent: { text: 'Felt strong' } });
      await waitFor(async () => expect((await getWorkout(db, MON))!.notes).toBe('Felt strong'));
    });
  });

  it('fills the screen edge to edge, keeping clear of the status bar and home indicator', async () => {
    const db = await setup();
    const metrics = { frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 59, bottom: 34, left: 0, right: 0 } };
    await renderWithDb(<SafeAreaProvider initialMetrics={metrics}><WorkoutMode date={MON} /></SafeAreaProvider>, db);
    await screen.findByText('Set 1 of 2');
    const style = StyleSheet.flatten(screen.getByTestId('workout-screen').props.style);
    expect(style).toMatchObject({ paddingTop: 59 + 8, paddingBottom: 34 + 8 });
    // The card is the screen: nothing between it and the sides but its own padding.
    expect(style.marginHorizontal ?? 0).toBe(0);
    expect(style.borderRadius ?? 0).toBe(0);
  });

  it('ends workout mode from the top of the card', async () => {
    await open(await setup());
    await fireEvent.press(screen.getByLabelText('End workout'));
    expect(mockBack).toHaveBeenCalled();
  });

  it('puts the keyboard away when you tap the picture', async () => {
    const dismiss = jest.spyOn(Keyboard, 'dismiss');
    await open(await setup());
    await fireEvent.press(screen.getByTestId('exercise-picture'));
    expect(dismiss).toHaveBeenCalled();
    dismiss.mockRestore();
  });

  it('only tracks: it offers no exercise tips or coaching', async () => {
    await open(await setup());
    expect(screen.queryByLabelText(/tips/i)).toBeNull();
    expect(screen.queryByText(/tips/i)).toBeNull();
  });

  it('logs cardio as one entry with the planned time', async () => {
    const db = await createTestDb();
    await setPlanDay(db, 1, { isRest: false, items: [{ exerciseId: await findByName(db, 'Running'), targetDurationMin: 30, targetDistance: 3 }] });
    await renderWithDb(<WorkoutMode date={MON} />, db);
    expect(await screen.findByText('Running')).toBeTruthy();
    expect(screen.queryByLabelText('Reps')).toBeNull();
    expect(screen.queryByText(/^Set /)).toBeNull();
    expect(screen.getByLabelText('Distance').props.value).toBe('3');
    await fireEvent.press(screen.getByLabelText('Done with Running'));
    expect(await screen.findByText('Workout complete')).toBeTruthy();
    expect(screen.queryByLabelText(/^Volume/)).toBeNull();
    expect((await sets(db))[0]).toMatchObject({ durationMin: 30, distance: 3, completed: true });
  });

  describe('exercises that record something else', () => {
    const planOne = async (name: string, targets: Record<string, number> = {}) => {
      const db = await createTestDb();
      await setRestSeconds(db, 0);
      await setPlanDay(db, 1, { isRest: false, items: [{ exerciseId: await findByName(db, name), ...targets }] });
      await renderWithDb(<WorkoutMode date={MON} />, db);
      await screen.findByText(name);
      return db;
    };

    it('logs a plank set as weight and hold time, without reps or volume', async () => {
      const db = await planOne('Weighted Plank', { targetSets: 1, targetDurationMin: 1 });
      expect(screen.getByText('Set 1 of 1')).toBeTruthy();
      expect(screen.queryByLabelText('Reps')).toBeNull();
      expect(screen.getByLabelText('Time')).toBeTruthy();
      await fireEvent.changeText(screen.getByLabelText('Weight'), '25');
      await fireEvent.press(screen.getByLabelText('Done with set 1'));
      expect(await screen.findByText('Workout complete')).toBeTruthy();
      expect(screen.queryByLabelText(/^Volume/)).toBeNull();
      expect((await sets(db))[0]).toMatchObject({ weight: 25, durationMin: 1, reps: null, completed: true });
    });

    it('says what is up next for a timed lift', async () => {
      const db = await createTestDb();
      await setPlanDay(db, 1, { isRest: false, items: [{ exerciseId: await findByName(db, 'Weighted Plank'), targetSets: 2, targetDurationMin: 1 }] });
      await renderWithDb(<WorkoutMode date={MON} />, db);
      await fireEvent.changeText(await screen.findByLabelText('Weight'), '25');
      await fireEvent.press(screen.getByLabelText('Done with set 1'));
      await screen.findByLabelText('Rest, 1:30 left');
      expect(screen.getByText('Up next: Set 2 of 2 · 25 lb × 1 min')).toBeTruthy();
    });

    it('logs a walk with steps as well as time and distance', async () => {
      const db = await planOne('Walking', { targetDurationMin: 40, targetCount: 8000 });
      expect(screen.getByText('Log your session')).toBeTruthy();
      expect(screen.getByLabelText('Distance')).toBeTruthy();
      expect(screen.getByLabelText('Steps').props.value).toBe('8000');
      await fireEvent.changeText(screen.getByLabelText('Steps'), '8432');
      await fireEvent.press(screen.getByLabelText('Done with Walking'));
      expect(await screen.findByText('Workout complete')).toBeTruthy();
      expect((await sets(db))[0]).toMatchObject({ durationMin: 40, count: 8432, distance: null, completed: true });
    });

    it('logs a climbing session as routes and a 1–10 difficulty', async () => {
      const db = await planOne('Climbing', { targetDurationMin: 90 });
      expect(screen.queryByLabelText('Distance')).toBeNull();
      await fireEvent.changeText(screen.getByLabelText('Routes'), '11');
      await fireEvent.press(screen.getByLabelText('Difficulty rating'));
      await fireEvent.press(within(screen.getByLabelText('Difficulty')).getByText('8'));
      await fireEvent.press(screen.getByLabelText('Done'));
      await fireEvent.press(screen.getByLabelText('Done with Climbing'));
      expect(await screen.findByText('Workout complete')).toBeTruthy();
      expect((await sets(db))[0]).toMatchObject({ durationMin: 90, count: 11, difficulty: 8 });
    });

    it('changes what the exercise records mid-workout', async () => {
      const db = await planOne('Walking');
      expect(screen.queryByLabelText('Elevation')).toBeNull();
      await fireEvent.press(screen.getByLabelText('Change what Walking records'));
      await fireEvent.press(screen.getByLabelText('Record Elevation gain'));
      await fireEvent.press(screen.getByLabelText('Save Walking'));
      await fireEvent.press(await screen.findByText('Just this workout'));
      expect(await screen.findByLabelText('Elevation')).toBeTruthy();
      expect((await getWorkout(db, MON))!.exercises[0].fields).toEqual(['duration', 'distance', 'elevation', 'steps']);
    });

    it('logs elevation in the unit of the distance', async () => {
      const db = await planOne('Hiking');
      expect(screen.getByText('ft')).toBeTruthy();
      await fireEvent.changeText(screen.getByLabelText('Elevation'), '1200');
      await fireEvent.press(screen.getByLabelText('Distance unit'));
      expect(screen.getByText('m')).toBeTruthy();
      await fireEvent.press(screen.getByLabelText('Done with Hiking'));
      expect(await screen.findByText('Workout complete')).toBeTruthy();
      expect((await sets(db))[0]).toMatchObject({ elevation: expect.closeTo(1200 / 0.3048, 6), distanceUnit: 'km' });
    });
  });

  it('has nothing to do on an empty day', async () => {
    await renderWithDb(<WorkoutMode date={MON} />, await createTestDb());
    expect(await screen.findByText('Nothing planned')).toBeTruthy();
  });
  describe('switching exercise', () => {
    const order = async (db: Awaited<ReturnType<typeof setup>>) => (await getWorkout(db, MON))!.exercises.map((e) => e.exerciseName);

    it('does another exercise now, moving it ahead of the current one', async () => {
      const db = await setup();
      await setRestSeconds(db, 0);
      await open(db);
      await fireEvent.press(screen.getByLabelText('Switch exercise'));
      await fireEvent.press(screen.getByLabelText('Switch to Squat'));
      expect(await screen.findByText('Set 1 of 1')).toBeTruthy();
      expect(screen.getByText('Exercise 1 of 2')).toBeTruthy();
      expect(screen.getByLabelText('Next: Bench Press')).toBeTruthy();
      expect(await order(db)).toEqual(['Squat', 'Bench Press']);
    });

    it('comes back to the sets left on the exercise it switched from', async () => {
      const db = await setup();
      await setRestSeconds(db, 0);
      await open(db);
      await fireEvent.press(screen.getByLabelText('Done with set 1'));
      await screen.findByText('Set 2 of 2');
      await fireEvent.press(screen.getByLabelText('Switch exercise'));
      await fireEvent.press(screen.getByLabelText('Switch to Squat'));
      await screen.findByText('Set 1 of 1');
      await fireEvent.press(screen.getByLabelText('Done with set 1'));
      expect(await screen.findByText('Set 2 of 2')).toBeTruthy();
      expect(screen.getByText('Bench Press')).toBeTruthy();
      // Squat now comes first: its set, then Bench Press's two.
      expect((await sets(db)).map((x) => x.completed)).toEqual([true, true, false]);
    });

    it('puts the switch button on the picture, and on the timer while resting, not by the name', async () => {
      const db = await setup();
      await setRestSeconds(db, 90);
      await open(db);
      expect(within(screen.getByTestId('exercise-media')).getByText('Switch')).toBeTruthy();
      expect(within(screen.getByTestId('exercise-header')).queryByText('Switch')).toBeNull();
      await fireEvent.press(screen.getByLabelText('Done with set 1'));
      await screen.findByLabelText('Skip rest');
      expect(within(screen.getByTestId('rest-area')).getByText('Switch')).toBeTruthy();
      expect(within(screen.getByTestId('exercise-header')).queryByText('Switch')).toBeNull();
    });

    it('closes the list without changing anything', async () => {
      const db = await setup();
      await open(db);
      await fireEvent.press(screen.getByLabelText('Switch exercise'));
      await fireEvent.press(screen.getByLabelText('Keep current exercise'));
      expect(screen.queryByLabelText('Switch to Squat')).toBeNull();
      expect(screen.getByText('Set 1 of 2')).toBeTruthy();
      expect(await order(db)).toEqual(['Bench Press', 'Squat']);
    });

    it('can switch while resting, and keeps the rest going', async () => {
      const db = await setup();
      await setRestSeconds(db, 90);
      await open(db);
      await fireEvent.press(screen.getByLabelText('Done with set 1'));
      expect(await screen.findByLabelText('Skip rest')).toBeTruthy();
      await fireEvent.press(screen.getByLabelText('Switch exercise'));
      await fireEvent.press(screen.getByLabelText('Switch to Squat'));
      await waitFor(async () => expect(await order(db)).toEqual(['Squat', 'Bench Press']));
      expect(screen.getByLabelText('Skip rest')).toBeTruthy();
      await fireEvent.press(screen.getByLabelText('Skip rest'));
      expect(await screen.findByText('Set 1 of 1')).toBeTruthy();
      expect(screen.getByText('Squat')).toBeTruthy();
    });

    it('offers only a swap when nothing else is left to do', async () => {
      const db = await setup();
      const w = await ensureWorkout(db, MON);
      await updateSet(db, w.exercises[1].sets[0].id, { reps: 5, completed: true });
      await open(db);
      await fireEvent.press(screen.getByLabelText('Switch exercise'));
      expect(await screen.findByLabelText('Swap in Incline Bench Press')).toBeTruthy();
      expect(screen.queryByLabelText('Change order')).toBeNull();
      expect(screen.queryByLabelText('Switch to Squat')).toBeNull();
    });

    it('swaps in a different exercise for the same muscles', async () => {
      const db = await setup();
      await setRestSeconds(db, 0);
      await open(db);
      await fireEvent.press(screen.getByLabelText('Switch exercise'));
      await fireEvent.press(screen.getByLabelText('Swap exercise'));
      expect(await screen.findByText('Replace Bench Press with another today.')).toBeTruthy();
      // Only Chest work, and nothing already in the day.
      expect(screen.getByLabelText('Swap in Pec Fly')).toBeTruthy();
      expect(screen.queryByLabelText('Swap in Squat')).toBeNull();
      expect(screen.queryByLabelText('Swap in Bicep Curl')).toBeNull();
      await fireEvent.press(screen.getByLabelText('Swap in Incline Bench Press'));
      expect(await screen.findByText('Incline Bench Press')).toBeTruthy();
      expect(screen.getByText('Set 1 of 2')).toBeTruthy();
      expect(screen.getByText('Exercise 1 of 2')).toBeTruthy();
      expect(await order(db)).toEqual(['Incline Bench Press', 'Squat']);
      // The swapped-in lift is logged as itself.
      await fireEvent.press(screen.getByLabelText('Done with set 1'));
      await screen.findByText('Set 2 of 2');
      expect((await getWorkout(db, MON))!.exercises[0].sets[0].completed).toBe(true);
    });

    it('keeps sets already done and swaps in the new exercise for the rest', async () => {
      const db = await setup();
      await setRestSeconds(db, 0);
      await open(db);
      await fireEvent.press(screen.getByLabelText('Done with set 1'));
      await screen.findByText('Set 2 of 2');
      await fireEvent.press(screen.getByLabelText('Switch exercise'));
      await fireEvent.press(screen.getByLabelText('Swap exercise'));
      await fireEvent.press(await screen.findByLabelText('Swap in Pec Fly'));
      expect(await screen.findByText('Pec Fly')).toBeTruthy();
      expect(screen.getByText('Set 1 of 1')).toBeTruthy();
      expect(screen.getByText('Exercise 2 of 3')).toBeTruthy();
      expect(await order(db)).toEqual(['Bench Press', 'Pec Fly', 'Squat']);
      expect((await sets(db)).map((x) => x.completed)).toEqual([true, false, false]);
    });

    it('can swap while resting, and keeps the rest going', async () => {
      const db = await setup();
      await setRestSeconds(db, 90);
      await open(db);
      await fireEvent.press(screen.getByLabelText('Done with set 1'));
      await screen.findByLabelText('Skip rest');
      await fireEvent.press(screen.getByLabelText('Switch exercise'));
      await fireEvent.press(screen.getByLabelText('Swap exercise'));
      await fireEvent.press(await screen.findByLabelText('Swap in Dip'));
      expect(await screen.findByText('Dip')).toBeTruthy();
      expect(screen.getByLabelText('Skip rest')).toBeTruthy();
    });
  });
});
