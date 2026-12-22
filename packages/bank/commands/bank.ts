import * as Bank from '@repo/bank/contract/bank';
import type { TechnologyStatus } from '@repo/bank/contract/bank';
import * as Credentials from '@repo/bank/contract/credentials';
import * as RoleKind from '@repo/bank/contract/role-kind';
import * as Suggestions from '@repo/bank/contract/suggestions';
import * as TechnologyCommands from '@repo/bank/contract/technology-commands';
import * as ContractCommand from '@repo/sync/contract/command';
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

export const addRoleLocal = ContractCommand.localChange(Bank.addRole, (draft, input) => {
  draft.put(Bank.roleRecord, {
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

export const editRoleLocal = ContractCommand.localChange(Bank.editRole, (draft, input) => {
  const current = draft.get(Bank.roleRecord, input.id);
  if (current) {
    draft.put(Bank.roleRecord, {
      ...current,
      kind: input.kind ?? RoleKind.roleKindOf(current),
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

export const deleteRoleLocal = ContractCommand.localChange(Bank.deleteRole, (draft, input) => {
  draft.remove(Bank.roleRecord, input.id);
});

export const addProjectLocal = ContractCommand.localChange(Bank.addProject, (draft, input) => {
  draft.put(Bank.projectRecord, {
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

export const editProjectLocal = ContractCommand.localChange(Bank.editProject, (draft, input) => {
  const current = draft.get(Bank.projectRecord, input.id);
  if (current) {
    draft.put(Bank.projectRecord, {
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

export const deleteProjectLocal = ContractCommand.localChange(
  Bank.deleteProject,
  (draft, input) => {
    draft.remove(Bank.projectRecord, input.id);
  },
);

export const addFactLocal = ContractCommand.localChange(Bank.addFact, (draft, input) => {
  draft.put(Bank.factRecord, {
    id: input.id,
    projectId: input.projectId,
    text: input.text ?? '',
    tier: input.tier ?? '',
    private: input.private ?? false,
    createdAt: input.at,
    updatedAt: input.at,
  });
});

export const editFactLocal = ContractCommand.localChange(Bank.editFact, (draft, input) => {
  const current = draft.get(Bank.factRecord, input.id);
  if (current) {
    draft.put(Bank.factRecord, {
      ...current,
      text: input.text,
      tier: input.tier ?? current.tier ?? '',
      updatedAt: input.at,
    });
  }
});

export const deleteFactLocal = ContractCommand.localChange(Bank.deleteFact, (draft, input) => {
  draft.remove(Bank.factRecord, input.id);
});

export const addTechnologyLocal = ContractCommand.localChange(
  TechnologyCommands.addTechnology,
  (draft, input) => {
    const id = Bank.technologyIdOf(input.projectId, input.key);
    const current = draft.get(Bank.technologyRecord, id);
    draft.put(Bank.technologyRecord, {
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
  },
);

/** Moves a technology from one state to another, as the server does; any other state stays. */
function move(draft: Draft, id: string, from: TechnologyStatus, to: TechnologyStatus, at: string) {
  const current = draft.get(Bank.technologyRecord, id);
  if (current?.status === from) {
    draft.put(Bank.technologyRecord, { ...current, status: to, updatedAt: at });
  }
}

export const confirmTechnologyLocal = ContractCommand.localChange(
  TechnologyCommands.confirmTechnology,
  (draft, input) => {
    move(draft, input.id, 'suggested', 'confirmed', input.at);
  },
);

export const dismissTechnologyLocal = ContractCommand.localChange(
  TechnologyCommands.dismissTechnology,
  (draft, input) => {
    move(draft, input.id, 'suggested', 'dismissed', input.at);
  },
);

export const removeTechnologyLocal = ContractCommand.localChange(
  TechnologyCommands.removeTechnology,
  (draft, input) => {
    move(draft, input.id, 'confirmed', 'dismissed', input.at);
  },
);

export const addEducationLocal = ContractCommand.localChange(
  Credentials.addEducation,
  (draft, input) => {
    draft.put(Credentials.educationRecord, {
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
  },
);

export const editEducationLocal = ContractCommand.localChange(
  Credentials.editEducation,
  (draft, input) => {
    const current = draft.get(Credentials.educationRecord, input.id);
    if (current) {
      draft.put(Credentials.educationRecord, {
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
  },
);

export const deleteEducationLocal = ContractCommand.localChange(
  Credentials.deleteEducation,
  (draft, input) => {
    draft.remove(Credentials.educationRecord, input.id);
  },
);

export const addCertificationLocal = ContractCommand.localChange(
  Credentials.addCertification,
  (draft, input) => {
    draft.put(Credentials.certificationRecord, {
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
  },
);

export const editCertificationLocal = ContractCommand.localChange(
  Credentials.editCertification,
  (draft, input) => {
    const current = draft.get(Credentials.certificationRecord, input.id);
    if (current) {
      draft.put(Credentials.certificationRecord, {
        ...current,
        name: input.name ?? current.name,
        issuer: input.issuer ?? current.issuer,
        year: input.year ?? current.year,
        expires: input.expires ?? current.expires,
        link: input.link ?? current.link,
        updatedAt: input.at,
      });
    }
  },
);

export const deleteCertificationLocal = ContractCommand.localChange(
  Credentials.deleteCertification,
  (draft, input) => {
    draft.remove(Credentials.certificationRecord, input.id);
  },
);

/** Puts the accepted text in its part or its fact at once, and takes the suggestion away. */
export const acceptSuggestionLocal = ContractCommand.localChange(
  Suggestions.acceptSuggestion,
  (draft, input) => {
    const suggestion = draft.get(Suggestions.suggestionRecord, input.id);
    if (!suggestion) {
      return;
    }
    const text = input.text.trim();
    if (suggestion.part === 'fact') {
      const fact = draft.get(Bank.factRecord, suggestion.recordId);
      if (fact) {
        draft.put(Bank.factRecord, { ...fact, text, updatedAt: input.at });
      }
    } else {
      const project = draft.get(Bank.projectRecord, suggestion.recordId);
      if (project) {
        draft.put(Bank.projectRecord, { ...project, [suggestion.part]: text, updatedAt: input.at });
      }
    }
    draft.remove(Suggestions.suggestionRecord, input.id);
  },
);

export const dismissSuggestionLocal = ContractCommand.localChange(
  Suggestions.dismissSuggestion,
  (draft, input) => {
    draft.remove(Suggestions.suggestionRecord, input.id);
  },
);
