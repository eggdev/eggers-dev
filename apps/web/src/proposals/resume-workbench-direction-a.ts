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

function splitVisibleRoles(model: Model) {
  const roles = M.visibleRolesOf(model);
  return {
    roles,
    included: roles.filter((role) => role.priority !== 'omit'),
    omitted: roles.filter((role) => role.priority === 'omit'),
  };
}

function restingBulletRow(
  h: H,
  frameKey: string,
  model: Model,
  role: Data.SampleRole,
  bullet: Data.SampleBullet,
) {
  const confirmed = S.confirmedTextOf(model, bullet.id, bullet.text);
  const dirty = S.hasDirtyDraft(model, bullet.id, bullet.text);
  const actionLabel = dirty ? 'Resume draft' : 'Edit bullet';
  return h.div
    .key(`${frameKey}-row-${bullet.id}`)
    .class('grid min-w-0 gap-3 border-b border-line py-3 wrap-anywhere last:border-b-0')
    .children(
      text(h).children(confirmed),
      h.div.class('flex flex-wrap items-center justify-between gap-x-3 gap-y-5').children(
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
          label: actionLabel,
          accessibleName: `${actionLabel} for Fact ${bullet.factNumber} (${bullet.projectTitle})`,
          onPress: FrameMessage.OpenEditor({ itemId: bullet.id, roleId: bullet.roleId }),
        }).onMount(Focus.target(model, `trigger-${bullet.id}`)),
      ),
    );
}

function roleBulletNodes(
  h: H,
  frameKey: string,
  rowKeyPrefix: string,
  model: Model,
  role: Data.SampleRole,
  desktop: boolean,
  aiOffline: boolean,
  syncOffline: boolean,
) {
  return role.bullets.map((bullet, idx) =>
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
      : restingBulletRow(h, rowKeyPrefix, model, role, bullet),
  );
}

function omittedRolesFooter(
  h: H,
  frameKey: string,
  model: Model,
  omitted: ReadonlyArray<Data.SampleRole>,
  syncOffline = false,
) {
  if (omitted.length === 0) {
    return null;
  }
  return h.div.class('grid justify-items-start gap-3 border-t border-line pt-3').children(
    button(h, {
      variant: 'ghost',
      className: 'tabular-nums',
      label: model.omittedOpen
        ? `Hide omitted roles (${omitted.length})`
        : `Omitted from resume (${omitted.length})`,
      onPress: FrameMessage.ToggleOmitted(),
    })
      .attr('aria-expanded', model.omittedOpen ? 'true' : 'false')
      .onMount(Focus.target(model, 'omitted-toggle')),
    model.omittedOpen &&
      h.div.class('grid w-full gap-3 rounded-surface border border-line bg-surface p-3').children(
        ...omitted.map((role) => {
          const restoreTo = S.restorePriorityFor(model, role.id);
          return h.div
            .key(`${frameKey}-omit-${role.id}`)
            .class('flex flex-wrap items-center justify-between gap-3')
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
        'The Studio model is disconnected. Manual edits, tie-break priority, bank insertion, and PDF downloads remain live; AI rewrite buttons are disabled until the model reconnects.',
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
  const { included, omitted } = splitVisibleRoles(model);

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
          h.div
            .class('grid gap-1')
            .children(
              Shared.sectionTitle(h, 'Experience'),
              Typography.muted(h).children(
                'Sorted automatically: Present first, then latest end date, latest start date, and priority for ties.',
              ),
            ),
          ...included.map((role) => {
            const selected = role.bullets.find((b) => b.id === model.selectedItemId);
            const bankOpen = model.openBankRoleId === role.id;
            const bankLabel = bankOpen
              ? `Hide unused bank facts (${role.unusedFacts.length})`
              : `Add bullet from bank (${role.unusedFacts.length})`;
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
                      syncOffline,
                      'Tie-break priority',
                      true,
                    ),
                  ),
                role.bullets.length > 0
                  ? h.div
                      .class('grid min-w-0 gap-1')
                      .children(
                        ...roleBulletNodes(
                          h,
                          frameKey,
                          frameKey,
                          model,
                          role,
                          desktop,
                          aiOffline,
                          syncOffline,
                        ),
                      )
                  : Typography.muted(h).children('No bullets selected for this role.'),
                role.unusedFacts.length > 0 &&
                  h.div.class('grid justify-items-start gap-3').children(
                    button(h, {
                      variant: 'outline',
                      icon: Plus,
                      disabled: syncOffline,
                      className: 'tabular-nums',
                      label: bankLabel,
                      accessibleName: `${bankLabel} for ${role.employer}`,
                      onPress: FrameMessage.ToggleBankPicker({ roleId: role.id }),
                    })
                      .attr('aria-expanded', bankOpen ? 'true' : 'false')
                      .onMount(Focus.target(model, `add-bank-${role.id}`)),
                    bankOpen &&
                      h.div
                        .class(
                          'grid w-full gap-3 rounded-surface border border-line bg-surface p-3',
                        )
                        .children(
                          ...role.unusedFacts.map((fact) =>
                            Shared.unusedFactCard(h, {
                              key: `${frameKey}-fact-${fact.id}`,
                              citationKey: `${frameKey}-a-cite-${fact.id}`,
                              className:
                                'grid justify-items-start gap-3 border-b border-line pb-3 last:border-b-0 last:pb-0',
                              model,
                              role,
                              fact,
                              actions: h.div
                                .class('flex flex-wrap items-center gap-x-3 gap-y-4')
                                .children(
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
                                  selected &&
                                    button(h, {
                                      variant: 'outline',
                                      disabled:
                                        syncOffline ||
                                        S.hasDirtyDraft(model, selected.id, selected.text),
                                      label: `Use Fact ${fact.factNumber} in draft`,
                                      onPress: FrameMessage.ReplaceWithFact({
                                        roleId: role.id,
                                        bulletId: selected.id,
                                        factId: fact.id,
                                      }),
                                    }),
                                ),
                            }),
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
