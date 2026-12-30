/**
 * Deterministic sanitization and validation for references and visitor
 * introduction requests. All visitor input is untrusted data.
 */

export const referencesLimits = {
  name: 120,
  title: 160,
  employer: 160,
  email: 254,
  requesterName: 120,
  companyRole: 160,
  contextMessage: 500,
} as const;

const scriptOrStyleBlock = /<(?:script|style)\b[^>]*>[\s\S]*?<\/(?:script|style)>/giu;
const htmlTagPattern = /<\/?[a-z!][^>]*>?/giu;
const angleBrackets = /[<>]/gu;

const emailLocalPattern = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/iu;
const emailDomainLabel = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/iu;
const emailTldPattern = /^[a-z]{2,}$/iu;

const htmlEntities: Readonly<globalThis.Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function isInvisibleOrBidiCode(code: number): boolean {
  return (
    (code >= 0x7f && code <= 0x9f) ||
    (code >= 0x20_0b && code <= 0x20_0f) ||
    (code >= 0x20_28 && code <= 0x20_2f) ||
    (code >= 0x20_60 && code <= 0x20_6f) ||
    code === 0xfe_ff
  );
}

function isControlCode(code: number, allowNewline: boolean): boolean {
  if (allowNewline && code === 0x0a) {
    return false;
  }
  return code <= 0x1f || isInvisibleOrBidiCode(code);
}

function hasAnyControlCode(value: string): boolean {
  for (const ch of value) {
    const code = ch.codePointAt(0);
    if (code !== undefined && isControlCode(code, false)) {
      return true;
    }
  }
  return false;
}

function stripControlCodes(value: string, options: { readonly multiline: boolean }): string {
  let out = '';
  for (const ch of value) {
    const code = ch.codePointAt(0);
    if (code === undefined) {
      continue;
    }
    if (options.multiline) {
      if (code === 0x09) {
        out += ' ';
      } else if (!isControlCode(code, true)) {
        out += ch;
      }
    } else if (isControlCode(code, false)) {
      out += ' ';
    } else {
      out += ch;
    }
  }
  return out;
}

/** Escapes HTML special characters for safe text rendering. */
export function escapeHtml(value: string): string {
  return value.replaceAll(/[&<>"']/gu, (ch) => htmlEntities[ch] ?? ch);
}

/**
 * Strips HTML tags (including `<script>` / `<style>` bodies and stray angle
 * brackets) and removes control / invisible bidi characters.
 */
export function stripHtmlAndControls(
  raw: string,
  options: { readonly multiline?: boolean } = {},
): string {
  const withoutBlocks = raw.replaceAll(scriptOrStyleBlock, ' ');
  const withoutTags = withoutBlocks.replaceAll(htmlTagPattern, ' ').replaceAll(angleBrackets, '');
  if (options.multiline) {
    const normalized = withoutTags.replaceAll('\r\n', '\n').replaceAll('\r', '\n');
    return stripControlCodes(normalized, { multiline: true })
      .split('\n')
      .map((line) => line.replace(/[ \f\v]+$/u, ''))
      .join('\n')
      .replaceAll(/\n{3,}/gu, '\n\n')
      .trim();
  }
  return stripControlCodes(withoutTags, { multiline: false }).replaceAll(/\s+/gu, ' ').trim();
}

function isValidEmailLocal(local: string): boolean {
  return (
    local.length > 0 &&
    local.length <= 64 &&
    !local.startsWith('.') &&
    !local.endsWith('.') &&
    !local.includes('..') &&
    emailLocalPattern.test(local)
  );
}

function isValidEmailDomain(domain: string): boolean {
  if (domain.length < 3 || domain.length > 253 || !domain.includes('.')) {
    return false;
  }
  const labels = domain.split('.');
  const tld = labels.at(-1) ?? '';
  return (
    labels.length >= 2 &&
    emailTldPattern.test(tld) &&
    labels.every((label) => label.length > 0 && label.length <= 63 && emailDomainLabel.test(label))
  );
}

/**
 * Validates and normalizes an email address. Rejects CR/LF/control characters,
 * angle brackets, spaces, invalid local parts, and malformed domains.
 */
export function validateEmail(raw: string): string | undefined {
  if (hasAnyControlCode(raw) || /[<>"'\s,;:()[\]\\]/u.test(raw.trim())) {
    return undefined;
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized.length < 3 || normalized.length > referencesLimits.email) {
    return undefined;
  }
  const parts = normalized.split('@');
  if (parts.length !== 2) {
    return undefined;
  }
  const [local = '', domain = ''] = parts;
  return isValidEmailLocal(local) && isValidEmailDomain(domain) ? normalized : undefined;
}

export type SanitizedReference = {
  readonly name: string;
  readonly title: string;
  readonly employer: string;
  readonly email: string;
};

export type ValidationResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly problem: string };

/** Validates and sanitizes an owner-managed reference record. */
export function validateReferenceFields(input: {
  readonly name: string;
  readonly title: string;
  readonly employer: string;
  readonly email: string;
}): ValidationResult<SanitizedReference> {
  if (input.name.length > referencesLimits.name) {
    return { ok: false, problem: `Use at most ${referencesLimits.name} characters for the name.` };
  }
  if (input.title.length > referencesLimits.title) {
    return {
      ok: false,
      problem: `Use at most ${referencesLimits.title} characters for the title.`,
    };
  }
  if (input.employer.length > referencesLimits.employer) {
    return {
      ok: false,
      problem: `Use at most ${referencesLimits.employer} characters for the employer.`,
    };
  }
  const name = stripHtmlAndControls(input.name);
  const title = stripHtmlAndControls(input.title);
  const employer = stripHtmlAndControls(input.employer);
  const email = validateEmail(input.email);

  if (!name) {
    return { ok: false, problem: 'Enter the reference name.' };
  }
  if (!title) {
    return { ok: false, problem: 'Enter the reference title.' };
  }
  if (!employer) {
    return { ok: false, problem: 'Enter the reference employer.' };
  }
  if (!email) {
    return { ok: false, problem: 'Enter a valid email address such as name@example.com.' };
  }
  return { ok: true, value: { name, title, employer, email } };
}

export type SanitizedIntroRequest = {
  readonly referenceId: string;
  readonly requesterName: string;
  readonly requesterEmail: string;
  readonly requesterCompanyRole: string;
  readonly contextMessage: string;
};

/**
 * Validates and sanitizes an untrusted visitor introduction request.
 * Enforces required fields, strict email validation, HTML/control stripping,
 * and length caps (500 chars max for context message).
 */
export function validateIntroRequest(input: {
  readonly referenceId: string;
  readonly requesterName: string;
  readonly requesterEmail: string;
  readonly requesterCompanyRole?: string | null | undefined;
  readonly contextMessage?: string | null | undefined;
}): ValidationResult<SanitizedIntroRequest> {
  const referenceId = stripHtmlAndControls(input.referenceId);
  if (!referenceId || referenceId.length > 120) {
    return { ok: false, problem: 'Choose a valid reference and try again.' };
  }
  const rawName = input.requesterName;
  if (rawName.length > referencesLimits.requesterName) {
    return {
      ok: false,
      problem: `Enter a name of at most ${referencesLimits.requesterName} characters.`,
    };
  }
  const requesterName = stripHtmlAndControls(rawName);
  if (!requesterName) {
    return { ok: false, problem: 'Enter your name.' };
  }
  const requesterEmail = validateEmail(input.requesterEmail);
  if (!requesterEmail) {
    return { ok: false, problem: 'Enter a valid email address such as name@example.com.' };
  }
  const rawCompanyRole = input.requesterCompanyRole ?? '';
  if (rawCompanyRole.length > referencesLimits.companyRole) {
    return {
      ok: false,
      problem: `Enter a company or role of at most ${referencesLimits.companyRole} characters.`,
    };
  }
  const requesterCompanyRole = stripHtmlAndControls(rawCompanyRole);
  const rawContext = input.contextMessage ?? '';
  if (rawContext.length > referencesLimits.contextMessage) {
    return {
      ok: false,
      problem: `Keep your note to at most ${referencesLimits.contextMessage} characters.`,
    };
  }
  const contextMessage = stripHtmlAndControls(rawContext, { multiline: true });
  if (contextMessage.length > referencesLimits.contextMessage) {
    return {
      ok: false,
      problem: `Keep your note to at most ${referencesLimits.contextMessage} characters.`,
    };
  }
  return {
    ok: true,
    value: {
      referenceId,
      requesterName,
      requesterEmail,
      requesterCompanyRole,
      contextMessage,
    },
  };
}
