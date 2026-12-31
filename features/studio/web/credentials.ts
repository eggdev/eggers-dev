import * as SharedModel from '@features/studio/model/bank-screen';
import * as ScreenModel from '@features/studio/model/credentials-screen';
import * as Shared from '@features/studio/web/bank-parts';
import * as Checks from '@repo/bank/contract/checks';
import type * as Credentials from '@repo/bank/contract/credentials';
import * as Limits from '@repo/bank/contract/limits';
import { button } from '@repo/design-system/ui/web/button';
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

const listCap = 8;

function schoolRow(h: Html.H<Msg>, school: Credentials.Education, errors: Errors) {
  const { id } = school;
  const field = (key: SchoolField, label: string, max: number) => {
    const fieldId = `${id}-${key}`;
    const error = errors[fieldId];
    const commit = (value: string) =>
      Message.Changed({ change: Change.SchoolEdited({ id, field: key, value }) });
    return Shared.bankField(
      h,
      {
        id: fieldId,
        label,
        value: school[key] ?? '',
        max,
        ...(error ? { error } : {}),
      },
      commit,
      commit,
      (dirty) => Message.FieldDirty({ id: fieldId, dirty }),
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
  return h.div
    .key(id)
    .class('flex flex-col gap-3 border-b border-line py-4 last:border-b-0')
    .children(
      Typography.h3(h).children(school.school.trim() || 'New school'),
      h.div
        .class('@container')
        .children(
          h.div
            .class('grid grid-cols-1 gap-3 @md:grid-cols-3')
            .children(
              h.div.class('min-w-0').children(field('school', 'School', Limits.bankLimits.school)),
              h.div.class('min-w-0').children(field('degree', 'Degree', Limits.bankLimits.degree)),
              h.div
                .class('min-w-0')
                .children(field('field', 'Field of study', Limits.bankLimits.school)),
            ),
        ),
      h.div
        .class('flex flex-wrap items-end gap-4')
        .children(
          month('start', 'Start'),
          month('end', 'End'),
          h.div
            .class('min-w-0 flex-1')
            .children(field('honors', 'Honors', Limits.bankLimits.honors)),
        ),
      h.div.class('flex flex-wrap items-center gap-4').children(
        Shared.privacySwitch(h, {
          id,
          checked: school.private,
          pending: h.isRunning(SharedModel.BankPrivacy, { id }),
          hint: 'Keeps this school off your public page.',
          toggle: (value) => Message.ChangedPrivacy({ kind: 'education', id, value }),
        }),
        Shared.deleteControl(
          h,
          'Delete school',
          'Delete this school?',
          Message.Changed({ change: Change.Deleted({ kind: 'education', id }) }),
          `delete-school-${id}`,
        ),
      ),
    );
}

function certificationRow(
  h: Html.H<Msg>,
  certification: Credentials.Certification,
  errors: Errors,
) {
  const { id } = certification;
  const link = Checks.linkOf(certification.link ?? '');
  const field = (key: CertField, label: string, max: number, placeholder?: string) => {
    const fieldId = `${id}-${key}`;
    const error = errors[fieldId];
    const commit = (value: string) =>
      Message.Changed({ change: Change.CertificationEdited({ id, field: key, value }) });
    return Shared.bankField(
      h,
      {
        id: fieldId,
        label,
        value: certification[key] ?? '',
        max,
        ...(placeholder ? { placeholder } : {}),
        ...(error ? { error } : {}),
      },
      commit,
      commit,
      (dirty) => Message.FieldDirty({ id: fieldId, dirty }),
    );
  };
  return h.div
    .key(id)
    .class('flex flex-col gap-3 border-b border-line py-4 last:border-b-0')
    .children(
      Typography.h3(h).children(certification.name.trim() || 'New certification'),
      h.div
        .class('@container')
        .children(
          h.div
            .class('grid grid-cols-1 gap-3 @md:grid-cols-3')
            .children(
              h.div
                .class('min-w-0')
                .children(field('name', 'Name', Limits.bankLimits.certification)),
              h.div.class('min-w-0').children(field('issuer', 'Issuer', Limits.bankLimits.issuer)),
              h.div.class('w-32 max-w-full').children(field('year', 'Year earned', 4, 'YYYY')),
            ),
        ),
      h.div.class('flex flex-wrap items-end gap-4').children(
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
        h.div
          .class('min-w-0 flex-1')
          .children(
            h.div
              .class('flex flex-col gap-1')
              .children(
                field('link', 'Link', Limits.bankLimits.website),
                link &&
                  h.a
                    .attrs({ href: link, target: '_blank', rel: 'noopener noreferrer' })
                    .class('self-start text-caption text-fg-muted underline underline-offset-4')
                    .children(Checks.websiteLabel(link)),
              ),
          ),
      ),
      h.div.class('flex flex-wrap items-center gap-4').children(
        Shared.privacySwitch(h, {
          id,
          checked: certification.private,
          pending: h.isRunning(SharedModel.BankPrivacy, { id }),
          hint: 'Keeps this certification off your public page.',
          toggle: (value) => Message.ChangedPrivacy({ kind: 'certification', id, value }),
        }),
        Shared.deleteControl(
          h,
          'Delete certification',
          'Delete this certification?',
          Message.Changed({ change: Change.Deleted({ kind: 'certification', id }) }),
          `delete-certification-${id}`,
        ),
      ),
    );
}

function credentialsSkeleton<M>(h: Html.H<M>) {
  return h.div
    .key('credentials-skeleton')
    .attrs({ role: 'status', 'aria-label': 'Loading education and certifications' })
    .class('flex flex-col gap-5')
    .children(skeleton(h, { height: 30 }), skeleton(h, { height: 30 }));
}

export const CredentialsScreen = Html.component(ScreenModel.definition)
  .make({
    ...ScreenModel.logic,
    view: (h, model) => {
      const { credentials, edited, error, fieldErrors } = model;
      const schools = credentials?.education ?? [];
      const certs = credentials?.certifications ?? [];
      const visibleSchools = model.showAllEducation ? schools : schools.slice(0, listCap);
      const visibleCerts = model.showAllCertifications ? certs : certs.slice(0, listCap);
      return Shared.bankPage(
        h,
        'Education and certifications',
        [
          Shared.saveStatus(
            h,
            h.isRunning(ScreenModel.EditCredential) ||
              h.isRunning(SharedModel.BankPrivacy) ||
              model.dirtyFields.length > 0,
            edited,
            error,
          ),
          model.hydrated && credentials
            ? h.div
                .key('credentials-content')
                .class('flex flex-col gap-5')
                .children(
                  Shared.bankSection(
                    h,
                    'Education',
                    Array.isReadonlyArrayNonEmpty(schools)
                      ? h.div.class('flex flex-col gap-2').children(
                          visibleSchools.map((school) => schoolRow(h, school, fieldErrors)),
                          schools.length > listCap &&
                            button(h, {
                              variant: 'ghost',
                              size: 'sm',
                              className: 'self-start',
                              label: model.showAllEducation
                                ? 'Show fewer schools'
                                : `Show all ${schools.length} schools`,
                              onPress: Message.ToggledAllEducation(),
                            }),
                        )
                      : Typography.muted(h).children('No schools yet.'),
                    button(h, {
                      variant: 'secondary',
                      size: 'sm',
                      label: 'Add a school',
                      onPress: Message.Changed({ change: Change.Added({ kind: 'education' }) }),
                    }),
                  ),
                  Shared.bankSection(
                    h,
                    'Certifications',
                    Array.isReadonlyArrayNonEmpty(certs)
                      ? h.div.class('flex flex-col gap-2').children(
                          visibleCerts.map((item) => certificationRow(h, item, fieldErrors)),
                          certs.length > listCap &&
                            button(h, {
                              variant: 'ghost',
                              size: 'sm',
                              className: 'self-start',
                              label: model.showAllCertifications
                                ? 'Show fewer certifications'
                                : `Show all ${certs.length} certifications`,
                              onPress: Message.ToggledAllCertifications(),
                            }),
                        )
                      : Typography.muted(h).children('No certifications yet.'),
                    button(h, {
                      variant: 'secondary',
                      size: 'sm',
                      label: 'Add a certification',
                      onPress: Message.Changed({ change: Change.Added({ kind: 'certification' }) }),
                    }),
                  ),
                )
            : credentialsSkeleton(h),
        ],
        { back: Shared.bankBack },
      );
    },
  })
  .pipe(Component.provide(ScreenModel.layers));
