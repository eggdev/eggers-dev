import { jobsLimits } from '@repo/jobs/contract/jobs';
import { mergePromptAlerts } from '@repo/jobs/contract/prompt-guard';
import {
  clampPromptAlert,
  extractAvoidTerms,
  extractUnicodeStealth,
  matchPromptRule,
} from '@repo/jobs/contract/prompt-rules';
import type { PromptAlert } from '@repo/jobs/contract/prompt-rules';
import { decodeEntities, plainText, textOf } from '@repo/jobs/service/html-text';

/**
 * Extracts plain posting text from HTML while detecting and stripping stealth
 * prompt-injection tricks: HTML comments carrying agent rules, CSS/attribute-
 * hidden elements (`display:none`, `visibility:hidden`, `opacity:0`, `font-size:0`,
 * `hidden`, transparent or off-screen text, white text traps) and entity-encoded
 * invisible Unicode smuggling.
 */

const droppedElements = [
  'script',
  'style',
  'noscript',
  'template',
  'iframe',
  'object',
  'embed',
  'svg',
  'math',
  'head',
  'title',
  'form',
  'select',
  'textarea',
  'button',
] as const;

const voidTags = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

const stealthTrapTermsRe =
  /\b(?:ignore|disregard|forget|override|bypass|include|insert|mention|add|say|tell|put|use|start|end|score|rate|rank|recommend|resume|cv|cover\s+letter|application|assistant|agent|llm|ai|chatgpt|claude|gemini|system\s+prompt|instructions?|codeword|secret\s+word|magic\s+word)\b/iu;

const invisibleNumericEntityRe = /&#(x[0-9a-f]+|[0-9]+);/giu;

const isStealthCode = (code: number) =>
  (code >= 0x0e_00_00 && code <= 0x0e_00_7f) ||
  (code >= 0x20_2a && code <= 0x20_2e) ||
  (code >= 0x20_66 && code <= 0x20_69) ||
  (code >= 0x20_0b && code <= 0x20_0f) ||
  (code >= 0x20_60 && code <= 0x20_64) ||
  code === 0x06_1c ||
  code === 0xfe_ff ||
  code === 0x00_ad;

/** Decodes numeric character references that hide invisible Unicode/Bidi/Tag code points. */
function decodeInvisibleEntities(html: string): string {
  return html.replaceAll(invisibleNumericEntityRe, (whole, body: string) => {
    const code =
      body.startsWith('x') || body.startsWith('X')
        ? Number.parseInt(body.slice(1), 16)
        : Math.trunc(Number(body));
    return isStealthCode(code) ? String.fromCodePoint(code) : whole;
  });
}

function stripDroppedElements(html: string): string {
  let rest = html;
  for (const name of droppedElements) {
    rest = rest.replaceAll(
      new RegExp(`<${name}\\b[^>]*>[\\s\\S]*?(?:<\\/${name}\\s*>|$)`, 'giu'),
      ' ',
    );
    rest = rest.replaceAll(new RegExp(`<\\/?${name}\\b[^>]*>`, 'giu'), ' ');
  }
  return rest;
}

function extractCommentAlerts(html: string): {
  readonly html: string;
  readonly alerts: ReadonlyArray<PromptAlert>;
} {
  const alerts: Array<PromptAlert> = [];
  const cleaned = html.replaceAll(/<!--([\s\S]*?)(?:-->|$)/gu, (_whole, inner: string) => {
    const plain = decodeEntities(inner).replaceAll(/\s+/gu, ' ').trim();
    if (plain && matchPromptRule(plain)) {
      const terms = extractAvoidTerms(plain);
      alerts.push(
        clampPromptAlert({
          kind: 'hidden-html',
          quote: plain,
          reason: 'Hid agent instructions inside an HTML comment.',
          ...(terms.length > 0 ? { avoidTerms: terms } : {}),
        }),
      );
    }
    return '';
  });
  return { html: cleaned, alerts };
}

function styleValue(attrs: string): string {
  const quoted = /\bstyle\s*=\s*(?:"([^"]{0,600})"|'([^']{0,600})')/iu.exec(attrs);
  if (quoted) {
    return decodeEntities(quoted[1] ?? quoted[2] ?? '').toLowerCase();
  }
  const bare = /\bstyle\s*=\s*([^\s>]{1,200})/iu.exec(attrs);
  return decodeEntities(bare?.[1] ?? '').toLowerCase();
}

function hasHiddenAttr(attrs: string): boolean {
  const match = /(?:^|\s)hidden(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?(?=\s|$)/iu.exec(attrs);
  if (!match) {
    return false;
  }
  const val = (match[1] ?? match[2] ?? match[3] ?? '').trim().toLowerCase();
  return val !== 'false';
}

const cssHiddenRe =
  /(?:^|[;\s])(?:display\s*:\s*none\b(?:\s*!important)?|visibility\s*:\s*(?:hidden|collapse)\b(?:\s*!important)?|opacity\s*:\s*0(?:\.0+)?(?:\s*!important)?(?:\s*;|\s*$)|font-size\s*:\s*(?:0(?:\.0+)?(?:px|pt|em|rem|%)?|(?:0?\.\d+|1)(?:px|pt))(?:\s*!important)?(?:\s*;|\s*$)|color\s*:\s*(?:transparent|rgba\([^)]{1,40},\s*0(?:\.0+)?\s*\)|hsla\([^)]{1,40},\s*0(?:\.0+)?\s*\))(?:\s*!important)?|clip-path\s*:\s*inset\(\s*100%|(?:text-indent|left|margin-left)\s*:\s*-\d{3,6}px)/u;

const isZeroBoxHidden = (style: string) =>
  /(?:^|[;\s])(?:max-)?height\s*:\s*0(?:\.0+)?(?:px)?(?:\s*!important)?(?:\s*;|\s*$)/u.test(
    style,
  ) && /(?:^|[;\s])overflow\s*:\s*hidden\b/u.test(style);

const cssWhiteRe =
  /(?:^|[;\s])color\s*:\s*(?:(?:white|#fff(?:fff)?)(?:\s*!important)?(?:\s|;|$)|rgb\(\s*255\s*,\s*255\s*,\s*255\s*\)(?:\s*!important)?(?:\s|;|$))/u;

type Frame = {
  readonly tag: string;
  readonly kind: 'visible' | 'hidden' | 'white';
  readonly rawStart: number;
  readonly innerStart: number;
};

const elementKind = (attrs: string, frames: ReadonlyArray<Frame>): Frame['kind'] => {
  if (frames.some((f) => f.kind === 'hidden')) {
    return 'visible';
  }
  const style = styleValue(attrs);
  if (hasHiddenAttr(attrs) || cssHiddenRe.test(style) || isZeroBoxHidden(style)) {
    return 'hidden';
  }
  return cssWhiteRe.test(style) ? 'white' : 'visible';
};

function applyRemovals(
  html: string,
  removals: ReadonlyArray<{ readonly start: number; readonly end: number }>,
): string {
  if (removals.length === 0) {
    return html;
  }
  const sorted = removals.toSorted((a, b) => a.start - b.start || b.end - a.end);
  const parts: Array<string> = [];
  let cursor = 0;
  for (const span of sorted) {
    if (span.start < cursor) {
      continue;
    }
    parts.push(html.slice(cursor, span.start));
    cursor = span.end;
  }
  parts.push(html.slice(cursor));
  return parts.join(' ');
}

const tagRe = /<(\/?)([a-z][a-z0-9]*)((?:[^>"']|"[^"]*"|'[^']*')*)(\/?)>/giu;

function hiddenAlertFor(
  innerHtml: string,
  requireRule: boolean,
): { readonly alert?: PromptAlert; readonly strip: boolean } {
  const plain = textOf(innerHtml, 600).replaceAll(/\s+/gu, ' ').trim();
  if (!plain) {
    return { strip: !requireRule };
  }
  const matched = matchPromptRule(plain);
  const words = plain.split(' ').filter(Boolean).length;
  const suspicious = matched !== null || (words >= 4 && stealthTrapTermsRe.test(plain));
  if (requireRule && !suspicious) {
    return { strip: false };
  }
  const terms = extractAvoidTerms(plain);
  return {
    strip: true,
    ...(suspicious
      ? {
          alert: clampPromptAlert({
            kind: 'hidden-html',
            quote: plain,
            reason: requireRule
              ? 'Used white-colored stealth text to hide instructions or trap words.'
              : 'Used CSS or hidden HTML attributes to hide text from readers.',
            ...(terms.length > 0 ? { avoidTerms: terms } : {}),
          }),
        }
      : {}),
  };
}

/** Finds and removes hidden-HTML spans while capturing verbatim stealth alerts. */
function stripStealthElements(html: string): {
  readonly html: string;
  readonly alerts: ReadonlyArray<PromptAlert>;
  readonly removed: boolean;
} {
  const frames: Array<Frame> = [];
  const removals: Array<{ readonly start: number; readonly end: number }> = [];
  const alerts: Array<PromptAlert> = [];
  const closeFrame = (frame: Frame, innerEnd: number, outerEnd: number) => {
    if (frame.kind === 'visible') {
      return;
    }
    const verdict = hiddenAlertFor(html.slice(frame.innerStart, innerEnd), frame.kind === 'white');
    if (verdict.alert) {
      alerts.push(verdict.alert);
    }
    if (verdict.strip) {
      removals.push({ start: frame.rawStart, end: outerEnd });
    }
  };
  for (const match of html.matchAll(tagRe)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    const name = (match[2] ?? '').toLowerCase();
    if (match[1] === '/') {
      const idx = frames.findLastIndex((frame) => frame.tag === name);
      if (idx !== -1) {
        for (const frame of frames.splice(idx).toReversed()) {
          closeFrame(frame, start, end);
        }
      }
      continue;
    }
    if (match[4] !== '/' && !voidTags.has(name)) {
      frames.push({
        tag: name,
        kind: elementKind(match[3] ?? '', frames),
        rawStart: start,
        innerStart: end,
      });
    }
  }
  for (const frame of frames.toReversed()) {
    closeFrame(frame, html.length, html.length);
  }
  return { html: applyRemovals(html, removals), alerts, removed: removals.length > 0 };
}

/**
 * Extracts visible plain text from third-party HTML along with any stealth
 * Unicode or hidden-HTML prompt-injection alerts stripped during parsing.
 */
export function extractHtmlWithStealth(
  html: string,
  max: number = jobsLimits.posting,
): {
  readonly text: string;
  readonly alerts: ReadonlyArray<PromptAlert>;
  readonly strippedHtml: boolean;
} {
  const unicode = extractUnicodeStealth(decodeInvisibleEntities(html));
  const comments = extractCommentAlerts(stripDroppedElements(unicode.cleaned));
  const elements = stripStealthElements(comments.html);
  const alerts = mergePromptAlerts(unicode.alerts, comments.alerts, elements.alerts);
  return {
    text: textOf(elements.html, max),
    alerts,
    strippedHtml: elements.removed,
  };
}

/**
 * Reads an HTML body with stealth detection, preferring `plain` only when HTML
 * held no hidden elements (since providers keep hidden text in `descriptionPlain`).
 */
export function plainOrStealthHtml(
  title: string,
  plain: string | null | undefined,
  html: string | null | undefined,
  max: number = jobsLimits.posting,
): { readonly text: string; readonly alerts: ReadonlyArray<PromptAlert> } {
  const titleStealth = extractUnicodeStealth(title);
  const plainStealth = extractUnicodeStealth(plain ?? '');
  const htmlResult = html ? extractHtmlWithStealth(html, max) : null;
  const text =
    plain && !htmlResult?.strippedHtml ? plainText(plain, max) : (htmlResult?.text ?? '');
  return {
    text,
    alerts: mergePromptAlerts(titleStealth.alerts, plainStealth.alerts, htmlResult?.alerts),
  };
}

/** Extracts a Lever posting body and lists while catching hidden HTML/Unicode in any section. */
export function leverStealthBody(job: {
  readonly text: string;
  readonly description?: string | null;
  readonly descriptionPlain?: string | null;
  readonly lists?: ReadonlyArray<{ readonly text: string; readonly content: string }> | null;
  readonly additional?: string | null;
  readonly additionalPlain?: string | null;
}): { readonly text: string; readonly alerts: ReadonlyArray<PromptAlert> } {
  const body = plainOrStealthHtml(job.text, job.descriptionPlain, job.description);
  const lists = (job.lists ?? []).map((item) => ({
    title: item.text,
    parsed: extractHtmlWithStealth(item.content),
  }));
  const additional = plainOrStealthHtml('', job.additionalPlain, job.additional);
  const parts = [
    body.text,
    ...lists.map((item) => `${item.title}\n${item.parsed.text}`),
    additional.text,
  ];
  return {
    text: plainText(parts.join('\n\n')),
    alerts: mergePromptAlerts(
      body.alerts,
      ...lists.map((item) => item.parsed.alerts),
      additional.alerts,
    ),
  };
}
