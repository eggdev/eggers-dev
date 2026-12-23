import type { SurfacePartOptions } from '@repo/design-system/ui/options';

/** A length in spacing steps of 4 points (`9` is 36), or a share of the container (`'50%'`). */
export type SkeletonLength = number | `${number}%`;

/**
 * Set the height to match the line or control that will replace the skeleton.
 * The width fills the container by default.
 */
export type SkeletonOptions = SurfacePartOptions & {
  readonly height: SkeletonLength;
  readonly width?: SkeletonLength | undefined;
  /** A circle, for an avatar. Give it the same height and width. */
  readonly round?: boolean | undefined;
};

/** A length as CSS: spacing steps become a multiple of `--spacing`. */
export const skeletonLength = (length: SkeletonLength) =>
  typeof length === 'number' ? `calc(var(--spacing) * ${length})` : length;
