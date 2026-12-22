import * as Bank from '@repo/bank/contract/bank';
import * as RoleKind from '@repo/bank/contract/role-kind';
import * as Suggestions from '@repo/bank/contract/suggestions';

import type { ToolDefinition } from '@/mcp/protocol';

const stringSchema = { type: 'string' };
const boolSchema = { type: 'boolean' };

export const bankToolDefinitions: ReadonlyArray<ToolDefinition> = [
  {
    name: 'get_profile',
    description:
      'Read the full owner profile, including private contact details, voice, headline, pitch, links, and search settings.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'update_profile',
    description:
      'Update one or more fields on the owner profile through profile/edit. Omitted fields keep their current values.',
    inputSchema: {
      type: 'object',
      properties: {
        name: stringSchema,
        headline: stringSchema,
        pitch: stringSchema,
        howIWork: stringSchema,
        voice: stringSchema,
        email: stringSchema,
        phone: stringSchema,
        place: stringSchema,
        links: {
          type: 'array',
          items: {
            type: 'object',
            properties: { label: stringSchema, url: stringSchema },
            required: ['label', 'url'],
            additionalProperties: false,
          },
        },
        searchTitle: stringSchema,
        searchDescription: stringSchema,
        previewImage: stringSchema,
        showInSearch: boolSchema,
      },
      additionalProperties: false,
    },
  },
  {
    name: 'get_bank',
    description:
      'Read the full owner knowledge bank with record IDs, private fields, technologies, education, certifications, writing-coach suggestions, and computed coach warnings.',
    inputSchema: {
      type: 'object',
      properties: {
        roleId: {
          type: 'string',
          description: 'Optional role ID to filter projects, facts, technologies, and suggestions.',
        },
        includePrivate: {
          type: 'boolean',
          description: 'Defaults to true (owner view). Set false to hide private records.',
        },
        includeDismissedTech: {
          type: 'boolean',
          description: 'Defaults to false. Set true to include dismissed technology records.',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'manage_role',
    description:
      'Add, edit, or delete a career role or side project via bank/add-role, bank/edit-role, or bank/delete-role. Deleting removes its projects, facts, technologies, and suggestions from live tables and writes deletions to the sync event log.',
    inputSchema: {
      type: 'object',
      properties: {
        operation: { type: 'string', enum: ['add', 'edit', 'delete'] },
        id: stringSchema,
        kind: { type: 'string', enum: [...RoleKind.roleKinds] },
        employer: stringSchema,
        website: stringSchema,
        title: stringSchema,
        standardTitle: stringSchema,
        location: stringSchema,
        legalName: stringSchema,
        resumeRole: { type: 'string', enum: ['', 'primary', 'concurrent', 'early', 'omit'] },
        start: { type: 'string', description: 'YYYY-MM or empty string.' },
        end: { type: 'string', description: 'YYYY-MM or empty string for current role.' },
        private: boolSchema,
      },
      required: ['operation'],
      additionalProperties: false,
    },
  },
  {
    name: 'manage_project',
    description:
      'Add, edit, or delete a project via bank/add-project, bank/edit-project, or bank/delete-project. Note the discriminator is `operation` so `action` sets the CARL Action field.',
    inputSchema: {
      type: 'object',
      properties: {
        operation: { type: 'string', enum: ['add', 'edit', 'delete'] },
        id: stringSchema,
        roleId: { type: 'string', description: 'Role ID, or empty string for no employer.' },
        name: stringSchema,
        context: stringSchema,
        action: stringSchema,
        result: stringSchema,
        learning: stringSchema,
        teamSize: stringSchema,
        partners: stringSchema,
        reach: stringSchema,
        active: boolSchema,
        private: boolSchema,
      },
      required: ['operation'],
      additionalProperties: false,
    },
  },
  {
    name: 'manage_fact',
    description:
      'Add, edit, or delete a bank fact via bank/add-fact, bank/edit-fact, or bank/delete-fact. Editing tier alone preserves the existing text.',
    inputSchema: {
      type: 'object',
      properties: {
        operation: { type: 'string', enum: ['add', 'edit', 'delete'] },
        id: stringSchema,
        projectId: stringSchema,
        text: stringSchema,
        tier: { type: 'string', enum: ['', 'impact', 'architecture', 'implementation', 'ops'] },
        private: boolSchema,
      },
      required: ['operation'],
      additionalProperties: false,
    },
  },
  {
    name: 'manage_education',
    description:
      'Add, edit, or delete an education record via bank/add-education, bank/edit-education, or bank/delete-education.',
    inputSchema: {
      type: 'object',
      properties: {
        operation: { type: 'string', enum: ['add', 'edit', 'delete'] },
        id: stringSchema,
        school: stringSchema,
        degree: stringSchema,
        field: stringSchema,
        start: { type: 'string', description: 'YYYY-MM or empty string.' },
        end: { type: 'string', description: 'YYYY-MM or empty string.' },
        honors: stringSchema,
        private: boolSchema,
      },
      required: ['operation'],
      additionalProperties: false,
    },
  },
  {
    name: 'manage_certification',
    description:
      'Add, edit, or delete a certification record via bank/add-certification, bank/edit-certification, or bank/delete-certification.',
    inputSchema: {
      type: 'object',
      properties: {
        operation: { type: 'string', enum: ['add', 'edit', 'delete'] },
        id: stringSchema,
        name: stringSchema,
        issuer: stringSchema,
        year: { type: 'string', description: 'YYYY or empty string.' },
        expires: { type: 'string', description: 'YYYY-MM or empty string.' },
        link: stringSchema,
        private: boolSchema,
      },
      required: ['operation'],
      additionalProperties: false,
    },
  },
  {
    name: 'mark_private',
    description:
      'Toggle the private flag on a role, project, fact, education, or certification via bank/mark-private.',
    inputSchema: {
      type: 'object',
      properties: {
        record: { type: 'string', enum: [...Bank.bankKinds] },
        id: stringSchema,
        private: boolSchema,
      },
      required: ['record', 'id', 'private'],
      additionalProperties: false,
    },
  },
  {
    name: 'manage_technology',
    description:
      'Add (confirmed), confirm (suggested -> confirmed), dismiss (suggested -> dismissed), or remove (confirmed -> dismissed) a technology on a project. For confirm/dismiss/remove pass either `id` or both `projectId` and `name`.',
    inputSchema: {
      type: 'object',
      properties: {
        operation: { type: 'string', enum: ['add', 'confirm', 'dismiss', 'remove'] },
        id: stringSchema,
        projectId: stringSchema,
        name: stringSchema,
      },
      required: ['operation'],
      additionalProperties: false,
    },
  },
  {
    name: 'manage_suggestion',
    description:
      'Request, accept, or dismiss a writing-coach wording suggestion via bank/suggest-wording, bank/accept-suggestion, or bank/dismiss-suggestion.',
    inputSchema: {
      type: 'object',
      properties: {
        operation: { type: 'string', enum: ['suggest', 'accept', 'dismiss'] },
        id: stringSchema,
        part: { type: 'string', enum: [...Suggestions.suggestionParts] },
        recordId: stringSchema,
        text: stringSchema,
      },
      required: ['operation'],
      additionalProperties: false,
    },
  },
  {
    name: 'import_bank_block',
    description:
      'Preview or commit an idempotent bank-import v1 block (provide `block` JSON object or fenced/raw JSON `text`). Set `dryRun: true` to inspect without writing.',
    inputSchema: {
      type: 'object',
      properties: {
        block: { type: 'object', description: 'A bank-import v1 JSON object.' },
        text: { type: 'string', description: 'Raw or fenced JSON bank-import v1 text.' },
        roleId: {
          type: 'string',
          description: 'Optional existing role ID to import projects into.',
        },
        dryRun: { type: 'boolean', description: 'When true, previews without committing.' },
      },
      additionalProperties: false,
    },
  },
];
