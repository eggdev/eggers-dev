import { Share } from 'react-native';

/** Opens the share sheet of the phone with the text. */
export async function shareText(message: string): Promise<void> {
  await Share.share({ message });
}
