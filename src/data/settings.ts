import type { Db } from '@/db/types';

export type WeightUnit = 'lb' | 'kg';
export const WEIGHT_UNITS: readonly WeightUnit[] = ['lb', 'kg'];

export type DistanceUnit = 'mi' | 'km';
export const DISTANCE_UNITS: readonly DistanceUnit[] = ['mi', 'km'];

export type Units = { weight: WeightUnit; distance: DistanceUnit };

async function readSetting(db: Db, key: string): Promise<string | undefined> {
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
  return row?.value;
}

async function writeSetting(db: Db, key: string, value: string): Promise<void> {
  await db.runAsync(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [key, value],
  );
}

export async function getWeightUnit(db: Db): Promise<WeightUnit> {
  const value = await readSetting(db, 'weight_unit');
  return WEIGHT_UNITS.find((u) => u === value) ?? 'lb';
}

/** Weights are always stored in pounds; this only changes how they are shown and entered. */
export async function setWeightUnit(db: Db, unit: WeightUnit): Promise<void> {
  if (!WEIGHT_UNITS.includes(unit)) throw new Error(`Unsupported weight unit: ${unit}`);
  await writeSetting(db, 'weight_unit', unit);
}

export async function getDistanceUnit(db: Db): Promise<DistanceUnit> {
  const value = await readSetting(db, 'distance_unit');
  return DISTANCE_UNITS.find((u) => u === value) ?? 'mi';
}

/** Distances are always stored in miles; this only changes how they are shown and entered. */
export async function setDistanceUnit(db: Db, unit: DistanceUnit): Promise<void> {
  if (!DISTANCE_UNITS.includes(unit)) throw new Error(`Unsupported distance unit: ${unit}`);
  await writeSetting(db, 'distance_unit', unit);
}

export async function getUnits(db: Db): Promise<Units> {
  return { weight: await getWeightUnit(db), distance: await getDistanceUnit(db) };
}

/** Seconds of rest workout mode counts down after a set; 0 turns the timer off. */
export const REST_OPTIONS = [0, 60, 90, 120, 180] as const;
const DEFAULT_REST = 90;

export async function getRestSeconds(db: Db): Promise<number> {
  const value = Number(await readSetting(db, 'rest_seconds'));
  return (REST_OPTIONS as readonly number[]).includes(value) ? value : DEFAULT_REST;
}

export async function setRestSeconds(db: Db, seconds: number): Promise<void> {
  if (!(REST_OPTIONS as readonly number[]).includes(seconds)) throw new Error(`Unsupported rest: ${seconds}`);
  await writeSetting(db, 'rest_seconds', String(seconds));
}

/**
 * Whether a rest also alerts outside the app: a notification when it ends and, on iOS, a
 * countdown on the Lock Screen. On unless turned off.
 */
export async function getRestAlerts(db: Db): Promise<boolean> {
  return (await readSetting(db, 'rest_alerts')) !== 'off';
}

export async function setRestAlerts(db: Db, on: boolean): Promise<void> {
  await writeSetting(db, 'rest_alerts', on ? 'on' : 'off');
}

/** How far back the Stats charts look. The lifetime totals ignore it. */
export const STATS_RANGES = ['1m', '3m', '6m', '1y', 'all'] as const;
export type StatsRange = (typeof STATS_RANGES)[number];

export async function getStatsRange(db: Db): Promise<StatsRange> {
  const value = await readSetting(db, 'stats_range');
  return STATS_RANGES.find((r) => r === value) ?? '3m';
}

export async function setStatsRange(db: Db, range: StatsRange): Promise<void> {
  if (!STATS_RANGES.includes(range)) throw new Error(`Unsupported stats range: ${range}`);
  await writeSetting(db, 'stats_range', range);
}

/** Color themes, in the order the picker shows them. Cobalt is the app's original palette. */
export const THEME_IDS = ['cobalt', 'volt', 'ember', 'midnight', 'mono', 'tide', 'trophy', 'sakura', 'trail'] as const;
export type ThemeId = (typeof THEME_IDS)[number];

/** Whether the app follows the system light/dark setting or forces one. */
export const APPEARANCES = ['system', 'light', 'dark'] as const;
export type Appearance = (typeof APPEARANCES)[number];

export type ThemeSettings = { themeId: ThemeId; appearance: Appearance };

export async function getThemeId(db: Db): Promise<ThemeId> {
  const value = await readSetting(db, 'theme');
  return THEME_IDS.find((id) => id === value) ?? 'cobalt';
}

export async function setThemeId(db: Db, id: ThemeId): Promise<void> {
  if (!THEME_IDS.includes(id)) throw new Error(`Unsupported theme: ${id}`);
  await writeSetting(db, 'theme', id);
}

export async function getAppearance(db: Db): Promise<Appearance> {
  const value = await readSetting(db, 'appearance');
  return APPEARANCES.find((a) => a === value) ?? 'system';
}

export async function setAppearance(db: Db, appearance: Appearance): Promise<void> {
  if (!APPEARANCES.includes(appearance)) throw new Error(`Unsupported appearance: ${appearance}`);
  await writeSetting(db, 'appearance', appearance);
}

export async function getThemeSettings(db: Db): Promise<ThemeSettings> {
  return { themeId: await getThemeId(db), appearance: await getAppearance(db) };
}

/** True once the user has accepted the disclaimer at version `current` or later. */
export async function hasAcceptedDisclaimer(db: Db, current: number): Promise<boolean> {
  const accepted = Number(await readSetting(db, 'disclaimer_version'));
  return Number.isInteger(accepted) && accepted >= current;
}

export async function acceptDisclaimer(db: Db, version: number): Promise<void> {
  if (!Number.isInteger(version) || version < 1) throw new Error(`Unsupported disclaimer version: ${version}`);
  await writeSetting(db, 'disclaimer_version', String(version));
}
