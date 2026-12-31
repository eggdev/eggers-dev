import { describe, expect, test } from 'bun:test';

import * as ContactList from '@features/public-page/model/contact-list';
import * as PublicPageHtml from '@features/public-page/model/public-page-html';
import type { AskPublicChat, PublicPage } from '@features/public-page/model/public-page-source';
import * as PublicChat from '@features/public-page/web/public-chat';
import { Effect, Layer } from 'effect';
import { HtmlLocator, HtmlPlay } from 'effect/ui/html/testing';
import { Locator, TestHost } from 'effect/ui/testing';

const samplePage: PublicPage = {
  name: 'Ada Lovelace',
  first: 'Ada',
  headline: 'Mathematician & Engineer',
  pitch: 'Building analytical engines.',
  contact: {
    email: 'ada@example.com',
    place: 'London',
    links: [{ label: 'GitHub', url: 'https://github.com/ada' }],
  },
  chat: true,
  resume: true,
  updatedAt: '2026-12-01T00:00:00.000Z',
  search: {
    title: '',
    description: '',
    previewImage: '',
    showInSearch: true,
  },
};

describe('public page HTML and chat rubric', () => {
  test('uses plain wording for /llms.txt and avoids nested max-w-lg on pitch', () => {
    const withChat = PublicPageHtml.renderPublicPageBodyHtml(samplePage);
    expect(withChat).toContain('href="/llms.txt"');
    expect(withChat).toContain('>Plain text</a>');
    expect(withChat).not.toContain('>/llms.txt</a>');

    const staticOnly = PublicPageHtml.renderPublicPageBodyHtml({ ...samplePage, chat: false });
    expect(staticOnly).toContain('Building analytical engines.');
    expect(staticOnly).not.toContain('max-w-lg');
  });

  test('renders >=24px fine-pointer and 44px coarse-pointer touch targets with >=8px row gap', () => {
    const requiredClasses = [
      'inline-flex',
      'items-center',
      'min-h-6',
      'pointer-coarse:min-h-11',
      'pointer-coarse:min-w-11',
    ];
    for (const token of requiredClasses) {
      expect(ContactList.contactLinkClass).toContain(token);
    }

    for (const chat of [true, false]) {
      const html = PublicPageHtml.renderPublicPageBodyHtml({ ...samplePage, chat });
      expect(html).toContain('pointer-coarse:gap-y-2');
      const anchors = [...html.matchAll(/<a\b[^>]*class="([^"]*)"[^>]*>([^<]*)<\/a>/gu)];
      expect(anchors.length).toBeGreaterThan(0);
      for (const [, className, label] of anchors) {
        for (const token of requiredClasses) {
          expect(className, `${label} (chat=${chat})`).toContain(token);
        }
      }
      expect(anchors.some((match) => match[2] === 'Plain text')).toBe(true);
      expect(anchors.some((match) => match[2] === 'References')).toBe(true);
      expect(anchors.some((match) => match[2] === 'GitHub')).toBe(true);
    }
  });

  test('omits MCP jargon and persistent sublabel, and discloses AI once across turns', async () => {
    const asked: string[] = [];
    const answers = [
      {
        text: [
          '**Strong fit — AI systems**',
          '',
          '| Metric | Value |',
          '| --- | ---: |',
          '| Latency | 12ms |',
        ].join('\n'),
        known: true,
      },
      {
        text: 'That detail is not in the public record.',
        known: false,
      },
    ];
    let callIndex = 0;
    const askChat: AskPublicChat = ({ question, onText }) => {
      asked.push(question);
      const reply = answers[callIndex++] ?? { text: 'No more replies.', known: true };
      onText(reply.text);
      return Promise.resolve({ known: reply.known });
    };

    const Island = PublicChat.makePublicChatIsland(askChat);

    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(Island, { page: samplePage });

          const initialText = Locator.textOf(play.root.container);
          expect(initialText).not.toContain('Paste a JD');
          expect(initialText).not.toContain('·');
          expect(initialText.match(/AI answering from public work only/gu)?.length).toBe(1);

          yield* play.click(HtmlLocator.role('button', { name: 'AI in production' }));
          yield* play.expect(Locator.text('Strong fit — AI systems')).toExist();

          expect(asked[0]).toBe(
            'What AI systems and developer tools has Ada shipped to production?',
          );
          expect(asked[0]).not.toContain('MCP');

          yield* play.type(
            HtmlLocator.role('textbox', { name: 'Follow-up for Ada' }),
            'What is her private phone number?',
          );
          yield* play.click(HtmlLocator.role('button', { name: 'Ask' }));
          yield* play.expect(Locator.text('Ask Ada directly:')).toExist();

          const activeText = Locator.textOf(play.root.container);
          expect(activeText).toContain('Latency');
          expect(activeText).toContain('12ms');
          expect(activeText).not.toContain('Derived live from public work');
          expect(activeText).not.toContain('written by AI from public work');
          expect(activeText.match(/AI answering from public work only/gu)?.length).toBe(1);

          const elements = Locator.elements(play.root.container);
          const allClasses = elements
            .map((element) => element.attrs?.['class'])
            .filter((value): value is string => typeof value === 'string')
            .join(' ');
          expect(allClasses).not.toContain('border-l-');
          expect(allClasses).not.toContain('border-s-');

          expect(elements.some((element) => element.tag === 'table')).toBe(true);
          expect(elements.some((element) => element.tag === 'thead')).toBe(true);
          expect(elements.some((element) => element.tag === 'tbody')).toBe(true);
          expect(elements.some((element) => element.attrs?.['data-verdict'] === 'strong_fit')).toBe(
            true,
          );
        }),
      ).pipe(Effect.provide(Layer.mergeAll(TestHost.layer()))),
    );
  });

  test('persists completed turns across remounts, retries failed turns inline, and shows contact links at the 10-question limit', async () => {
    let savedJson: string | null = null;
    const storage = {
      read: () => savedJson,
      write: (raw: string) => {
        savedJson = raw;
      },
    };

    let shouldFail = true;
    const askChat: AskPublicChat = ({ question, onText }) => {
      if (shouldFail) {
        shouldFail = false;
        return Promise.resolve({ failed: 'Upstream busy. Try again in a moment.' });
      }
      onText(`Answered: ${question}`);
      return Promise.resolve({ known: true });
    };

    const Island = PublicChat.makePublicChatIsland(askChat, storage);

    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(Island, { page: samplePage });

          const starterGrid = Locator.elements(play.root.container).find(
            (el) => el.attrs?.['aria-label'] === 'Suggested questions',
          );
          expect(starterGrid?.attrs?.['class']).toContain('grid-cols-2');

          yield* play.type(
            HtmlLocator.role('textbox', { name: 'Question or job description' }),
            'Evaluate distributed queue architecture fit',
          );
          yield* play.click(HtmlLocator.role('button', { name: 'Ask' }));
          yield* play
            .expect(Locator.text('No answer came. Upstream busy. Try again in a moment.'))
            .toExist();

          // Inline retry succeeds without forcing the visitor to re-type or copy-paste
          yield* play.click(HtmlLocator.role('button', { name: 'Try again' }));
          yield* play
            .expect(Locator.text('Answered: Evaluate distributed queue architecture fit'))
            .toExist();
        }),
      ).pipe(Effect.provide(Layer.mergeAll(TestHost.layer()))),
    );

    expect(savedJson).not.toBeNull();

    // Remounting (simulating navigating to /references and pressing Browser Back) restores the conversation
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(Island, { page: samplePage });
          yield* play
            .expect(Locator.text('Answered: Evaluate distributed queue architecture fit'))
            .toExist();
        }),
      ).pipe(Effect.provide(Layer.mergeAll(TestHost.layer()))),
    );

    // Reaching the 10-question visit cap renders direct contact links above the disabled composer
    savedJson = JSON.stringify({
      draft: '',
      turns: globalThis.Array.from({ length: 10 }, (_, id) => ({
        id,
        question: `Question ${id + 1}`,
        answer: `Answer ${id + 1}`,
        state: 'known',
        reason: '',
      })),
    });
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(Island, { page: samplePage });
          yield* play
            .expect(Locator.text('Question limit reached for this visit. Reach Ada directly:'))
            .toExist();
          const hasMailto = Locator.elements(play.root.container).some(
            (el) => el.attrs?.['href'] === 'mailto:ada@example.com',
          );
          expect(hasMailto).toBe(true);
        }),
      ).pipe(Effect.provide(Layer.mergeAll(TestHost.layer()))),
    );

    // Rate-limited or throwing history storage writes never crash or unmount the chat UI
    const throwingStorage = {
      read: () => null,
      write: () => {
        throw new Error('SecurityError: Attempt to use history.replaceState() more than 100 times');
      },
    };
    const ResilientIsland = PublicChat.makePublicChatIsland(askChat, throwingStorage);
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(ResilientIsland, { page: samplePage });
          yield* play.type(
            HtmlLocator.role('textbox', { name: 'Question or job description' }),
            'Survives WebKit replaceState rate limit',
          );
          yield* play.click(HtmlLocator.role('button', { name: 'Ask' }));
          yield* play
            .expect(Locator.text('Answered: Survives WebKit replaceState rate limit'))
            .toExist();
        }),
      ).pipe(Effect.provide(Layer.mergeAll(TestHost.layer()))),
    );

    // Restoring >20 failed turns followed by a newest successful answer preserves the successful turn
    savedJson = JSON.stringify({
      draft: '',
      turns: [
        ...globalThis.Array.from({ length: 22 }, (_, id) => ({
          id,
          question: `Failed question ${id + 1}`,
          answer: '',
          state: 'failed',
          reason: 'Timed out. Try again.',
        })),
        {
          id: 22,
          question: 'Newest question',
          answer: 'Newest preserved answer',
          state: 'known',
          reason: '',
        },
      ],
    });
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(Island, { page: samplePage });
          yield* play.expect(Locator.text('Newest preserved answer')).toExist();
        }),
      ).pipe(Effect.provide(Layer.mergeAll(TestHost.layer()))),
    );
  });
});
