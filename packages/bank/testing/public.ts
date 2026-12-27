import type { Fact, Project, Role } from '@repo/bank/contract/bank';

export const at = '2026-11-21T12:00:00.000Z';

export function role(id: string, fields: Partial<Role> = {}): Role {
  return {
    id,
    employer: `Employer ${id}`,
    title: 'Engineer',
    start: '2020-01',
    end: '',
    private: false,
    createdAt: at,
    updatedAt: at,
    ...fields,
  };
}

export function project(id: string, roleId: string, fields: Partial<Project> = {}): Project {
  return {
    id,
    roleId,
    name: `Project ${id}`,
    context: `Context ${id}`,
    action: `Action ${id}`,
    result: `Result ${id}`,
    learning: `Learning ${id}`,
    private: false,
    createdAt: at,
    updatedAt: at,
    ...fields,
  };
}

export function fact(id: string, projectId: string, fields: Partial<Fact> = {}): Fact {
  return {
    id,
    projectId,
    text: `Fact ${id}.`,
    private: false,
    createdAt: at,
    updatedAt: at,
    ...fields,
  };
}

/** Each text of a projection, joined, so a test can ask whether a word is anywhere in it. */
export const textOf = (value: unknown) => JSON.stringify(value);
