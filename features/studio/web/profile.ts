import * as StudioGate from '@features/studio/gate';
import * as Screen from '@features/studio/model/profile-screen';
import * as BankParts from '@features/studio/web/bank-parts';
import * as SlopSans from '@features/studio/web/slop-sans';
import * as Alert from '@repo/design-system/ui/web/alert';
import { button } from '@repo/design-system/ui/web/button';
import { field as dsField } from '@repo/design-system/ui/web/field';
import { heading } from '@repo/design-system/ui/web/heading';
import { input } from '@repo/design-system/ui/web/input';
import { skeleton } from '@repo/design-system/ui/web/skeleton';
import { switchControl } from '@repo/design-system/ui/web/switch';
import { textarea } from '@repo/design-system/ui/web/textarea';
import * as Typography from '@repo/design-system/ui/web/typography';
import * as Workspace from '@repo/design-system/ui/web/workspace';
import * as Return from '@repo/jobs/ui/resume-return';
import * as Checks from '@repo/profile/contract/checks';
import * as Profile from '@repo/profile/contract/profile';
import * as Search from '@repo/profile/contract/search';
import { EditProfile } from '@repo/profile/ui/edit-profile';
import { Option } from 'effect';
import { AsyncResult } from 'effect/reactivity';
import type { View } from 'effect/ui';
import { Html } from 'effect/ui/html';

const { Message } = Screen;
type H = Html.H<Screen.Message>;
type FieldOptions = {
  readonly field: Screen.Field;
  readonly label: string;
  readonly tooltip?: string;
  readonly placeholder?: string;
  readonly autocomplete?: string;
  readonly inputmode?: 'email' | 'tel' | 'url';
  readonly multiline?: boolean;
  readonly outwardCopy?: boolean;
};

const shortAboutFields: ReadonlyArray<FieldOptions> = [
  { field: 'name', label: 'Name', autocomplete: 'name' },
  { field: 'headline', label: 'Headline', outwardCopy: true },
];
const longAboutFields: ReadonlyArray<FieldOptions> = [
  { field: 'pitch', label: 'Pitch', multiline: true, outwardCopy: true },
  {
    field: 'howIWork',
    label: 'Work style summary',
    tooltip:
      'One concise statement (up to 220 characters) included word-for-word in generated resume summaries.',
    multiline: true,
    outwardCopy: true,
  },
  {
    field: 'voice',
    label: 'Voice',
    tooltip:
      'Guides the tone of your public chat. Visitors do not see it directly, though the chat reads it.',
    multiline: true,
    outwardCopy: true,
  },
];
const contactFields: ReadonlyArray<FieldOptions> = [
  {
    field: 'email',
    label: 'Email',
    placeholder: 'name@example.com',
    inputmode: 'email',
    autocomplete: 'email',
  },
  { field: 'phone', label: 'Phone', inputmode: 'tel', autocomplete: 'tel' },
  { field: 'place', label: 'Place', placeholder: 'City or remote' },
];

function profileField(h: H, model: Screen.Model, profile: Profile.Profile, config: FieldOptions) {
  const { field, label, tooltip, placeholder, autocomplete, inputmode, multiline, outwardCopy } =
    config;
  const value = Screen.shownText(profile, model, field);
  const problem = model.checked.includes(field) ? Checks.fieldProblem(field, value) : undefined;
  const id = `profile-${field}`;
  const attrs = {
    autocomplete: autocomplete ?? 'off',
    inputmode,
    placeholder,
    maxlength: String(Profile.profileLimits[field]),
  } satisfies Parameters<ReturnType<typeof input<Screen.Message>>['attrs']>[0];
  const changed = (next: { readonly value: string }) =>
    Message.ChangedText({ field, value: next.value });
  const blurred = Message.BlurredText({ field });
  const editor = multiline
    ? textarea(h).attrs(attrs).value(value).on('input', changed).on('blur', blurred)
    : input(h).attrs(attrs).value(value).on('input', changed).on('blur', blurred);
  return h.div
    .key(field)
    .attr('data-outward-copy', outwardCopy ? 'true' : undefined)
    .children(
      dsField(h, {
        label,
        htmlFor: id,
        ...(tooltip ? { tooltip } : {}),
        ...(problem ? { error: problem } : {}),
        children: editor,
      }),
    );
}

function section(
  h: H,
  title: string,
  ...children: ReadonlyArray<View.Input<Screen.Message, never>>
) {
  return h.section
    .attr('aria-label', title)
    .class('grid gap-4 border-t border-line pt-5')
    .children(heading(h, 2).children(title), ...children);
}

function links(h: H, profile: Profile.Profile, model: Screen.Model) {
  const rows = Screen.liveLinks(profile, model.linkDraft);
  const full = rows.length >= Profile.profileLimits.links;
  return h.div.class('grid justify-items-start gap-3').children(
    Typography.h3(h).children('Links'),
    rows.map((row, index) => {
      const number = index + 1;
      const id = `profile-link-${row.id}`;
      const problem = row.checked ? Checks.linkProblem(row) : undefined;
      return h.fieldset
        .key(row.id)
        .class('grid w-full gap-3 border-b border-line py-3 last:border-b-0')
        .children(
          h.legend.class('sr-only').children(`Link ${number}`),
          h.div.class('@container').children(
            h.div.class('grid grid-cols-1 gap-3 @md:grid-cols-2').children(
              h.div.class('min-w-0').children(
                dsField(h, {
                  label: 'Label',
                  htmlFor: `${id}-label`,
                  children: input(h)
                    .attrs({
                      placeholder: 'My site',
                      maxlength: String(Profile.profileLimits.linkLabel),
                    })
                    .value(row.label)
                    .on('input', ({ value }) =>
                      Message.ChangedLink({ id: row.id, part: 'label', value }),
                    )
                    .on('blur', Message.BlurredLink({ id: row.id })),
                }),
              ),
              h.div.class('min-w-0').children(
                dsField(h, {
                  label: 'Web address',
                  htmlFor: `${id}-url`,
                  ...(problem ? { error: problem } : {}),
                  children: input(h)
                    .attrs({
                      placeholder: 'https://example.com',
                      inputmode: 'url',
                      autocomplete: 'url',
                      maxlength: String(Profile.profileLimits.linkUrl),
                    })
                    .value(row.url)
                    .on('input', ({ value }) =>
                      Message.ChangedLink({ id: row.id, part: 'url', value }),
                    )
                    .on('blur', Message.BlurredLink({ id: row.id })),
                }),
              ),
            ),
          ),
          button(h, { variant: 'ghost', size: 'sm', onPress: Message.RemovedLink({ id: row.id }) })
            .class('justify-self-start')
            .children(`Remove link ${number}`),
        );
    }),
    button(h, {
      variant: 'outline',
      size: 'sm',
      disabled: full,
      onPress: Message.AddedLink(),
    }).children('Add a link'),
    full && Typography.muted(h).children(`Up to ${Profile.profileLimits.links} links.`),
  );
}

function search(h: H, model: Screen.Model, profile: Profile.Profile) {
  const titleFallback = Search.fallbackTitle(profile);
  const descriptionFallback = Search.fallbackDescription(profile);
  const title = Search.clipped(
    Search.oneLine(Screen.shownText(profile, model, 'searchTitle')) || titleFallback || 'Your name',
    Search.titleLength,
  );
  const description = Search.clipped(
    Search.oneLine(Screen.shownText(profile, model, 'searchDescription')) || descriptionFallback,
    Search.descriptionLength,
  );
  const image = Checks.previewImageAddress(Screen.shownText(profile, model, 'previewImage'));
  const visible = model.searchVisibility ?? Profile.searchSettingsOf(profile).showInSearch;
  return section(
    h,
    'Search and sharing',
    h.div.class('@container flex flex-col gap-4').children(
      h.div.class('grid grid-cols-1 gap-4 @md:grid-cols-2').children(
        h.div.class('min-w-0').children(
          profileField(h, model, profile, {
            field: 'searchTitle',
            label: 'Search title',
            placeholder: titleFallback,
          }),
        ),
        h.div.class('min-w-0').children(
          profileField(h, model, profile, {
            field: 'previewImage',
            label: 'Preview image',
            tooltip: 'Hosted image URL. At least 1200 by 630 pixels works best.',
            placeholder: 'https://example.com/photo.jpg',
            inputmode: 'url',
          }),
        ),
      ),
    ),
    profileField(h, model, profile, {
      field: 'searchDescription',
      label: 'Search description',
      placeholder: descriptionFallback,
      multiline: true,
    }),
    h.div.class('flex flex-wrap items-center gap-2').children(
      switchControl(h, {
        key: 'profile-search',
        label: 'Show this page in search engines',
        checked: visible,
        onCheckedChange: (value) => Message.ChangedSearchVisibility({ value }),
      }),
      BankParts.helpTip(
        h,
        'profile-search-help',
        'Show this page in search engines',
        'Off asks search engines not to list your page. People with the link can still open it.',
      ),
    ),
    h.div.class('@container').children(
      h.div.class('grid grid-cols-1 items-start gap-6 @md:grid-cols-2').children(
        h.div
          .class('grid min-w-0 gap-2')
          .children(
            Typography.h3(h).children('Search result'),
            h.div
              .class('grid gap-1 rounded-control bg-surface-raised p-4')
              .children(
                h.div.class('font-medium').children(title),
                description && Typography.muted(h).children(description),
                !visible &&
                  Typography.muted(h).children('Search engines are asked not to list this page.'),
              ),
          ),
        image &&
          h.div.class('grid max-w-sm gap-2').children(
            Typography.h3(h).children('Shared link'),
            h.div.class('overflow-hidden rounded-control bg-surface-raised').children(
              h.img
                .attrs({
                  src: image,
                  alt: '',
                  loading: 'lazy',
                  referrerpolicy: 'no-referrer',
                })
                .class('aspect-video w-full object-cover'),
              h.div
                .class('grid gap-1 p-3')
                .children(
                  h.div.class('font-medium').children(title),
                  description && Typography.muted(h).children(description),
                ),
            ),
          ),
      ),
    ),
  );
}

function profileSkeleton<M>(h: Html.H<M>) {
  return h.div
    .key('profile-skeleton')
    .attrs({ role: 'status', 'aria-label': 'Loading profile' })
    .class('@container grid gap-6 pb-8')
    .children(
      h.div
        .class('grid grid-cols-1 gap-4 @md:grid-cols-2')
        .children(
          h.div.class('min-w-0').children(skeleton(h, { height: 14 })),
          h.div.class('min-w-0').children(skeleton(h, { height: 14 })),
        ),
      skeleton(h, { height: 22 }),
      skeleton(h, { height: 22 }),
      skeleton(h, { height: 13 }),
      skeleton(h, { height: 13 }),
    );
}

export const ProfileScreen = Html.component(Screen.definition).make({
  ...Screen.logic,
  view: (h, model) => {
    const ready = model.hydrated && AsyncResult.isSuccess(h.queries.profile) && model.resumeLoaded;
    if (!ready) {
      return Workspace.collection(h, {
        title: 'Profile',
        children: profileSkeleton(h),
      });
    }
    const stored = Option.getOrUndefined(AsyncResult.value(h.queries.profile));
    const profile = Screen.currentProfile(h.queries.profile);
    const statuses = Screen.summaryStatuses(model, profile);
    const statusText = Screen.profileSaveStatus(
      model,
      stored !== undefined,
      h.isRunning(EditProfile),
    );
    return Workspace.collection(h, {
      title: 'Profile',
      children: h.div
        .key('profile-content')
        .class('grid w-full gap-6 pb-8')
        .children(
          !profile.name.trim() &&
            Alert.alert(h, {
              size: 'sm',
              description: 'Add your name to publish your public page.',
            }),
          h.div
            .attrs({ role: 'status', 'aria-live': 'polite' })
            .class('min-h-6')
            .children(
              model.error
                ? Alert.alert(h, { variant: 'destructive', size: 'sm', description: statusText })
                : statusText && Typography.muted(h).children(statusText),
            ),
          section(
            h,
            'About',
            h.div
              .attrs({ id: 'profile-identity', tabindex: '-1' })
              .onMount(Return.reveal({ id: 'profile-identity' }))
              .class('@container')
              .children(
                h.div.class('grid grid-cols-1 gap-4 @md:grid-cols-2').children(
                  shortAboutFields.map((config) =>
                    h.div
                      .key(config.field)
                      .class('min-w-0')
                      .children(profileField(h, model, profile, config)),
                  ),
                ),
              ),
            longAboutFields.map((config) => profileField(h, model, profile, config)),
          ),
          section(
            h,
            'Contact',
            h.div.class('@container').children(
              h.div.class('grid grid-cols-1 gap-4 @md:grid-cols-2').children(
                contactFields.map((config) =>
                  h.div
                    .key(config.field)
                    .class('min-w-0')
                    .children(profileField(h, model, profile, config)),
                ),
              ),
            ),
            links(h, profile, model),
          ),
          section(
            h,
            'Published outputs',
            h.div.class('flex flex-col').children(
              Workspace.row(h, {
                title: 'General resume',
                href: StudioGate.studioPaths.generalResume,
                ...(statuses.generalResume
                  ? { meta: h.span.class('truncate').children(statuses.generalResume) }
                  : {}),
              }),
              Workspace.row(h, {
                title: 'LinkedIn',
                href: StudioGate.studioPaths.linkedin,
                ...(statuses.linkedin
                  ? { meta: h.span.class('truncate').children(statuses.linkedin) }
                  : {}),
              }),
              Workspace.row(h, {
                title: 'Visitor chats',
                href: StudioGate.studioPaths.visitors,
                meta: h.span.class('truncate').children('Public page questions and fit checks'),
              }),
            ),
            SlopSans.SlopSansToggle(h, { props: {} }),
          ),
          search(h, model, profile),
        ),
    });
  },
});
