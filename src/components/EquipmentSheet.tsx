import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { EQUIPMENT, type EquipmentId } from '@/data/equipment';
import { useTheme, type Theme } from '@/theme';
import { Chips } from './MuscleGroupChips';
import { Button } from './ui';

/** What a lift is done with, one at most; tapping the picked one again leaves none. */
export function EquipmentChips({ choices, picked, onChange, t, label = true }: {
  choices: readonly EquipmentId[]; picked: EquipmentId | null; onChange: (e: EquipmentId | null) => void; t: Theme;
  /** Heads the chips with "Equipment"; off where the sheet's title already says it. */
  label?: boolean;
}) {
  const chips = choices.map((e) => ({ value: e, label: EQUIPMENT[e].label, a11y: `Equipment ${EQUIPMENT[e].label}` }));
  return (
    <View style={styles.section}>
      {label && <Text style={[styles.label, { color: t.muted }]}>Equipment</Text>}
      <Chips options={chips} picked={picked ? [picked] : []} onToggle={(e) => onChange(e === picked ? null : (e as EquipmentId))} t={t} />
    </View>
  );
}

/**
 * Asks what a lift is done with, starting on `initial`: when it's added (its default), or when one
 * with none recorded is done (none, so one has to be picked).
 */
export function EquipmentSheet({
  exerciseName, choices, initial, title = 'Equipment', note, confirmLabel = 'Add', confirmA11yLabel, cancelLabel = 'Cancel',
  requirePick = false, onConfirm, onClose,
}: {
  exerciseName: string; choices: readonly EquipmentId[]; initial: EquipmentId | null;
  title?: string;
  /** A line under the choices, e.g. what else saving changes. */
  note?: string;
  confirmLabel?: string;
  /** What the confirm button is announced as, e.g. "Add Squat to the plan". */
  confirmA11yLabel: string;
  cancelLabel?: string;
  /** Keeps the confirm button off until something is picked. */
  requirePick?: boolean;
  onConfirm: (equipment: EquipmentId | null) => void; onClose: () => void;
}) {
  const t = useTheme();
  const [picked, setPicked] = useState(initial);
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable testID="equipment-backdrop" accessible={false} onPress={onClose} style={styles.backdrop} />
        <View style={[styles.sheet, { backgroundColor: t.card }]}>
          <Text accessibilityRole="header" style={[styles.title, { color: t.text }]}>{title}</Text>
          <Text style={{ color: t.muted }}>{exerciseName}</Text>
          <EquipmentChips choices={choices} picked={picked} onChange={setPicked} t={t} label={false} />
          {!!note && <Text style={[styles.note, { color: t.muted }]}>{note}</Text>}
          <View style={styles.actions}>
            <Button title={cancelLabel} variant="secondary" onPress={onClose} style={styles.action} />
            <Button
              title={confirmLabel}
              label={confirmA11yLabel}
              disabled={requirePick && picked === null}
              onPress={() => onConfirm(picked)}
              style={styles.action}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'center', padding: 24 },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: { borderRadius: 16, padding: 20, gap: 8, width: '100%', maxWidth: 420, alignSelf: 'center' },
  title: { fontSize: 17, fontWeight: '700' },
  section: { paddingTop: 10 },
  label: { fontSize: 13, fontWeight: '600' },
  note: { fontSize: 13, paddingTop: 6 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  action: { flex: 1 },
});
