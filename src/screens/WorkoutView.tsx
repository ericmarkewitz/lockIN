import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { AskEquipment, needsEquipment } from '@/components/AskEquipment';
import { ChangeRecords } from '@/components/ChangeRecords';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { DayHero } from '@/components/day/DayHero';
import { DragHandle } from '@/components/DragHandle';
import { EquipmentSheet } from '@/components/EquipmentSheet';
import { ExercisePicker } from '@/components/ExercisePicker';
import { ExerciseMotionFor } from '@/components/motion/ExerciseMotion';
import { Icon, sym } from '@/components/Icon';
import { SetHeader, SetRow } from '@/components/SetRow';
import { SwapDaySheet } from '@/components/SwapDaySheet';
import { AddButton, Toggle, useRaised } from '@/components/ui';
import { EQUIPMENT, type EquipmentId } from '@/data/equipment';
import type { Exercise, WorkoutExercise } from '@/data/types';
import {
  addExerciseToWorkout, addSet, loadDay, removeExerciseFromWorkout, removeSet, reorderWorkoutExercises,
  setRestDay, setWorkoutNotes, shownExercises, updateSet, type SetPatch,
} from '@/data/workouts';
import { useDb } from '@/db/DbContext';
import type { EdgeScroll } from '@/hooks/useEdgeScroll';
import { useLoad } from '@/hooks/useLoad';
import { defaultTargets, formatTargets } from '@/lib/fields';
import { dropIndexByHeights, moveItem } from '@/lib/reorder';
import { formatSets } from '@/lib/workoutMode';
import { tint, useTheme } from '@/theme';

/** An exercise is finished once it has sets and every one is marked done. */
const isFinished = (e: WorkoutExercise) => e.sets.length > 0 && e.sets.every((x) => x.completed);

/** Space between the cards; part of how far a dragged card has to travel. */
const GAP = 14;

type Props = {
  date: string;
  /** Told when an exercise drag starts and ends, so the screen can hold its scrolling still. */
  onDragChange?: (dragging: boolean) => void;
  /** The page's scroll view, scrolled while a dragged card is held near its top or bottom. */
  edgeScroll?: EdgeScroll;
};

export function WorkoutView({ date, onDragChange, edgeScroll }: Props) {
  const db = useDb();
  const t = useTheme();
  const router = useRouter();
  const raised = useRaised();
  const { data, reload } = useLoad(() => loadDay(db, date), [db, date]);
  // Workout mode logs sets on its own screen; pick them up on the way back. Not on the first
  // focus: useLoad is already loading, and two loads at once would both create the day.
  const focusedBefore = useRef(false);
  useFocusEffect(useCallback(() => {
    if (focusedBefore.current) reload();
    focusedBefore.current = true;
  }, [reload]));
  const [picking, setPicking] = useState(false);
  /** A lift picked to add, waiting on what equipment it's done with. */
  const [choosing, setChoosing] = useState<Exercise | null>(null);
  const [swapping, setSwapping] = useState(false);
  /** The exercise whose fields are being changed for this day. */
  const [changing, setChanging] = useState<WorkoutExercise | null>(null);
  /** A lift with no equipment recorded, being asked what it's done with. */
  const [askingEquipment, setAskingEquipment] = useState<WorkoutExercise | null>(null);
  /** Lifts already asked on logging a set, so a put-off question isn't asked again. */
  const askedEquipment = useRef(new Set<number>());
  const [removal, setRemoval] = useState<{ title: string; message: string; remove: () => Promise<void> } | null>(null);
  /** A new order shown straight away, while it is saved. */
  const [pendingOrder, setPendingOrder] = useState<number[] | null>(null);
  const [drag, setDrag] = useState<{ from: number; over: number; height: number } | null>(null);
  const dragRef = useRef(drag);
  const [dragY] = useState(() => new Animated.Value(0));
  /** How far the finger itself has moved; the page scrolling under it adds to that. */
  const fingerDy = useRef(0);
  const cardHeights = useRef(new Map<number, number>());

  const act = useCallback(async (fn: () => Promise<unknown>) => { await fn(); await reload(); }, [reload]);

  if (!data) return null;
  const { workout, units, last } = data;
  const shown = shownExercises(workout);
  const exercises = pendingOrder
    ? [...shown].sort((a, b) => pendingOrder.indexOf(a.id) - pendingOrder.indexOf(b.id))
    : shown;

  const reorder = async (from: number, to: number) => {
    const ids = exercises.map((e) => e.id);
    const next = moveItem(ids, from, to);
    if (next.every((id, i) => id === ids[i])) return;
    setPendingOrder(next);
    try {
      await act(() => reorderWorkoutExercises(db, workout.id, next));
    } finally {
      setPendingOrder(null);
    }
  };
  const setDragState = (next: typeof drag) => {
    dragRef.current = next;
    setDrag(next);
    onDragChange?.(next !== null);
  };
  const heights = () => exercises.map((e) => cardHeights.current.get(e.id));
  /** The card's distance from its slot: the finger's, plus however far the page has scrolled. */
  const dragDistance = () => fingerDy.current + (edgeScroll?.scrolled() ?? 0);
  const followDrag = () => {
    const cur = dragRef.current;
    if (!cur) return;
    const dy = dragDistance();
    dragY.setValue(dy);
    const over = dropIndexByHeights(cur.from, dy, heights(), GAP);
    if (over !== cur.over) setDragState({ ...cur, over });
  };
  const startDrag = (from: number) => {
    fingerDy.current = 0;
    dragY.setValue(0);
    setDragState({ from, over: from, height: cardHeights.current.get(exercises[from].id) ?? 0 });
    edgeScroll?.begin(followDrag);
  };
  const moveDrag = (dy: number, absoluteY: number) => {
    fingerDy.current = dy;
    edgeScroll?.move(absoluteY);
    followDrag();
  };
  const cancelDrag = () => {
    edgeScroll?.end();
    dragY.setValue(0);
    setDragState(null);
  };
  const endDrag = (dy: number) => {
    const cur = dragRef.current;
    if (!cur) return;
    fingerDy.current = dy;
    const to = dropIndexByHeights(cur.from, dragDistance(), heights(), GAP);
    cancelDrag();
    reorder(cur.from, to);
  };
  /** Cards between the dragged one and its drop slot slide out of its way. */
  const cardShift = (idx: number) => {
    if (!drag || idx === drag.from) return 0;
    const pitch = drag.height + GAP;
    if (drag.from < drag.over && idx > drag.from && idx <= drag.over) return -pitch;
    if (drag.from > drag.over && idx < drag.from && idx >= drag.over) return pitch;
    return 0;
  };

  const addEx = async (e: Exercise, equipment?: EquipmentId | null) => {
    setPicking(false);
    setChoosing(null);
    await act(() => addExerciseToWorkout(db, workout.id, e.id, defaultTargets(e), equipment));
  };
  /** A lift with equipment to pick asks for it first. */
  const pickEx = (e: Exercise) => {
    if (!e.equipmentChoices.length) return addEx(e);
    setPicking(false);
    setChoosing(e);
  };

  const progress = { done: exercises.filter(isFinished).length, total: exercises.length };
  const allSets = exercises.flatMap((e) => e.sets);
  const canReorder = exercises.length > 1;
  const canStart = !workout.isRest && allSets.some((x) => !x.completed);
  /** Where workout mode would pick up: the first set not done. */
  const nextSetId = workout.isRest ? null : allSets.find((x) => !x.completed)?.id ?? null;

  const confirmRemoveExercise = (ex: WorkoutExercise) => {
    const remove = () => removeExerciseFromWorkout(db, ex.id);
    const message = ex.categoryKind === 'strength' ? "Its logged sets will be deleted. This can't be undone." : "What you logged will be deleted. This can't be undone.";
    if (ex.hasLoggedSets) setRemoval({ title: `Remove ${ex.exerciseName}?`, message, remove });
    else act(remove);
  };

  return (
    <View style={{ gap: GAP }}>
      <DayHero
        date={date}
        isRest={workout.isRest}
        done={progress.done}
        total={progress.total}
        setsDone={allSets.filter((x) => x.completed).length}
        setsTotal={allSets.length}
        restMessage={exercises.length ? 'Marked as a rest day. Logged sets stay in your history.' : 'Rest and recover. 😴'}
        start={canStart ? {
          label: allSets.some((x) => x.isLogged) ? 'Resume workout' : 'Start workout',
          onPress: () => router.push({ pathname: '/workout/[date]', params: { date } }),
        } : undefined}
      />
      <View style={[styles.restRow, { backgroundColor: t.card, borderColor: t.border }]}>
        <Icon name={sym('moon.zzz.fill', 'bedtime')} size={16} color={workout.isRest ? t.rest : t.muted} fallback="☾" />
        <Text style={{ color: t.text, fontWeight: '700', flex: 1 }}>Rest day</Text>
        <Toggle label="Rest day" value={workout.isRest} onChange={(v) => act(() => setRestDay(db, date, v))} />
      </View>
      {/* Logged sets stay on the day they were done, so only a day with nothing logged can move. */}
      {!workout.exercises.some((e) => e.hasLoggedSets) && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Swap day"
          accessibilityHint="Trades this day's workout with another day's, without changing your plan"
          onPress={() => setSwapping(true)}
          style={({ pressed }) => [styles.restRow, { backgroundColor: t.card, borderColor: t.border, opacity: pressed ? 0.6 : 1 }]}
        >
          <Icon name={sym('arrow.left.arrow.right', 'swap_horiz')} size={16} color={t.muted} fallback="⇄" />
          <Text style={{ color: t.text, fontWeight: '700', flex: 1 }}>Swap with another day</Text>
          <Text style={{ color: t.muted, fontSize: 18 }}>›</Text>
        </Pressable>
      )}
      {(!workout.isRest || exercises.length > 0) && (
        <>
          {exercises.map((ex, idx) => {
            const exDone = ex.sets.filter((x) => x.completed).length;
            const finished = isFinished(ex);
            const isStrength = ex.categoryKind === 'strength';
            return (
              <Animated.View
                key={ex.id}
                testID={`exercise-${ex.exerciseName}`}
                onLayout={(e) => cardHeights.current.set(ex.id, e.nativeEvent.layout.height)}
                style={[
                  styles.exCard,
                  { backgroundColor: t.card, borderColor: finished ? tint(t.success, 0.5) : t.border },
                  raised,
                  drag?.from === idx
                    ? [styles.dragging, { transform: [{ translateY: dragY }] }]
                    : { transform: [{ translateY: cardShift(idx) }] },
                ]}
              >
                <View style={styles.exHead}>
                  {/* Away from remove. It reaches into the card's padding, so the picture only moves over a little. */}
                  {canReorder && (
                    <View style={styles.handle}>
                      <DragHandle
                        label={`Reorder ${ex.exerciseName}`}
                        testID={`drag-${ex.exerciseName}`}
                        onStart={() => startDrag(idx)}
                        onMove={moveDrag}
                        onEnd={endDrag}
                        onCancel={cancelDrag}
                        onMoveUp={() => reorder(idx, idx - 1)}
                        onMoveDown={() => reorder(idx, idx + 1)}
                      />
                    </View>
                  )}
                  <View style={[styles.figure, { backgroundColor: tint(t.primary, 0.1) }]}>
                    {ex.isCustom ? (
                      <Text style={[styles.initial, { color: t.primary }]}>{ex.exerciseName.trim().charAt(0).toUpperCase()}</Text>
                    ) : (
                      <ExerciseMotionFor name={ex.exerciseName} isCustom={ex.isCustom} size={44} />
                    )}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.exName, { color: t.text }]}>{ex.exerciseName}</Text>
                    <Text style={{ color: t.muted, fontSize: 13 }}>
                      {[ex.categoryName, ex.subcategory, ex.equipment && EQUIPMENT[ex.equipment].label, ...formatTargets(ex, units)].filter(Boolean).join(' · ')}
                    </Text>
                    {needsEquipment(ex) && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Pick the equipment for ${ex.exerciseName}`}
                        onPress={() => setAskingEquipment(ex)}
                        hitSlop={6}
                        style={({ pressed }) => [styles.pickEquipment, { backgroundColor: tint(t.primary, 0.12), opacity: pressed ? 0.6 : 1 }]}
                      >
                        <Text style={{ color: t.primary, fontSize: 12, fontWeight: '700' }}>Which equipment?</Text>
                      </Pressable>
                    )}
                  </View>
                  {isStrength && (
                    <View style={[styles.count, { backgroundColor: tint(finished ? t.success : t.primary, 0.14) }]}>
                      <Text style={[styles.countText, { color: finished ? t.success : t.primary }]}>{exDone}/{ex.sets.length}</Text>
                    </View>
                  )}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Change what ${ex.exerciseName} records`}
                    onPress={() => setChanging(ex)}
                    hitSlop={8}
                    style={({ pressed }) => [styles.trash, { opacity: pressed ? 0.5 : 1 }]}
                  >
                    <Icon name={sym('slider.horizontal.3', 'tune')} size={16} color={t.muted} fallback="⋯" />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${ex.exerciseName}`}
                    onPress={() => confirmRemoveExercise(ex)}
                    hitSlop={8}
                    style={({ pressed }) => [styles.trash, { opacity: pressed ? 0.5 : 1 }]}
                  >
                    <Icon name={sym('trash', 'delete')} size={16} color={t.muted} fallback="✕" />
                  </Pressable>
                </View>
                {last[ex.id] && (
                  <View style={[styles.last, { backgroundColor: t.surface }]}>
                    <Icon name={sym('clock.arrow.circlepath', 'history')} size={12} color={t.muted} fallback="↺" />
                    <Text style={{ color: t.muted, fontSize: 12, flexShrink: 1 }}>
                      {`Last (${last[ex.id]!.date}): ${formatSets(last[ex.id]!.sets, ex.fields, units)}`}
                    </Text>
                  </View>
                )}
                {isStrength && ex.sets.length > 0 && <SetHeader fields={ex.fields} />}
                {ex.sets.map((x) => (
                  <SetRow
                    key={x.id}
                    kind={ex.categoryKind}
                    fields={ex.fields}
                    set={x}
                    isNext={x.id === nextSetId}
                    targetDurationMin={ex.targetDurationMin}
                    unit={units.weight}
                    distanceUnit={units.distance}
                    onChange={async (patch: SetPatch) => {
                      await act(() => updateSet(db, x.id, patch));
                      // Logging a lift with no equipment recorded asks what it's done with, once.
                      if (needsEquipment(ex) && !askedEquipment.current.has(ex.id)) {
                        askedEquipment.current.add(ex.id);
                        setAskingEquipment(ex);
                      }
                    }}
                    exerciseName={ex.exerciseName}
                    // A cardio, yoga or mobility entry goes with its exercise; only extras from before can go alone.
                    onRemove={!isStrength && x.setNumber === 1 ? undefined : () => {
                      const remove = () => removeSet(db, x.id);
                      if (x.isLogged) setRemoval({ title: isStrength ? `Remove set ${x.setNumber}?` : `Remove ${ex.exerciseName} ${x.setNumber}?`, message: `This deletes what you logged for ${ex.exerciseName}. This can't be undone.`, remove });
                      else act(remove);
                    }}
                  />
                ))}
                {isStrength && (
                  <AddButton quiet title="Add set" label={`Add set to ${ex.exerciseName}`} onPress={() => act(() => addSet(db, ex.id))} />
                )}
              </Animated.View>
            );
          })}
          {!workout.isRest && <AddButton title="Add exercise" onPress={() => setPicking(true)} />}
          <View style={[styles.notesCard, { backgroundColor: t.card, borderColor: t.border }, raised]}>
            <View style={styles.notesHead}>
              <Icon name={sym('square.and.pencil', 'edit_note')} size={14} color={t.muted} fallback="✎" />
              <Text style={[styles.notesTitle, { color: t.muted }]}>Notes</Text>
            </View>
            <TextInput
              accessibilityLabel="Workout notes"
              defaultValue={workout.notes ?? ''}
              placeholder="How did it feel?"
              placeholderTextColor={t.muted}
              multiline
              onEndEditing={(e) => act(() => setWorkoutNotes(db, date, e.nativeEvent.text))}
              style={[styles.notes, { color: t.text }]}
            />
          </View>
        </>
      )}
      {swapping && <SwapDaySheet date={date} onClose={() => setSwapping(false)} onSwapped={() => { setSwapping(false); reload(); }} />}
      {askingEquipment && <AskEquipment exercise={askingEquipment} onDone={() => { setAskingEquipment(null); reload(); }} />}
      {changing && <ChangeRecords exercise={changing} onDone={() => { setChanging(null); reload(); }} />}
      <ExercisePicker visible={picking} onClose={() => setPicking(false)} onPick={pickEx} onEdited={reload} onRemoved={reload} />
      {choosing && (
        <EquipmentSheet
          exerciseName={choosing.name}
          choices={choosing.equipmentChoices}
          initial={choosing.equipment}
          confirmA11yLabel={`Add ${choosing.name} to the workout`}
          onConfirm={(equipment) => addEx(choosing, equipment)}
          onClose={() => setChoosing(null)}
        />
      )}
      {removal && (
        <ConfirmDialog
          title={removal.title}
          message={removal.message}
          confirmLabel="Remove"
          onCancel={() => setRemoval(null)}
          onConfirm={() => {
            setRemoval(null);
            act(removal.remove);
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  restRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth },
  exCard: { borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, padding: 14, gap: 8 },
  exHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingBottom: 4 },
  // The handle keeps a 48pt grab area but tucks into the card's padding and the gap before the
  // picture, so it takes about 30pt of the row and its icon sits just clear of the picture.
  handle: { marginVertical: -8, marginLeft: -12, marginRight: -16 },
  dragging: { zIndex: 10, elevation: 8, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
  figure: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  initial: { fontSize: 22, fontWeight: '800' },
  exName: { fontSize: 18, fontWeight: '900', letterSpacing: -0.3 },
  count: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  countText: { fontSize: 13, fontWeight: '900', fontVariant: ['tabular-nums'] },
  trash: { padding: 4 },
  pickEquipment: { alignSelf: 'flex-start', marginTop: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  last: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  notesCard: { borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, padding: 14, gap: 6 },
  notesHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  notesTitle: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  notes: { minHeight: 48, fontSize: 15, textAlignVertical: 'top', padding: 0 },
});
