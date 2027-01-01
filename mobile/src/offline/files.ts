import * as Documents from 'expo-document-picker';
import * as Files from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { runWithExternalIntent } from '../components/system/externalIntent';
import { asDesktopPaper, MAX_FILE_BYTES, PaperDraft, readDesktopPaper } from './draft';

export async function chooseDesktopDraft(id: string) {
  const pick = await runWithExternalIntent(() =>
    Documents.getDocumentAsync({ type: 'application/json', copyToCacheDirectory: true })
  );
  if (pick.canceled || !pick.assets[0]) return null;
  const asset = pick.assets[0];
  try {
    if (!/\.json$/i.test(asset.name)) throw new Error('Choose a desktop exam JSON file.');
    const info = Platform.OS !== 'web' ? await Files.getInfoAsync(asset.uri) : undefined;
    const bytes = info?.exists ? info.size : asset.size;
    if (!bytes || bytes > MAX_FILE_BYTES) throw new Error('Choose a non-empty JSON file under 200 KB.');
    const contents = Platform.OS === 'web' ? await asset.file?.text() : await Files.readAsStringAsync(asset.uri);
    if (!contents) throw new Error('Could not read the selected file.');
    return readDesktopPaper(contents, id);
  } finally {
    // Only remove the temporary copy made by Expo in our app cache.
    if (Platform.OS !== 'web' && Files.cacheDirectory && asset.uri.startsWith(Files.cacheDirectory + 'DocumentPicker/')) {
      await Files.deleteAsync(asset.uri, { idempotent: true }).catch(() => {});
    }
  }
}

export async function shareDesktopDraft(paper: PaperDraft) {
  const contents = JSON.stringify(asDesktopPaper(paper));
  const name = 'CogniTara-paper-' + Date.now() + '.json';
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  if (!Files.cacheDirectory || !await Sharing.isAvailableAsync()) throw new Error('Sharing is not available on this device.');
  const path = Files.cacheDirectory + name;
  try {
    await Files.writeAsStringAsync(path, contents);
    await runWithExternalIntent(() =>
      Sharing.shareAsync(path, { mimeType: 'application/json', UTI: 'public.json', dialogTitle: 'Share exam and answer key' })
    );
  } finally {
    await Files.deleteAsync(path, { idempotent: true }).catch(() => {});
  }
}
