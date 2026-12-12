import { requireOptionalNativeModule } from 'expo';
import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';

const NAME = 'rest-activity-icon.png';
let copied: Promise<string | null> | null = null;

/**
 * A file URL of the app icon that the rest Live Activity can show, or null where it can't
 * (Expo Go, or the copy failed). A Live Activity only reads images in the app group's shared
 * folder, so the icon is copied there once per launch.
 */
export function appIconForWidgets(): Promise<string | null> {
  copied ??= (async () => {
    // Read off the native module directly: importing expo-widgets throws where it's missing.
    const folder = requireOptionalNativeModule<{ widgetsDirectory?: string | null }>('ExpoWidgets')?.widgetsDirectory;
    if (!folder) return null;
    const [asset] = await Asset.loadAsync(require('../../assets/images/rest-activity-icon.png'));
    if (!asset.localUri) return null;
    const target = new File(folder, NAME);
    await new File(asset.localUri).copy(target, { overwrite: true });
    return target.uri;
  })().catch(() => null);
  return copied;
}
