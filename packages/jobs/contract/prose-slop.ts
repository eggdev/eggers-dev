export type ProseSurface =
  | 'resume-bullet'
  | 'resume-summary'
  | 'linkedin'
  | 'hiring-manager-note'
  | 'prep-answer'
  | 'prep-question-to-ask';

type ProseOptions = { readonly surface: ProseSurface; readonly sources?: ReadonlyArray<string> };

export const plainProseInstruction =
  'Use plain, concrete engineering prose and name the actual work, mechanism, or measured result. Use periods or commas in place of em dashes. Vary sentence and bullet length naturally, cut stacked participial “-ing” tail clauses (such as “, serving…” or “, creating…”), and avoid repeating “across” across consecutive lines. Skip decorative emoji, stock contrasts (“Not just X, but Y”), dramatic colon reveals (“The best part:”), 3-adjective padding (“fast, reliable, and scalable”), self-claimed soft skills (“low ego”, “great communicator”), brochure copulas (“serves as”, “stands as”, “boasts”), and AI filler like leveraged, spearheaded, streamlined, robust, seamless, orchestrated, fostered, delve, and cutting-edge. Keep exact names and factual qualifiers from the sources.';

const vocabulary = [
  'delve',
  'delving',
  'delved',
  'tapestry',
  'realm',
  'beacon',
  'multifaceted',
  'meticulous',
  'meticulously',
  'intricate',
  'paramount',
  'transformative',
  'elevate',
  'elevated',
  'elevating',
  'embark',
  'supercharge',
  'supercharged',
  'harness',
  'ever-evolving',
  'cutting-edge',
  'game-changer',
  'game changer',
  'paradigm shift',
  'paradigm',
  'nexus',
  'north star',
  'flywheel',
  'foster',
  'fostered',
  'fostering',
  'cultivate',
  'cultivated',
  'cultivating',
  'facilitate',
  'facilitated',
  'facilitating',
  'leverage',
  'leveraged',
  'leveraging',
  'utilize',
  'utilized',
  'utilizing',
  'empower',
  'empowered',
  'empowering',
  'streamline',
  'streamlined',
  'streamlining',
  'spearhead',
  'spearheaded',
  'spearheading',
  'orchestrate',
  'orchestrated',
  'orchestrating',
  'showcase',
  'showcased',
  'showcasing',
  'underscore',
  'underscored',
  'underscoring',
  'garner',
  'garnered',
  'seamless',
  'seamlessly',
  'robust',
  'holistic',
  'pivotal',
  'groundbreaking',
  'breathtaking',
  'stunning',
  'vibrant',
  'renowned',
  'indelible',
  'synergy',
  'synergies',
  'additionally',
  'furthermore',
  'moreover',
  'proven track record',
  'results-driven',
  'detail-oriented',
  'team player',
  'go-getter',
  'passionate about',
  'self-starter',
  'thought leader',
  'best-in-class',
  'world-class',
  'state-of-the-art',
  'mission-critical',
];

const filler = [
  'stands as a testament',
  'serves as a testament',
  'marks a pivotal',
  'plays a vital role',
  'solidifies its position',
  "in today's",
  'at the end of the day',
  'it is worth noting',
  "it's worth noting",
  'it is important to note',
  "it's important to note",
  'in order to',
  'due to the fact that',
  "here's the thing",
  'let me be clear',
  'the uncomfortable truth is',
  'what most people get wrong',
  "here's what nobody tells you",
  'the part everyone misses',
  "let's dive in",
  'the future looks bright',
  'only time will tell',
  'exciting times ahead',
  'I hope this helps',
  'let me know if you have any questions',
  'feel free to reach out',
  'I am excited to',
  'excited to apply',
  'I am thrilled to',
  'I would be thrilled',
  'reach out to connect',
  'passionate engineer',
];

const weaselAttributions = [
  'experts agree',
  'experts believe',
  'industry reports suggest',
  'studies show',
  'widely regarded as',
  'some critics argue',
  'many argue',
];

const claimedSoftSkills = [
  'low ego',
  'low-ego',
  'great communicator',
  'strong communicator',
  'natural leader',
  'servant leader',
  'humble engineer',
];

const promoAdjectives = new Set([
  'fast',
  'reliable',
  'scalable',
  'secure',
  'clean',
  'modern',
  'intuitive',
  'flexible',
  'modular',
  'maintainable',
  'performant',
  'responsive',
  'resilient',
  'efficient',
  'simple',
  'lightweight',
  'powerful',
  'smart',
  'dynamic',
  'innovative',
  'impactful',
  'actionable',
  'strategic',
  'collaborative',
]);

const word = String.raw`[\p{L}\p{M}\p{N}_]`;
const whole = (phrase: string) => `(?<!${word})(?:${phrase})(?!${word})`;
const vocabularyPattern = new RegExp(whole(vocabulary.join('|')), 'giu');
const fillerPattern = new RegExp(whole(filler.join('|')), 'giu');
const weaselPattern = new RegExp(whole(weaselAttributions.join('|')), 'giu');
const softSkillPattern = new RegExp(whole(claimedSoftSkills.join('|')), 'giu');
const contrasts = [
  [/\bnot just\b[^.!?;]*?\bbut\b/iu, 'not just … but'],
  [/\bnot only\b[^.!?;]*?\bbut\b/iu, 'not only … but'],
  [/\bisn't just\b[^.!?;]*?(?:[.!?;]\s*)?\bit's\b/iu, "isn't just … it's"],
  [/\bmore than just\b/iu, 'more than just'],
  [/\bthe question isn't\b[^.!?;]*?[,.:;—]\s*it's\b/iu, "the question isn't … it's"],
  [/\bthis (?:is not|isn't) [^.!?]{2,50}\.\s+it's\b/iu, "this isn't X. It's Y."],
] satisfies ReadonlyArray<readonly [RegExp, string]>;
const colonReveal =
  /\b(?:the (?:best|real|hard|wild|funny|key) part|the catch|the secret|the result|the takeaway|here's why|plot twist)\s*:/giu;
const copula = /\b(?:serves as|stands as|boasts)\b(?! a testament\b)/giu;
const threeAdjectives = /\b([a-z]+),\s+([a-z]+),?\s+and\s+([a-z]+)\b/giu;
const commentary =
  /,\s+(highlighting|underscoring|reflecting|showcasing|demonstrating|fostering|empowering|solidifying|reinforcing|bolstering|cementing)\b/giu;
const weakOpener = /^(responsible for|worked on|tasked with|duties included)\b/iu;
const fillerOpener = /^(served as|acted as|functioned as)\b/iu;
const firstPerson =
  /(?<![\p{L}\p{M}\p{N}_/])(?:I(?:'m|'ve|'d|'ll)?|[Mm]y|[Mm]e|[Ww]e(?:'ve|'re|'d|'ll)?|[Oo]ur)(?![\p{L}\p{M}\p{N}_/])/gu;
const numeralPrefix =
  /\b(?:phase|stage|tier|level|part|type|class|grade|chapter|title|section|act|war|engineer|developer|analyst|designer|manager|swe)\s+$/iu;

const normalized = (text: string) => text.replaceAll('’', "'").replaceAll(/\s+/gu, ' ').trim();

function resumeProblems(
  line: string,
  surface: ProseSurface,
  fromSource: (phrase: string) => boolean,
) {
  const problems = new Set<string>();
  if (surface !== 'resume-bullet' && surface !== 'resume-summary') {
    return problems;
  }
  if (surface === 'resume-bullet') {
    const opener = weakOpener.exec(line)?.[0];
    const fillerVerb = fillerOpener.exec(line)?.[0];
    if (opener) {
      problems.add(`Start with the action taken instead of “${opener}”.`);
    }
    if (fillerVerb && !fromSource(fillerVerb)) {
      problems.add(`Start with the action taken instead of “${fillerVerb}”.`);
    }
  }
  for (const match of line.matchAll(firstPerson)) {
    const [pronoun] = match;
    if (pronoun !== 'I' || !numeralPrefix.test(line.slice(0, match.index))) {
      problems.add(`Remove the first-person pronoun “${pronoun}”.`);
    }
  }
  if (
    surface === 'resume-summary' &&
    /\bplain writing\b/iu.test(line) &&
    !fromSource('plain writing')
  ) {
    problems.add('Remove “Plain writing” and describe the work itself.');
  }
  return problems;
}

function addPatternProblems(
  problems: Set<string>,
  line: string,
  pattern: RegExp,
  fromSource: (phrase: string) => boolean,
  format: (phrase: string) => string,
) {
  for (const [phrase] of line.matchAll(pattern)) {
    if (!fromSource(phrase)) {
      problems.add(format(phrase));
    }
  }
}

const copulaSurfaces = new Set<ProseSurface>([
  'linkedin',
  'hiring-manager-note',
  'prep-answer',
  'resume-summary',
]);

function addOutwardVoiceProblems(
  problems: Set<string>,
  line: string,
  surface: ProseSurface,
  fromSource: (phrase: string) => boolean,
) {
  addPatternProblems(
    problems,
    line,
    fillerPattern,
    fromSource,
    (phrase) => `Remove the filler “${phrase}” and state the fact directly.`,
  );
  addPatternProblems(
    problems,
    line,
    weaselPattern,
    fromSource,
    (phrase) => `Remove the vague attribution “${phrase}” or name the source.`,
  );
  addPatternProblems(
    problems,
    line,
    softSkillPattern,
    fromSource,
    (phrase) => `Do not claim “${phrase}” directly. Show it through a concrete action or result.`,
  );
  addPatternProblems(
    problems,
    line,
    colonReveal,
    fromSource,
    (phrase) => `Drop the dramatic colon reveal “${phrase}” and write a plain sentence.`,
  );
  if (copulaSurfaces.has(surface)) {
    addPatternProblems(
      problems,
      line,
      copula,
      fromSource,
      (phrase) => `Replace “${phrase}” with a direct description of what it does.`,
    );
  }
  for (const match of line.matchAll(threeAdjectives)) {
    const [phrase, w1 = '', w2 = '', w3 = ''] = match;
    if (
      promoAdjectives.has(w1.toLowerCase()) &&
      promoAdjectives.has(w2.toLowerCase()) &&
      promoAdjectives.has(w3.toLowerCase()) &&
      !fromSource(phrase)
    ) {
      problems.add(
        `Cut the 3-adjective padding “${phrase}” and name a concrete mechanism or measured result.`,
      );
    }
  }
}

/** Reports concrete writing problems in a stable order, using sources to preserve real terminology. */
export function proseSlopProblems(text: string, options: ProseOptions): ReadonlyArray<string> {
  const line = normalized(text);
  const sources = (options.sources ?? []).map(normalized);
  const fromSource = (phrase: string) => {
    // Terms here are literal matches from the vocabulary and opener lists.
    const sourceTerm = new RegExp(whole(phrase), 'iu');
    return sources.some((source) => sourceTerm.test(source));
  };
  const problems = new Set<string>();
  if (line.includes('—')) {
    problems.add('Replace the em dash (—) with a comma or period.');
  }
  for (const [emoji] of line.matchAll(/\p{Extended_Pictographic}/gu)) {
    if (!sources.some((source) => source.includes(emoji))) {
      problems.add(`Remove the decorative emoji “${emoji}”.`);
    }
  }
  for (const [pattern, phrase] of contrasts) {
    if (pattern.test(line)) {
      problems.add(`State the point directly. Drop the “${phrase}” construction.`);
    }
  }
  addOutwardVoiceProblems(problems, line, options.surface, fromSource);
  for (const [phrase] of text.matchAll(commentary)) {
    problems.add(
      `Cut the trailing commentary “${phrase.trim()}” and keep the concrete action or result.`,
    );
  }
  addPatternProblems(
    problems,
    line,
    vocabularyPattern,
    fromSource,
    (phrase) => `Replace “${phrase}” with a plain word or name the specific work or result.`,
  );
  return [...problems, ...resumeProblems(line, options.surface, fromSource)];
}

export function proseSlopProblem(text: string, options: ProseOptions): string | null {
  return proseSlopProblems(text, options)[0] ?? null;
}
