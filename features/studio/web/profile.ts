import * as StudioGate from '@features/studio/gate';
import * as Screen from '@features/studio/model/profile-screen';
import { button } from '@repo/design-system/ui/web/button';
import { heading } from '@repo/design-system/ui/web/heading';
import { input } from '@repo/design-system/ui/web/input';
import { label as fieldLabel } from '@repo/design-system/ui/web/label';
import { switchControl } from '@repo/design-system/ui/web/switch';
import { textarea } from '@repo/design-system/ui/web/textarea';
import * as Typography from '@repo/design-system/ui/web/typography';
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
  readonly hint?: string;
  readonly placeholder?: string;
  readonly autocomplete?: string;
  readonly inputmode?: 'email' | 'tel' | 'url';
  readonly multiline?: boolean;
};

const aboutFields: ReadonlyArray<FieldOptions> = [
  {
    field: 'name',
    label: 'Name',
    hint: 'The one field your public page needs.',
    autocomplete: 'name',
  },
  {
    field: 'headline',
    label: 'Headline',
    hint: 'One line under your name, such as the kind of work you do.',
  },
  {
    field: 'pitch',
    label: 'Pitch',
    hint: 'A few sentences in your own words: who you are and what you care about.',
    multiline: true,
  },
  {
    field: 'howIWork',
    label: 'How I work',
    hint: 'One crisp statement of how you work (up to 220 characters). Shown word-for-word in generated resume summaries.',
    multiline: true,
  },
  {
    field: 'voice',
    label: 'Voice',
    hint: 'How the public chat should sound: your words, your tone, a few examples. Visitors do not see it on your page, but the public chat reads it, so write nothing here that you would not say in public.',
    multiline: true,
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
  {
    field: 'place',
    label: 'Place',
    hint: 'Where you are, such as a city, and whether you work remotely.',
  },
];

function profileField(h: H, model: Screen.Model, profile: Profile.Profile, config: FieldOptions) {
  const { field, label, hint, placeholder, autocomplete, inputmode, multiline } = config;
  const value = Screen.shownText(profile, model, field);
  const problem = model.checked.includes(field) && Checks.fieldProblem(field, value);
  const id = `profile-${field}`;
  const description = [hint && `${id}-hint`, problem && `${id}-problem`].filter(Boolean).join(' ');
  const attrs = {
    autocomplete: autocomplete ?? 'off',
    inputmode,
    placeholder,
    maxlength: String(Profile.profileLimits[field]),
    'aria-invalid': problem ? 'true' : undefined,
    'aria-describedby': description || undefined,
  } satisfies Parameters<ReturnType<typeof input<Screen.Message>>['attrs']>[0];
  const changed = (next: { readonly value: string }) =>
    Message.ChangedText({ field, value: next.value });
  const blurred = Message.BlurredText({ field });
  const editor = multiline
    ? textarea(h).id(id).attrs(attrs).value(value).on('input', changed).on('blur', blurred)
    : input(h).id(id).attrs(attrs).value(value).on('input', changed).on('blur', blurred);
  return h.div
    .key(field)
    .class('grid gap-1')
    .children(
      fieldLabel(h, { htmlFor: id }).children(label),
      hint && Typography.muted(h).id(`${id}-hint`).children(hint),
      editor,
      problem && h.div.id(`${id}-problem`).class('text-caption text-error-fg').children(problem),
    );
}

function section(
  h: H,
  title: string,
  ...children: ReadonlyArray<View.Input<Screen.Message, never>>
) {
  return h.section
    .attr('aria-label', title)
    .class('grid gap-4')
    .children(
      h.div.class('border-b border-line pb-2').children(heading(h, 2).children(title)),
      ...children,
    );
}

function links(h: H, profile: Profile.Profile, model: Screen.Model) {
  const rows = Screen.liveLinks(profile, model.linkDraft);
  const full = rows.length >= Profile.profileLimits.links;
  return h.div.class('grid justify-items-start gap-3').children(
    h.div.children(
      Typography.h3(h).children('Links'),
      Typography.muted(h).children(
        'Your site, your code or a profile elsewhere. The text is what your public page shows.',
      ),
    ),
    rows.map((row, index) => {
      const number = index + 1;
      const id = `profile-link-${row.id}`;
      const problem = row.checked && Checks.linkProblem(row);
      return h.fieldset
        .key(row.id)
        .class('grid w-full gap-3 rounded-control border border-line p-3')
        .children(
          h.legend.class('sr-only').children(`Link ${number}`),
          h.div.class('grid gap-1').children(
            fieldLabel(h, { htmlFor: `${id}-label` }).children('Text'),
            input(h)
              .id(`${id}-label`)
              .attrs({ placeholder: 'My site', maxlength: String(Profile.profileLimits.linkLabel) })
              .value(row.label)
              .on('input', ({ value }) => Message.ChangedLink({ id: row.id, part: 'label', value }))
              .on('blur', Message.BlurredLink({ id: row.id })),
          ),
          h.div.class('grid gap-1').children(
            fieldLabel(h, { htmlFor: `${id}-url` }).children('Web address'),
            input(h)
              .id(`${id}-url`)
              .attrs({
                placeholder: 'https://example.com',
                inputmode: 'url',
                autocomplete: 'url',
                maxlength: String(Profile.profileLimits.linkUrl),
                'aria-describedby': problem ? `${id}-problem` : undefined,
                'aria-invalid': problem ? 'true' : undefined,
              })
              .value(row.url)
              .on('input', ({ value }) => Message.ChangedLink({ id: row.id, part: 'url', value }))
              .on('blur', Message.BlurredLink({ id: row.id })),
            problem &&
              h.div.id(`${id}-problem`).class('text-caption text-error-fg').children(problem),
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
    full &&
      Typography.muted(h).children(`You can keep up to ${Profile.profileLimits.links} links.`),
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
    Typography.muted(h).children(
      'What search engines and link previews show. Leave a field empty to use your profile.',
    ),
    profileField(h, model, profile, {
      field: 'searchTitle',
      label: 'Search title',
      hint: 'The title of your page in search results and shared links.',
      placeholder: titleFallback,
    }),
    profileField(h, model, profile, {
      field: 'searchDescription',
      label: 'Search description',
      hint: 'A sentence or two under the title in search results.',
      placeholder: descriptionFallback,
      multiline: true,
    }),
    profileField(h, model, profile, {
      field: 'previewImage',
      label: 'Preview image',
      hint: 'The web address of an image you host elsewhere. At least 1200 by 630 pixels works best.',
      placeholder: 'https://example.com/photo.jpg',
      inputmode: 'url',
    }),
    h.div.class('grid gap-1').children(
      switchControl(h, {
        key: 'profile-search',
        label: 'Show this page in search engines',
        checked: visible,
        attrs: { 'aria-describedby': 'profile-search-hint' },
        onCheckedChange: (value) => Message.ChangedSearchVisibility({ value }),
      }),
      Typography.muted(h)
        .id('profile-search-hint')
        .children(
          'Off asks search engines not to list your page. People with the link can still open it.',
        ),
    ),
    h.div
      .class('grid gap-1')
      .children(
        Typography.h3(h).children('Search result'),
        h.div
          .class('grid gap-1 rounded-control border border-line p-4')
          .children(
            h.div.class('font-medium').children(title),
            description && Typography.muted(h).children(description),
            !visible &&
              Typography.muted(h).children('Search engines are asked not to list this page.'),
          ),
      ),
    image &&
      h.div
        .class('grid gap-2')
        .children(
          Typography.h3(h).children('Shared link'),
          h.div
            .class('max-w-sm overflow-hidden rounded-control border border-line')
            .children(
              h.img
                .attrs({ src: image, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' })
                .class('aspect-video w-full object-cover'),
              h.div
                .class('grid gap-1 p-3')
                .children(
                  h.div.class('font-medium').children(title),
                  description && Typography.muted(h).children(description),
                ),
            ),
        ),
  );
}

function destination(h: H, title: string, status: string, href: string, label: string) {
  return section(
    h,
    title,
    Typography.muted(h).attr('role', 'status').children(status),
    button(h, { element: h.a.attr('href', href), variant: 'outline', size: 'sm' })
      .class('justify-self-start')
      .children(label),
  );
}

export const ProfileScreen = Html.component(Screen.definition).make({
  ...Screen.logic,
  view: (h, model) => {
    const stored = Option.getOrUndefined(AsyncResult.value(h.queries.profile));
    const profile = Screen.currentProfile(h.queries.profile);
    const statuses = Screen.summaryStatuses(model, profile);
    return h.main.class('workspace-collection').children(
      h.header.class('workspace-header').children(
        heading(h, 1).children('Profile'),
        button(h, {
          element: h.a.attr('href', '/'),
          variant: 'outline',
          size: 'sm',
        }).children('View public page'),
      ),
      h.div.class('grid w-full max-w-xl gap-6 pb-8').children(
        h.div.class('grid gap-1').children(
          Typography.muted(h).children(
            profile.name.trim()
              ? 'Everything here except your voice is public. Leave a field empty to keep it off.'
              : 'Your public page says that it is not set up until you add your name.',
          ),
          h.div
            .attrs({ role: 'status', 'aria-live': 'polite' })
            .class('min-h-6')
            .children(
              Typography.muted(h).children(
                Screen.profileSaveStatus(model, stored !== undefined, h.isRunning(EditProfile)),
              ),
            ),
        ),
        section(
          h,
          'About',
          aboutFields.map((config) => profileField(h, model, profile, config)),
        ),
        section(
          h,
          'Contact',
          contactFields.map((config) => profileField(h, model, profile, config)),
          links(h, profile, model),
        ),
        destination(
          h,
          'General resume',
          statuses.generalResume,
          StudioGate.studioPaths.generalResume,
          'Open general resume',
        ),
        destination(
          h,
          'LinkedIn',
          statuses.linkedin,
          StudioGate.studioPaths.linkedin,
          'Open LinkedIn copy',
        ),
        search(h, model, profile),
      ),
    );
  },
});
