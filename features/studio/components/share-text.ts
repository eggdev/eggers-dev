/**
 * The share sheet of a phone. The web has none: it copies and prints instead,
 * so the web bundle never loads the share module of React Native, and this
 * twin resolves at once. `share-text.native.ts` opens the sheet on a phone.
 */
export function shareText(_message: string): Promise<void> {
  return Promise.resolve();
}
