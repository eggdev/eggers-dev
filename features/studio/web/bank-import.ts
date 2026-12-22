import * as Studio from '@features/studio/gate';
import * as ScreenModel from '@features/studio/model/bank-import-screen';
import * as Shared from '@features/studio/web/bank';
import * as Checks from '@repo/bank/contract/checks';
import type * as Coach from '@repo/bank/contract/coach';
import * as Plan from '@repo/bank/contract/import-plan';
import * as Steps from '@repo/bank/contract/import-steps';
import { badge } from '@repo/design-system/ui/web/badge';
import { button } from '@repo/design-system/ui/web/button';
import * as Card from '@repo/design-system/ui/web/card';
import * as Checkbox from '@repo/design-system/ui/web/checkbox';
import { emptyState } from '@repo/design-system/ui/web/empty-state';
import { input } from '@repo/design-system/ui/web/input';
import { label } from '@repo/design-system/ui/web/label';
import { skeleton } from '@repo/design-system/ui/web/skeleton';
import { text } from '@repo/design-system/ui/web/text';
import { textarea } from '@repo/design-system/ui/web/textarea';
import * as Typography from '@repo/design-system/ui/web/typography';
import { Array } from 'effect';
import { Component } from 'effect/ui';
import { Html } from 'effect/ui/html';

const { Message } = ScreenModel;
type Msg = typeof Message.Type;
type Model = typeof ScreenModel.definition.model.Type;

function problems(h: Html.H<Msg>, messages: ReadonlyArray<string>) {
  return messages.map((message) => Typography.muted(h).key(message).children(message));
}

function coachHints(h: Html.H<Msg>, hints: ReadonlyArray<Coach.CoachCheck>) {
  return (
    Array.isReadonlyArrayNonEmpty(hints) &&
    h.div.attrs({ role: 'group', 'aria-label': 'Writing coach' }).children(
      Typography.muted(h).children(
        'Writing coach. Fix these in the studio after the import, if you like.',
      ),
      h.div.attrs({ role: 'list' }).children(
        hints.map(({ key, problem, fix }) =>
          h.div
            .attrs({ role: 'listitem' })
            .key(key)
            .children(Typography.muted(h).children(`${problem}. ${fix}`)),
        ),
      ),
    )
  );
}

function itemTick(h: Html.H<Msg>, preview: Plan.ImportPreview, ticks: Plan.Ticks) {
  return (key: string, textLabel: string) =>
    Checkbox.checkbox(h, {
      key,
      label: textLabel,
      checked: ticks.has(key),
      disabled: !Plan.canTick(preview, ticks, key),
      onCheckedChange: (on) => Message.Ticked({ key, on }),
    });
}

type Tick = ReturnType<typeof itemTick>;

function rolePreview(h: Html.H<Msg>, role: Plan.RolePreview, tick: Tick) {
  const { value, match, ambiguous } = role;
  const noun = value.kind === 'side' ? 'side project' : 'role';
  const where = value.kind === 'side' ? 'named' : 'at';
  if (Array.isReadonlyArrayNonEmpty(ambiguous)) {
    return Card.card(h).children(
      h.div
        .class('flex flex-col gap-2 p-4')
        .children(
          text(h).children(
            `${ambiguous.length} ${noun}s ${where} ${value.employer.trim()} match these months`,
          ),
          Typography.muted(h).children(Plan.pickARole),
        ),
    );
  }
  if (match) {
    const dates = [match.title.trim(), Checks.datesLabel(match)].filter(Boolean).join(', ');
    return Card.card(h).children(
      h.div
        .class('flex flex-col gap-2 p-4')
        .children(
          text(h).children(
            `Adds to your existing ${noun}${value.kind === 'job' ? ' at' : ''} ${match.employer.trim()}`,
          ),
          Typography.muted(h).children(
            `${dates ? `${dates}. ` : ''}The ${noun} stays as it is. Its projects below go to it.`,
          ),
          role.byOverlap &&
            Typography.muted(h).children(
              `This block says ${Checks.datesLabel(value)}. Your bank keeps ${Checks.datesLabel(match)}.`,
            ),
        ),
    );
  }
  return Card.card(h).children(
    h.div
      .class('flex flex-col gap-2 p-4')
      .children(
        tick(role.key, value.employer.trim() || (value.kind === 'side' ? 'Side project' : 'Role')),
        Typography.muted(h).children(
          [
            value.title,
            value.standardTitle,
            value.location,
            Checks.datesLabel(value),
            Checks.websiteLabel(value.website),
          ]
            .filter(Boolean)
            .join(' · '),
        ),
        value.legalName && Typography.muted(h).children(`Legal name: ${value.legalName}`),
        value.private && badge(h).children('Private'),
        problems(h, role.problems),
        Array.isReadonlyArrayEmpty(role.problems) && coachHints(h, role.hints),
      ),
  );
}

function factPreview(h: Html.H<Msg>, fact: Plan.FactPreview, tick: Tick) {
  const { value, same } = fact;
  return h.div
    .attrs({ role: 'listitem' })
    .key(fact.key)
    .class('flex flex-col gap-1')
    .children(
      tick(fact.key, value.text.trim() || 'No text'),
      value.tier === 'bank+question' &&
        Typography.muted(h).children(
          `Question: ${value.question.trim() || 'Check this fact before you add it.'}`,
        ),
      same &&
        Typography.muted(h).children(
          `${same.inBank ? 'Already in your bank' : 'Also earlier in this block'}: “${same.text.trim()}” (${same.project.trim() || 'Project'})`,
        ),
      value.private && badge(h).class('self-start').children('Private'),
      problems(h, fact.problems),
    );
}

function projectPreview(h: Html.H<Msg>, project: Plan.ProjectPreview, tick: Tick) {
  const { value, facts, technologies } = project;
  const scope = [value.teamSize, value.partners, value.reach].filter(Boolean).join(' · ');
  const parts = [
    { label: 'Context', text: value.context },
    { label: 'Action', text: value.action },
    { label: 'Result', text: value.result },
    { label: 'Learning', text: value.learning },
  ];
  return Card.card(h)
    .key(project.key)
    .children(
      h.div.class('flex flex-col gap-2 p-4').children(
        tick(project.key, value.name.trim() || 'Project'),
        project.exists &&
          Typography.muted(h).children(
            'A project with this name exists. Tick it to add it anyway.',
          ),
        project.blocked && Typography.muted(h).children(project.blocked),
        problems(h, project.problems),
        value.private && badge(h).children('Private'),
        scope && Typography.muted(h).children(scope),
        parts
          .filter(({ text: partText }) => partText.trim())
          .map(({ label: partLabel, text: partText }) =>
            Typography.muted(h)
              .key(partLabel)
              .children(h.strong.children(`${partLabel}: `), partText),
          ),
        Array.isReadonlyArrayEmpty(project.problems) && coachHints(h, project.hints),
        Array.isReadonlyArrayNonEmpty(technologies) &&
          h.div
            .attrs({ role: 'group', 'aria-label': `Technologies of ${value.name.trim()}` })
            .children(
              Typography.h3(h).children('Technologies'),
              h.div.attrs({ role: 'list' }).children(
                technologies.map((item) =>
                  h.div
                    .attrs({ role: 'listitem' })
                    .key(item.key)
                    .children(
                      tick(item.key, item.value.name.trim() || 'No name'),
                      problems(h, item.problems),
                    ),
                ),
              ),
            ),
        Array.isReadonlyArrayNonEmpty(facts) &&
          h.div.attrs({ role: 'group', 'aria-label': `Facts of ${value.name.trim()}` }).children(
            Typography.h3(h).children('Facts'),
            h.div
              .attrs({ role: 'list' })
              .class('flex flex-col gap-2')
              .children(facts.map((fact) => factPreview(h, fact, tick))),
          ),
      ),
    );
}

function credentialPreviews(
  h: Html.H<Msg>,
  { education, certifications }: Plan.ImportPreview,
  tick: Tick,
) {
  const items = [
    ...education.map((school) => ({
      ...school,
      label: school.value.school.trim() || 'School',
      details:
        [
          school.value.degree,
          school.value.field,
          Checks.datesLabel(school.value),
          school.value.honors,
        ]
          .filter(Boolean)
          .join(' · ') || 'No degree or dates',
    })),
    ...certifications.map((cert) => ({
      ...cert,
      label: cert.value.name.trim() || 'Certification',
      details:
        [
          cert.value.issuer,
          cert.value.year,
          cert.value.expires && `Expires ${cert.value.expires}`,
          cert.value.link,
        ]
          .filter(Boolean)
          .join(' · ') || 'No issuer or year',
    })),
  ];
  return items.map((item) =>
    Card.card(h)
      .key(item.key)
      .children(
        h.div
          .class('flex flex-col gap-2 p-4')
          .children(
            tick(item.key, item.label),
            Typography.muted(h).children(item.details),
            item.exists &&
              Typography.muted(h).children('Already in your bank. Tick it to add it anyway.'),
            item.value.private && badge(h).children('Private'),
            problems(h, item.problems),
          ),
      ),
  );
}

function previewPanel(h: Html.H<Msg>, preview: Plan.ImportPreview, model: Model) {
  const ticks = new Set(model.ticks);
  const counts = Steps.countsLabel(Steps.importSteps(preview, ticks, ''));
  const tick = itemTick(h, preview, ticks);
  return [
    ...problems(h, preview.ignored),
    preview.role && Shared.bankSection(h, 'Role', rolePreview(h, preview.role, tick)),
    Array.isReadonlyArrayNonEmpty(preview.projects) &&
      Shared.bankSection(
        h,
        'Projects',
        preview.projects.map((project) => projectPreview(h, project, tick)),
      ),
    (Array.isReadonlyArrayNonEmpty(preview.education) ||
      Array.isReadonlyArrayNonEmpty(preview.certifications)) &&
      Shared.bankSection(h, 'Education and certifications', credentialPreviews(h, preview, tick)),
    h.div.class('flex flex-col items-start gap-2 border-t border-line pt-4').children(
      button(h, {
        variant: 'primary',
        label: counts ? `Add ${counts}` : 'Tick something to add',
        disabled: !counts || h.isRunning(ScreenModel.AddImport),
        onPress: Message.ClickedAdd(),
      }),
      Typography.muted(h).children(
        'Nothing is reworded. You can edit every line in the studio afterwards.',
      ),
    ),
  ];
}

function githubForm(h: Html.H<Msg>, model: Model) {
  const pending = h.isRunning(ScreenModel.MineRepository);
  return Shared.bankSection(
    h,
    'Mine from GitHub',
    h.form
      .class('flex flex-col gap-2')
      .on('submit', ({ fields }) =>
        Message.ClickedMine({ repo: fields['repo'] ?? '', author: fields['author'] ?? '' }),
      )
      .children(
        Typography.muted(h).children(
          'Enter a GitHub repository to extract grounded projects and facts straight into the preview below. Nothing is added to your bank until you review and press Add.',
        ),
        h.div.class('flex flex-col gap-1').children(
          label(h, { htmlFor: 'github-repo' }).children('GitHub repository'),
          input(h)
            .attrs({
              id: 'github-repo',
              name: 'repo',
              placeholder: 'owner/repo or https://github.com/owner/repo',
              autocomplete: 'off',
            })
            .value(model.repo)
            .on('input', ({ value }) => Message.TypedRepo({ repo: value })),
        ),
        h.div.class('flex flex-col gap-1').children(
          label(h, { htmlFor: 'github-author' }).children('Your GitHub handle or email (optional)'),
          input(h)
            .attrs({
              id: 'github-author',
              name: 'author',
              placeholder: 'e.g. eggdev or you@example.com',
              autocomplete: 'off',
            })
            .value(model.author)
            .on('input', ({ value }) => Message.TypedAuthor({ author: value })),
        ),
        button(h, {
          variant: 'secondary',
          label: pending ? 'Mining repository…' : 'Mine repository',
          onPress: Message.ClickedMine({ repo: model.repo, author: model.author }),
          disabled: pending || !model.repo.trim(),
          className: 'self-start',
        }),
        text(h)
          .attrs({ role: 'status', 'aria-live': 'polite' })
          .children(model.miningProblem ?? model.miningNote),
      ),
  );
}

function blockForm(h: Html.H<Msg>, model: Model) {
  return h.form
    .class('flex flex-col gap-2')
    .on('submit', Message.Checked())
    .children(
      label(h, { htmlFor: 'bank-import-block' }).children('Bank-import block'),
      Typography.muted(h)
        .attr('id', 'bank-import-hint')
        .children('The JSON bare, or inside its ```bank-import fence. Cmd+Enter checks it.'),
      textarea(h, { mono: true })
        .attrs({
          id: 'bank-import-block',
          rows: '8',
          autocomplete: 'off',
          'aria-describedby': 'bank-import-hint bank-import-status',
          'aria-invalid': model.problem ? 'true' : undefined,
        })
        .value(model.text)
        .disabled(h.isRunning(ScreenModel.AddImport))
        .on('input', ({ value }) => Message.Typed({ text: value })),
      button(h, {
        variant: 'secondary',
        label: 'Check',
        onPress: Message.Checked(),
        className: 'self-start',
        disabled: h.isRunning(ScreenModel.AddImport),
      }),
      text(h)
        .attrs({ id: 'bank-import-status', role: 'status', 'aria-live': 'polite' })
        .children(
          model.problem,
          model.checked && model.checked.text !== model.text && 'The text changed. Check it again.',
          model.changed &&
            'Your bank changed since the check, so the preview below is new. Look at it again, then press Add.',
        ),
    );
}

export const BankImportScreen = Html.component(ScreenModel.definition)
  .make({
    ...ScreenModel.logic,
    view: (h, model) => {
      if (!model.tree || !model.credentials) {
        return Shared.bankPage(h, 'Import work', skeleton(h), { back: Shared.bankBack });
      }
      const home = model.tree.roles.find(({ role }) => role.id === h.props.roleId)?.role;
      const gone = Boolean(h.props.roleId && !home);
      if (gone && !model.text) {
        return Shared.bankPage(
          h,
          'Role not found',
          emptyState(h, {
            title: 'This role is not in your bank',
            description:
              'The link may be old, or the role was deleted. Import from the knowledge bank instead.',
            action: Shared.bankLink(h, Studio.studioPaths.importWork, 'Import into the bank'),
          }),
          { back: Shared.bankBack },
        );
      }
      const employer = home?.employer.trim();
      const title = home ? `Import into ${employer || 'this role'}` : 'Import work';
      const back = home
        ? { href: Studio.studioPaths.role(home.id), label: employer || 'Role' }
        : Shared.bankBack;
      const preview = ScreenModel.currentPreview(model);
      return Shared.bankPage(
        h,
        title,
        [
          Typography.muted(h).children(
            home
              ? 'Paste a bank-import block. Its projects, with their facts and technologies, go to this role exactly as written.'
              : 'Paste a bank-import block, as your mining agent wrote it. The studio adds the role, its projects, facts and technologies, and any schools and certifications, exactly as written.',
          ),
          gone &&
            text(h).children(
              "The role you pasted this for is no longer in your bank, so it imports into the bank. Check it again: the block's own role goes in, or matches one you have.",
            ),
          githubForm(h, model),
          blockForm(h, model),
          preview && h.div.class('flex flex-col gap-4').children(previewPanel(h, preview, model)),
          model.stats && Shared.agentStatsPanel(h, model.stats),
        ],
        { back },
      );
    },
  })
  .pipe(Component.provide(ScreenModel.layers));
