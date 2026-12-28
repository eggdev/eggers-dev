export type ProseSurface =
  | 'resume-bullet'
  | 'resume-summary'
  | 'linkedin'
  | 'hiring-manager-note'
  | 'prep-answer'
  | 'prep-question-to-ask';

type ProseOptions = { readonly surface: ProseSurface; readonly sources?: ReadonlyArray<string> };

export const plainProseInstruction =
  'Use plain engineering prose and name the actual work or result. Use periods or commas in place of em dashes. Skip decorative emoji, stock contrasts such as “Not just X, but Y”, and trailing commentary such as “, highlighting the importance of”. Avoid filler like leveraged, spearheaded, streamlined, robust, seamless, orchestrated, fostered, delve, and cutting-edge. Keep exact names and factual qualifiers from the sources.';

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
  'in order to',
  'due to the fact that',
  "here's the thing",
  'let me be clear',
  'I hope this helps',
  'feel free to reach out',
  'I am excited to',
  'I am thrilled to',
  'I would be thrilled',
];

const word = String.raw`[\p{L}\p{M}\p{N}_]`;
const whole = (phrase: string) => `(?<!${word})(?:${phrase})(?!${word})`;
const vocabularyPattern = new RegExp(whole(vocabulary.join('|')), 'giu');
const fillerPattern = new RegExp(whole(filler.join('|')), 'giu');
const contrasts = [
  [/\bnot just\b[^.!?;]*?\bbut\b/iu, 'not just … but'],
  [/\bnot only\b[^.!?;]*?\bbut\b/iu, 'not only … but'],
  [/\bisn't just\b[^.!?;]*?(?:[.!?;]\s*)?\bit's\b/iu, "isn't just … it's"],
  [/\bmore than just\b/iu, 'more than just'],
  [/\bthe question isn't\b[^.!?;]*?[,.:;—]\s*it's\b/iu, "the question isn't … it's"],
] satisfies ReadonlyArray<readonly [RegExp, string]>;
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
  for (const [phrase] of line.matchAll(fillerPattern)) {
    if (!fromSource(phrase)) {
      problems.add(`Remove the filler “${phrase}” and state the fact directly.`);
    }
  }
  if (
    options.surface === 'linkedin' &&
    /\bserves as\b(?! a testament\b)/iu.test(line) &&
    !fromSource('serves as')
  ) {
    problems.add('Replace “serves as” with a direct description of what it does.');
  }
  for (const [phrase] of text.matchAll(commentary)) {
    problems.add(
      `Cut the trailing commentary “${phrase.trim()}” and keep the concrete action or result.`,
    );
  }
  for (const [phrase] of line.matchAll(vocabularyPattern)) {
    if (!fromSource(phrase)) {
      problems.add(`Replace “${phrase}” with a plain word or name the specific work or result.`);
    }
  }
  return [...problems, ...resumeProblems(line, options.surface, fromSource)];
}

export function proseSlopProblem(text: string, options: ProseOptions): string | null {
  return proseSlopProblems(text, options)[0] ?? null;
}
