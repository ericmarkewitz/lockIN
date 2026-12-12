# lockIN

A mobile app for planning and tracking workouts, built with Expo (SDK 58) and React Native. Data lives in a local SQLite database on the device.

## Features

- **Weekly plan setup.** On first launch, choose which days you train, which are rest days, and the exercises (with sets/reps, or minutes/distance) for each day. Edit it any time from the **Plan** button.
- **Calendar.** Day, Week (default) and Month views. The month view shows which days are planned, done, in progress, missed or rest.
- **Workout logging.** Open a day to see the full plan or focus on one lift at a time. Record weight and reps per set (or duration and distance for cardio), tick sets off, add or remove sets and exercises, and keep notes. The previous result for each exercise is shown as a hint.
- **Exercise categories.** Lifts, Cardio (running, biking, hiking, skiing, ...), Yoga and Mobility are built in. You can add your own exercises to any category.
- **CSV export.** Export all data, the last 30 days, or a custom date range. Choose which fields to include and share the file (e.g. with a trainer) through the system share sheet.

## Getting started

```bash
npm install
npx expo start
```

Requires Node with the built-in `node:sqlite` module (Node 26, matching CI; `node:sqlite` needs 22.13+ at minimum), which the tests use.

## Scripts

| Command | What it does |
| --- | --- |
| `npm test` | Run the Jest test suite |
| `npm run test:watch` | Re-run tests on change |
| `npm run type` | TypeScript check (`tsc --noEmit`) |
| `npx expo lint` | Lint |
| `npm run release:ios` | Build in the cloud and submit to TestFlight (see [Releasing](#releasing-to-testflight-ios)) |
| `npm run release:update` | Publish an over-the-air JS update to TestFlight builds |

CI runs typecheck, lint and tests on every push.

## Releasing to TestFlight (iOS)

Builds run in the cloud on [EAS](https://docs.expo.dev/eas/), so you don't need Xcode. Config lives in `eas.json` and `app.json`.

**First time:** run `npx testflight`, sign in to Expo and Apple, and accept the defaults. EAS creates and stores the signing credentials.

**After that:**

| Change | Command |
| --- | --- |
| Native: packages with native code, `app.json` config, SDK upgrades | `npm run release:ios` (new TestFlight build) |
| JS/TS only | `npm run release:update` (over-the-air update; testers relaunch to get it) |

If you're not sure, use `release:ios`. Bump `version` in `app.json` for a new user-facing version. EAS handles build numbers.

**Testers:** add them in App Store Connect under **TestFlight**. Internal testers (people on your team) can install right away. External testers can join with a public link once the build passes Beta App Review, which usually takes under a day.

## Website (App Store pages)

`docs/` is a static site served by GitHub Pages from `main` (`/docs`). App Store Connect links to two of its pages, so keep them true to the app:

- **`docs/privacy.html`**: update it, and its effective date, whenever the app starts sending or storing data somewhere new: a network request, an SDK (analytics, crash reporting, ads), a permission, sync or accounts. Update the App Store privacy label in App Store Connect to match.
- **`docs/support.html`**: its Disclaimer section repeats `DISCLAIMER` from `src/disclaimer.tsx` word for word. If you change one, change the other. Also fix any answer that stops being true, such as how notifications, Live Activities, export or deleting data work.

## Project layout

```
src/
  app/          Expo Router routes (thin wrappers around screens)
  screens/      Calendar, WorkoutView, PlanEditor, ExportScreen
  components/   SetRow, ExercisePicker, shared UI
  data/         Repositories: exercises, plan, workouts, export, csv
  db/           Db interface, migrations, DbContext
  lib/          Pure helpers: dates, calendar navigation, number parsing
  hooks/        useLoad
  test/         Test DB helper (node:sqlite) and render helper
```

### How the data works

- The **weekly plan** (`plan_days`, `plan_items`) is a template.
- A **workout** for a specific date is created from the plan the first time that day is opened. After that it is independent, so editing the plan never rewrites logged history. Saving the plan only regenerates future workouts that have nothing logged and haven't been changed by hand.
- Dates are local `YYYY-MM-DD` strings; weekdays use JS numbering (0 = Sunday), and the UI shows weeks starting Monday.
- Schema changes are append-only migrations in `src/db/migrations.ts`, tracked with `PRAGMA user_version`.

## Testing

The project is developed test-first. The data layer runs against a real in-memory SQLite database (`node:sqlite`) behind the same `Db` interface that `expo-sqlite` satisfies, so tests exercise actual SQL without mocks. Screen tests use React Native Testing Library against that same database, mocking only the router, file system and share sheet.
