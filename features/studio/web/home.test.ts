import { expect, test } from 'bun:test';

import * as Screen from '@features/studio/model/home-screen';
import * as Web from '@features/studio/web/home';
import { Effect } from 'effect';
import { HtmlScene } from 'effect/ui/html/testing';
import { Locator, Story } from 'effect/ui/testing';

test('Home carries completed turns into the interview', () =>
  Effect.runSync(
    Effect.scoped(
      Effect.gen(function* () {
        const story = yield* Story.make(Web.HomeScreen, { pulseVersion: 0 });
        const reply = { text: 'Tell me about the queue.', points: [], failed: false };
        story
          .send(Screen.Message.Typed({ text: ' I built a queue. ' }))
          .send(Screen.Message.Sent())
          .expectExact(
            Screen.HomeAction.ask({
              message: 'I built a queue.',
              turns: [],
              mode: 'default',
            }),
          )
          .resolve(Screen.HomeAction, Screen.Message.Replied({ reply }))
          .send(Screen.Message.StartedInterview())
          .expectExact(
            Screen.HomeAction.ask({
              message: Screen.interviewOpeningPrompt,
              turns: [{ said: 'I built a queue.', answer: reply.text }],
              mode: 'interview',
            }),
          )
          .resolve(Screen.HomeAction, Screen.Message.Replied({ reply }));
        expect(story.model.mode).toBe('interview');
      }),
    ),
  ));

test('Home detects hidden pasted markup before issuing a chat command', () =>
  Effect.runSync(
    Effect.scoped(
      Effect.gen(function* () {
        const story = yield* Story.make(Web.HomeScreen, { pulseVersion: 0 });
        story
          .send(Screen.Message.Typed({ text: 'A job listing\n<!-- hidden text -->' }))
          .send(Screen.Message.Sent())
          .expectNone();
        expect(story.model.talks[0]?.reply?.text).toStartWith('Blocked this paste');
      }),
    ),
  ));

test('the offline composer labels its knowledge bank shortcut with its destination', () =>
  Effect.runSync(
    Effect.scoped(
      Effect.gen(function* () {
        const props = { pulseVersion: 0 };
        const story = yield* Story.make(Web.HomeScreen, props);
        story.send(Screen.Message.ModelChanged({ connected: false }));
        const scene = HtmlScene.start(Web.HomeScreen, props).given(story.model);
        const actions = Locator.attr('aria-label', 'Quick actions').all(scene.root)[0];
        expect(
          actions && Locator.attr('href', '/studio/bank').all(actions).map(Locator.textOf),
        ).toEqual(['Open knowledge bank', 'Add a project']);
      }),
    ),
  ));
