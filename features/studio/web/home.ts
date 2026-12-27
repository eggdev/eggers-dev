import * as StudioGate from '@features/studio/gate';
import * as Screen from '@features/studio/model/home-screen';
import * as Chat from '@repo/chat/contract/chat';
import * as Alert from '@repo/design-system/ui/web/alert';
import { button } from '@repo/design-system/ui/web/button';
import { emptyState } from '@repo/design-system/ui/web/empty-state';
import { label as fieldLabel } from '@repo/design-system/ui/web/label';
import * as List from '@repo/design-system/ui/web/list';
import { skeleton } from '@repo/design-system/ui/web/skeleton';
import { text } from '@repo/design-system/ui/web/text';
import { textarea } from '@repo/design-system/ui/web/textarea';
import * as Typography from '@repo/design-system/ui/web/typography';
import * as Workspace from '@repo/design-system/ui/web/workspace';
import * as Checks from '@repo/profile/contract/checks';
import { Array } from 'effect';
import { Component } from 'effect/ui';
import { Html } from 'effect/ui/html';

const { Message, HomeAction } = Screen;
type H = Html.H<Screen.Message>;

const actions = [
  { label: 'Add a project', href: StudioGate.studioPaths.bank },
  { label: 'Add a job', href: StudioGate.studioPaths.addJob },
  { label: 'Show new jobs', href: StudioGate.studioPaths.jobsAt('found') },
];

function promptAlerts(h: H, { alerts, alertTotal }: Screen.Model) {
  const first = alerts[0];
  if (!first) {
    return null;
  }
  const single = alertTotal === 1;
  const title = single
    ? 'Suspicious instructions found'
    : `${alertTotal} listings flagged with suspicious instructions`;
  const description = single
    ? `Auto-resume blocked for ${first.title.trim() || 'Untitled job'} at ${first.company.trim() || 'an unnamed company'}.`
    : 'Auto-resumes are blocked for flagged listings until you review them.';
  return h.div.class('flex flex-wrap items-center justify-between gap-3').children(
    h.div
      .class('min-w-0 flex-1')
      .children(Alert.alert(h, { variant: 'destructive', size: 'sm', title, description })),
    button(h, {
      variant: 'outline',
      size: 'sm',
      element: h.a.attr(
        'href',
        single ? StudioGate.studioPaths.job(first.id) : StudioGate.studioPaths.jobsAt('flagged'),
      ),
    }).children(single ? 'Review listing' : 'View flagged'),
  );
}

function digestBar(h: H, model: Screen.Model) {
  const { digest, digestOpen } = model;
  if (!digest?.screenedCount) {
    return null;
  }
  const nearMisses = digest.closestRejected.filter(
    ({ postingKey }) => !model.promoted.includes(postingKey),
  );
  const stats = [
    `Last ${digest.windowHours} hours`,
    `${digest.screenedCount} screened`,
    `${digest.keptCount} kept`,
    `${digest.rejectedCount} filtered`,
    `${digest.spamCount} spam blocked`,
  ];
  return h.section.class('grid gap-3 border-t border-line pt-4').children(
    h.div.class('flex flex-wrap items-center justify-between gap-2').children(
      h.div
        .class('flex flex-wrap gap-x-4 gap-y-1 text-caption text-fg-muted tabular-nums')
        .children(stats.map((item) => h.span.key(item).children(item))),
      Array.isReadonlyArrayNonEmpty(nearMisses) &&
        button(h, {
          variant: 'ghost',
          size: 'sm',
          onPress: Message.ToggleDigest(),
        })
          .attr('aria-expanded', digestOpen ? 'true' : 'false')
          .children(
            digestOpen ? 'Hide near-misses' : `Review ${nearMisses.length} closest filtered`,
          ),
    ),
    digestOpen &&
      Array.isReadonlyArrayNonEmpty(nearMisses) &&
      h.div
        .attrs({ role: 'list', 'aria-label': 'Closest filtered postings' })
        .class('grid border-t border-line')
        .children(
          nearMisses.map((item) => {
            const url = Checks.webAddress(item.url);
            const pending = h.isRunning(HomeAction, { key: `posting:${item.postingKey}` });
            return h.div
              .key(item.postingKey)
              .attr('role', 'listitem')
              .class(
                'flex flex-wrap items-center justify-between gap-2 border-b border-line py-3 last:border-b-0',
              )
              .children(
                h.div
                  .class('grid gap-1')
                  .children(
                    h.div.class('text-caption font-medium').children(item.title),
                    h.div
                      .class(
                        'flex flex-wrap gap-x-3 gap-y-1 text-caption text-fg-muted tabular-nums',
                      )
                      .children(
                        h.span.children(item.company || 'Unknown company'),
                        h.span.children(`Quick score ${item.score}/10 (${item.confidence}% match)`),
                      ),
                  ),
                h.div.class('flex flex-wrap items-center gap-2').children(
                  url &&
                    h.a
                      .attrs({ href: url, target: '_blank', rel: 'noopener' })
                      .class('text-label underline underline-offset-4')
                      .children('Open posting'),
                  button(h, {
                    variant: 'outline',
                    size: 'sm',
                    disabled: pending,
                    onPress: Message.Promote({ postingKey: item.postingKey }),
                  }).children('Add to Jobs'),
                ),
              );
          }),
        ),
    h.div.attrs({ role: 'status', 'aria-live': 'polite' }).children(
      model.promotionError &&
        Alert.alert(h, {
          variant: 'destructive',
          size: 'sm',
          description: model.promotionError,
        }),
    ),
  );
}

function talk(h: H, model: Screen.Model, busy: boolean) {
  return h.div
    .attrs({ role: 'log', 'aria-label': 'Home chat' })
    .class('grid gap-5')
    .children(
      Array.isReadonlyArrayEmpty(model.talks) &&
        emptyState(h, {
          title: 'Start a conversation with the studio',
          description: model.connected
            ? 'Describe your work to add facts to your bank, or start an interview to fill gaps.'
            : 'Studio chat is offline. Open your bank or jobs to continue working.',
          action: h.div.class('flex flex-wrap justify-center gap-2').children(
            model.connected
              ? button(h, {
                  variant: 'secondary',
                  size: 'sm',
                  disabled: busy,
                  onPress: Message.StartedInterview(),
                }).children('Interview me')
              : button(h, {
                  variant: 'secondary',
                  size: 'sm',
                  element: h.a.attr('href', StudioGate.studioPaths.bank),
                }).children('Open knowledge bank'),
            button(h, {
              variant: 'outline',
              size: 'sm',
              element: h.a.attr('href', StudioGate.studioPaths.addJob),
            }).children('Add a job'),
          ),
        }),
      model.talks.map(({ said, reply }, index) =>
        h.div
          .key(String(index))
          .class('grid gap-2')
          .children(
            h.div
              .class(
                'justify-self-end rounded-control bg-surface-raised px-3 py-2 whitespace-pre-wrap',
              )
              .children(said),
            h.div.class('grid gap-1').children(
              h.div.class('text-caption font-semibold text-fg-muted').children('Studio'),
              reply
                ? h.div
                    .key('reply-body')
                    .class('whitespace-pre-wrap')
                    .attr('role', reply.failed ? 'alert' : undefined)
                    .children(text(h).children(reply.text))
                : h.div
                    .key('reply-skeleton')
                    .attrs({ role: 'status', 'aria-label': 'Waiting for reply' })
                    .children(skeleton(h, { height: 6 })),
              reply &&
                Array.isReadonlyArrayNonEmpty(reply.points) &&
                List.list(h).children(
                  reply.points.map((point, pointIndex) =>
                    List.listItem(h).key(String(pointIndex)).children(point),
                  ),
                ),
            ),
          ),
      ),
    );
}

function composer(h: H, model: Screen.Model, busy: boolean) {
  return h.div.class('grid gap-3 border-t border-line pt-4').children(
    h.div
      .attrs({ role: 'group', 'aria-label': 'Quick actions' })
      .class('flex flex-wrap gap-2')
      .children(
        model.connected
          ? button(h, {
              variant: 'outline',
              size: 'sm',
              disabled: busy,
              onPress: Message.StartedInterview(),
            }).children('Interview me')
          : button(h, {
              variant: 'outline',
              size: 'sm',
              element: h.a.attr('href', StudioGate.studioPaths.bank),
            }).children('Open knowledge bank'),
        actions.map(({ label, href }) =>
          button(h, {
            variant: 'outline',
            size: 'sm',
            element: h.a.attr('href', href),
          })
            .key(label)
            .children(label),
        ),
      ),
    Typography.muted(h)
      .attrs({ role: 'status', 'aria-live': 'polite' })
      .children(
        !model.connected && 'The studio chat is not connected.',
        model.draft.length >= Chat.studioChatLimits.message &&
          `That is the most that one message holds, ${Chat.studioChatLimits.message} characters. Send the rest in another message.`,
      ),
    h.div.class('flex items-end gap-2').children(
      h.div.class('grid min-w-0 flex-1 gap-1').children(
        h.div
          .class('sr-only')
          .children(fieldLabel(h, { htmlFor: 'home-message' }).children('Message the studio')),
        textarea(h, { disabled: !model.connected })
          .id('home-message')
          .attrs({
            placeholder: 'Tell the studio about your work',
            autocomplete: 'off',
            maxlength: String(Chat.studioChatLimits.message),
            rows: '2',
          })
          .value(model.draft)
          .on('input', ({ value }) => Message.Typed({ text: value })),
      ),
      button(h, {
        variant: 'primary',
        disabled: !model.connected || busy || !model.draft.trim(),
        onPress: Message.Sent(),
      }).children('Send'),
    ),
    model.spend && Typography.muted(h).children(model.spend),
  );
}

export const HomeScreen = Html.component(Screen.definition)
  .make({
    ...Screen.logic,
    view: (h, model) => {
      const busy = h.isRunning(HomeAction, { key: 'chat' });
      return Workspace.collection(h, {
        title: 'Home',
        children: h.div
          .class('grid w-full gap-6 pb-8')
          .children(
            talk(h, model, busy),
            composer(h, model, busy),
            promptAlerts(h, model),
            digestBar(h, model),
          ),
      });
    },
  })
  .pipe(Component.provide(HomeAction.layer));
