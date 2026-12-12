const mockWidgets = { widgetsDirectory: 'file:///group/ExpoWidgets/' };
let mockWidgetsModule: typeof mockWidgets | null = mockWidgets;
jest.mock('expo', () => ({
  ...jest.requireActual('expo'),
  requireOptionalNativeModule: (name: string) => (name === 'ExpoWidgets' ? mockWidgetsModule : null),
}));

const mockLoadAsync = jest.fn(async (_module: unknown) => [{ localUri: 'file:///cache/rest-activity-icon.png' }]);
jest.mock('expo-asset', () => ({ Asset: { loadAsync: (m: unknown) => mockLoadAsync(m) } }));

const mockCopy = jest.fn(async (_to: { uri: string }, _options?: { overwrite?: boolean }) => {});
jest.mock('expo-file-system', () => ({
  File: class {
    uri: string;
    constructor(...parts: string[]) {
      this.uri = parts.map((p, i) => (i === 0 ? p.replace(/\/$/, '') : p)).join('/');
    }
    copy(to: { uri: string }, options?: { overwrite?: boolean }) { return mockCopy(to, options); }
  },
}));

let appIconForWidgets: () => Promise<string | null>;
beforeEach(() => {
  jest.clearAllMocks();
  mockWidgetsModule = mockWidgets;
  // A fresh module each time: it remembers the copy it made.
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    ({ appIconForWidgets } = require('../appIcon'));
  });
});

describe('appIconForWidgets', () => {
  it('copies the app icon where the Live Activity can read it, once', async () => {
    expect(await appIconForWidgets()).toBe('file:///group/ExpoWidgets/rest-activity-icon.png');
    expect(mockCopy).toHaveBeenCalledWith({ uri: 'file:///group/ExpoWidgets/rest-activity-icon.png' }, { overwrite: true });
    await appIconForWidgets();
    expect(mockCopy).toHaveBeenCalledTimes(1);
  });

  it('has none without the widgets module, as in Expo Go', async () => {
    mockWidgetsModule = null;
    expect(await appIconForWidgets()).toBeNull();
    expect(mockLoadAsync).not.toHaveBeenCalled();
  });

  it('has none when the copy fails, so the activity still shows', async () => {
    mockCopy.mockRejectedValueOnce(new Error('disk full'));
    expect(await appIconForWidgets()).toBeNull();
  });
});
