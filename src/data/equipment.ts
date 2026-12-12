import type { CategoryKind } from './types';

/**
 * What a lift can be done with. A lift's sets are only compared with sets done with the same
 * equipment (or, for sets logged before equipment was recorded, with none). This list is the
 * order a custom lift offers them in.
 */
export const EQUIPMENT_IDS = [
  'barbell', 'dumbbell', 'smith', 'machine', 'cable', 'kettlebell', 'plate', 'ezBar', 'trapBar', 'band', 'bodyweight',
] as const;
export type EquipmentId = (typeof EQUIPMENT_IDS)[number];

export const EQUIPMENT: Record<EquipmentId, { label: string }> = {
  barbell: { label: 'Barbell' },
  dumbbell: { label: 'Dumbbell' },
  smith: { label: 'Smith machine' },
  machine: { label: 'Machine' },
  cable: { label: 'Cable' },
  kettlebell: { label: 'Kettlebell' },
  plate: { label: 'Plate' },
  ezBar: { label: 'EZ bar' },
  trapBar: { label: 'Trap bar' },
  band: { label: 'Band' },
  bodyweight: { label: 'Bodyweight' },
};

export const isEquipmentId = (s: unknown): s is EquipmentId => (EQUIPMENT_IDS as readonly unknown[]).includes(s);

/** Stored as a comma-separated list, like `fields`. */
export const serializeEquipment = (list: readonly EquipmentId[]) => list.join(',');

/** The parts of an exercise that decide its equipment. `builtin` is the catalog's list (`exercises.builtin_equipment`). */
export type EquipmentSource = { kind: CategoryKind; isCustom: boolean; builtin: string | null };

/**
 * The equipment an exercise can be done with: a built-in lift's catalog list, or all of it for a
 * custom lift. Empty, so nothing to pick, for a lift only done one way and outside lifts.
 */
export function equipmentChoices({ kind, isCustom, builtin }: EquipmentSource): EquipmentId[] {
  if (kind !== 'strength') return [];
  if (isCustom) return [...EQUIPMENT_IDS];
  return (builtin ?? '').split(',').filter(isEquipmentId);
}

/** A stored pick, if the exercise offers it; else null. */
export function offeredEquipment(source: EquipmentSource, stored: string | null | undefined): EquipmentId | null {
  return isEquipmentId(stored) && equipmentChoices(source).includes(stored) ? stored : null;
}

/**
 * The equipment something is done with, from the most specific stored pick to the least (a plan
 * item's, then the exercise's default the user chose), else a built-in's first choice. A custom
 * lift has none until the user picks. A stored pick the exercise doesn't offer is passed over.
 */
export function resolveEquipment(source: EquipmentSource, ...stored: (string | null | undefined)[]): EquipmentId | null {
  for (const s of stored) {
    const offered = offeredEquipment(source, s);
    if (offered) return offered;
  }
  return source.isCustom ? null : equipmentChoices(source)[0] ?? null;
}

/** Throws unless the exercise offers `equipment`. Null (none recorded) is always allowed. */
export function checkEquipment(source: EquipmentSource, equipment: EquipmentId | null): void {
  if (equipment === null) return;
  if (!equipmentChoices(source).includes(equipment)) {
    throw new Error(`${EQUIPMENT[equipment]?.label ?? equipment} isn't an option for this exercise`);
  }
}

/** "Bench Press · Dumbbell"; just the name when no equipment was recorded. */
export const variantName = (name: string, equipment: EquipmentId | null) =>
  equipment ? `${name} · ${EQUIPMENT[equipment].label}` : name;
