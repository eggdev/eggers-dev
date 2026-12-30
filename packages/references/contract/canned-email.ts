import * as Sanitize from '@repo/references/contract/sanitize';

/**
 * Fixed-template canned introduction email renderer.
 *
 * Slots only — no LLM drafting, no arbitrary template interpolation.
 * Visitor-supplied context is rendered strictly inside a quoted untrusted
 * data block so it cannot alter the surrounding template structure.
 */

export const introFromEmail = 'brendan@eggers.dev';
export const untrustedNoteHeader = '> Visitor note (untrusted, for your read only):';
export const untrustedNoteDivider = '> ---';

export type CannedIntroEmail = {
  readonly from: string;
  readonly to: string;
  readonly cc: string;
  readonly subject: string;
  readonly body: string;
};

export type CannedIntroEmailInput = {
  readonly ownerFirstName?: string | undefined;
  readonly referenceName: string;
  readonly referenceEmail: string;
  readonly requesterName: string;
  readonly requesterEmail: string;
  readonly requesterCompanyRole?: string | undefined;
  readonly contextMessage?: string | undefined;
};

export type CannedEmailResult =
  | { readonly ok: true; readonly email: CannedIntroEmail }
  | { readonly ok: false; readonly problem: string };

function quoteUntrustedLines(lines: ReadonlyArray<string>): string {
  return [untrustedNoteHeader, untrustedNoteDivider, ...lines.map((line) => `> ${line}`)].join(
    '\n',
  );
}

/**
 * Renders Brendan's fixed introduction email from validated slots.
 * Fails closed when either email address or required name is invalid.
 */
export function renderCannedIntroEmail(input: CannedIntroEmailInput): CannedEmailResult {
  const referenceEmail = Sanitize.validateEmail(input.referenceEmail);
  if (!referenceEmail) {
    return { ok: false, problem: 'Reference email is missing or invalid.' };
  }
  const requesterEmail = Sanitize.validateEmail(input.requesterEmail);
  if (!requesterEmail) {
    return { ok: false, problem: 'Requester email is missing or invalid.' };
  }

  const referenceName = Sanitize.stripHtmlAndControls(input.referenceName).slice(
    0,
    Sanitize.referencesLimits.name,
  );
  const requesterName = Sanitize.stripHtmlAndControls(input.requesterName).slice(
    0,
    Sanitize.referencesLimits.requesterName,
  );
  const ownerFirstName =
    Sanitize.stripHtmlAndControls(input.ownerFirstName ?? '').slice(0, 60) || 'Brendan';

  if (!referenceName) {
    return { ok: false, problem: 'Reference name is missing.' };
  }
  if (!requesterName) {
    return { ok: false, problem: 'Requester name is missing.' };
  }

  const companyRole = Sanitize.stripHtmlAndControls(input.requesterCompanyRole ?? '').slice(
    0,
    Sanitize.referencesLimits.companyRole,
  );
  const contextMessage = Sanitize.stripHtmlAndControls(input.contextMessage ?? '', {
    multiline: true,
  }).slice(0, Sanitize.referencesLimits.contextMessage);

  const untrustedLines: string[] = [];
  if (companyRole) {
    untrustedLines.push(`Affiliation: ${companyRole}`);
  }
  if (contextMessage) {
    untrustedLines.push(...contextMessage.split('\n'));
  }

  const paragraphs = [
    `Hi ${referenceName},`,
    `I'd like to introduce you to ${requesterName}, who requested an introduction via eggers.dev. I've copied ${requesterName} here so you two can connect directly if you're open to it.`,
    ...(untrustedLines.length > 0 ? [quoteUntrustedLines(untrustedLines)] : []),
    `Best,\n${ownerFirstName}`,
  ];

  return {
    ok: true,
    email: {
      from: introFromEmail,
      to: referenceEmail,
      cc: requesterEmail,
      subject: `Introduction: ${requesterName} and ${referenceName}`,
      body: paragraphs.join('\n\n'),
    },
  };
}
