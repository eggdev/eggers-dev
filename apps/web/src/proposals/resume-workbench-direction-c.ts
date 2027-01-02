import { button } from '@repo/design-system/ui/web/button';
import { collapsible } from '@repo/design-system/ui/web/collapsible';
import { icon } from '@repo/design-system/ui/web/icon';
import type { View } from 'effect/ui';
import { ChevronDown, ChevronRight, Plus } from 'lucide';

import * as Data from '@/src/proposals/resume-workbench-data';
import * as DirA from '@/src/proposals/resume-workbench-direction-a';
import * as Focus from '@/src/proposals/resume-workbench-focus';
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
  const { included, omitted } = DirA.splitVisibleRoles(model);

  return Shared.workbenchFrame(
    h,
    frameKey,
    model,
    desktop,
    aiOffline,
    syncOffline,
    bannerNode,
    h.div
      .attrs({ 'data-primary-content': frameKey })
      .class('grid min-w-0 gap-2')
      .children(
        Shared.sectionTitle(h, 'Experience sequence & bullet count'),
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
                          Focus.target(model, `restored-role-${role.id}`, `c-role-${role.id}`),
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
                            ...DirA.roleBulletNodes(
                              h,
                              frameKey,
                              `${frameKey}-c`,
                              model,
                              role,
                              desktop,
                              aiOffline,
                              syncOffline,
                            ),
                            ...role.unusedFacts.map((fact) =>
                              Shared.unusedFactCard(h, {
                                key: `${frameKey}-c-unused-${fact.id}`,
                                citationKey: `${frameKey}-c-cite-${fact.id}`,
                                className:
                                  'grid justify-items-start gap-2 border-t border-line pt-3',
                                model,
                                role,
                                fact,
                                actions: button(h, {
                                  variant: 'outline',
                                  icon: Plus,
                                  disabled: syncOffline,
                                  label: `Add bullet from Fact ${fact.factNumber}`,
                                  onPress: FrameMessage.AddFactBullet({
                                    roleId: role.id,
                                    factId: fact.id,
                                  }),
                                }),
                              }),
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
