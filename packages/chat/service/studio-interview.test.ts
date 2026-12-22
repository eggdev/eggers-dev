import { expect, test } from 'bun:test';

import * as StudioChat from '@repo/chat/service/studio-chat';

test('checkedAnswer enforces owner-stem grounding, polarity preservation, and opener protection across modes', () => {
  const createdAt = '2026-12-18T10:00:00.000Z';
  const prompt = StudioChat.studioPromptOf({
    roles: [
      {
        id: 'r1',
        kind: 'job',
        employer: 'Acme',
        title: 'Engineer',
        start: '2022-01',
        end: '',
        private: false,
        createdAt,
        updatedAt: createdAt,
      },
    ],
    projects: [
      {
        id: 'p1',
        roleId: 'r1',
        name: 'Payments',
        context: '',
        action: '',
        result: '',
        learning: '',
        private: false,
        createdAt,
        updatedAt: createdAt,
      },
    ],
    facts: [
      {
        id: 'f1',
        projectId: 'p1',
        text: 'Cut payment latency by 20 ms.',
        private: false,
        createdAt,
        updatedAt: createdAt,
      },
    ],
  });

  for (const mode of ['default', 'interview'] as const) {
    const qualifier = StudioChat.checkedAnswer(
      prompt,
      {
        reply: 'Noted.',
        add: [],
        correct: [],
        job: { title: '', company: '' },
        updates: {
          workPace: 'I prefer remote work on weekends',
          howIWork: 'I prefer remote work',
        },
      },
      {
        mode,
        jobs: [{ title: 'Remote Engineer', company: 'Work Co', stage: 'Found', score: 7 }],
        details: [],
        turns: [],
        message: 'I prefer remote work.',
      },
    );
    expect(qualifier.updates).toEqual({ howIWork: 'I prefer remote work' });

    const cues = StudioChat.checkedAnswer(
      prompt,
      {
        reply: 'Got it.',
        add: [],
        correct: [],
        job: { title: '', company: '' },
        updates: {
          targetStages: ['public'],
          priorities: ['growth'],
        },
      },
      {
        mode,
        jobs: [],
        details: [],
        turns: [],
        message: 'I maintain public APIs and machine learning systems.',
      },
    );
    expect(cues.updates).toBeUndefined();

    const opener = StudioChat.checkedAnswer(
      prompt,
      {
        reply: 'Ready.',
        add: [{ project: 'P1', text: 'Shipped Globex billing.' }],
        correct: [{ fact: 'F1', text: 'Cut payment latency for Globex by 20 ms.' }],
        job: { title: '', company: '' },
        updates: { howIWork: 'I build Globex systems.' },
      },
      {
        mode,
        jobs: [],
        details: [],
        turns: [],
        message: 'Interview me to fill gaps in my knowledge bank and career direction.',
      },
    );
    expect(opener.add).toEqual([]);
    expect(opener.correct).toEqual([]);
    expect(opener.updates).toBeUndefined();

    const negatedPref = StudioChat.checkedAnswer(
      prompt,
      {
        reply: 'Noted.',
        add: [{ project: 'P1', text: 'I prefer remote work' }],
        correct: [],
        job: { title: '', company: '' },
        updates: {
          howIWork: 'I prefer remote work',
          targetStages: ['public'],
        },
      },
      {
        mode,
        jobs: [],
        details: [],
        turns: [],
        message: 'I do not prefer remote work and I avoid public companies.',
      },
    );
    expect(negatedPref.add).toEqual([]);
    expect(negatedPref.updates).toBeUndefined();

    const mixedStages = StudioChat.checkedAnswer(
      prompt,
      {
        reply: 'Noted.',
        add: [],
        correct: [],
        job: { title: '', company: '' },
        updates: { targetStages: ['early', 'public'] },
      },
      {
        mode,
        jobs: [],
        details: [],
        turns: [],
        message: 'I want early-stage startups and avoid public companies.',
      },
    );
    expect(mixedStages.updates).toEqual({ targetStages: ['early'] });

    const inventedQual = StudioChat.checkedAnswer(
      prompt,
      {
        reply: 'Updated.',
        add: [{ project: 'P1', text: 'I prefer remote work on weekends' }],
        correct: [{ fact: 'F1', text: 'I prefer remote work on weekends' }],
        job: { title: '', company: '' },
      },
      {
        mode,
        jobs: [],
        details: [],
        turns: [],
        message: 'I prefer remote work.',
      },
    );
    expect(inventedQual.add).toEqual([]);
    expect(inventedQual.correct).toEqual([]);
  }

  const helloRewrite = StudioChat.checkedAnswer(
    prompt,
    {
      reply: 'Updated.',
      add: [],
      correct: [{ fact: 'F1', text: 'Cut latency by 20 ms.' }],
      job: { title: '', company: '' },
    },
    {
      mode: 'interview',
      jobs: [],
      details: [],
      turns: [],
      message: 'Hello',
    },
  );
  expect(helloRewrite.correct).toEqual([]);

  for (const mode of ['default', 'interview'] as const) {
    const reversed = StudioChat.checkedAnswer(
      prompt,
      {
        reply: 'Noted.',
        add: [{ project: 'P1', text: 'I prefer remote work' }],
        correct: [{ fact: 'F1', text: 'I prefer remote work' }],
        job: { title: '', company: '' },
        updates: { howIWork: 'I prefer remote work', targetStages: ['public'] },
      },
      {
        mode,
        jobs: [],
        details: [],
        turns: [{ said: 'I prefer remote work and public companies.', answer: 'Okay.' }],
        message:
          'Actually I do not prefer remote work and avoid early-stage startups and public companies.',
      },
    );
    expect(reversed.add).toEqual([]);
    expect(reversed.correct).toEqual([]);
    expect(reversed.updates).toBeUndefined();

    const trailingReversed = StudioChat.checkedAnswer(
      prompt,
      {
        reply: 'Noted.',
        add: [{ project: 'P1', text: 'I prefer remote work' }],
        correct: [{ fact: 'F1', text: 'I prefer remote work' }],
        job: { title: '', company: '' },
        updates: { howIWork: 'I prefer remote work' },
      },
      {
        mode,
        jobs: [],
        details: [],
        turns: [{ said: 'I prefer remote work.', answer: 'Okay.' }],
        message: 'Actually remote work is not what I prefer.',
      },
    );
    expect(trailingReversed.add).toEqual([]);
    expect(trailingReversed.correct).toEqual([]);
    expect(trailingReversed.updates).toBeUndefined();

    const cleftReversed = StudioChat.checkedAnswer(
      prompt,
      {
        reply: 'Noted.',
        add: [{ project: 'P1', text: 'I prefer remote work' }],
        correct: [{ fact: 'F1', text: 'I prefer remote work' }],
        job: { title: '', company: '' },
        updates: { howIWork: 'I prefer remote work' },
      },
      {
        mode,
        jobs: [],
        details: [],
        turns: [{ said: 'I prefer remote work.', answer: 'Okay.' }],
        message: 'Remote work is something that I do not prefer.',
      },
    );
    expect(cleftReversed.add).toEqual([]);
    expect(cleftReversed.correct).toEqual([]);
    expect(cleftReversed.updates).toBeUndefined();
  }

  for (const msg of [
    'I avoid early-stage, growth-stage, and public companies.',
    'I avoid early-stage, growth-stage and public companies.',
    'I avoid early-stage, growth-stage and public companies because I have better options.',
    'I avoid early-stage, growth-stage and public companies that have slow releases.',
    'I avoid early-stage, growth-stage and public companies whose teams have slow releases.',
    'I avoid early-stage, growth-stage and public companies (as some have reported).',
    'I avoid early-stage, growth-stage and public companies I have interviewed with.',
    'I avoid early-stage, growth-stage and public companies my friends have interviewed with.',
    'I avoid early-stage, growth-stage, public companies my friends have interviewed with.',
    'I avoid early-stage, growth-stage, public companies friends have interviewed with.',
    'I avoid early-stage, growth-stage, public companies like Apple.',
    'I avoid early-stage, growth-stage, public companies family members have interviewed with.',
    'I am not interested in early-stage, growth-stage, public companies like Apple.',
    'I avoid early-stage, growth-stage, public companies friends or I have interviewed with.',
    'I have no real interest in early-stage, growth-stage, public companies like Apple.',
    'I have no interest whatsoever in early-stage, growth-stage, public companies.',
    'Public companies are something I have no real interest in.',
    'Public companies are something I have absolutely no interest in.',
    'Public companies are something I am not really interested in.',
    'Public companies are something I am no longer interested in.',
    'I am not really interested in early-stage, growth-stage, public companies like Apple.',
    'I am no longer interested in early-stage, growth-stage, public companies like Apple.',
    'Public companies are something I used to prefer but now avoid.',
    'I used to prefer public companies, but I avoid them now.',
    'Public companies are something I used to prefer, but I am not interested anymore.',
    'I used to prefer public companies, but I now actively avoid them.',
    'I used to prefer public companies, but I avoid them these days.',
    'Public companies are something I used to prefer but now actively avoid.',
    'I used to prefer public companies, but I rule them out these days.',
    'I used to prefer public companies, but I filter them out these days.',
    'I used to prefer public companies, but I now rule them all out.',
    'I used to prefer public companies, but in 2026 I avoid them.',
    'I used to prefer public companies, but in 2026, I avoid them.',
    'I used to prefer public companies, but I now pass them up.',
    'I used to prefer public companies, but I now pass right on them.',
    'I used to prefer public companies, but at present, I avoid them.',
    'I used to prefer public companies, but this year, I avoid them.',
    'I used to prefer public companies, but I avoid them 100% of the time.',
    'I used to prefer public companies, but at this point in time, I avoid them.',
    'I used to prefer public companies, but starting today, I avoid them.',
    'I used to prefer public companies, but going forward from here, I avoid them.',
    'I used to prefer public companies, but since my last role, I avoid them.',
    'I used to prefer public companies, but because of my last job, I avoid them.',
    'I used to prefer public companies, but as I mentioned, I avoid them.',
    'I used to prefer public companies, but if I am being honest, I avoid them.',
    'I used to prefer public companies, but at this point in time I am not interested anymore.',
    'I used to prefer public companies, but starting today I am not interested anymore.',
    'I used to prefer public companies, but now that my priorities have changed, I avoid them.',
    'I used to prefer public companies, but since my goals shifted, I avoid them.',
    'I used to prefer public companies, but since I switched to remote work, I avoid them.',
    'I used to prefer public companies, but since switching to remote work, I avoid them.',
    'I used to prefer public companies, but ever since I went remote, I avoid them.',
    'I used to prefer public companies, but after working at a startup, I avoid them.',
    'I used to prefer public companies, but because of my last startup, I avoid them.',
    'I used to prefer public companies, but while working remotely, I avoid them.',
  ]) {
    const commaListAvoid = StudioChat.checkedAnswer(
      prompt,
      {
        reply: 'Noted.',
        add: [{ project: 'P1', text: 'I prefer public companies.' }],
        correct: [{ fact: 'F1', text: 'I prefer public companies.' }],
        job: { title: '', company: '' },
        updates: {
          targetStages: msg.includes('startup') ? ['public'] : ['early', 'growth', 'public'],
        },
      },
      { mode: 'interview', jobs: [], details: [], turns: [], message: msg },
    );
    expect(commaListAvoid.add).toEqual([]);
    expect(commaListAvoid.correct).toEqual([]);
    expect(commaListAvoid.updates).toBeUndefined();
  }

  for (const [message, updates] of [
    ["I like early-stage startups that don't crunch.", { targetStages: ['early'] }],
    ['Early-stage startups are teams that don’t crunch.', { targetStages: ['early'] }],
    ['Remote work is great because I have no commute.', { howIWork: 'remote work' }],
    ['No travel, remote work.', { howIWork: 'remote work' }],
    ["I prefer public companies and don't reject them.", { targetStages: ['public'] }],
    ["I prefer public companies and don't actively avoid them.", { targetStages: ['public'] }],
    [
      "I prefer public companies and don't automatically rule them out.",
      { targetStages: ['public'] },
    ],
    [
      'I prefer public companies and never intentionally filter them out.',
      { targetStages: ['public'] },
    ],
    ['I prefer public companies. Hybrid work, I avoid it.', { targetStages: ['public'] }],
    ['I prefer public companies. As for remote work, I avoid it.', { targetStages: ['public'] }],
    ['I prefer public companies. Consulting, I avoid it.', { targetStages: ['public'] }],
    [
      'I prefer public companies. On the subject of hybrid work, I avoid it.',
      { targetStages: ['public'] },
    ],
    [
      'I prefer public companies. In terms of consulting, I avoid it.',
      { targetStages: ['public'] },
    ],
    ['I prefer public companies. For hybrid work, I avoid it.', { targetStages: ['public'] }],
    [
      'I prefer public companies. Since hybrid work requires commuting, I avoid it.',
      { targetStages: ['public'] },
    ],
    [
      'I prefer public companies. Since my hybrid work requires commuting, I avoid it.',
      { targetStages: ['public'] },
    ],
    ['I prefer public companies. On hybrid work, I avoid it.', { targetStages: ['public'] }],
  ] as const) {
    const allowed = StudioChat.checkedAnswer(
      prompt,
      { reply: 'Noted.', add: [], correct: [], job: { title: '', company: '' }, updates },
      { mode: 'interview', jobs: [], details: [], turns: [], message },
    );
    expect(allowed.updates).toEqual(updates);
  }

  const mixedControl = StudioChat.checkedAnswer(
    prompt,
    {
      reply: 'Noted.',
      add: [],
      correct: [],
      job: { title: '', company: '' },
      updates: { howIWork: 'remote work', targetStages: ['public'] },
    },
    {
      mode: 'interview',
      jobs: [],
      details: [],
      turns: [],
      message: 'I prefer remote work, but I avoid public companies.',
    },
  );
  expect(mixedControl.updates).toEqual({ howIWork: 'remote work' });
});
