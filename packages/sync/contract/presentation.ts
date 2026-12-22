import type { RecordDeclaration, RecordFields } from '@repo/sync/contract/record';

/**
 * Co-located presentation contracts pair each domain record with its spatial
 * archetype, leading decision facts, direct-manipulation affordances, and
 * deliberately deleted chrome. `kind: 'presentation'` keeps these declarations
 * out of the wire manifest (`contract.json`).
 */

export const archetypeIds = [
  'triage-stream',
  'focus-surface',
  'live-instrument',
  'direct-canvas',
  'headerless-conversation',
  'focused-flow',
] as const;

export type ArchetypeId = (typeof archetypeIds)[number];

export type DirectEditSpec<Field extends string = string> = {
  readonly field: Field;
  readonly affordance: string;
  readonly command?: string;
};

export type ChromeBudget = {
  readonly desktopMaxRatio: number;
  readonly mobileMaxRatio: number;
};

export type PresentationDeclaration<
  RecordName extends string = string,
  Field extends string = string,
> = {
  readonly kind: 'presentation';
  readonly record: RecordName;
  readonly archetype: ArchetypeId;
  readonly lead: ReadonlyArray<Field>;
  readonly secondary: ReadonlyArray<Field>;
  readonly directEdits: ReadonlyArray<DirectEditSpec<Field>>;
  readonly chromeDeleted: ReadonlyArray<string>;
  readonly detailOpensAs: {
    readonly web: string;
    readonly native: string;
  };
  readonly specimen?: string;
  readonly chromeBudget?: ChromeBudget;
};

const knownArchetypes = new Set<string>(archetypeIds);

function validateBudget(budget: ChromeBudget | undefined, recordName: string) {
  if (!budget) {
    return;
  }
  for (const [label, value] of [
    ['desktopMaxRatio', budget.desktopMaxRatio],
    ['mobileMaxRatio', budget.mobileMaxRatio],
  ] as const) {
    if (!(value > 0 && value <= 1)) {
      throw new Error(
        `Presentation for ${recordName} has ${label}=${value}. Keep chrome ratios in (0, 1].`,
      );
    }
  }
}

/**
 * Declares how a record presents itself across web and native surfaces.
 * Every field name in `lead`, `secondary`, and `directEdits` is checked
 * against the record's declared fields at compile time.
 */
export function presentation<const Name extends string, const F extends RecordFields>(
  of: RecordDeclaration<Name, F>,
  definition: {
    readonly archetype: ArchetypeId;
    readonly lead: ReadonlyArray<keyof F & string>;
    readonly secondary: ReadonlyArray<keyof F & string>;
    readonly directEdits: ReadonlyArray<DirectEditSpec<keyof F & string>>;
    readonly chromeDeleted: ReadonlyArray<string>;
    readonly detailOpensAs: {
      readonly web: string;
      readonly native: string;
    };
    readonly specimen?: string;
    readonly chromeBudget?: ChromeBudget;
  },
): PresentationDeclaration<Name, keyof F & string> {
  if (!knownArchetypes.has(definition.archetype)) {
    throw new Error(
      `Presentation for ${of.name} uses unknown archetype "${String(definition.archetype)}". Use one of: ${archetypeIds.join(', ')}.`,
    );
  }
  if (definition.lead.length === 0) {
    throw new Error(
      `Presentation for ${of.name} has an empty \`lead\` list. Name at least one decision-changing field.`,
    );
  }
  if (definition.chromeDeleted.length === 0) {
    throw new Error(
      `Presentation for ${of.name} has an empty \`chromeDeleted\` list. Run a subtraction pass and name removed chrome.`,
    );
  }
  validateBudget(definition.chromeBudget, of.name);

  return Object.freeze({
    kind: 'presentation' as const,
    record: of.name,
    archetype: definition.archetype,
    lead: Object.freeze([...definition.lead]),
    secondary: Object.freeze([...definition.secondary]),
    directEdits: Object.freeze(definition.directEdits.map((edit) => Object.freeze({ ...edit }))),
    chromeDeleted: Object.freeze([...definition.chromeDeleted]),
    detailOpensAs: Object.freeze({ ...definition.detailOpensAs }),
    ...(definition.specimen === undefined ? {} : { specimen: definition.specimen }),
    ...(definition.chromeBudget === undefined
      ? {}
      : { chromeBudget: Object.freeze({ ...definition.chromeBudget }) }),
  });
}

/** Type guard identifying a `presentation()` declaration. */
export function isPresentation(value: unknown): value is PresentationDeclaration {
  return (
    typeof value === 'object' &&
    value !== null &&
    Reflect.get(value, 'kind') === 'presentation' &&
    typeof Reflect.get(value, 'record') === 'string' &&
    knownArchetypes.has(String(Reflect.get(value, 'archetype')))
  );
}
