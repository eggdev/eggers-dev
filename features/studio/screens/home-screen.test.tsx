import { expect, test } from 'bun:test';

import { fitProblemText } from '@features/studio/components/fit-parts';
import { StudioRouterProvider } from '@features/studio/components/studio-router';
import type { StudioRouter } from '@features/studio/components/studio-router';
import { StudioSource } from '@features/studio/components/studio-source';
import type {
  ModelSpendView,
  PromptAlertJobSummary,
} from '@features/studio/components/studio-source';
import { HomeScreen } from '@features/studio/screens/home-screen';
import { renderToString } from 'react-dom/server';

/** A router that renders each screen with its footer, as a test needs no navigation. */
const router: StudioRouter = {
  Link: ({ children }) => children,
  navigate: () => {},
  OnLeave: () => null,
  ExternalLink: ({ children }) => children,
  publicPage: '/',
  PlaceScreen: ({ title, children, footer }) => (
    <>
      <h1>{title}</h1>
      {children}
      {footer}
    </>
  ),
};

const home = (
  modelSpend: ModelSpendView | null,
  promptAlertJobs?: ReadonlyArray<PromptAlertJobSummary>,
) =>
  renderToString(
    <StudioRouterProvider router={router}>
      <StudioSource studio={{ chat: null, modelSpend, promptAlertJobs }}>
        <HomeScreen />
      </StudioSource>
    </StudioRouterProvider>,
  );

const usedUp = "This month's model budget of $10 is used up. It resets on January 1, 2027.";

test("Home shows this month's model spend under the input, once the server said it", () => {
  expect(home({ line: 'Model spend this month: $1.23 of $10', usedUp: null })).toContain(
    'Model spend this month: $1.23 of $10',
  );
  expect(home(null)).not.toContain('Model spend this month');
});

test('a busy rating or resume says the budget is used up while the month has spent it', () => {
  expect(fitProblemText('busy', usedUp)).toBe(usedUp);
  expect(fitProblemText('busy', null)).toBe('The model is busy right now.');
  expect(fitProblemText('too-long', usedUp)).toBe('The rating ran too long to finish.');
});

test('Home surfaces active prompt-injection alerts directly at the top with a review link', () => {
  const one = home(null, [
    { id: 'j1', title: 'Platform Engineer', company: 'Ottermile', count: 1 },
  ]);
  expect(one).toContain('Prompt-injection alert');
  expect(one).toContain('Platform Engineer at Ottermile');
  expect(one).toContain('Review listing');
  const many = home(null, [
    { id: 'j1', title: 'Platform Engineer', company: 'Ottermile', count: 1 },
    { id: 'j2', title: 'Systems Engineer', company: 'Fernwick Labs', count: 2 },
  ]);
  expect(many).toContain('2 listings flagged with prompt-injection alerts');
  expect(many).toContain('View flagged');
});
