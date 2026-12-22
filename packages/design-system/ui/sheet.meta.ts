import type { ComponentMeta } from '@repo/design-system/ui/component-meta';

export const sheetMeta = {
  component: 'sheet',
  whenNotToUse: [],
  aliases: ['side panel', 'drawer', 'slide-over'],
  example:
    "sheet(h, { key: 'filters', container: 'parent', dismissible: false, view: (d) => h.div.children(d.trigger().children('Open in pane'), d.content({ side: 'right', size: 'sm' })?.children(sheetHeader(h).children(d.title().children('Filters')), sheetFooter(h).children(d.close().children('Apply filters')))) })",
  platformIdioms: {
    intent: 'Inspect or edit one record while keeping the underlying list mounted and intact.',
    web: 'Persistent side pane beside the collection with Escape and Close button dismissal.',
    native: 'Form sheet with native detents, scroll-first drag dismissal, and velocity handoff.',
    diverges: true,
  },
} satisfies ComponentMeta;
