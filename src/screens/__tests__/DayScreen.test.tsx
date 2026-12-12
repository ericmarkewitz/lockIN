import { useEffect } from 'react';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { ScrollView } from 'react-native';
import { createGestureController } from 'react-native-gesture-handler/jest-utils';

import { setPlanDay } from '@/data/plan';
import { getWorkout } from '@/data/workouts';
import { findByName } from '@/test/helpers';

import { renderWithDb } from '@/test/render';
import { createTestDb } from '@/test/testDb';
import { DayScreen } from '../DayScreen';

function useMockFocusEffect(cb: () => void) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(cb, []);
}
const mockUseFocusEffect = useMockFocusEffect;
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn() }),
  useFocusEffect: (cb: () => void) => mockUseFocusEffect(cb),
}));

describe('DayScreen', () => {
  it('shows the workout in a keyboard-aware scroll view', async () => {
    await renderWithDb(<DayScreen date="2026-11-02" />, await createTestDb());
    expect(await screen.findByLabelText('Workout notes')).toBeTruthy();
    expect(screen.getByTestId('keyboard-avoider')).toBeTruthy();
    expect(screen.getByTestId('day-scroll').props).toMatchObject({
      automaticallyAdjustKeyboardInsets: true,
      keyboardShouldPersistTaps: 'handled',
    });
  });
});

describe('DayScreen dragging past the screen edge', () => {
  const MON = '2026-11-02';
  async function openLongDay() {
    const db = await createTestDb();
    const ids = await Promise.all(['Bench Press', 'Squat', 'Deadlift'].map((n) => findByName(db, n)));
    await setPlanDay(db, 1, { isRest: false, items: ids.map((exerciseId) => ({ exerciseId, targetSets: 3, targetReps: 5 })) });
    await renderWithDb(<DayScreen date={MON} />, db);
    await screen.findByText('Deadlift');
    // Tall cards on a short page: the last one starts below the bottom of the screen.
    for (const name of ['Bench Press', 'Squat', 'Deadlift']) {
      await fireEvent(screen.getByTestId(`exercise-${name}`), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 360, height: 300 } } });
    }
    const page = screen.getByTestId('day-scroll');
    await fireEvent(page, 'layout', { persist: () => {}, nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 600 } } });
    await fireEvent(page, 'contentSizeChange', 390, 1600);
    return db;
  }
  const order = async (db: Awaited<ReturnType<typeof createTestDb>>) =>
    (await getWorkout(db, MON))!.exercises.map((e) => e.exerciseName);
  /** The test renderer's scroll views share one mocked `scrollTo`; start each test without its calls. */
  const spyScrollTo = () => jest.spyOn((ScrollView as unknown as { prototype: { scrollTo: (o: { y: number }) => void } }).prototype, 'scrollTo').mockClear();
  const hold = (ms: number) => act(() => new Promise((r) => setTimeout(r, ms)));

  it('scrolls the page while a card is held at the bottom, so it can go past the screen', async () => {
    const db = await openLongDay();
    const scrollTo = spyScrollTo();
    const drag = createGestureController('drag-Bench Press');
    await act(() => {
      drag.begin({ absoluteY: 200 });
      drag.activate({ translationY: 0, absoluteY: 200 });
      // Down to the bottom edge, then held still there.
      drag.update({ translationY: 390, absoluteY: 590 });
    });
    await hold(800);
    expect(scrollTo).toHaveBeenCalled();
    const ys = scrollTo.mock.calls.map(([o]) => o.y);
    expect(ys.at(-1)).toBeGreaterThan(ys[0]);
    // The finger only moved 390 points, short of the last card, but the page carried it the rest.
    await act(() => drag.end({ translationY: 390, absoluteY: 590 }));
    await waitFor(async () => expect(await order(db)).toEqual(['Squat', 'Deadlift', 'Bench Press']));
  });

  it('scrolls back up while a card is held at the top, but not past the top of the page', async () => {
    const db = await openLongDay();
    await fireEvent.scroll(screen.getByTestId('day-scroll'), { nativeEvent: { contentOffset: { x: 0, y: 300 } } });
    const scrollTo = spyScrollTo();
    const drag = createGestureController('drag-Deadlift');
    await act(() => {
      drag.begin({ absoluteY: 400 });
      drag.activate({ translationY: 0, absoluteY: 400 });
      drag.update({ translationY: -390, absoluteY: 10 });
    });
    await hold(1000);
    const ys = scrollTo.mock.calls.map(([o]) => o.y);
    expect(ys.at(-1)).toBe(0);
    expect(Math.min(...ys)).toBe(0);
    await act(() => drag.end({ translationY: -390, absoluteY: 10 }));
    await waitFor(async () => expect(await order(db)).toEqual(['Deadlift', 'Bench Press', 'Squat']));
  });

  it("doesn't scroll while the card is away from the edges", async () => {
    const db = await openLongDay();
    const scrollTo = spyScrollTo();
    const drag = createGestureController('drag-Bench Press');
    await act(() => {
      drag.begin({ absoluteY: 200 });
      drag.activate({ translationY: 0, absoluteY: 200 });
      drag.update({ translationY: 160, absoluteY: 360 });
    });
    await hold(300);
    expect(scrollTo).not.toHaveBeenCalled();
    await act(() => drag.end({ translationY: 160, absoluteY: 360 }));
    await waitFor(async () => expect(await order(db)).toEqual(['Squat', 'Bench Press', 'Deadlift']));
  });

  it('stops scrolling once the card is let go', async () => {
    await openLongDay();
    const scrollTo = spyScrollTo();
    const drag = createGestureController('drag-Bench Press');
    await act(() => {
      drag.begin({ absoluteY: 200 });
      drag.activate({ translationY: 0, absoluteY: 200 });
      drag.update({ translationY: 390, absoluteY: 590 });
    });
    await hold(100);
    await act(() => drag.end({ translationY: 390, absoluteY: 590 }));
    const calls = scrollTo.mock.calls.length;
    await hold(300);
    expect(scrollTo.mock.calls.length).toBe(calls);
  });
});
