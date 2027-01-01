import { button } from '@repo/design-system/ui/web/button';
import { collapsible } from '@repo/design-system/ui/web/collapsible';
import { icon } from '@repo/design-system/ui/web/icon';
import { text } from '@repo/design-system/ui/web/text';
import * as Typography from '@repo/design-system/ui/web/typography';
import type { View } from 'effect/ui';
import { ChevronDown, ChevronRight, Plus } from 'lucide';

import * as Data from '@/src/proposals/resume-workbench-data';
import * as DirA from '@/src/proposals/resume-workbench-direction-a';
import * as Editors from '@/src/proposals/resume-workbench-editors';
import * as Focus from '@/src/proposals/resume-workbench-focus';
import * as M from '@/src/proposals/resume-workbench-model';
import * as S from '@/src/proposals/resume-workbench-schema';
import * as Shared from '@/src/proposals/resume-workbench-shared';
import { summaryBlock } from '@/src/proposals/resume-workbench-summary-editor';

const { FrameMessage } = S;
type H = S.H;
type Model = S.Model;

export function renderDirectionC(
  h: H,
  frameKey: string,
  model: Model,
  desktop: boolean,
  aiOffline: boolean,
  syncOffline: boolean,
  bannerNode: View.Input<typeof FrameMessage.Type>,
) {
  const roles = M.visibleRolesOf(model);
  const included = roles.filter((r) => r.priority !== 'omit');
  const omitted = roles.filter((r) => r.priority === 'omit');

  return h.div.class(desktop ? 'grid min-w-0 gap-4 p-4' : 'grid min-w-0 gap-3 p-3').children(
    Shared.workbenchTopBar(h, frameKey, model, aiOffline, syncOffline),
    bannerNode,
    h.div
      .attrs({ 'data-primary-content': frameKey })
      .class('grid min-w-0 gap-2')
      .children(
        Typography.h4(h).children('Experience sequence & bullet count'),
        h.div
          .attrs({ role: 'list', 'aria-label': 'Included experience roles' })
          .class('min-w-0 divide-y divide-line rounded-surface border border-line bg-surface')
          .children(
            ...included.map((role, index) => {
              const expanded = model.activeRoleId === role.id;
              return collapsible(h, {
                key: `${frameKey}-c-col-${role.id}`,
                open: expanded,
                onOpenChange: (next) =>
                  FrameMessage.FocusRole({ roleId: next ? role.id : '', fromOutline: true }),
                view: (p) =>
                  p
                    .root(h.div.attr('role', 'listitem'))
                    .class('grid min-w-0')
                    .children(
                      p
                        .trigger()
                        .class(
                          expanded
                            ? 'flex min-h-control w-full items-center justify-between gap-3 bg-press p-3 text-left transition-control duration-(--speed-quick)'
                            : 'flex min-h-control w-full items-center justify-between gap-3 p-3 text-left transition-control duration-(--speed-quick) hover:bg-hover',
                        )
                        .onMount(
                          Focus.focusTargetMount({
                            active:
                              model.focusTarget === `restored-role-${role.id}` ||
                              model.focusTarget === `c-role-${role.id}`,
                            seq: model.focusSeq,
                          }),
                        )
                        .children(
                          h.div
                            .class('grid gap-1')
                            .children(
                              h.div
                                .class('font-medium text-fg tabular-nums')
                                .children(`${index + 1}. ${role.employer}, ${role.title}`),
                              Shared.metaPills(h, `${frameKey}-cm-${role.id}`, [
                                role.dates,
                                Data.priorityBadgeLabel[role.priority],
                                S.pluralCount(role.bullets.length, 'bullet'),
                                S.pluralCount(role.unusedFacts.length, 'unused fact'),
                              ]),
                            ),
                          icon(h, { icon: expanded ? ChevronDown : ChevronRight, size: 16 }),
                        ),
                      p
                        .content()
                        .class('min-w-0 w-full border-t border-line bg-bg p-4')
                        .children(
                          h.div.class('grid min-w-0 max-w-xl gap-3').children(
                            Shared.directPriorityPicker(
                              h,
                              `${frameKey}-c`,
                              role,
                              role.priority,
                              true,
                              false,
                              model,
                              false,
                              syncOffline,
                            ),
                            ...role.bullets.map((bullet, idx) =>
                              model.selectedItemId === bullet.id
                                ? Editors.inlineBulletEditor(
                                    h,
                                    frameKey,
                                    model,
                                    role,
                                    bullet,
                                    idx,
                                    role.bullets.length,
                                    desktop,
                                    aiOffline,
                                    syncOffline,
                                  )
                                : DirA.restingBulletRow(h, `${frameKey}-c`, model, role, bullet),
                            ),
                            ...role.unusedFacts.map((fact) =>
                              h.div
                                .key(`${frameKey}-c-unused-${fact.id}`)
                                .class('grid justify-items-start gap-2 border-t border-line pt-3')
                                .children(
                                  h.div
                                    .class(
                                      'flex w-full flex-wrap items-center justify-between gap-2',
                                    )
                                    .children(
                                      Typography.muted(h).children(fact.projectTitle),
                                      Shared.sourceCitation(
                                        h,
                                        `${frameKey}-c-cite-${fact.id}`,
                                        Data.citationForCandidate(role, fact),
                                        `Fact ${fact.factNumber} source`,
                                        { returnTarget: '', model },
                                      ),
                                    ),
                                  text(h).children(fact.draftedBullet),
                                  button(h, {
                                    variant: 'outline',
                                    icon: Plus,
                                    disabled: syncOffline,
                                    label: `Add bullet from Fact ${fact.factNumber}`,
                                    onPress: FrameMessage.AddFactBullet({
                                      roleId: role.id,
                                      factId: fact.id,
                                    }),
                                  }),
                                ),
                            ),
                          ),
                        ),
                    ),
              });
            }),
          ),
        DirA.omittedRolesFooter(h, frameKey, model, omitted, syncOffline),
      ),
    h.div.class('min-w-0 max-w-xl').children(summaryBlock(h, frameKey, model, desktop, aiOffline)),
  );
}
