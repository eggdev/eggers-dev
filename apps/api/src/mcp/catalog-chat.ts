import * as PublicChat from '@repo/chat/contract/public-chat';

import type { ToolDefinition } from '@/mcp/protocol';

export const chatToolDefinitions: ReadonlyArray<ToolDefinition> = [
  {
    name: 'list_visitor_chats',
    description:
      'Read recent public-page visitor chat conversations and summary counts. Excludes owner-tagged test turns by default unless includeOwner is true or filter is owner.',
    inputSchema: {
      type: 'object',
      properties: {
        sinceMs: {
          type: 'number',
          description:
            'Optional epoch timestamp in milliseconds; returns turns asked at or after this time.',
        },
        filter: {
          type: 'string',
          enum: [...PublicChat.visitorChatFilters],
          description: 'Optional filter: all (default), unanswered, fit-checks, or owner.',
        },
        includeOwner: {
          type: 'boolean',
          description:
            'Optional flag to include owner-tagged test turns in all, unanswered, or fit-checks results (default false).',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 100,
          description: 'Maximum turns to return (1..100, default 25).',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'mark_visitor_owner',
    description:
      'Mark all public chat turns for a visitor (by full hash or 6+ char prefix) or a single turn as owner-test traffic or as a real visitor.',
    inputSchema: {
      type: 'object',
      properties: {
        visitor: {
          type: 'string',
          description:
            'Visitor hash or 6+ character visitor prefix (for example "503962"). Updates all matching turns.',
        },
        turnId: {
          type: 'string',
          description: 'Single turn ID to update when not updating by visitor.',
        },
        isOwner: {
          type: 'boolean',
          description: 'True to mark as owner-test traffic, false to mark as a real visitor.',
        },
      },
      required: ['isOwner'],
      additionalProperties: false,
    },
  },
];
