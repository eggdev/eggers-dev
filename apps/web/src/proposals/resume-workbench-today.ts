import { button } from '@repo/design-system/ui/web/button';
import { field } from '@repo/design-system/ui/web/field';
import { switchControl } from '@repo/design-system/ui/web/switch';
import { textarea } from '@repo/design-system/ui/web/textarea';
import * as Typography from '@repo/design-system/ui/web/typography';
import * as Resume from '@repo/jobs/contract/resume';
import * as ResumeRoles from '@repo/jobs/contract/resume-roles';
import type { Html } from 'effect/ui/html';

import * as Data from '@/src/proposals/resume-workbench-data';

const downloadLabels = [
  'Download text',
  'Download PDF',
  'Download DOCX',
  'Download Markdown',
  'Copy text',
] as const;

function todayBulletField<Msg>(h: Html.H<Msg>, id: string, labelText: string, body: string) {
  return h.div
    .key(id)
    .attr('role', 'listitem')
    .class('grid justify-items-start gap-2')
    .children(
      h.div.class('w-full').children(
        field(h, {
          label: labelText,
          htmlFor: id,
          children: textarea(h)
            .attrs({ id, rows: '3', maxlength: String(Resume.resumeLimits.line) })
            .value(body),
        }),
      ),
      button(h, {
        variant: 'ghost',
        size: 'sm',
        label: 'Facts behind this line',
      }).attr('aria-expanded', 'false'),
    );
}

/**
 * Mirrors `orderExperienceRoles` in `packages/jobs/contract/resume-document.ts:127`:
 * orders roles by `endKey` (`'9999-99'` when active) descending first, placing an
 * overlapping `concurrent` venture after a same-end `primary` anchor, then `startKey`
 * descending — distinct from A/B/C's explicit priority-picker ordering.
 */
function productionOrderRolesToday(
  roles: ReadonlyArray<Data.SampleRole>,
): ReadonlyArray<Data.SampleRole> {
  const keys = roles.map((role) => {
    const ownEnd = role.active ? '9999-99' : role.endKey;
    if (role.priority !== 'concurrent') {
      return { role, end: ownEnd, rank: 0 };
    }
    let anchor = '';
    for (const other of roles) {
      const otherEnd = other.active ? '9999-99' : other.endKey;
      const anchorsConcurrent =
        other.priority === 'primary' || (other.active && other.priority !== 'concurrent');
      const overlaps = ownEnd >= other.startKey && otherEnd >= role.startKey;
      if (other.id !== role.id && anchorsConcurrent && overlaps && otherEnd > anchor) {
        anchor = otherEnd;
      }
    }
    return anchor === ownEnd ? { role, end: anchor, rank: 1 } : { role, end: ownEnd, rank: 0 };
  });
  return keys
    .toSorted(
      (a, b) =>
        b.end.localeCompare(a.end) ||
        a.rank - b.rank ||
        b.role.startKey.localeCompare(a.role.startKey) ||
        a.role.id.localeCompare(b.role.id),
    )
    .map(({ role }) => role);
}

/**
 * Unmodified structural reproduction of today's `/studio/profile/resume` screen
 * (`features/studio/web/resume-workbench.ts`): `Write resume again` owns the
 * primary CTA, `"Published on your public page"` sits in the status block,
 * roles follow `packages/jobs/contract/resume-document.ts`'s end-date sort with
 * no priority or bank-bullet controls on the screen, every line sits in an
 * always-open CARL-labeled 3-row textarea, and `Save version` sits below the 5
 * ghost download/copy buttons.
 */
export function renderTodayBaseline<Msg>(h: Html.H<Msg>, frameKey: string) {
  const orderedToday = productionOrderRolesToday(Data.initialRoles);
  let lineCounter = 1;

  return h.div
    .key(frameKey)
    .class('grid content-start gap-4 p-4')
    .children(
      // Production chrome: `Workspace.collection` in
      // features/studio/web/general-resume.ts puts the Profile back link and
      // the `General resume` h1 above the workbench. Today mirrors that header
      // so the first-viewport comparison uses equivalent scope.
      h.header
        .class('workspace-header')
        .children(
          h.a
            .attr('href', '/studio/profile')
            .class('text-label text-fg-muted underline underline-offset-4')
            .children('Profile'),
          Typography.h1(h).children('General resume'),
        ),
      h.div
        .class('flex flex-col gap-2')
        .children(
          h.div
            .class('flex flex-wrap items-center gap-3')
            .children(
              button(h, { variant: 'primary', size: 'sm', label: 'Write resume again' }),
              h.a
                .attrs({ href: '/resume.pdf', target: '_blank', rel: 'noopener' })
                .class('text-label underline underline-offset-4')
                .children('Open public PDF'),
            ),
          h.div
            .attrs({ role: 'status', 'aria-live': 'polite' })
            .class('flex min-h-12 flex-col gap-1')
            .children(Typography.muted(h).children('Published on your public page')),
        ),
      h.div.class('grid gap-5').children(
        switchControl(h, {
          key: `${frameKey}-slop`,
          label: 'Slop Sans',
          checked: false,
        }),
        h.div
          .class('grid gap-1')
          .children(
            h.div.class('font-semibold').children(Data.sampleHeader.name),
            h.div
              .class('flex flex-wrap gap-x-3 gap-y-1 text-caption text-fg-muted')
              .children(
                ...Data.sampleHeader.contact.map((item, idx) =>
                  h.span.key(`${frameKey}-c-${idx}`).children(item),
                ),
              ),
          ),
        h.section.class('grid gap-2').children(
          Typography.h3(h).children('Summary'),
          h.div
            .attrs({ role: 'list', 'aria-label': 'Lines of the summary' })
            .class('grid gap-4')
            .children(
              todayBulletField(h, `${frameKey}-sum`, 'Summary 1', Data.sampleHeader.summary),
            ),
        ),
        h.section.class('grid gap-3').children(
          Typography.h3(h).children('Experience'),
          ...orderedToday.map((role) =>
            h.section
              .key(`${frameKey}-${role.id}`)
              .class('grid gap-2')
              .children(
                Typography.h4(h).children(role.title),
                Typography.muted(h).children(
                  ResumeRoles.roleDetail({
                    id: role.id,
                    title: role.title,
                    employer: role.employer,
                    start: role.startKey,
                    end: role.active ? '' : role.endKey,
                    private: false,
                    createdAt: '',
                    updatedAt: '',
                  }),
                ),
                h.div
                  .attrs({ role: 'list', 'aria-label': `Lines of ${role.title}` })
                  .class('grid gap-4')
                  .children(
                    ...role.bullets.map((bullet) => {
                      lineCounter += 1;
                      const kind = bullet.legacyLabel.split(' ')[0] ?? 'Result';
                      return todayBulletField(
                        h,
                        `${frameKey}-${bullet.id}`,
                        `${kind} ${lineCounter}`,
                        bullet.text,
                      );
                    }),
                  ),
              ),
          ),
        ),
        h.div.class('grid justify-items-start gap-2').children(
          h.div.class('flex flex-wrap gap-2').children(
            ...downloadLabels.map((lbl) =>
              button(h, {
                variant: 'ghost',
                size: 'sm',
                label: lbl,
              }).key(`${frameKey}-${lbl}`),
            ),
          ),
          button(h, {
            variant: 'ghost',
            size: 'sm',
            label: 'Save version',
          }),
        ),
      ),
    );
}
