import { button } from '@repo/design-system/ui/web/button';
import * as WebDrawer from '@repo/design-system/ui/web/drawer';
import * as Typography from '@repo/design-system/ui/web/typography';
import type { View } from 'effect/ui';
import { X } from 'lucide';

import * as Data from '@/src/proposals/resume-workbench-data';
import * as DirA from '@/src/proposals/resume-workbench-direction-a';
import * as DrawerGesture from '@/src/proposals/resume-workbench-drawer-gesture';
import * as Editors from '@/src/proposals/resume-workbench-editors';
import * as Focus from '@/src/proposals/resume-workbench-focus';
import * as M from '@/src/proposals/resume-workbench-model';
import * as S from '@/src/proposals/resume-workbench-schema';
import * as Shared from '@/src/proposals/resume-workbench-shared';
import * as Shelf from '@/src/proposals/resume-workbench-shelf';
import { summaryBlock } from '@/src/proposals/resume-workbench-summary-editor';

const { FrameMessage } = S;
type H = S.H;
type Model = S.Model;

function renderPhoneRoleSheet(
  h: H,
  frameKey: string,
  model: Model,
  role: Data.SampleRole,
  roles: ReadonlyArray<Data.SampleRole>,
  syncOffline: boolean,
) {
  const focused = Shelf.focusedShelfRole(model, roles) ?? role;
  const focusTrigger =
    model.focusTarget === `sheet-trigger-${role.id}` ||
    (model.phoneSheetRoleId === '' && model.focusTarget === `restored-role-${role.id}`);
  return WebDrawer.drawer(h, {
    key: `${frameKey}-b-sheet-${role.id}`,
    open: model.phoneSheetRoleId === role.id,
    direction: 'bottom',
    handleOnly: false,
    closeThreshold: model.drawerCloseThreshold,
    shouldScaleBackground: false,
    noBodyStyles: true,
    onOpenChange: (next) =>
      next ? FrameMessage.OpenPhoneSheet({ roleId: role.id }) : FrameMessage.ClosePhoneSheet(),
    view: (s) =>
      h.div.style({ display: 'contents' }).children(
        s.trigger(
          button(h, {
            variant: 'outline',
            className: 'tabular-nums',
            label: `Bank & priority (${role.unusedFacts.length})`,
            accessibleName: `Bank & priority (${role.unusedFacts.length}) for ${role.employer}`,
          }).onMount(
            Focus.focusTargetMount({
              active: focusTrigger,
              seq: model.focusSeq,
            }),
          ),
        ),
        s
          .content({ className: 'max-h-dvh overflow-hidden p-4' })
          ?.onMount(
            DrawerGesture.drawerPullThresholdMount({ targetPx: 120, minVelocityPxPerSec: 650 }),
          )
          .children(
            WebDrawer.drawerHeader(h, { className: 'shrink-0' }).children(
              h.div
                .class('flex items-center justify-between gap-2')
                .style({ '--font-weight-semibold': 'var(--font-weight-medium)' })
                .children(
                  s.title().children(`Bank evidence for ${focused.employer}`),
                  s.close(
                    button(h, {
                      variant: 'ghost',
                      icon: X,
                      label: 'Close',
                    }),
                  ),
                ),
              s
                .description()
                .class('sr-only')
                .children('Compare unused bank facts, switch roles, or change role priority.'),
            ),
            h.div
              .class('min-w-0 max-h-44 shrink-0 overflow-x-hidden overflow-y-auto pt-1.5')
              .children(Shelf.renderSelectedComparisonBlock(h, model, focused)),
            h.div
              .class('min-h-0 min-w-0 max-h-80 flex-1 overflow-x-hidden overflow-y-auto pt-2')
              .children(
                Shelf.renderBankShelfBody(
                  h,
                  `${frameKey}-sheet-${role.id}`,
                  model,
                  roles,
                  model.phoneSheetRoleId !== '',
                  false,
                  false,
                  syncOffline,
                ),
              ),
          ),
      ),
  });
}

export function renderDirectionB(
  h: H,
  frameKey: string,
  model: Model,
  desktop: boolean,
  aiOffline: boolean,
  syncOffline: boolean,
  bannerNode: View.Input<typeof FrameMessage.Type>,
) {
  const roles = M.visibleRolesOf(model);
  const included = roles.filter((role) => role.priority !== 'omit');
  const omitted = roles.filter((role) => role.priority === 'omit');

  return h.div.class(desktop ? 'grid min-w-0 gap-4 p-4' : 'grid min-w-0 gap-3 p-3').children(
    Shared.workbenchTopBar(h, frameKey, model, aiOffline, syncOffline),
    bannerNode,
    h.div
      .attrs({ 'data-primary-content': frameKey })
      .class(
        desktop ? 'grid min-w-0 grid-cols-12 items-start gap-5' : 'grid min-w-0 grid-cols-1 gap-4',
      )
      .children(
        h.div
          .class(desktop ? 'col-span-7 grid min-w-0 max-w-xl gap-4' : 'grid min-w-0 gap-4')
          .children(
            summaryBlock(h, frameKey, model, desktop, aiOffline),
            Shared.sectionTitle(h, 'Experience'),
            ...included.map((role) =>
              h.div
                .key(`${frameKey}-b-${role.id}`)
                .class('grid min-w-0 gap-2 border-t border-line pt-3')
                .children(
                  h.div.class('flex flex-wrap items-center justify-between gap-2').children(
                    h.div.class('grid gap-0.5').children(
                      h.div
                        .attrs({ role: 'heading', 'aria-level': '5', tabindex: '-1' })
                        .class('rounded-control font-medium text-fg')
                        .onMount(
                          Focus.focusTargetMount({
                            active: model.focusTarget === `role-heading-${role.id}`,
                            seq: model.focusSeq,
                          }),
                        )
                        .children(`${role.title}, ${role.employer}`),
                      Typography.muted(h).class('tabular-nums').children(role.dates),
                    ),
                    // Routine priority is muted role metadata, not a colored
                    // pill: the shelf picker is the single control for it.
                    desktop
                      ? Typography.muted(h).children(Data.priorityBadgeLabel[role.priority])
                      : renderPhoneRoleSheet(h, frameKey, model, role, roles, syncOffline),
                  ),
                  role.bullets.length === 0 &&
                    Typography.muted(h).children(
                      desktop
                        ? 'No bullets selected for this role. Insert one from the bank evidence shelf.'
                        : 'No bullets selected for this role. Open Bank & priority to insert one.',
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
                      : DirA.restingBulletRow(h, `${frameKey}-b`, model, role, bullet),
                  ),
                ),
            ),
            DirA.omittedRolesFooter(h, frameKey, model, omitted, syncOffline),
          ),
        desktop &&
          h.div
            .class('sticky top-4 col-span-5 min-w-0 max-h-dvh overflow-x-hidden overflow-y-auto')
            .children(Shelf.renderBankShelf(h, frameKey, model, roles, syncOffline)),
      ),
  );
}
