import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { createRestAlerts, type RestAlert } from '@/lib/restAlerts';
import { appIconForWidgets } from '@/widgets/appIcon';

/**
 * Keeps the alerts outside the app (a notification when the rest ends, and a Lock Screen
 * countdown on iOS) in step with `rest`: shown while it runs, moved when it changes, and taken
 * away when it ends, is skipped, or the screen closes. Fills in the app icon once it's ready.
 */
export function useRestAlerts(rest: Omit<RestAlert, 'icon'> | null) {
  const [alerts] = useState(createRestAlerts);
  const [icon, setIcon] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    appIconForWidgets().then((uri) => live && setIcon(uri));
    return () => { live = false; };
  }, []);

  // Compared by value: a new but identical alert each render mustn't reschedule anything.
  const key = rest && JSON.stringify({ ...rest, icon });
  useEffect(() => {
    if (key) void alerts.show(JSON.parse(key) as RestAlert);
    else void alerts.clear();
  }, [alerts, key]);

  // iOS only starts a Live Activity while the app is open, so one that missed (the app was sent
  // home before it started) starts when the app is back.
  useEffect(() => {
    if (!key) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void alerts.show(JSON.parse(key) as RestAlert);
    });
    return () => sub.remove();
  }, [alerts, key]);

  useEffect(() => () => { void alerts.clear(); }, [alerts]);
}
