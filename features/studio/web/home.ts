import * as StudioGate from '@features/studio/gate';
import * as Screen from '@features/studio/model/home-screen';
import * as Chat from '@repo/chat/contract/chat';
import { button } from '@repo/design-system/ui/web/button';
import { emptyState } from '@repo/design-system/ui/web/empty-state';
import { heading } from '@repo/design-system/ui/web/heading';
import { label as fieldLabel } from '@repo/design-system/ui/web/label';
import { skeleton } from '@repo/design-system/ui/web/skeleton';
import { text } from '@repo/design-system/ui/web/text';
import { textarea } from '@repo/design-system/ui/web/textarea';
import * as Typography from '@repo/design-system/ui/web/typography';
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
    ? 'Prompt-injection alert — auto-resume blocked'
    : `${alertTotal} listings flagged with prompt-injection alerts`;
  return h.div
    .attr('role', 'alert')
    .class(
      'flex flex-wrap items-center justify-between gap-2 rounded-control border border-danger p-3',
    )
    .children(
      h.div
        .class('grid gap-1')
        .children(
          h.div.class('text-caption font-semibold text-error-fg').children(title),
          Typography.muted(h).children(
            single
              ? `${first.title.trim() || 'Untitled job'} at ${first.company.trim() || 'an unnamed company'}`
              : 'Auto-resumes are blocked for flagged listings. Review what they tried before acting.',
          ),
        ),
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
  return h.div
    .class('grid gap-2 rounded-control border border-line bg-surface-raised p-3')
    .children(
      h.div.class('flex flex-wrap items-center justify-between gap-2').children(
        Typography.muted(h)
          .class('tabular-nums')
          .children(
            `Last ${digest.windowHours}h triage: ${digest.screenedCount} screened · ${digest.keptCount} kept · ${digest.rejectedCount} filtered · ${digest.spamCount} blocked spam`,
          ),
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
          .class('grid gap-2 border-t border-line pt-2')
          .children(
            nearMisses.map((item) => {
              const url = Checks.webAddress(item.url);
              const pending = h.isRunning(HomeAction, { key: `posting:${item.postingKey}` });
              return h.div
                .key(item.postingKey)
                .attr('role', 'listitem')
                .class('flex flex-wrap items-center justify-between gap-2')
                .children(
                  h.div
                    .class('grid gap-1')
                    .children(
                      h.div.class('text-caption font-medium').children(item.title),
                      Typography.muted(h).children(
                        `${item.company || 'Unknown company'} · Quick score ${item.score}/10 (${item.confidence}% match)`,
                      ),
                    ),
                  h.div.class('flex flex-wrap items-center gap-2').children(
                    url &&
                      h.a
                        .attrs({ href: url, target: '_blank', rel: 'noopener' })
                        .class('text-label underline')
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
      h.div
        .attr('role', 'alert')
        .class('text-caption text-error-fg')
        .children(model.promotionError),
    );
}

function talk(h: H, model: Screen.Model) {
  return h.div
    .attrs({ role: 'log', 'aria-label': 'Home chat' })
    .class('grid gap-5')
    .children(
      Array.isReadonlyArrayEmpty(model.talks) &&
        emptyState(h, {
          title: 'Your talk with the studio shows here',
          description: model.connected
            ? 'Tell the studio about your work, or pick “Interview me” to fill gaps in your bank and career direction. The actions above add a project, add a job, and show your new jobs.'
            : 'Tell the studio about your work here once the chat is connected. Until then, the actions above the input open the knowledge bank, the form that adds a job, and your new jobs.',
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
                    .class('whitespace-pre-wrap')
                    .attr('role', reply.failed ? 'alert' : undefined)
                    .children(text(h).children(reply.text))
                : h.div
                    .attrs({ role: 'status', 'aria-label': 'Thinking…' })
                    .children(skeleton(h, { height: 6 })),
              reply &&
                Array.isReadonlyArrayNonEmpty(reply.points) &&
                h.div
                  .attr('role', 'list')
                  .class('grid gap-1 pl-4')
                  .children(
                    reply.points.map((point, pointIndex) =>
                      h.div.key(String(pointIndex)).attr('role', 'listitem').children(`• ${point}`),
                    ),
                  ),
            ),
          ),
      ),
    );
}

function composer(h: H, model: Screen.Model) {
  const busy = h.isRunning(HomeAction, { key: 'chat' });
  return h.div.class('grid gap-2 border-t border-line pt-3').children(
    h.div
      .attrs({ role: 'group', 'aria-label': 'Canned actions' })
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
            }).children('Interview me'),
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
    view: (h, model) =>
      h.main
        .class('workspace-collection')
        .children(
          h.header.class('workspace-header').children(heading(h, 1).children('Home')),
          h.div
            .class('grid w-full max-w-xl gap-5 pb-8')
            .children(
              promptAlerts(h, model),
              digestBar(h, model),
              talk(h, model),
              composer(h, model),
            ),
        ),
  })
  .pipe(Component.provide(HomeAction.layer));
