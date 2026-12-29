import * as Screen from '@features/public-page/model/public-references-screen';
import type {
  PublicReferenceItem,
  SubmitIntroRequest,
} from '@features/public-page/model/public-references-screen';
import { button } from '@repo/design-system/ui/web/button';
import { heading } from '@repo/design-system/ui/web/heading';
import { input } from '@repo/design-system/ui/web/input';
import { label } from '@repo/design-system/ui/web/label';
import * as List from '@repo/design-system/ui/web/list';
import { text } from '@repo/design-system/ui/web/text';
import { textarea } from '@repo/design-system/ui/web/textarea';
import * as Typography from '@repo/design-system/ui/web/typography';
import * as Sanitize from '@repo/references/contract/sanitize';
import { Html } from 'effect/ui/html';

const { ReferencesMessage } = Screen;

function introForm(
  h: Html.H<Screen.ReferencesMessage>,
  options: {
    readonly reference: PublicReferenceItem;
    readonly ownerFirst: string;
    readonly requesterName: string;
    readonly requesterEmail: string;
    readonly requesterCompanyRole: string;
    readonly contextMessage: string;
    readonly formError: string;
    readonly submitting: boolean;
  },
) {
  const {
    reference,
    ownerFirst,
    requesterName,
    requesterEmail,
    requesterCompanyRole,
    contextMessage,
    formError,
    submitting,
  } = options;
  const maxContext = Sanitize.referencesLimits.contextMessage;
  const nameId = `intro-name-${reference.id}`;
  const emailId = `intro-email-${reference.id}`;
  const roleId = `intro-role-${reference.id}`;
  const contextId = `intro-context-${reference.id}`;

  return h.form
    .key(`form-${reference.id}`)
    .attr('novalidate', '')
    .class('mt-4 flex flex-col gap-4 rounded-surface border border-line bg-surface p-4')
    .on('submit', () => ReferencesMessage.SubmitRequested())
    .children(
      heading(h, 2).children(`Introduction to ${reference.name}`),
      h.div.class('flex flex-col gap-1.5').children(
        label(h).attr('for', nameId).children('Your name'),
        input(h, { disabled: submitting })
          .attrs({
            id: nameId,
            type: 'text',
            required: '',
            autocomplete: 'name',
            maxlength: String(Sanitize.referencesLimits.requesterName),
          })
          .value(requesterName)
          .on('input', ({ value }) => ReferencesMessage.NameChanged({ value })),
      ),
      h.div.class('flex flex-col gap-1.5').children(
        label(h).attr('for', emailId).children('Your email'),
        input(h, { disabled: submitting })
          .attrs({
            id: emailId,
            type: 'email',
            required: '',
            autocomplete: 'email',
            maxlength: String(Sanitize.referencesLimits.email),
          })
          .value(requesterEmail)
          .on('input', ({ value }) => ReferencesMessage.EmailChanged({ value })),
      ),
      h.div.class('flex flex-col gap-1.5').children(
        label(h).attr('for', roleId).children('Company or role (optional)'),
        input(h, { disabled: submitting })
          .attrs({
            id: roleId,
            type: 'text',
            autocomplete: 'organization',
            maxlength: String(Sanitize.referencesLimits.companyRole),
          })
          .value(requesterCompanyRole)
          .on('input', ({ value }) => ReferencesMessage.CompanyRoleChanged({ value })),
      ),
      h.div.class('flex flex-col gap-1.5').children(
        h.div
          .class('flex items-baseline justify-between gap-2')
          .children(
            label(h).attr('for', contextId).children('Context (optional)'),
            Typography.muted(h).children(`${contextMessage.length} / ${maxContext}`),
          ),
        textarea(h, { disabled: submitting, className: 'w-full' })
          .attrs({
            id: contextId,
            rows: '3',
            maxlength: String(maxContext),
            placeholder: 'Share the role or topic you want to discuss',
          })
          .value(contextMessage)
          .on('input', ({ value }) => ReferencesMessage.ContextChanged({ value })),
      ),
      formError !== '' &&
        h.div.attr('role', 'alert').class('text-error-fg').children(text(h).children(formError)),
      h.div.class('flex flex-wrap items-center justify-between gap-3 pt-1').children(
        Typography.muted(h).children(`${ownerFirst} approves requests before sending any email.`),
        h.div.class('flex items-center gap-2').children(
          button(h, {
            variant: 'ghost',
            size: 'sm',
            label: 'Cancel',
            disabled: submitting,
            onPress: ReferencesMessage.FormClosed(),
          }),
          button(h, {
            variant: 'primary',
            size: 'sm',
            type: 'submit',
            label: 'Send introduction request',
            disabled: submitting,
            loading: submitting,
            loadingLabel: 'Sending…',
          }),
        ),
      ),
    );
}

/**
 * Effect UI island for `/references`.
 * Displays ONLY each reference's name, title, and employer, with an inline
 * introduction request form per reference that queues as `pending`.
 */
export function makePublicReferencesIsland(submitRequest: SubmitIntroRequest) {
  return Html.component(Screen.definition).make({
    ...Screen.makePublicReferencesLogic(submitRequest),
    view: (h, model) => {
      const { page } = model;
      if (page.references.length === 0) {
        return h.div
          .class('py-4')
          .children(Typography.muted(h).children('No references are listed yet.'));
      }
      const submitting = model.pending !== null;
      return List.list(h)
        .attrs({ role: 'list', 'aria-label': 'Work references' })
        .children(
          page.references.map((ref) => {
            const open = model.activeReferenceId === ref.id;
            const requested = model.submittedIds.includes(ref.id);
            return List.listItem(h)
              .key(ref.id)
              .attr('role', 'listitem')
              .children(
                h.div.class('flex flex-col py-4').children(
                  h.div.class('flex flex-wrap items-start justify-between gap-3').children(
                    h.div
                      .class('flex flex-col gap-0.5')
                      .children(
                        text(h).children(ref.name),
                        Typography.muted(h).children(ref.title),
                        Typography.muted(h).children(ref.employer),
                      ),
                    requested
                      ? h.div
                          .attr('role', 'status')
                          .class('text-caption text-fg-muted')
                          .children(text(h).children('Introduction requested'))
                      : button(h, {
                          variant: 'outline',
                          size: 'sm',
                          label: open ? 'Close form' : 'Request introduction',
                          accessibleName: open
                            ? `Close form for ${ref.name}`
                            : `Request introduction to ${ref.name}`,
                          disabled: submitting,
                          onPress: open
                            ? ReferencesMessage.FormClosed()
                            : ReferencesMessage.FormOpened({ referenceId: ref.id }),
                        }),
                  ),
                  open &&
                    !requested &&
                    introForm(h, {
                      reference: ref,
                      ownerFirst: page.ownerFirst,
                      requesterName: model.requesterName,
                      requesterEmail: model.requesterEmail,
                      requesterCompanyRole: model.requesterCompanyRole,
                      contextMessage: model.contextMessage,
                      formError: model.formError,
                      submitting,
                    }),
                ),
              );
          }),
        );
    },
  });
}
