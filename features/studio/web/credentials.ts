import * as SharedModel from '@features/studio/model/bank-screen';
import * as ScreenModel from '@features/studio/model/credentials-screen';
import * as Shared from '@features/studio/web/bank';
import * as Checks from '@repo/bank/contract/checks';
import type * as Credentials from '@repo/bank/contract/credentials';
import * as Limits from '@repo/bank/contract/limits';
import { button } from '@repo/design-system/ui/web/button';
import * as Card from '@repo/design-system/ui/web/card';
import { skeleton } from '@repo/design-system/ui/web/skeleton';
import * as Typography from '@repo/design-system/ui/web/typography';
import { Array } from 'effect';
import { Component } from 'effect/ui';
import { Html } from 'effect/ui/html';

const { Message, Change } = ScreenModel;
type Msg = typeof Message.Type;
type Errors = typeof ScreenModel.definition.model.Type.fieldErrors;
type SchoolField = typeof Change.cases.SchoolEdited.Type.field;
type CertField = typeof Change.cases.CertificationEdited.Type.field;

function schoolCard(h: Html.H<Msg>, school: Credentials.Education, errors: Errors) {
  const { id } = school;
  const field = (key: SchoolField, label: string, max: number, hint?: string) => {
    const error = errors[`${id}-${key}`];
    return Shared.bankField(
      h,
      {
        id: `${id}-${key}`,
        label,
        value: school[key] ?? '',
        max,
        ...(hint ? { hint } : {}),
        ...(error ? { error } : {}),
      },
      (value) => Message.Changed({ change: Change.SchoolEdited({ id, field: key, value }) }),
    );
  };
  const month = (key: 'start' | 'end', label: string) => {
    const error = errors[`${id}-${key}`];
    return Shared.bankMonth(
      h,
      { id: `${id}-${key}`, value: school[key], label, ...(error ? { error } : {}) },
      (value) => Message.Changed({ change: Change.SchoolEdited({ id, field: key, value }) }),
    );
  };
  return Card.card(h)
    .key(id)
    .children(
      Card.cardHeader(h).children(Typography.h3(h).children(school.school.trim() || 'New school')),
      Card.cardContent(h).children(
        h.div.class('flex flex-col gap-3').children(
          field('school', 'School', Limits.bankLimits.school),
          field('degree', 'Degree', Limits.bankLimits.degree),
          field('field', 'Field of study', Limits.bankLimits.school),
          month('start', 'Start'),
          month('end', 'End'),
          field('honors', 'Honors', Limits.bankLimits.honors),
          Shared.privacySwitch(h, {
            id,
            checked: school.private,
            pending: h.isRunning(SharedModel.BankPrivacy, { id }),
            hint: 'Keeps this school off your public page. The studio still uses it.',
            toggle: (value) => Message.ChangedPrivacy({ kind: 'education', id, value }),
          }),
          Shared.deleteControl(
            h,
            'Delete school',
            'Delete this school?',
            Message.Changed({ change: Change.Deleted({ kind: 'education', id }) }),
          ),
        ),
      ),
    );
}

function certificationCard(
  h: Html.H<Msg>,
  certification: Credentials.Certification,
  errors: Errors,
) {
  const { id } = certification;
  const link = Checks.linkOf(certification.link ?? '');
  const field = (key: CertField, label: string, max: number, hint?: string) => {
    const error = errors[`${id}-${key}`];
    return Shared.bankField(
      h,
      {
        id: `${id}-${key}`,
        label,
        value: certification[key] ?? '',
        max,
        ...(hint ? { hint } : {}),
        ...(error ? { error } : {}),
      },
      (value) => Message.Changed({ change: Change.CertificationEdited({ id, field: key, value }) }),
    );
  };
  return Card.card(h)
    .key(id)
    .children(
      Card.cardHeader(h).children(
        Typography.h3(h).children(certification.name.trim() || 'New certification'),
      ),
      Card.cardContent(h).children(
        h.div.class('flex flex-col gap-3').children(
          field('name', 'Name', Limits.bankLimits.certification),
          field('issuer', 'Issuer', Limits.bankLimits.issuer),
          field('year', 'Year earned', 4, 'YYYY'),
          Shared.bankMonth(
            h,
            {
              id: `${id}-expires`,
              label: 'Expires',
              value: certification.expires ?? '',
              ...(errors[`${id}-expires`] ? { error: errors[`${id}-expires`] } : {}),
            },
            (value) =>
              Message.Changed({
                change: Change.CertificationEdited({ id, field: 'expires', value }),
              }),
          ),
          field('link', 'Link', Limits.bankLimits.website),
          link &&
            h.a
              .attrs({ href: link, target: '_blank', rel: 'noopener noreferrer' })
              .class('self-start underline')
              .children(Checks.websiteLabel(link)),
          Shared.privacySwitch(h, {
            id,
            checked: certification.private,
            pending: h.isRunning(SharedModel.BankPrivacy, { id }),
            hint: 'Keeps this certification off your public page. The studio still uses it.',
            toggle: (value) => Message.ChangedPrivacy({ kind: 'certification', id, value }),
          }),
          Shared.deleteControl(
            h,
            'Delete certification',
            'Delete this certification?',
            Message.Changed({ change: Change.Deleted({ kind: 'certification', id }) }),
          ),
        ),
      ),
    );
}

export const CredentialsScreen = Html.component(ScreenModel.definition)
  .make({
    ...ScreenModel.logic,
    view: (h, { credentials, edited, error, fieldErrors }) =>
      Shared.bankPage(
        h,
        'Education and certifications',
        [
          Typography.muted(h).children(
            'Your schools and certifications, in the fields an applicant tracking system reads. Your public chat answers from them unless you mark them private.',
          ),
          Shared.saveStatus(
            h,
            h.isRunning(ScreenModel.EditCredential) || h.isRunning(SharedModel.BankPrivacy),
            edited,
            error,
          ),
          credentials
            ? h.div.class('flex flex-col gap-4').children(
                Shared.bankSection(
                  h,
                  'Education',
                  Array.isReadonlyArrayNonEmpty(credentials.education)
                    ? credentials.education.map((school) => schoolCard(h, school, fieldErrors))
                    : Typography.muted(h).children(
                        'No schools yet. Add one with its degree and field of study.',
                      ),
                  button(h, {
                    variant: 'secondary',
                    label: 'Add a school',
                    onPress: Message.Changed({ change: Change.Added({ kind: 'education' }) }),
                  }),
                ),
                Shared.bankSection(
                  h,
                  'Certifications',
                  Array.isReadonlyArrayNonEmpty(credentials.certifications)
                    ? credentials.certifications.map((item) =>
                        certificationCard(h, item, fieldErrors),
                      )
                    : Typography.muted(h).children(
                        'No certifications yet. Add one with its issuer and the year you earned it.',
                      ),
                  button(h, {
                    variant: 'secondary',
                    label: 'Add a certification',
                    onPress: Message.Changed({ change: Change.Added({ kind: 'certification' }) }),
                  }),
                ),
              )
            : skeleton(h),
        ],
        { back: Shared.bankBack },
      ),
  })
  .pipe(Component.provide(ScreenModel.layers));
