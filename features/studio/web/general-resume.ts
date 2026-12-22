import * as StudioGate from '@features/studio/gate';
import * as Screen from '@features/studio/model/general-resume-screen';
import * as Workbench from '@features/studio/web/resume-workbench';
import { button } from '@repo/design-system/ui/web/button';
import { heading } from '@repo/design-system/ui/web/heading';
import { skeleton } from '@repo/design-system/ui/web/skeleton';
import { text } from '@repo/design-system/ui/web/text';
import * as Resume from '@repo/jobs/contract/resume';
import { Html } from 'effect/ui/html';

export const GeneralResumeScreen = Html.component(Screen.definition).make({
  ...Screen.logic,
  view: (h, { bank, error }) =>
    h.main.class('workspace-collection').children(
      h.header.class('workspace-header').children(heading(h, 1).children('General resume')),
      h.div.class('grid w-full max-w-xl gap-5 pb-8').children(
        h.a
          .attr('href', StudioGate.studioPaths.profile)
          .class('justify-self-start text-label underline')
          .children('Profile'),
        text(h).children(
          'Write one resume from your public bank. Its supported lines are downloadable from your public page.',
        ),
        !bank && !error && skeleton(h, { height: 6 }),
        h.div.attr('role', 'alert').class('text-caption text-error-fg').children(error),
        error &&
          button(h, { variant: 'ghost', onPress: Screen.Message.RetryReadiness() }).children(
            'Retry bank readiness',
          ),
        bank &&
          h.dl
            .attr('aria-label', 'Bank readiness')
            .class('flex flex-wrap gap-x-5 gap-y-2 text-caption')
            .children(
              [
                { label: 'Roles', count: bank.roles },
                { label: 'Projects', count: bank.projects },
                { label: 'Facts', count: bank.facts },
                { label: 'Technologies', count: bank.technologies },
                { label: 'Education', count: bank.education },
                { label: 'Certifications', count: bank.certifications },
              ].map(({ label, count }) =>
                h.div
                  .key(label)
                  .class('flex gap-1')
                  .children(
                    h.dt.class('text-fg-muted').children(label),
                    h.dd.class('font-semibold tabular-nums').children(String(count)),
                  ),
              ),
            ),
        Workbench.ResumeWorkbench(h, {
          props: { resumeId: Resume.generalResumeId, pulseVersion: h.props.pulseVersion },
        }),
      ),
    ),
});
