import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { getAppearance, getDistanceUnit, getRestAlerts, getRestSeconds, getThemeId, getWeightUnit } from '@/data/settings';
import { ThemeProvider } from '@/theme';
import { renderWithDb } from '@/test/render';
import { createTestDb } from '@/test/testDb';
import { SettingsScreen } from '../SettingsScreen';

const themed = () => <ThemeProvider><SettingsScreen /></ThemeProvider>;

describe('SettingsScreen', () => {
  it('shows the current unit as selected', async () => {
    const db = await createTestDb();
    await renderWithDb(<SettingsScreen />, db);
    await waitFor(() => expect(screen.getByLabelText('Pounds (lb)').props.accessibilityState).toMatchObject({ selected: true }));
    expect(screen.getByLabelText('Kilograms (kg)').props.accessibilityState).toMatchObject({ selected: false });
  });

  it('saves the unit when toggled to kg', async () => {
    const db = await createTestDb();
    await renderWithDb(<SettingsScreen />, db);
    await fireEvent.press(await screen.findByLabelText('Kilograms (kg)'));
    await waitFor(async () => expect(await getWeightUnit(db)).toBe('kg'));
    expect(screen.getByLabelText('Kilograms (kg)').props.accessibilityState).toMatchObject({ selected: true });
  });

  it('explains that weights are stored once and converted for display', async () => {
    const db = await createTestDb();
    await renderWithDb(<SettingsScreen />, db);
    expect(await screen.findByText(/converted for display/i)).toBeTruthy();
  });

  it('saves the distance unit when toggled to km', async () => {
    const db = await createTestDb();
    await renderWithDb(<SettingsScreen />, db);
    await waitFor(() => expect(screen.getByLabelText('Miles (mi)').props.accessibilityState).toMatchObject({ selected: true }));
    await fireEvent.press(screen.getByLabelText('Kilometers (km)'));
    await waitFor(async () => expect(await getDistanceUnit(db)).toBe('km'));
    expect(screen.getByLabelText('Kilometers (km)').props.accessibilityState).toMatchObject({ selected: true });
    expect(await getWeightUnit(db)).toBe('lb');
  });

  it('explains how to log a single set in the other unit', async () => {
    const db = await createTestDb();
    await renderWithDb(<SettingsScreen />, db);
    expect(await screen.findByText(/tap the unit next to its weight/i)).toBeTruthy();
  });

  it('shows the original theme as selected by default', async () => {
    const db = await createTestDb();
    await renderWithDb(themed(), db);
    expect((await screen.findByLabelText('Cobalt theme')).props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByLabelText('Ember theme').props.accessibilityState).toMatchObject({ selected: false });
  });

  it('saves and applies a new theme when one is picked', async () => {
    const db = await createTestDb();
    await renderWithDb(themed(), db);
    await fireEvent.press(await screen.findByLabelText('Ember theme'));
    await waitFor(async () => expect(await getThemeId(db)).toBe('ember'));
    await waitFor(() => expect(screen.getByLabelText('Ember theme').props.accessibilityState).toMatchObject({ selected: true }));
    expect(screen.getByLabelText('Cobalt theme').props.accessibilityState).toMatchObject({ selected: false });
  });

  it('saves the appearance when forced to dark', async () => {
    const db = await createTestDb();
    await renderWithDb(themed(), db);
    await waitFor(() => expect(screen.getByLabelText('System').props.accessibilityState).toMatchObject({ selected: true }));
    await fireEvent.press(screen.getByLabelText('Dark'));
    await waitFor(async () => expect(await getAppearance(db)).toBe('dark'));
    await waitFor(() => expect(screen.getByLabelText('Dark').props.accessibilityState).toMatchObject({ selected: true }));
    expect(await getThemeId(db)).toBe('cobalt');
  });

  it('saves the rest between sets', async () => {
    const db = await createTestDb();
    await renderWithDb(<SettingsScreen />, db);
    await waitFor(() => expect(screen.getByLabelText('1:30').props.accessibilityState).toMatchObject({ selected: true }));
    await fireEvent.press(screen.getByLabelText('2:00'));
    await waitFor(async () => expect(await getRestSeconds(db)).toBe(120));
    await fireEvent.press(screen.getByLabelText('Off'));
    await waitFor(async () => expect(await getRestSeconds(db)).toBe(0));
  });

  it('turns the alert when a rest ends off and on', async () => {
    const db = await createTestDb();
    await renderWithDb(<SettingsScreen />, db);
    const toggle = await screen.findByLabelText('Alert when rest ends');
    expect(toggle.props.value).toBe(true);
    await fireEvent(toggle, 'valueChange', false);
    await waitFor(async () => expect(await getRestAlerts(db)).toBe(false));
    await waitFor(() => expect(screen.getByLabelText('Alert when rest ends').props.value).toBe(false));
  });
});
