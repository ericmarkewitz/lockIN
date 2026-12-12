import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import type { LiveActivity } from 'expo-widgets';
import { Platform } from 'react-native';

import { figureShapes } from '@/components/motion/figure';
import { motionFor } from '@/components/motion/motions';
import { restActivity, type RestActivityProps } from '@/widgets/RestActivity';
import { restAlertText, type Step } from './workoutMode';

/** A running rest: what its Live Activity shows, and `next`, what its notification says. */
export type RestAlert = RestActivityProps & { next: string };

/**
 * The alerts for a rest before `step`: the notification names the lift and set, and the Live
 * Activity also draws its stick figure (a custom exercise shows its initial instead) in the
 * app's `accent`. The app icon is added once it's copied (`useRestAlerts`).
 */
export function restAlertFor(step: Step, rest: { startedAt: number; endsAt: number }, accent: string): Omit<RestAlert, 'icon'> {
  const { exercise, set } = step;
  const motion = motionFor({ name: exercise.exerciseName, isCustom: exercise.isCustom });
  return {
    ...rest,
    accent,
    next: restAlertText(step),
    exercise: exercise.exerciseName.trim(),
    detail: exercise.categoryKind === 'strength' ? `Set ${set.setNumber} of ${exercise.sets.length}` : '',
    figure: motion && figureShapes(motion),
    initial: exercise.exerciseName.trim().charAt(0).toUpperCase(),
  };
}

export const REST_OVER = "Rest's over";
const CHANNEL = 'rest';

// The only notifications the app sends are rests ending. In the app the timer already buzzes
// and shows it, so they only show when the app is in the background.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: false, shouldShowList: false, shouldPlaySound: false, shouldSetBadge: false }),
});

/** Whether notifications may be sent, asking the first time. Android needs its channel before it can ask. */
async function mayNotify(): Promise<boolean> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, { name: 'Rest timer', importance: AndroidImportance.HIGH });
  }
  const current = await Notifications.getPermissionsAsync();
  if (current.granted || !current.canAskAgain) return current.granted;
  return (await Notifications.requestPermissionsAsync()).granted;
}

/** Runs `step`, swallowing a native failure so one side (notification or countdown) can't stop the other. */
async function attempt(step: () => Promise<void>): Promise<void> {
  try {
    await step();
  } catch (e) {
    // Not available here, or turned off by the user. Said in development, where it's a clue.
    if (__DEV__ && process.env.NODE_ENV !== 'test') console.warn('Rest alert failed:', e);
  }
}

/**
 * Alerts outside the app while a rest runs: a notification when it ends and, on iOS, a live
 * countdown on the Lock Screen and in the Dynamic Island. `show` starts or moves them, and
 * `clear` takes them away. Calls run one at a time, in order, so a quick skip still cancels a
 * notification that was still being scheduled.
 */
export function createRestAlerts() {
  let notification: string | null = null;
  let activity: LiveActivity<RestActivityProps> | null = null;
  let queue: Promise<void> = Promise.resolve();

  const enqueue = (work: () => Promise<void>) => (queue = queue.then(work));

  const cancelNotification = () => attempt(async () => {
    const id = notification;
    notification = null;
    if (id) await Notifications.cancelScheduledNotificationAsync(id);
  });

  /**
   * Ends countdowns this session doesn't know about: a reload or relaunch forgets the one it
   * started, and nothing else would end it. Once, before the first is shown or cleared.
   */
  let swept = false;
  const sweep = async () => {
    if (swept || Platform.OS !== 'ios') return;
    swept = true;
    await attempt(async () => {
      await Promise.all((restActivity()?.getInstances() ?? []).map((old) => attempt(() => old.end('immediate'))));
    });
  };

  return {
    show: (alert: RestAlert) => enqueue(async () => {
      await sweep();
      // The countdown first: iOS only starts one while the app is open, and a quick swipe home
      // can beat the notification work. One that couldn't start is tried again on the next show.
      if (Platform.OS === 'ios') {
        await attempt(async () => {
          const { next: _next, ...props } = alert;
          // Stale once the rest is over, which the countdown shows as "Rest's over".
          if (activity) await activity.update(props, new Date(alert.endsAt));
          else activity = restActivity()?.start(props, undefined, new Date(alert.endsAt)) ?? null;
        });
      }
      await cancelNotification();
      await attempt(async () => {
        if (alert.endsAt <= Date.now() || !(await mayNotify())) return;
        notification = await Notifications.scheduleNotificationAsync({
          content: { title: REST_OVER, body: alert.next, sound: true },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: alert.endsAt, channelId: CHANNEL },
        });
      });
    }),
    clear: () => enqueue(async () => {
      await sweep();
      await cancelNotification();
      const ending = activity;
      activity = null;
      if (ending) await attempt(() => ending.end('immediate'));
    }),
  };
}
