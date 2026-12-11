import { Stack } from 'one';

/**
 * The stack of the Profile tab of the studio. It holds the general resume and LinkedIn editors. On a
 * device the native stack draws the header, with the title and the link to
 * the public page. On the web One's stack renders the screen with no header,
 * and the screen draws the panel header.
 */
export default function ProfileStack() {
  return <Stack />;
}
