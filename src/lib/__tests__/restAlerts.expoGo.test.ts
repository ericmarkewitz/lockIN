import * as Notifications from 'expo-notifications';

import { createRestAlerts } from '../restAlerts';

// Expo Go has no ExpoWidgets native module, and expo-widgets throws as soon as it loads. In a
// dev build Metro reports that error as a crash even when it's caught, so it must never load.
let mockWidgetsLoaded = false;
jest.mock('expo-widgets', () => {
  mockWidgetsLoaded = true;
  throw new Error("Cannot find native module 'ExpoWidgets'");
});
jest.mock('expo', () => ({
  ...jest.requireActual('expo'),
  requireOptionalNativeModule: (name: string) => (name === 'ExpoWidgets' ? null : jest.requireActual('expo').requireOptionalNativeModule(name)),
}));
jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
  requestPermissionsAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(async () => 'note-1'),
  cancelScheduledNotificationAsync: jest.fn(async () => {}),
  setNotificationChannelAsync: jest.fn(async () => null),
  setNotificationHandler: jest.fn(),
  SchedulableTriggerInputTypes: { DATE: 'date' },
  AndroidImportance: { HIGH: 6 },
}));

describe('rest alerts without the Live Activity module (Expo Go)', () => {
  it('loads, and still notifies when the rest ends', async () => {
    const now = Date.now();
    const alerts = createRestAlerts();
    await alerts.show({
      startedAt: now, endsAt: now + 90_000, next: 'Up next: Set 2 of 3',
      exercise: 'Bench Press', detail: 'Set 2 of 3', figure: null, initial: 'B', accent: '#60a5fa', icon: null,
    });
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
    await alerts.clear();
    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith('note-1');
    expect(mockWidgetsLoaded).toBe(false);
  });
});
