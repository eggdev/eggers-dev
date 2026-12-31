import { describe, expect, test } from 'bun:test';

import * as PublicReferencesHtml from '@features/public-page/model/public-references-html';
import type {
  IntroRequestPayload,
  PublicReferencesPage,
  SubmitIntroRequest,
} from '@features/public-page/model/public-references-screen';
import * as PublicReferences from '@features/public-page/web/public-references';
import { Effect, Layer } from 'effect';
import { HtmlLocator, HtmlPlay } from 'effect/ui/html/testing';
import { Locator, TestHost } from 'effect/ui/testing';

const sampleReferences = [
  {
    id: 'ref-1',
    name: 'Avery Chen',
    title: 'Co-Founder',
    employer: 'Northstar Labs',
    email: 'avery.chen@example.test',
  },
  {
    id: 'ref-2',
    name: 'Jordan Patel',
    title: 'Staff Software Engineer',
    employer: 'Harbor Systems',
    email: 'jordan.patel@example.test',
  },
  {
    id: 'ref-3',
    name: 'Samira Okafor',
    title: 'VP of Engineering',
    employer: 'Cedar Metrics',
    email: 'samira.okafor@example.test',
  },
  {
    id: 'ref-4',
    name: 'Devon Morales',
    title: 'Web Development Manager',
    employer: 'Beacon Media',
    email: 'devon.morales@example.test',
  },
] as const;

const samplePage: PublicReferencesPage = {
  ownerName: 'Ada Lovelace',
  ownerFirst: 'Ada',
  references: sampleReferences.map(({ id, name, title, employer }) => ({
    id,
    name,
    title,
    employer,
  })),
};

describe('public references SSR and interactive island', () => {
  test('SSR renders ONLY name, title, employer, escapes XSS, omits duplicate Home link, and hides intro prompt when empty', () => {
    const html = PublicReferencesHtml.renderPublicReferencesBodyHtml(samplePage);
    for (const ref of sampleReferences) {
      expect(html).toContain(ref.name);
      expect(html).toContain(ref.title);
      expect(html).toContain(ref.employer);
      expect(html).not.toContain(ref.email);
    }
    expect(html).not.toContain('@');
    expect(html).toContain('id="public-references-root"');
    expect(html.match(/href="\/"/gu)?.length).toBe(1);

    const emptyHtml = PublicReferencesHtml.renderPublicReferencesBodyHtml({
      ownerName: 'Ada Lovelace',
      ownerFirst: 'Ada',
      references: [],
    });
    expect(emptyHtml).toContain('No references are listed yet.');
    expect(emptyHtml).not.toContain('Request an introduction to a former colleague.');

    const hostileHtml = PublicReferencesHtml.renderPublicReferencesBodyHtml({
      ownerName: '<script>alert(1)</script>',
      ownerFirst: 'Ada',
      references: [
        {
          id: 'ref-x',
          name: '<img src=x onerror=alert(1)>',
          title: 'Lead & Staff',
          employer: '"Acme"',
        },
      ],
    });
    expect(hostileHtml).not.toContain('<script>alert(1)');
    expect(hostileHtml).not.toContain('<img src=x');
    expect(hostileHtml).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  test('validates inputs, queues an introduction request, and prevents duplicate submission', async () => {
    const submitted: IntroRequestPayload[] = [];
    const submit: SubmitIntroRequest = (payload) => {
      submitted.push(payload);
      return Promise.resolve({ ok: true, id: 'intro-1', status: 'pending' });
    };

    const Island = PublicReferences.makePublicReferencesIsland(submit);

    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(Island, { page: samplePage });

          const initialText = Locator.textOf(play.root.container);
          expect(initialText).toContain('Avery Chen');
          expect(initialText).toContain('Co-Founder');
          expect(initialText).toContain('Northstar Labs');
          expect(initialText).not.toContain('@');

          // Open form for the first reference.
          const openButtons = Locator.elements(play.root.container).filter(
            (el) => el.tag === 'button',
          );
          expect(openButtons.length).toBe(sampleReferences.length);
          yield* play.click(
            HtmlLocator.role('button', { name: 'Request introduction to Avery Chen' }),
          );

          yield* play.expect(Locator.text('Introduction to Avery Chen')).toExist();

          // Submitting empty form shows validation error without calling API.
          yield* play.click(HtmlLocator.role('button', { name: 'Send introduction request' }));
          yield* play.expect(Locator.text('Enter your name.')).toExist();
          expect(submitted.length).toBe(0);

          // Fill invalid email and verify error.
          yield* play.type(HtmlLocator.role('textbox', { name: 'Your name' }), 'Morgan Rivera');
          yield* play.type(HtmlLocator.role('textbox', { name: 'Your email' }), 'not-an-email');
          yield* play.click(HtmlLocator.role('button', { name: 'Send introduction request' }));
          yield* play
            .expect(Locator.text('Enter a valid email address such as name@example.com.'))
            .toExist();
          expect(submitted.length).toBe(0);

          // Fill valid details and submit.
          yield* play.type(
            HtmlLocator.role('textbox', { name: 'Your email' }),
            'morgan@example.test',
          );
          yield* play.type(
            HtmlLocator.role('textbox', { name: 'Company or role (optional)' }),
            'Staff Recruiter, Acme',
          );
          yield* play.type(
            HtmlLocator.role('textbox', { name: 'Context (optional)' }),
            'Hiring for a Principal Systems Engineer role.',
          );
          yield* play.click(HtmlLocator.role('button', { name: 'Send introduction request' }));

          yield* play.expect(Locator.text('Introduction requested')).toExist();
          expect(submitted.length).toBe(1);
          expect(submitted[0]).toEqual({
            referenceId: 'ref-1',
            requesterName: 'Morgan Rivera',
            requesterEmail: 'morgan@example.test',
            requesterCompanyRole: 'Staff Recruiter, Acme',
            contextMessage: 'Hiring for a Principal Systems Engineer role.',
          });
        }),
      ).pipe(Effect.provide(Layer.mergeAll(TestHost.layer()))),
    );
  });

  test('aligns row widths, marks aria-invalid on bad fields, retains identity across sibling requests, and restores session state', async () => {
    let savedJson: string | null = null;
    const storage = {
      read: () => savedJson,
      write: (raw: string) => {
        savedJson = raw;
      },
    };
    const submitted: IntroRequestPayload[] = [];
    const submit: SubmitIntroRequest = (payload) => {
      submitted.push(payload);
      return Promise.resolve({ ok: true, id: `intro-${submitted.length}`, status: 'pending' });
    };

    const Island = PublicReferences.makePublicReferencesIsland(submit, storage);

    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(Island, { page: samplePage });

          const rowWrappers = Locator.elements(play.root.container).filter((el) =>
            String(el.attrs?.['class'] ?? '').includes('py-4'),
          );
          expect(rowWrappers.length).toBe(sampleReferences.length);
          for (const row of rowWrappers) {
            expect(row.attrs?.['class']).toContain('w-full');
            expect(row.attrs?.['class']).toContain('flex-1');
          }

          yield* play.click(
            HtmlLocator.role('button', { name: 'Request introduction to Avery Chen' }),
          );
          yield* play.click(HtmlLocator.role('button', { name: 'Send introduction request' }));
          const nameInput = Locator.elements(play.root.container).find(
            (el) => el.attrs?.['id'] === 'intro-name-ref-1',
          );
          expect(nameInput?.attrs?.['aria-invalid']).toBe('true');

          yield* play.type(HtmlLocator.role('textbox', { name: 'Your name' }), 'Morgan Rivera');
          yield* play.type(HtmlLocator.role('textbox', { name: 'Your email' }), 'bad-email');
          yield* play.click(HtmlLocator.role('button', { name: 'Send introduction request' }));
          const emailInput = Locator.elements(play.root.container).find(
            (el) => el.attrs?.['id'] === 'intro-email-ref-1',
          );
          expect(emailInput?.attrs?.['aria-invalid']).toBe('true');

          yield* play.type(
            HtmlLocator.role('textbox', { name: 'Your email' }),
            'morgan@example.test',
          );
          yield* play.type(
            HtmlLocator.role('textbox', { name: 'Company or role (optional)' }),
            'Staff Recruiter, Acme',
          );
          yield* play.type(
            HtmlLocator.role('textbox', { name: 'Context (optional)' }),
            'First intro note.',
          );
          yield* play.click(HtmlLocator.role('button', { name: 'Send introduction request' }));
          yield* play.expect(Locator.text('Introduction requested')).toExist();

          // Opening a second colleague pre-fills requester identity while clearing per-reference context
          yield* play.click(
            HtmlLocator.role('button', { name: 'Request introduction to Jordan Patel' }),
          );
          yield* play.click(HtmlLocator.role('button', { name: 'Send introduction request' }));
          expect(submitted.length).toBe(2);
          expect(submitted[1]).toEqual({
            referenceId: 'ref-2',
            requesterName: 'Morgan Rivera',
            requesterEmail: 'morgan@example.test',
            requesterCompanyRole: 'Staff Recruiter, Acme',
            contextMessage: undefined,
          });

          // Opening a third colleague and typing an unfinished note survives closing/reopening AND remounts
          yield* play.click(
            HtmlLocator.role('button', { name: 'Request introduction to Samira Okafor' }),
          );
          yield* play.type(
            HtmlLocator.role('textbox', { name: 'Context (optional)' }),
            'Unfinished draft note across navigation.',
          );
          yield* play.click(HtmlLocator.role('button', { name: 'Close form for Samira Okafor' }));
          yield* play.click(
            HtmlLocator.role('button', { name: 'Request introduction to Samira Okafor' }),
          );
          yield* play.expect(Locator.text('40 / 500')).toExist();
        }),
      ).pipe(Effect.provide(Layer.mergeAll(TestHost.layer()))),
    );

    // Remounting preserves 'Introduction requested' status AND re-opens the unfinished form with its note
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(Island, { page: samplePage });
          const text = Locator.textOf(play.root.container);
          expect(text.match(/Introduction requested/gu)?.length).toBe(2);
          yield* play.expect(Locator.text('Introduction to Samira Okafor')).toExist();
          yield* play.expect(Locator.text('40 / 500')).toExist();
          const toggleButton = Locator.elements(play.root.container).find(
            (el) => el.attrs?.['data-intro-toggle'] === 'ref-3',
          );
          expect(toggleButton).toBeDefined();
          yield* play.click(HtmlLocator.role('button', { name: 'Send introduction request' }));
          expect(submitted.length).toBe(3);
          expect(submitted[2]).toEqual({
            referenceId: 'ref-3',
            requesterName: 'Morgan Rivera',
            requesterEmail: 'morgan@example.test',
            requesterCompanyRole: 'Staff Recruiter, Acme',
            contextMessage: 'Unfinished draft note across navigation.',
          });
        }),
      ).pipe(Effect.provide(Layer.mergeAll(TestHost.layer()))),
    );
  });
});
