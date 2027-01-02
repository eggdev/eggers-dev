import * as Alert from '@repo/design-system/ui/web/alert';
import { badge } from '@repo/design-system/ui/web/badge';
import { button } from '@repo/design-system/ui/web/button';
import { text } from '@repo/design-system/ui/web/text';
import * as Typography from '@repo/design-system/ui/web/typography';
import type { View } from 'effect/ui';
import { CircleAlert, Lock, Plus } from 'lucide';

import * as Data from '@/src/proposals/resume-workbench-data';
import * as Editors from '@/src/proposals/resume-workbench-editors';
import * as Focus from '@/src/proposals/resume-workbench-focus';
import * as M from '@/src/proposals/resume-workbench-model';
import * as S from '@/src/proposals/resume-workbench-schema';
import * as Shared from '@/src/proposals/resume-workbench-shared';
import { summaryBlock } from '@/src/proposals/resume-workbench-summary-editor';

const { FrameMessage } = S;
type H = S.H;
type Model = S.Model;

export function restingBulletRow(
  h: H,
  frameKey: string,
  model: Model,
  role: Data.SampleRole,
  bullet: Data.SampleBullet,
) {
  const confirmed = S.confirmedTextOf(model, bullet.id, bullet.text);
  const dirty = S.hasDirtyDraft(model, bullet.id, bullet.text);
  return h.div
    .key(`${frameKey}-row-${bullet.id}`)
    .class('grid min-w-0 gap-2 border-b border-line py-3 wrap-anywhere last:border-b-0')
    .children(
      text(h).children(confirmed),
      h.div.class('flex flex-wrap items-center justify-between gap-x-3 gap-y-3').children(
        h.div
          .class('flex flex-wrap items-center gap-x-3 gap-y-1')
          .children(
            Shared.sourceCitation(
              h,
              `${frameKey}-cite-${bullet.id}`,
              Data.citationForBullet(role, bullet),
              `Fact ${bullet.factNumber} source`,
              { returnTarget: '', model },
            ),
            Typography.muted(h).children(bullet.projectTitle),
            dirty && badge(h, { variant: 'warning', label: 'Unsaved draft' }),
          ),
        button(h, {
          variant: 'outline',
          label: dirty ? 'Resume draft' : 'Edit bullet',
          accessibleName: dirty
            ? `Resume draft for Fact ${bullet.factNumber} (${bullet.projectTitle})`
            : `Edit bullet for Fact ${bullet.factNumber} (${bullet.projectTitle})`,
          onPress: FrameMessage.OpenEditor({ itemId: bullet.id, roleId: bullet.roleId }),
        }).onMount(
          Focus.focusTargetMount({
            active: model.focusTarget === `trigger-${bullet.id}`,
            seq: model.focusSeq,
          }),
        ),
      ),
    );
}

export function omittedRolesFooter(
  h: H,
  frameKey: string,
  model: Model,
  omitted: ReadonlyArray<Data.SampleRole>,
  syncOffline = false,
) {
  if (omitted.length === 0) {
    return null;
  }
  return h.div.class('grid justify-items-start gap-2 border-t border-line pt-3').children(
    button(h, {
      variant: 'ghost',
      className: 'tabular-nums',
      label: model.omittedOpen
        ? `Hide omitted roles (${omitted.length})`
        : `Omitted from resume (${omitted.length})`,
      onPress: FrameMessage.ToggleOmitted(),
    })
      .attr('aria-expanded', model.omittedOpen ? 'true' : 'false')
      .onMount(
        Focus.focusTargetMount({
          active: model.focusTarget === 'omitted-toggle',
          seq: model.focusSeq,
        }),
      ),
    model.omittedOpen &&
      h.div.class('grid w-full gap-2 rounded-surface border border-line bg-surface p-3').children(
        ...omitted.map((role) => {
          const restoreTo = S.restorePriorityFor(model, role.id);
          return h.div
            .key(`${frameKey}-omit-${role.id}`)
            .class('flex flex-wrap items-center justify-between gap-2')
            .children(
              h.div
                .class('grid gap-0.5')
                .children(
                  h.div.class('font-medium text-fg').children(`${role.title}, ${role.employer}`),
                  Typography.muted(h).class('tabular-nums').children(role.dates),
                ),
              button(h, {
                variant: 'outline',
                disabled: syncOffline,
                label: `Restore ${role.employer} (${Data.priorityBadgeLabel[restoreTo]})`,
                onPress: FrameMessage.RestoreRole({ roleId: role.id }),
              }),
            );
        }),
      ),
  );
}

export function renderOperationalBanner(
  h: H,
  model: Model,
  bannerKind: 'none' | 'retry' | 'offline',
): View.Input<typeof FrameMessage.Type> {
  if (bannerKind === 'offline') {
    return Alert.alert(h, {
      icon: Lock,
      title: 'AI rewrite is offline',
      description:
        'The Studio model is disconnected. Manual edits, role priority, bank insertion, and PDF downloads remain live; AI rewrite buttons are disabled until the model reconnects.',
    });
  }
  if (bannerKind === 'retry' && !model.retryReconnected) {
    return h.div.class('grid gap-2').children(
      Alert.alert(h, {
        variant: 'destructive',
        icon: CircleAlert,
        title: 'Could not refresh your resume',
        description:
          'Showing your last confirmed resume lines below. Edits stay in draft until you reconnect and save.',
      }),
      h.div.class('flex flex-wrap items-center gap-2').children(
        button(h, {
          variant: 'outline',
          label: 'Retry refresh',
          onPress: FrameMessage.RetrySync(),
        }),
      ),
    );
  }
  return null;
}

export function renderDirectionA(
  h: H,
  frameKey: string,
  model: Model,
  desktop: boolean,
  aiOffline: boolean,
  syncOffline: boolean,
  bannerNode: View.Input<typeof FrameMessage.Type>,
) {
  const allRoles = M.visibleRolesOf(model);
  const included = allRoles.filter((role) => role.priority !== 'omit');
  const omitted = allRoles.filter((role) => role.priority === 'omit');

  return h.div.class(desktop ? 'grid min-w-0 gap-4 p-4' : 'grid min-w-0 gap-3 p-3').children(
    Shared.workbenchTopBar(h, frameKey, model, aiOffline, syncOffline),
    bannerNode,
    h.div
      .attrs({ 'data-primary-content': frameKey })
      .class('grid min-w-0 max-w-xl gap-5')
      .children(
        h.div
          .class('grid gap-1')
          .children(
            Shared.sectionTitle(h, Data.sampleHeader.name),
            Shared.metaPills(h, `${frameKey}-contact`, Data.sampleHeader.contact),
          ),
        summaryBlock(h, frameKey, model, desktop, aiOffline),
        h.div.class('grid min-w-0 gap-5').children(
          Shared.sectionTitle(h, 'Experience'),
          ...included.map((role) => {
            const bankOpen = model.openBankRoleId === role.id;
            return h.div
              .key(`${frameKey}-a-${role.id}`)
              .class('grid min-w-0 gap-3 border-t border-line pt-4')
              .children(
                h.div
                  .class(
                    desktop
                      ? 'flex items-start justify-between gap-3'
                      : 'grid justify-items-start gap-2',
                  )
                  .children(
                    h.div
                      .class('grid min-w-0 gap-0.5')
                      .children(
                        h.div
                          .attrs({ role: 'heading', 'aria-level': '5' })
                          .class('font-medium text-fg')
                          .children(`${role.title}, ${role.employer}`),
                        Shared.metaPills(h, `${frameKey}-rm-${role.id}`, [
                          role.dates,
                          S.pluralCount(role.bullets.length, 'bullet'),
                        ]),
                      ),
                    Shared.directPriorityPicker(
                      h,
                      frameKey,
                      role,
                      role.priority,
                      true,
                      true,
                      model,
                      false,
                      syncOffline,
                      'Role priority',
                      true,
                    ),
                  ),
                role.bullets.length > 0
                  ? h.div
                      .class('grid min-w-0 gap-1')
                      .children(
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
                            : restingBulletRow(h, frameKey, model, role, bullet),
                        ),
                      )
                  : Typography.muted(h).children('No bullets selected for this role.'),
                role.unusedFacts.length > 0 &&
                  h.div.class('grid justify-items-start gap-2').children(
                    button(h, {
                      variant: 'outline',
                      icon: Plus,
                      disabled: syncOffline,
                      className: 'tabular-nums',
                      label: bankOpen
                        ? `Hide unused bank facts (${role.unusedFacts.length})`
                        : `Add bullet from bank (${role.unusedFacts.length})`,
                      accessibleName: bankOpen
                        ? `Hide unused bank facts (${role.unusedFacts.length}) for ${role.employer}`
                        : `Add bullet from bank (${role.unusedFacts.length}) for ${role.employer}`,
                      onPress: FrameMessage.ToggleBankPicker({ roleId: role.id }),
                    })
                      .attr('aria-expanded', bankOpen ? 'true' : 'false')
                      .onMount(
                        Focus.focusTargetMount({
                          active: model.focusTarget === `add-bank-${role.id}`,
                          seq: model.focusSeq,
                        }),
                      ),
                    bankOpen &&
                      h.div
                        .class(
                          'grid w-full gap-3 rounded-surface border border-line bg-surface p-3',
                        )
                        .children(
                          ...role.unusedFacts.map((fact) =>
                            h.div
                              .key(`${frameKey}-fact-${fact.id}`)
                              .class(
                                'grid justify-items-start gap-2 border-b border-line pb-2 last:border-b-0 last:pb-0',
                              )
                              .children(
                                h.div
                                  .class('flex w-full flex-wrap items-center justify-between gap-2')
                                  .children(
                                    Typography.muted(h).children(fact.projectTitle),
                                    Shared.sourceCitation(
                                      h,
                                      `${frameKey}-a-cite-${fact.id}`,
                                      Data.citationForCandidate(role, fact),
                                      `Fact ${fact.factNumber} source`,
                                      { returnTarget: '', model },
                                    ),
                                  ),
                                text(h).children(fact.draftedBullet),
                                button(h, {
                                  variant: 'secondary',
                                  icon: Plus,
                                  disabled: syncOffline,
                                  label: `Insert Fact ${fact.factNumber} bullet`,
                                  onPress: FrameMessage.AddFactBullet({
                                    roleId: role.id,
                                    factId: fact.id,
                                  }),
                                }),
                              ),
                          ),
                        ),
                  ),
              );
          }),
          omittedRolesFooter(h, frameKey, model, omitted, syncOffline),
        ),
      ),
  );
}
