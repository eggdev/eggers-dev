import { AgentFooter } from '@features/studio/components/agent-footer';
import { SaveStatus, useSaving } from '@features/studio/components/autosave';
import { fitProblemText } from '@features/studio/components/fit-parts';
import { LinkedInCopyButton, LinkedInField } from '@features/studio/components/linkedin-copy';
import {
  linkedInSkillsOf,
  linkedInStatus,
  useLinkedIn,
} from '@features/studio/components/linkedin-state';
import { detailColumn } from '@features/studio/components/parts';
import { useStudioRouter } from '@features/studio/components/studio-router';
import { useBudgetUsedUp } from '@features/studio/components/studio-source';
import { studioPaths } from '@features/studio/gate';
import type { Role } from '@repo/bank/contract/bank';
import { isSideRole } from '@repo/bank/contract/role-kind';
import { Button } from '@repo/design-system/ui/button';
import { Text } from '@repo/design-system/ui/text';
import { editLinkedIn, writeLinkedIn } from '@repo/jobs/contract/linkedin';
import {
  linkedInEditSources,
  linkedInRolesOf,
  linkedInTextProblem,
} from '@repo/jobs/contract/linkedin-sources';
import type { FitProblem } from '@repo/jobs/contract/problems';
import { monthWords } from '@repo/jobs/contract/resume-career';
import { useCommand, usePendingCommand } from '@repo/sync/ui/sync-provider';
import { useState } from 'react';
import { View } from 'react-native';

const date = (value: string) => {
  const [short, long] = monthWords(value);
  const text = long ?? short ?? value;
  return text.charAt(0).toUpperCase() + text.slice(1);
};
const datesOf = (role: Role) =>
  role.start || role.end
    ? [date(role.start), date(role.end) || 'Present'].filter(Boolean).join(' – ')
    : '';
const headingOf = (role: Role) =>
  [role.title, role.employer, datesOf(role)].filter(Boolean).join(' · ');

function TopSkills({
  skills,
  report,
}: {
  readonly skills: ReadonlyArray<string>;
  readonly report: (message: string) => void;
}) {
  return (
    <View className="gap-3">
      <Text role="heading" aria-level={2} variant="label" className="font-semibold">
        Top skills
      </Text>
      {skills.length ? (
        <>
          <Text variant="body">{skills.join(' · ')}</Text>
          <View className="self-start">
            <LinkedInCopyButton
              label="Copy skills"
              name="Skills"
              text={skills.join('\n')}
              report={report}
            />
          </View>
        </>
      ) : (
        <Text variant="caption" tone="muted">
          Confirm technologies in your public bank to list them here.
        </Text>
      )}
    </View>
  );
}

function LinkedInFailure({ problem }: { readonly problem: FitProblem }) {
  const budgetUsedUp = useBudgetUsedUp();
  if (!problem) {
    return null;
  }
  const detail =
    problem === 'unreadable'
      ? 'The studio could not use this draft. Write it again using your current sources.'
      : fitProblemText(problem, budgetUsedUp);
  return (
    <Text role="alert" variant="caption" tone="danger">
      {detail}
    </Text>
  );
}

export function LinkedInScreen() {
  const state = useLinkedIn();
  const { bank, profile, removed, copy } = state;
  const { PlaceScreen } = useStudioRouter();
  const write = usePendingCommand(writeLinkedIn);
  const edit = useCommand(editLinkedIn);
  const saving = useSaving();
  const [message, setMessage] = useState('');
  const shown = copy?.bankVersion && !removed ? copy : undefined;
  const writing = copy?.state === 'writing';
  const skills = linkedInSkillsOf(bank);
  const roles = new Map(linkedInRolesOf(bank).map(({ role }) => [role.id, role]));
  const entries = (shown?.entries ?? []).flatMap((entry) => {
    const role = roles.get(entry.roleId);
    return role ? [{ entry, role, ...linkedInEditSources(bank, profile, role.id) }] : [];
  });
  const { sources: summarySources } = linkedInEditSources(bank, profile);
  const summary = (section: 'headline' | 'about') => {
    const value = shown?.[section] ?? '';
    return linkedInTextProblem(section, value, summarySources) ? '' : value;
  };
  const groups = [
    { title: 'Experience', items: entries.filter(({ role }) => !isSideRole(role)) },
    { title: 'Projects', items: entries.filter(({ role }) => isSideRole(role)) },
  ];
  const blocks = [
    ...(['headline', 'about'] as const).map(summary),
    ...groups.flatMap(({ title, items }) => {
      const copyable = items.flatMap(({ entry, role, sources }) =>
        entry.text && !linkedInTextProblem('entry', entry.text, sources)
          ? [[headingOf(role), entry.text].filter(Boolean).join('\n')]
          : [],
      );
      return copyable.length ? [[title, ...copyable].join('\n\n')] : [];
    }),
  ].filter(Boolean);
  const all = [...blocks, ...(skills.length ? [`Top skills\n${skills.join('\n')}`] : [])].join(
    '\n\n',
  );

  return (
    <PlaceScreen
      title="LinkedIn"
      back={{ label: 'Profile', href: studioPaths.profile }}
      scrollKey="linkedin"
      contentClassName={detailColumn}
      footer={<AgentFooter placeholder="Message the studio…" />}
    >
      <View className="gap-3">
        <Text role="status" variant="caption" tone="muted">
          {linkedInStatus(state)}
        </Text>
        <View className="flex-row flex-wrap items-center gap-3">
          <Button
            size="small"
            variant="primary"
            className="h-auto min-h-9 max-w-full py-2 pointer-coarse:h-auto pointer-coarse:min-h-11"
            disabled={write.pending}
            onPress={() => write.run({})}
          >
            <Text variant="label" className="shrink text-center">
              {copy ? 'Write LinkedIn copy again' : 'Write LinkedIn copy'}
            </Text>
          </Button>
          {blocks.length ? (
            <LinkedInCopyButton
              label="Copy all"
              name="LinkedIn copy"
              text={all}
              report={setMessage}
            />
          ) : null}
        </View>
        {writing ? (
          <Text variant="caption" tone="muted">
            If nothing changes within five minutes, write it again.
          </Text>
        ) : null}
        {removed ? (
          <Text variant="caption" tone="muted">
            A source is no longer public or available. Write the copy again to use your current
            sources.
          </Text>
        ) : null}
        <LinkedInFailure problem={copy?.state === 'failed' ? copy.problem : ''} />
        {write.refused ? (
          <Text role="alert" variant="caption" tone="danger">
            {write.refused.reason}
          </Text>
        ) : null}
        {message ? (
          <Text role="status" variant="caption">
            {message}
          </Text>
        ) : null}
        {shown && !writing ? <SaveStatus {...saving} /> : null}
      </View>
      {shown ? (
        <>
          {(['headline', 'about'] as const).map((section) => (
            <LinkedInField
              key={section}
              section={section}
              label={section === 'headline' ? 'Headline' : 'About'}
              value={shown[section]}
              sources={summarySources}
              disabled={writing}
              save={(text) => saving.track(edit({ section, text }))}
              report={setMessage}
            />
          ))}
          {groups.map(({ title, items }) =>
            items.length ? (
              <View key={title} className="gap-3">
                <Text role="heading" aria-level={2} variant="label" className="font-semibold">
                  {title}
                </Text>
                {items.map(({ entry, role, sources }) => (
                  <View key={entry.roleId} className="gap-3 rounded-control border border-line p-4">
                    <View className="gap-1">
                      <Text role="heading" aria-level={3} variant="label">
                        {role.title || role.employer}
                      </Text>
                      <Text variant="caption" tone="muted">
                        {[role.title && role.employer, datesOf(role)].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                    <LinkedInField
                      section="entry"
                      label={`Description for ${role.employer || role.title || 'this role'}`}
                      value={entry.text}
                      sources={sources}
                      disabled={writing}
                      save={(text) =>
                        saving.track(edit({ section: 'entry', roleId: entry.roleId, text }))
                      }
                      report={setMessage}
                    />
                  </View>
                ))}
              </View>
            ) : null,
          )}
        </>
      ) : null}
      <TopSkills skills={skills} report={setMessage} />
    </PlaceScreen>
  );
}
