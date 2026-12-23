import * as stylex from '@stylexjs/stylex';

export const fieldWeb = stylex.create({
  /** Keep digits the same width so the count does not jitter. */
  count: { fontVariantNumeric: 'tabular-nums' },
  help: {
    minWidth: { '@media (pointer: coarse)': 'var(--spacing-control)' },
    minHeight: { '@media (pointer: coarse)': 'var(--spacing-control)' },
  },
});
