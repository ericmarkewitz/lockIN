import * as Notifications from 'expo-notifications';

import { DEFAULT_FIELDS } from '@/data/fields';
import type { CategoryKind, WorkoutExercise, WorkoutSet } from '@/data/types';
import { createRestAlerts, REST_OVER, restAlertFor } from '../restAlerts';
import { workoutSteps } from '../workoutMode';

jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
  cancelScheduledNotificationAsync: jest.fn(async () => {}),
  setNotificationChannelAsync: jest.fn(async () => null),
  setNotificationHandler: jest.fn(),
  SchedulableTriggerInputTypes: { DATE: 'date' },
  AndroidImportance: { HIGH: 6 },
}));
const mockNotifications = jest.mocked(Notifications);

const mockActivity = { update: jest.fn(async () => {}), end: jest.fn(async () => {}) };
const mockStart = jest.fn(() => mockActivity);
// A build with the widget extension, where the ExpoWidgets native module is there.
jest.mock('expo', () => ({
  ...jest.requireActual('expo'),
  requireOptionalNativeModule: (name: string) => (name === 'ExpoWidgets' ? {} : jest.requireActual('expo').requireOptionalNativeModule(name)),
}));
const mockGetInstances = jest.fn((): { end: jest.Mock }[] => []);
jest.mock('expo-widgets', () => ({ createLiveActivity: () => ({ start: mockStart, getInstances: mockGetInstances }) }));

const granted = { granted: true, canAskAgain: true };
const look = { exercise: 'Bench Press', detail: 'Set 2 of 3', figure: null, initial: 'B', accent: '#60a5fa', icon: null };
const alert = { startedAt: 1_000, endsAt: 91_000, next: 'Up next: Set 2 of 3', ...look };
/** What the Live Activity gets: everything but the notification's text. */
const { next: _next, ...activityProps } = alert;

beforeEach(() => {
  jest.clearAllMocks();
  let n = 0;
  mockNotifications.getPermissionsAsync.mockResolvedValue(granted as never);
  mockNotifications.requestPermissionsAsync.mockResolvedValue(granted as never);
  mockNotifications.scheduleNotificationAsync.mockImplementation(async () => `note-${++n}`);
  jest.spyOn(Date, 'now').mockReturnValue(alert.startedAt);
});
afterEach(() => jest.restoreAllMocks());

describe('rest alerts', () => {
  it('schedules a notification for when the rest ends, saying what is next', async () => {
    const alerts = createRestAlerts();
    await alerts.show(alert);
    expect(mockNotifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
    const [request] = mockNotifications.scheduleNotificationAsync.mock.calls[0] as unknown as [
      { content: { title: string; body: string }; trigger: { type: string; date: number } },
    ];
    expect(request.content).toMatchObject({ title: REST_OVER, body: 'Up next: Set 2 of 3' });
    expect(request.trigger).toMatchObject({ type: 'date', date: alert.endsAt });
  });

  it('moves the notification when time is added or taken away', async () => {
    const alerts = createRestAlerts();
    await alerts.show(alert);
    await alerts.show({ ...alert, endsAt: alert.endsAt + 15_000 });
    expect(mockNotifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith('note-1');
    expect(mockNotifications.scheduleNotificationAsync).toHaveBeenCalledTimes(2);
    expect(mockNotifications.scheduleNotificationAsync).toHaveBeenLastCalledWith(
      expect.objectContaining({ trigger: expect.objectContaining({ date: alert.endsAt + 15_000 }) }),
    );
  });

  it('cancels the notification when the rest is skipped or over', async () => {
    const alerts = createRestAlerts();
    await alerts.show(alert);
    await alerts.clear();
    expect(mockNotifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith('note-1');
    await alerts.clear();
    expect(mockNotifications.cancelScheduledNotificationAsync).toHaveBeenCalledTimes(1);
  });

  it('runs one step at a time, so a quick skip still cancels what was just scheduled', async () => {
    const alerts = createRestAlerts();
    void alerts.show(alert);
    await alerts.clear();
    expect(mockNotifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith('note-1');
  });

  it('asks for permission the first time, and not again once it is refused', async () => {
    mockNotifications.getPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: true } as never);
    mockNotifications.requestPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: false } as never);
    const alerts = createRestAlerts();
    await alerts.show(alert);
    expect(mockNotifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(mockNotifications.scheduleNotificationAsync).not.toHaveBeenCalled();

    mockNotifications.getPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: false } as never);
    await alerts.show({ ...alert, endsAt: alert.endsAt + 15_000 });
    expect(mockNotifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  });

  it('schedules nothing for a rest that is already over', async () => {
    const alerts = createRestAlerts();
    await alerts.show({ ...alert, endsAt: alert.startedAt });
    expect(mockNotifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  it('shows a live countdown that follows the rest and goes away with it', async () => {
    const alerts = createRestAlerts();
    await alerts.show(alert);
    expect(mockStart).toHaveBeenCalledWith(activityProps, undefined, new Date(alert.endsAt));

    const longer = { ...alert, endsAt: alert.endsAt + 15_000 };
    await alerts.show(longer);
    expect(mockStart).toHaveBeenCalledTimes(1);
    expect(mockActivity.update).toHaveBeenCalledWith({ ...activityProps, endsAt: longer.endsAt }, new Date(longer.endsAt));

    await alerts.clear();
    expect(mockActivity.end).toHaveBeenCalledWith('immediate');
  });

  it('starts the countdown before the notification, while the app is surely still open', async () => {
    // iOS only starts a Live Activity from the foreground, and a quick swipe home can beat the notification work.
    const order: string[] = [];
    mockStart.mockImplementationOnce(() => { order.push('activity'); return mockActivity; });
    mockNotifications.scheduleNotificationAsync.mockImplementationOnce(async () => { order.push('notification'); return 'note-1'; });
    await createRestAlerts().show(alert);
    expect(order).toEqual(['activity', 'notification']);
  });

  it('ends countdowns left over from before a reload or relaunch, once', async () => {
    const leftover = { end: jest.fn(async () => {}) };
    mockGetInstances.mockReturnValue([leftover]);
    const alerts = createRestAlerts();
    await alerts.show(alert);
    expect(leftover.end).toHaveBeenCalledWith('immediate');
    expect(mockStart).toHaveBeenCalledTimes(1);
    await alerts.show({ ...alert, endsAt: alert.endsAt + 15_000 });
    expect(leftover.end).toHaveBeenCalledTimes(1);
    mockGetInstances.mockReturnValue([]);
  });

  it('tries the countdown again on the next show when it could not start', async () => {
    mockStart.mockImplementationOnce(() => { throw new Error('Target is not foreground'); });
    const alerts = createRestAlerts();
    await alerts.show(alert);
    await alerts.show(alert);
    expect(mockStart).toHaveBeenCalledTimes(2);
  });

  it('still shows the countdown without notification permission', async () => {
    mockNotifications.getPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: false } as never);
    await createRestAlerts().show(alert);
    expect(mockStart).toHaveBeenCalledTimes(1);
  });

  it('still notifies when the countdown cannot start, e.g. Live Activities are turned off', async () => {
    mockStart.mockImplementationOnce(() => { throw new Error('Live Activities are disabled'); });
    const alerts = createRestAlerts();
    await alerts.show(alert);
    expect(mockNotifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
    await expect(alerts.clear()).resolves.toBeUndefined();
  });
});

const set = (n: number): WorkoutSet => ({
  id: n, setNumber: n, targetReps: 10, reps: null, weight: null, durationMin: null, distance: null,
  count: null, elevation: null, score: null, difficulty: null,
  weightUnit: null, distanceUnit: null, completed: false, isLogged: false,
});
const ex = (name: string, sets: WorkoutSet[], kind: CategoryKind = 'strength', over: Partial<WorkoutExercise> = {}): WorkoutExercise => ({
  id: 1, exerciseId: 1, exerciseName: name, categoryName: 'Lifts', categoryKind: kind, subcategory: null,
  position: 0, targetSets: sets.length, targetReps: 10, targetDurationMin: null, targetDistance: null, targetCount: null,
  fields: [...DEFAULT_FIELDS[kind]], defaultFields: [...DEFAULT_FIELDS[kind]],
  equipment: null, defaultEquipment: null, equipmentChoices: [], hasLoggedSets: false, isCustom: false, sets, ...over,
});
const rest = { startedAt: 1_000, endsAt: 91_000 };
const accent = '#60a5fa';

describe('restAlertFor', () => {
  it('names the next lift and set, and draws its stick figure', () => {
    const [, second] = workoutSteps([ex('Bench Press', [set(1), set(2), set(3)])]);
    const alert = restAlertFor(second, rest, accent);
    expect(alert).toMatchObject({
      ...rest, accent, next: 'Up next: Bench Press · Set 2 of 3', exercise: 'Bench Press', detail: 'Set 2 of 3', initial: 'B',
    });
    expect(alert.figure?.some((s) => s.tone === 'body')).toBe(true);
  });

  it('has no set count for an exercise that logs one entry', () => {
    const [run] = workoutSteps([ex('Running', [set(1)], 'cardio')]);
    expect(restAlertFor(run, rest, accent)).toMatchObject({ exercise: 'Running', detail: '' });
  });

  it('shows the initial instead of a figure for a custom exercise', () => {
    const [mine] = workoutSteps([ex('  my curl', [set(1)], 'strength', { isCustom: true })]);
    expect(restAlertFor(mine, rest, accent)).toMatchObject({ figure: null, initial: 'M' });
  });
});
