import { afterAll, expect, test } from 'bun:test';

import { Effect } from 'effect';

import * as ReadonlyMcp from '@/mcp/readonly';
import * as Mcp from '@/test/mcp';

const team = await Mcp.startAccessTeam();
afterAll(() => team.stop());

function recordOf(value: unknown): globalThis.Record<string, unknown> {
  return typeof value === 'object' && value !== null && !globalThis.Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : {};
}

function listedToolNamesOf(body: globalThis.Record<string, unknown> | null): string[] {
  const { tools } = recordOf(recordOf(body)['result']);
  if (!globalThis.Array.isArray(tools)) {
    return [];
  }
  return tools.flatMap((entry) => {
    const { name } = recordOf(entry);
    return typeof name === 'string' ? [name] : [];
  });
}

const expectedReadOnlyTools = [
  'get_profile',
  'get_bank',
  'get_preferences',
  'get_linkedin',
  'list_companies',
  'list_jobs',
  'get_job',
  'get_resume',
  'list_visitor_chats',
  'list_introduction_requests',
  'list_references',
];

const expectedWriteTools = [
  'update_profile',
  'manage_role',
  'manage_project',
  'manage_fact',
  'manage_education',
  'manage_certification',
  'mark_private',
  'manage_technology',
  'manage_suggestion',
  'import_bank_block',
  'update_preferences',
  'update_linkedin',
  'generate_linkedin',
  'check_company_apply',
  'manage_company',
  'manage_job',
  'manage_contact',
  'edit_resume',
  'generate_resume',
  'save_resume_snapshot',
  'generate_interview_prep',
  'rate_job',
  'set_source',
  'pull_jobs_now',
  'mark_visitor_owner',
  'set_introduction_request_status',
  'manage_reference',
];

test('every MCP catalog tool is explicitly classified as read-only or write-only', () => {
  const allNames = ReadonlyMcp.allMcpTools.map((tool) => tool.name).toSorted();
  const classified = [...expectedReadOnlyTools, ...expectedWriteTools].toSorted();
  expect(allNames).toEqual(classified);
  for (const readName of expectedReadOnlyTools) {
    expect(ReadonlyMcp.isReadOnlyTool(readName)).toBe(true);
    expect(ReadonlyMcp.isKnownWriteTool(readName)).toBe(false);
  }
  for (const writeName of expectedWriteTools) {
    expect(ReadonlyMcp.isReadOnlyTool(writeName)).toBe(false);
    expect(ReadonlyMcp.isKnownWriteTool(writeName)).toBe(true);
  }
});

test('X-Eggers-Mcp-Mode: readonly allows every read tool and rejects write tools with 403 Forbidden', async () => {
  const out = await Effect.runPromise(
    Effect.gen(function* () {
      const base = yield* Mcp.baseUrl;
      const auth = Mcp.assertion(yield* Effect.promise(team.mcpToken));
      const writeSend = Mcp.mcpCaller(base, auth);
      const readSend = Mcp.mcpCaller(base, { ...auth, 'X-Eggers-Mcp-Mode': 'readonly' });
      const typoSend = Mcp.mcpCaller(base, { ...auth, 'X-Eggers-Mcp-Mode': 'read-only' });

      // Seed one profile and one job via normal read-write caller first.
      yield* Mcp.callTool(writeSend, 1, 'update_profile', { name: 'Avery Chen' });
      const addedJob = yield* Mcp.callTool(writeSend, 2, 'manage_job', {
        operation: 'add',
        company: 'Fernwick',
        title: 'Systems Engineer',
        posting: 'Build reliable queues.',
      });
      const jobId = String(addedJob.data['id']);

      const listRes = yield* readSend({ jsonrpc: '2.0', id: 10, method: 'tools/list' });

      const readCalls = yield* Effect.all([
        Mcp.callTool(readSend, 11, 'get_profile'),
        Mcp.callTool(readSend, 12, 'get_bank'),
        Mcp.callTool(readSend, 13, 'get_preferences'),
        Mcp.callTool(readSend, 14, 'get_linkedin'),
        Mcp.callTool(readSend, 15, 'list_companies'),
        Mcp.callTool(readSend, 16, 'list_jobs'),
        Mcp.callTool(readSend, 17, 'get_job', { jobId }),
        Mcp.callTool(readSend, 18, 'get_resume'),
        Mcp.callTool(readSend, 19, 'list_visitor_chats'),
        Mcp.callTool(readSend, 20, 'list_introduction_requests'),
        Mcp.callTool(readSend, 21, 'list_references'),
      ]);

      const blockedCalls = yield* Effect.all([
        readSend({
          jsonrpc: '2.0',
          id: 30,
          method: 'tools/call',
          params: { name: 'update_profile', arguments: { name: 'Intruder' } },
        }),
        readSend({
          jsonrpc: '2.0',
          id: 31,
          method: 'tools/call',
          params: { name: 'manage_role', arguments: { operation: 'add', employer: 'BadCorp' } },
        }),
        readSend({
          jsonrpc: '2.0',
          id: 32,
          method: 'tools/call',
          params: {
            name: 'import_bank_block',
            arguments: { text: '{"version":1,"projects":[]}', dryRun: true },
          },
        }),
        readSend({
          jsonrpc: '2.0',
          id: 33,
          method: 'tools/call',
          params: { name: 'manage_job', arguments: { operation: 'delete', id: jobId } },
        }),
        readSend({
          jsonrpc: '2.0',
          id: 34,
          method: 'tools/call',
          params: { name: 'mark_visitor_owner', arguments: { visitor: 'abcdef', isOwner: true } },
        }),
        readSend({
          jsonrpc: '2.0',
          id: 35,
          method: 'tools/call',
          params: {
            name: 'manage_reference',
            arguments: {
              operation: 'add',
              name: 'Ref',
              title: 'VP',
              employer: 'Acme',
              email: 'ref@example.test',
            },
          },
        }),
      ]);

      const unknownToolInReadonly = yield* readSend({
        jsonrpc: '2.0',
        id: 40,
        method: 'tools/call',
        params: { name: 'does_not_exist', arguments: {} },
      });

      const typoMode = yield* typoSend({
        jsonrpc: '2.0',
        id: 41,
        method: 'tools/call',
        params: { name: 'update_profile', arguments: { name: 'TypoWrite' } },
      });

      const profileAfter = yield* Mcp.callTool(readSend, 50, 'get_profile');
      const jobAfter = yield* Mcp.callTool(readSend, 51, 'get_job', { jobId });

      return {
        listRes,
        readCalls,
        blockedCalls,
        unknownToolInReadonly,
        typoMode,
        profileAfter,
        jobAfter,
      };
    }).pipe(Effect.provide(team.fullApi(true))),
  );

  expect(out.listRes.status).toBe(200);
  const listedTools = listedToolNamesOf(out.listRes.body);
  expect(listedTools).toEqual(expectedReadOnlyTools);

  for (const call of out.readCalls) {
    expect(call.status).toBe(200);
    expect(call.isError).toBe(false);
  }

  for (const blocked of out.blockedCalls) {
    expect(blocked.status).toBe(403);
    expect(blocked.body?.['reason']).toBe('403 Forbidden: MCP session is read-only');
    expect(blocked.body?.['error']).toEqual({
      code: -32_003,
      message: '403 Forbidden: MCP session is read-only',
    });
  }

  expect(out.unknownToolInReadonly.status).toBe(200);
  expect(out.unknownToolInReadonly.body?.['error']).toMatchObject({ code: -32_602 });

  // Unrecognized mode header values fail closed rather than granting writes.
  expect(out.typoMode.status).toBe(403);

  // Confirm none of the rejected mutations touched stored records.
  expect(recordOf(out.profileAfter.data['profile'])['name']).toBe('Avery Chen');
  expect(recordOf(out.jobAfter.data['job'])['company']).toBe('Fernwick');
});
