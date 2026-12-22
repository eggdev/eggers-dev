import * as HomeChat from '@features/studio/model/home-chat';
import type { Update } from '@repo/application/ui/update';
import * as Chat from '@repo/chat/contract/chat';
import { PublicChatClient } from '@repo/chat/ui/public-chat-client';
import { StudioChatClient } from '@repo/chat/ui/studio-chat-client';
import * as ListingHtml from '@repo/jobs/contract/html-scan';
import * as Guard from '@repo/jobs/contract/prompt-guard';
import * as Triage from '@repo/jobs/contract/triage-digest';
import * as JobsClient from '@repo/jobs/ui/client';
import * as Sync from '@repo/sync/ui/client';
import { Array, Effect, Schema, Stream } from 'effect';
import { Command, Component, Head, Subscription, UiSchema } from 'effect/ui';

function blockedPaste(message: string) {
  const collapsed = message.replaceAll(/\s+/gu, ' ').trim();
  const literal = Guard.scanListingForInjections({ posting: message });
  const normalized =
    collapsed === message ? null : Guard.scanListingForInjections({ posting: collapsed });
  const alerts = Guard.mergePromptAlerts(literal.allAlerts, normalized?.allAlerts);
  const hidden =
    ListingHtml.hasHiddenHtmlMarkup(message) || ListingHtml.hasHiddenHtmlMarkup(collapsed);
  if (Array.isReadonlyArrayEmpty(alerts) && !hidden) {
    return null;
  }
  return {
    text: 'Blocked this paste before sending it to the chat model because it contains a prompt-injection or hidden-text pattern. Use “Add a job” in Jobs if you want to save and quarantine it safely.',
    points: [
      ...alerts.map(({ reason, quote }) => `${reason} (“${quote}”)`),
      ...(hidden && !alerts.some(({ kind }) => kind === 'hidden-html')
        ? ['Hidden HTML or comment markup detected in pasted text.']
        : []),
    ],
    failed: true,
  };
}

const turnSchema = Schema.Struct({ said: Schema.String, answer: Schema.String });
const replySchema = Schema.Struct({
  text: Schema.String,
  points: Schema.Array(Schema.String),
  failed: Schema.Boolean,
});
const talk = Schema.Struct({ said: Schema.String, reply: Schema.NullOr(replySchema) });
const alert = Schema.Struct({ id: Schema.String, title: Schema.String, company: Schema.String });
const triage = Schema.declare(Triage.triageDigestRecord.is);
const mode = Schema.Literals(['default', 'interview']);

export const interviewOpeningPrompt =
  'Interview me to fill gaps in my knowledge bank and career direction.';

export const Message = UiSchema.TaggedEnum({
  Typed: { text: Schema.String },
  Sent: {},
  StartedInterview: {},
  Replied: { reply: replySchema },
  SpendChanged: { line: Schema.String },
  ModelChanged: { connected: Schema.Boolean },
  AlertsChanged: { alerts: Schema.Array(alert), total: Schema.Int },
  DigestChanged: { digest: Schema.NullOr(triage) },
  ToggleDigest: {},
  Promote: { postingKey: Schema.String },
  Promoted: { error: Schema.String, postingKey: Schema.String },
});
export type Message = typeof Message.Type;

const chatRequest = Schema.Struct({
  message: Schema.String,
  turns: Schema.Array(turnSchema),
  mode,
});
const posting = Schema.Struct({
  postingKey: Schema.String,
  url: Schema.String,
  title: Schema.String,
  company: Schema.String,
});

const request = UiSchema.TaggedEnum({ Ask: { input: chatRequest }, Promote: { item: posting } });

export class HomeAction extends Command.Service<HomeAction>()('studio/HomeAction', {
  args: { key: Schema.String, request },
  success: Message,
  group: ['key'],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const chat = yield* StudioChatClient;
      const pool = yield* Sync.ClientSync;
      return (args: { readonly key: string; readonly request: typeof request.Type }) =>
        request
          .match(args.request, {
            Ask: ({ input }) =>
              HomeChat.askChatReply(chat, input).pipe(
                Effect.map((reply) => Message.Replied({ reply })),
              ),
            Promote: ({ item }) =>
              HomeChat.promotePostingError(item).pipe(
                Effect.map((error) => Message.Promoted({ error, postingKey: item.postingKey })),
              ),
          })
          .pipe(Effect.provideService(Sync.ClientSync, pool));
    }),
  );

  static ask(input: typeof chatRequest.Type) {
    return this.make({ key: 'chat', request: request.Ask({ input }) });
  }

  static promote(item: typeof posting.Type) {
    return this.make({ key: `posting:${item.postingKey}`, request: request.Promote({ item }) });
  }
}

function readSpend() {
  return StudioChatClient.pipe(
    Effect.flatMap((chat) => chat.readSpend()),
    Effect.match({
      onSuccess: ({ spentUsd, budgetUsd }) =>
        Message.SpendChanged({
          line: `Model spend this month: $${spentUsd.toFixed(2)} of $${Number.isInteger(budgetUsd) ? budgetUsd : budgetUsd.toFixed(2)}`,
        }),
      onFailure: () => Message.SpendChanged({ line: '' }),
    }),
  );
}

function previousTurns(talks: ReadonlyArray<typeof talk.Type>) {
  return talks
    .flatMap(({ said, reply }) =>
      reply && !reply.failed
        ? [{ said, answer: reply.text.slice(0, Chat.studioChatLimits.message) }]
        : [],
    )
    .slice(-Chat.studioChatLimits.turns);
}

const model = Schema.Struct({
  draft: Schema.String,
  talks: Schema.Array(talk),
  mode,
  connected: Schema.Boolean,
  spend: Schema.String,
  spendRefresh: Schema.Int,
  digest: Schema.NullOr(triage),
  digestOpen: Schema.Boolean,
  alerts: Schema.Array(alert),
  alertTotal: Schema.Int,
  promoted: Schema.Array(Schema.String),
  promotionError: Schema.String,
});
export type Model = typeof model.Type;

export const definition = {
  name: 'HomeScreen',
  props: Schema.Struct({ pulseVersion: Schema.Int }),
  model,
  message: Message,
};

const component = Component.define(definition);

export const logic = {
  init: component.init(() => ({
    draft: '',
    talks: [],
    mode: 'default',
    connected: true,
    spend: '',
    spendRefresh: 0,
    digest: null,
    digestOpen: false,
    alerts: [],
    alertTotal: 0,
    promoted: [],
    promotionError: '',
  })),
  head: () => [Head.title('Home')],
  subscriptions: component.subscriptions(({ props, model: state }) => [
    Subscription.make('home-spend', [props.pulseVersion, state.spendRefresh], () =>
      Stream.fromEffect(readSpend()),
    ),
    Subscription.make('home-alerts', props.pulseVersion, () =>
      Stream.fromEffect(HomeChat.readAlerts().pipe(Effect.map(Message.AlertsChanged))),
    ),
    Subscription.make(
      'home-chat-connection',
      Stream.fromEffect(
        PublicChatClient.pipe(
          Effect.flatMap((chat) => chat.readStatus()),
          Effect.match({
            onSuccess: ({ connected }) => Message.ModelChanged({ connected }),
            onFailure: () => Message.ModelChanged({ connected: false }),
          }),
        ),
      ),
    ),
    Subscription.make(
      'home-triage',
      JobsClient.triageDigest.pipe(
        Stream.map((digest) => Message.DigestChanged({ digest: digest ?? null })),
      ),
    ),
  ]),
  update: {
    Typed: ($: Update<typeof component>, { text }: typeof Message.cases.Typed.Type) =>
      $.evolve({ draft: text }),

    Sent: ($: Update<typeof component>) => {
      const text = $.model.draft.trim();
      if (!$.model.connected || !text || $.model.talks.at(-1)?.reply === null) {
        return $;
      }
      if (text.length > Chat.studioChatLimits.message) {
        return $.evolve({
          talks: (talks) => [
            ...talks,
            {
              said: text,
              reply: {
                text: `That message has ${text.length} characters, and one message takes at most ${Chat.studioChatLimits.message}. Send it in parts.`,
                failed: true,
                points: [],
              },
            },
          ],
        });
      }
      if ($.model.mode === 'interview' && /^(?:cancel|stop|never mind)$/iu.test(text)) {
        return $.evolve({
          draft: '',
          mode: 'default',
          talks: (talks) => [
            ...talks,
            {
              said: text,
              reply: { text: 'Stopped. Nothing was saved.', points: [], failed: true },
            },
          ],
        });
      }
      const blocked = blockedPaste(text);
      const step = $.evolve({
        draft: '',
        talks: (talks) => [...talks, { said: text, reply: blocked }],
      });
      return blocked
        ? step
        : step.run(
            HomeAction.ask({
              message: text,
              turns: previousTurns($.model.talks),
              mode: $.model.mode,
            }),
          );
    },

    StartedInterview: ($: Update<typeof component>) =>
      !$.model.connected || $.model.talks.at(-1)?.reply === null
        ? $
        : $.evolve({
            mode: 'interview',
            talks: (talks) => [...talks, { said: interviewOpeningPrompt, reply: null }],
          }).run(
            HomeAction.ask({
              message: interviewOpeningPrompt,
              turns: previousTurns($.model.talks),
              mode: 'interview',
            }),
          ),

    Replied: ($: Update<typeof component>, { reply }: typeof Message.cases.Replied.Type) =>
      $.evolve({
        talks: (talks) =>
          talks.map((turn, index) => (index === talks.length - 1 ? { ...turn, reply } : turn)),
        spendRefresh: (n) => n + 1,
      }),

    SpendChanged: ($: Update<typeof component>, { line }: typeof Message.cases.SpendChanged.Type) =>
      $.evolve({ spend: line }),

    ModelChanged: (
      $: Update<typeof component>,
      { connected }: typeof Message.cases.ModelChanged.Type,
    ) => $.evolve({ connected }),

    AlertsChanged: (
      $: Update<typeof component>,
      { alerts, total }: typeof Message.cases.AlertsChanged.Type,
    ) => $.evolve({ alerts, alertTotal: total }),

    DigestChanged: (
      $: Update<typeof component>,
      { digest }: typeof Message.cases.DigestChanged.Type,
    ) => $.evolve({ digest }),

    ToggleDigest: ($: Update<typeof component>) => $.evolve({ digestOpen: (open) => !open }),

    Promote: ($: Update<typeof component>, { postingKey }: typeof Message.cases.Promote.Type) => {
      const item = $.model.digest?.closestRejected.find(
        (candidate) => candidate.postingKey === postingKey,
      );
      if (!item || $.model.promoted.includes(postingKey)) {
        return $;
      }
      return $.evolve({ promotionError: '' }).run(HomeAction.promote(item));
    },

    Promoted: (
      $: Update<typeof component>,
      { error, postingKey }: typeof Message.cases.Promoted.Type,
    ) =>
      $.evolve({
        promotionError: error,
        promoted: error ? $.model.promoted : [...$.model.promoted, postingKey],
      }),
  },
};
