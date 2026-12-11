import { SavedField } from '@features/studio/components/autosave';
import { shareText } from '@features/studio/components/share-text';
import { Button } from '@repo/design-system/ui/button';
import { Text } from '@repo/design-system/ui/text';
import { linkedinLimits } from '@repo/jobs/contract/linkedin';
import { linkedInTextProblem } from '@repo/jobs/contract/linkedin-sources';
import { usePending } from '@repo/sync/ui/sync-provider';
import { useState } from 'react';
import { Platform, View } from 'react-native';

export function LinkedInCopyButton({
  label,
  name,
  section,
  text,
  report,
}: {
  readonly label: string;
  readonly name: string;
  readonly section?: string;
  readonly text: string;
  readonly report: (message: string) => void;
}) {
  const web = Platform.OS === 'web';
  const action = web ? label : label.replace(/^Copy/u, 'Share');
  return (
    <Button
      size="small"
      aria-label={section ? `${action} ${section}` : action}
      disabled={!text}
      onPress={async () => {
        try {
          if (web) {
            await globalThis.navigator.clipboard.writeText(text);
            report(`${name} copied.`);
          } else {
            await shareText(text);
          }
        } catch {
          report(
            web
              ? 'The browser could not copy. Select the text and copy it.'
              : 'Could not open the share sheet.',
          );
        }
      }}
    >
      {action}
    </Button>
  );
}

export function LinkedInField({
  section,
  label,
  value,
  sources,
  disabled,
  save,
  report,
}: {
  readonly section: 'headline' | 'about' | 'entry';
  readonly label: string;
  readonly value: string;
  readonly sources: ReadonlyArray<string>;
  readonly disabled: boolean;
  readonly save: (value: string) => string;
  readonly report: (message: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [sent, setSent] = useState<{ id: string; text: string }>();
  const pending = usePending(sent?.id);
  const current = pending && sent ? sent.text : value;
  const max = linkedinLimits[section];
  const problemOf = (text: string) => linkedInTextProblem(section, text.trim(), sources);
  const [source, setSource] = useState({ value, revision: 0 });
  if (source.value !== value) {
    // Sync can deliver a finished rewrite together with its writing state.
    const discard = draft !== null && problemOf(draft) !== undefined;
    setSource({ value, revision: source.revision + Number(discard) });
    if (discard) {
      setDraft(null);
    }
  }
  const shown = draft ?? current;
  const text = shown.trim();
  const problem = problemOf(text);
  return (
    <View className="gap-2">
      <SavedField
        key={source.revision}
        label={label}
        value={current}
        multiline={section !== 'headline'}
        editable={!disabled}
        problemOf={problemOf}
        showProblemImmediately
        discardOnUnmount
        save={(next) => setSent({ id: save(next), text: next })}
        onDraft={setDraft}
      />
      <Text variant="caption" tone="muted" className="tabular-nums">
        {`${shown.length.toLocaleString('en-US')} / ${max.toLocaleString('en-US')}`}
      </Text>
      <View className="self-start">
        <LinkedInCopyButton
          label="Copy"
          section={label}
          name={label}
          text={problem ? '' : text}
          report={report}
        />
      </View>
    </View>
  );
}
