import {
  addFact,
  addProject,
  addRole,
  deleteFact,
  deleteProject,
  deleteRole,
  editFact,
  editProject,
  editRole,
  factRecord,
  projectRecord,
  roleRecord,
  technologyIdOf,
  technologyRecord,
} from '@repo/bank/contract/bank';
import type { TechnologyStatus } from '@repo/bank/contract/bank';
import {
  addCertification,
  addEducation,
  certificationRecord,
  deleteCertification,
  deleteEducation,
  editCertification,
  editEducation,
  educationRecord,
} from '@repo/bank/contract/credentials';
import { roleKindOf } from '@repo/bank/contract/role-kind';
import {
  acceptSuggestion,
  dismissSuggestion,
  suggestionRecord,
} from '@repo/bank/contract/suggestions';
import {
  addTechnology,
  confirmTechnology,
  dismissTechnology,
  removeTechnology,
} from '@repo/bank/contract/technology-commands';
import { localChange } from '@repo/sync/contract/command';
import type { Draft } from '@repo/sync/contract/command';

/*
 * The local changes of the bank: what each command shows at once. They live
 * in one module, because each module of a local change loads before the
 * first paint of every page. The server half of each command is in its own
 * `<name>.server.ts`.
 *
 * A delete removes only the record it names. The draft cannot list the
 * children of a record, so a project of a deleted role stays in the pool
 * until the server deletes it a moment later. `bankTree` leaves such a
 * project out, so the screen never shows it.
 *
 * A website shows as the input names it. The role screen sends the origin
 * or the link that the server stores, and the server's answer replaces any
 * other text. `roleWebsiteOf` stays out of this module, which loads before
 * each first paint.
 * So does the catalog of technologies: the project screen sends the catalog
 * name and its key, and the server checks them. A certification's link shows
 * as typed too, and the server stores it whole.
 */

export const addRoleLocal = localChange(addRole, (draft, input) => {
  draft.put(roleRecord, {
    id: input.id,
    kind: input.kind ?? 'job',
    employer: input.employer ?? '',
    website: input.website ?? '',
    title: input.title ?? '',
    standardTitle: input.standardTitle ?? '',
    location: input.location ?? '',
    legalName: input.legalName ?? '',
    resumeRole: input.resumeRole ?? '',
    start: input.start ?? '',
    end: input.end ?? '',
    private: input.private ?? false,
    createdAt: input.at,
    updatedAt: input.at,
  });
});

export const editRoleLocal = localChange(editRole, (draft, input) => {
  const current = draft.get(roleRecord, input.id);
  if (current) {
    draft.put(roleRecord, {
      ...current,
      kind: input.kind ?? roleKindOf(current),
      employer: input.employer ?? current.employer,
      website: input.website ?? current.website ?? '',
      title: input.title ?? current.title,
      standardTitle: input.standardTitle ?? current.standardTitle ?? '',
      location: input.location ?? current.location ?? '',
      legalName: input.legalName ?? current.legalName ?? '',
      resumeRole: input.resumeRole ?? current.resumeRole ?? '',
      start: input.start ?? current.start,
      end: input.end ?? current.end,
      updatedAt: input.at,
    });
  }
});

export const deleteRoleLocal = localChange(deleteRole, (draft, input) => {
  draft.remove(roleRecord, input.id);
});

export const addProjectLocal = localChange(addProject, (draft, input) => {
  draft.put(projectRecord, {
    id: input.id,
    roleId: input.roleId,
    name: input.name ?? '',
    context: input.context ?? '',
    action: input.action ?? '',
    result: input.result ?? '',
    learning: input.learning ?? '',
    teamSize: input.teamSize ?? '',
    partners: input.partners ?? '',
    reach: input.reach ?? '',
    active: false,
    private: input.private ?? false,
    createdAt: input.at,
    updatedAt: input.at,
  });
});

export const editProjectLocal = localChange(editProject, (draft, input) => {
  const current = draft.get(projectRecord, input.id);
  if (current) {
    draft.put(projectRecord, {
      ...current,
      roleId: input.roleId ?? current.roleId,
      name: input.name ?? current.name,
      context: input.context ?? current.context,
      action: input.action ?? current.action,
      result: input.result ?? current.result,
      learning: input.learning ?? current.learning,
      teamSize: input.teamSize ?? current.teamSize ?? '',
      partners: input.partners ?? current.partners ?? '',
      reach: input.reach ?? current.reach ?? '',
      active: input.active ?? current.active ?? false,
      updatedAt: input.at,
    });
  }
});

export const deleteProjectLocal = localChange(deleteProject, (draft, input) => {
  draft.remove(projectRecord, input.id);
});

export const addFactLocal = localChange(addFact, (draft, input) => {
  draft.put(factRecord, {
    id: input.id,
    projectId: input.projectId,
    text: input.text ?? '',
    tier: input.tier ?? '',
    private: input.private ?? false,
    createdAt: input.at,
    updatedAt: input.at,
  });
});

export const editFactLocal = localChange(editFact, (draft, input) => {
  const current = draft.get(factRecord, input.id);
  if (current) {
    draft.put(factRecord, {
      ...current,
      text: input.text,
      tier: input.tier ?? current.tier ?? '',
      updatedAt: input.at,
    });
  }
});

export const deleteFactLocal = localChange(deleteFact, (draft, input) => {
  draft.remove(factRecord, input.id);
});

export const addTechnologyLocal = localChange(addTechnology, (draft, input) => {
  const id = technologyIdOf(input.projectId, input.key);
  const current = draft.get(technologyRecord, id);
  draft.put(technologyRecord, {
    id,
    projectId: input.projectId,
    key: input.key,
    name: current?.name ?? input.name,
    status: 'confirmed',
    source: 'owner',
    evidence: current?.evidence ?? '',
    createdAt: current?.createdAt ?? input.at,
    updatedAt: input.at,
  });
});

/** Moves a technology from one state to another, as the server does; any other state stays. */
function move(draft: Draft, id: string, from: TechnologyStatus, to: TechnologyStatus, at: string) {
  const current = draft.get(technologyRecord, id);
  if (current?.status === from) {
    draft.put(technologyRecord, { ...current, status: to, updatedAt: at });
  }
}

export const confirmTechnologyLocal = localChange(confirmTechnology, (draft, input) => {
  move(draft, input.id, 'suggested', 'confirmed', input.at);
});

export const dismissTechnologyLocal = localChange(dismissTechnology, (draft, input) => {
  move(draft, input.id, 'suggested', 'dismissed', input.at);
});

export const removeTechnologyLocal = localChange(removeTechnology, (draft, input) => {
  move(draft, input.id, 'confirmed', 'dismissed', input.at);
});

export const addEducationLocal = localChange(addEducation, (draft, input) => {
  draft.put(educationRecord, {
    id: input.id,
    school: input.school ?? '',
    degree: input.degree ?? '',
    field: input.field ?? '',
    start: input.start ?? '',
    end: input.end ?? '',
    honors: input.honors ?? '',
    private: input.private ?? false,
    createdAt: input.at,
    updatedAt: input.at,
  });
});

export const editEducationLocal = localChange(editEducation, (draft, input) => {
  const current = draft.get(educationRecord, input.id);
  if (current) {
    draft.put(educationRecord, {
      ...current,
      school: input.school ?? current.school,
      degree: input.degree ?? current.degree,
      field: input.field ?? current.field,
      start: input.start ?? current.start,
      end: input.end ?? current.end,
      honors: input.honors ?? current.honors,
      updatedAt: input.at,
    });
  }
});

export const deleteEducationLocal = localChange(deleteEducation, (draft, input) => {
  draft.remove(educationRecord, input.id);
});

export const addCertificationLocal = localChange(addCertification, (draft, input) => {
  draft.put(certificationRecord, {
    id: input.id,
    name: input.name ?? '',
    issuer: input.issuer ?? '',
    year: input.year ?? '',
    expires: input.expires ?? '',
    link: input.link ?? '',
    private: input.private ?? false,
    createdAt: input.at,
    updatedAt: input.at,
  });
});

export const editCertificationLocal = localChange(editCertification, (draft, input) => {
  const current = draft.get(certificationRecord, input.id);
  if (current) {
    draft.put(certificationRecord, {
      ...current,
      name: input.name ?? current.name,
      issuer: input.issuer ?? current.issuer,
      year: input.year ?? current.year,
      expires: input.expires ?? current.expires,
      link: input.link ?? current.link,
      updatedAt: input.at,
    });
  }
});

export const deleteCertificationLocal = localChange(deleteCertification, (draft, input) => {
  draft.remove(certificationRecord, input.id);
});

/** Puts the accepted text in its part or its fact at once, and takes the suggestion away. */
export const acceptSuggestionLocal = localChange(acceptSuggestion, (draft, input) => {
  const suggestion = draft.get(suggestionRecord, input.id);
  if (!suggestion) {
    return;
  }
  const text = input.text.trim();
  if (suggestion.part === 'fact') {
    const fact = draft.get(factRecord, suggestion.recordId);
    if (fact) {
      draft.put(factRecord, { ...fact, text, updatedAt: input.at });
    }
  } else {
    const project = draft.get(projectRecord, suggestion.recordId);
    if (project) {
      draft.put(projectRecord, { ...project, [suggestion.part]: text, updatedAt: input.at });
    }
  }
  draft.remove(suggestionRecord, input.id);
});

export const dismissSuggestionLocal = localChange(dismissSuggestion, (draft, input) => {
  draft.remove(suggestionRecord, input.id);
});
