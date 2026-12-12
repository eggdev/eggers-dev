/**
 * The icon on a device draws nothing for now. The native tab bar of the
 * studio shell uses the icons of the system, and the project has no native
 * SVG renderer. Each icon sits beside a text label, so no meaning is lost.
 * The web file holds the drawings.
 */

export type IconName =
  | 'home'
  | 'jobs'
  | 'companies'
  | 'bank'
  | 'profile'
  | 'arrow-up'
  | 'arrow-up-right'
  | 'chevron-left'
  | 'chevron-right'
  | 'chevron-down'
  | 'arrow-down'
  | 'arrow-up-down'
  | 'plus'
  | 'lock'
  | 'copy'
  | 'check'
  | 'search'
  | 'trash'
  | 'x'
  | 'resume';

export function Icon(_props: {
  readonly name: IconName;
  readonly size?: 16 | 20;
  readonly className?: string;
}) {
  return null;
}
