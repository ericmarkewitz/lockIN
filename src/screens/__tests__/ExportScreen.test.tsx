import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as Sharing from 'expo-sharing';

import { EXPORT_FIELDS } from '@/data/export';
import { setPlanDay } from '@/data/plan';
import { ensureWorkout, updateSet } from '@/data/workouts';
import { findByName } from '@/test/helpers';
import { renderWithDb } from '@/test/render';
import { createTestDb } from '@/test/testDb';
import { ExportScreen } from '../ExportScreen';

const mockWrite = jest.fn();
jest.mock('expo-file-system', () => ({
  Paths: { cache: 'cache' },
  File: jest.fn().mockImplementation((_dir: string, name: string) => ({
    uri: `file:///cache/${name}`, create: jest.fn(), write: (...a: unknown[]) => mockWrite(...a),
  })),
}));
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn().mockResolvedValue(true), shareAsync: jest.fn().mockResolvedValue(undefined) }));

async function setup() {
  const db = await createTestDb();
  const bench = await findByName(db, 'Bench Press');
  await setPlanDay(db, 1, { isRest: false, items: [{ exerciseId: bench, targetSets: 1, targetReps: 10 }] });
  const w = await ensureWorkout(db, '2026-10-26');
  await updateSet(db, w.exercises[0].sets[0].id, { weight: 135, reps: 10, completed: true });
  return db;
}

beforeEach(() => { mockWrite.mockClear(); (Sharing.shareAsync as jest.Mock).mockClear(); });

describe('ExportScreen', () => {
  it('shows each field as a chip that toggles on and off, with a running count', async () => {
    const db = await setup();
    await renderWithDb(<ExportScreen today="2026-11-04" />, db);
    const chip = () => screen.getByLabelText('Include Weekday');
    expect(chip().props.accessibilityRole).toBe('checkbox');
    expect(chip().props.accessibilityState).toMatchObject({ checked: true });
    const n = EXPORT_FIELDS.length;
    expect(screen.getByText(`${n} of ${n} fields`)).toBeTruthy();
    await fireEvent.press(chip());
    expect(chip().props.accessibilityState).toMatchObject({ checked: false });
    expect(screen.getByText(`${n - 1} of ${n} fields`)).toBeTruthy();
  });

  it('previews the matching row count', async () => {
    const db = await setup();
    await renderWithDb(<ExportScreen today="2026-11-04" />, db);
    await fireEvent.press(screen.getByText('Preview'));
    expect(await screen.findByText('1 row match.')).toBeTruthy();
  });

  it('writes a CSV with only the selected fields and shares it', async () => {
    const db = await setup();
    await renderWithDb(<ExportScreen today="2026-11-04" />, db);
    for (const label of [
      'Weekday', 'Category', 'Subcategory', 'Set number', 'Duration', 'Distance', 'Elevation gain', 'Count (steps, routes…)',
      'Equipment', 'What was counted', 'Score', 'Difficulty', 'Completed', 'Workout notes', 'Reps',
    ]) {
      await fireEvent.press(screen.getByLabelText(`Include ${label}`));
    }
    await fireEvent.press(screen.getByText('Export CSV'));
    await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalled());
    expect(mockWrite).toHaveBeenCalledWith('Date,Exercise,Weight (lb)\r\n2026-10-26,Bench Press,135\r\n');
    expect((Sharing.shareAsync as jest.Mock).mock.calls[0][0]).toBe('file:///cache/lockin-all.csv');
  });

  it('exports only the dates picked on the calendar', async () => {
    const db = await setup();
    const w = await ensureWorkout(db, '2026-11-02');
    await updateSet(db, w.exercises[0].sets[0].id, { weight: 140, reps: 8, completed: true });
    await renderWithDb(<ExportScreen today="2026-11-04" />, db);
    await fireEvent.press(screen.getByLabelText('Pick dates'));
    await fireEvent.press(screen.getByTestId('export-calendar.day_2026-11-02'));
    await fireEvent.press(screen.getByLabelText('Export CSV'));
    await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalled());
    const csv = mockWrite.mock.calls[0][0] as string;
    expect(csv).toContain('2026-11-02');
    expect(csv).not.toContain('2026-10-26');
    expect((Sharing.shareAsync as jest.Mock).mock.calls[0][0]).toBe('file:///cache/lockin-2026-11-02.csv');
  });

  it('exports non-contiguous dates', async () => {
    const db = await setup();
    const w = await ensureWorkout(db, '2026-11-02');
    await updateSet(db, w.exercises[0].sets[0].id, { weight: 140, reps: 8, completed: true });
    await renderWithDb(<ExportScreen today="2026-11-04" />, db);
    await fireEvent.press(screen.getByLabelText('Pick dates'));
    await fireEvent.press(screen.getByTestId('export-calendar.day_2026-11-02'));
    await fireEvent.press(screen.getByTestId('export-calendar.header.leftArrow', { includeHiddenElements: true }));
    await fireEvent.press(screen.getByTestId('export-calendar.day_2026-10-26'));
    await fireEvent.press(screen.getByText('Preview'));
    expect(await screen.findByText('2 rows match.')).toBeTruthy();
  });

  it('asks for at least one date when picking dates', async () => {
    const db = await setup();
    await renderWithDb(<ExportScreen today="2026-11-04" />, db);
    await fireEvent.press(screen.getByLabelText('Pick dates'));
    await fireEvent.press(screen.getByText('Export CSV'));
    expect(await screen.findByText('Pick at least one date.')).toBeTruthy();
    expect(Sharing.shareAsync).not.toHaveBeenCalled();
  });

  it('reports when the picked dates have no logged workouts', async () => {
    const db = await setup();
    await renderWithDb(<ExportScreen today="2026-11-04" />, db);
    await fireEvent.press(screen.getByLabelText('Pick dates'));
    await fireEvent.press(screen.getByTestId('export-calendar.day_2026-11-03'));
    await fireEvent.press(screen.getByText('Export CSV'));
    expect(await screen.findByText('No logged workouts in that range.')).toBeTruthy();
  });

  it('refuses to export with no fields selected', async () => {
    const db = await setup();
    await renderWithDb(<ExportScreen today="2026-11-04" />, db);
    for (const label of [
      'Date', 'Weekday', 'Category', 'Subcategory', 'Exercise', 'Equipment', 'Set number', 'Reps', 'Weight', 'Duration', 'Distance',
      'Elevation gain', 'Count (steps, routes…)', 'What was counted', 'Score', 'Difficulty', 'Completed', 'Workout notes',
    ]) {
      await fireEvent.press(screen.getByLabelText(`Include ${label}`));
    }
    await fireEvent.press(screen.getByText('Export CSV'));
    expect(await screen.findByText('Select at least one field.')).toBeTruthy();
  });
});
