import * as PublicChat from '@repo/chat/contract/public-chat';

import type { ToolDefinition } from '@/mcp/protocol';

export const chatToolDefinitions: ReadonlyArray<ToolDefinition> = [
  {
    name: 'list_visitor_chats',
    description:
      'Read recent public-page visitor chat conversations and summary counts. Supports filtering by unanswered questions, fit checks, and a sinceMs timestamp cursor for monitoring.',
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
          description: 'Optional filter: all (default), unanswered, or fit-checks.',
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
];
