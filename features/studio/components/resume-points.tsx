import { pointCoverageOf, pointSummaryOf } from '@features/studio/components/resume-coverage';
import type { PointItem, PointState } from '@features/studio/components/resume-coverage';
import { useStudioRouter } from '@features/studio/components/studio-router';
import { studioPaths } from '@features/studio/gate';
import type { BankTree } from '@repo/bank/contract/tree';
import { Button } from '@repo/design-system/ui/button';
import { Text } from '@repo/design-system/ui/text';
import type { PointKind } from '@repo/jobs/contract/fit-checks';
import { View } from 'react-native';

const pointStateWords: Readonly<Record<PointState, string>> = {
  checked: 'Checked',
  open: 'No line yet',
  adjacent: 'Adjacent',
  unbacked: 'No fact backs this yet',
};

const pointKindWords: Readonly<Record<PointKind, string>> = {
  required: 'Required',
  preferred: 'Preferred',
  duty: 'Responsibility',
};

/** A link into the bank, where the owner adds the fact a point needs. */
function AddFactLink({ projectId }: { readonly projectId: string | null }) {
  const { Link } = useStudioRouter();
  return (
    <Link href={projectId ? studioPaths.project(projectId) : studioPaths.bank}>
      <Button size="small" variant="quiet" className="self-start">
        Add a fact in your bank
      </Button>
    </Link>
  );
}

/**
 * One point of the posting: its state, its kind and words, the lines that
 * answer it with the facts behind them, and a fact to add as a line or the
 * way into the bank.
 */
function PointRow({
  item,
  add,
}: {
  readonly item: PointItem;
  readonly add: (factId: string, text: string) => void;
}) {
  const { offer } = item;
  return (
    <View
      role="listitem"
      aria-label={`${item.text}: ${pointStateWords[item.state]}`}
      className="gap-1.5 border-l-2 border-line pl-3"
    >
      <Text variant="caption" className="text-pretty">
        <Text variant="caption" className="font-medium">
          {`${pointStateWords[item.state]}: `}
        </Text>
        {item.text}
      </Text>
      <Text variant="caption" tone="subtle">
        {pointKindWords[item.kind]}
      </Text>
      {item.answers.map((answer) => (
        <View key={answer.index} className="gap-1">
          <Text variant="caption" selectable className="text-pretty">{`“${answer.text}”`}</Text>
          {answer.facts.map((fact) => (
            <Text
              key={fact.factId}
              variant="caption"
              tone="muted"
              className="text-pretty"
            >{`F${String(fact.number)}: ${fact.text}`}</Text>
          ))}
        </View>
      ))}
      {item.state === 'adjacent' ? (
        <Text variant="caption" tone="muted" className="text-pretty">
          {`Your bank shows work near this, not this itself.${item.answers.length === 0 ? ' No line addresses it yet.' : ' Only a found point checks the box.'}`}
        </Text>
      ) : null}
      {offer ? (
        <View className="gap-1">
          <Text
            variant="caption"
            tone="muted"
            className="text-pretty"
          >{`F${String(offer.number)}: ${offer.text}`}</Text>
          <Button
            size="small"
            variant="quiet"
            className="self-start"
            onPress={() => add(offer.factId, offer.text)}
          >
            {`Add line from fact F${String(offer.number)}`}
          </Button>
        </View>
      ) : null}
      {item.state === 'adjacent' || item.state === 'unbacked' ? (
        <AddFactLink projectId={item.projectId} />
      ) : null}
    </View>
  );
}

/**
 * Every point of the posting, required, preferred and responsibilities, with
 * the lines that answer each one. "Every box checked" means the bank backs
 * each point and a bullet cites a fact of each, so the owner can claim them
 * all. A rating of an older bank (`stale`) says so and never checks every
 * box. Adding a fact appends it as written, as one line.
 */
export function PointsPanel({
  fit,
  sections,
  tree,
  stale,
  add,
}: {
  readonly fit: Parameters<typeof pointCoverageOf>[0];
  readonly sections: Parameters<typeof pointCoverageOf>[1];
  readonly tree: BankTree;
  readonly stale: boolean;
  readonly add: (factId: string, text: string) => void;
}) {
  const coverage = pointCoverageOf(fit, sections, tree, stale);
  if (coverage.items.length === 0) {
    return null;
  }
  return (
    <View className="gap-3" aria-label="Every point">
      <Text variant="label">Every point</Text>
      <Text role="status" variant="body" className="font-medium tabular-nums">
        {pointSummaryOf(coverage)}
      </Text>
      {stale ? (
        <Text role="alert" variant="caption" className="text-pretty">
          Your bank changed since this rating. Rate again before relying on Every point.
        </Text>
      ) : null}
      <Text variant="caption" tone="muted" className="text-pretty">
        {`Each point of the posting, as the fit rating found it, with the lines that answer it. A point is checked when a bullet cites a fact that backs it.${(fit.duties ?? []).length === 0 ? ' Rate the job again to read its responsibilities too.' : ''}`}
      </Text>
      <View role="list" aria-label="Points of the posting" className="gap-3">
        {coverage.items.map((item) => (
          <PointRow key={item.key} item={item} add={add} />
        ))}
      </View>
    </View>
  );
}
