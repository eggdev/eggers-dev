import { Stack } from 'one';

/**
 * The stack of the Profile tab of the studio shell. A list pushes a detail
 * screen, and the tab keeps it when the owner opens another tab. On the web
 * One's stack renders the top screen with no header, and the screen draws
 * the panel header. On a device the native stack draws the header.
 */
export default function ProfileStack() {
  return <Stack />;
}
