import * as StudioGate from '@features/studio/gate';
import * as Screen from '@features/studio/model/general-resume-screen';
import * as BankParts from '@features/studio/web/bank-parts';
import * as Workbench from '@features/studio/web/resume-workbench';
import * as Alert from '@repo/design-system/ui/web/alert';
import { button } from '@repo/design-system/ui/web/button';
import * as Workspace from '@repo/design-system/ui/web/workspace';
import * as Resume from '@repo/jobs/contract/resume';
import { Html } from 'effect/ui/html';

export const GeneralResumeScreen = Html.component(Screen.definition).make({
  ...Screen.logic,
  view: (h, { bank, error }) => {
    const missingBank =
      bank !== null && (bank.roles === 0 || bank.projects === 0 || bank.facts === 0);
    return Workspace.collection(h, {
      title: 'General resume',
      back: BankParts.backLink(h, StudioGate.studioPaths.profile, 'Profile'),
      children: h.div.class('grid w-full gap-5 pb-8').children(
        error &&
          h.div.class('flex flex-wrap items-center gap-3').children(
            h.div
              .class('min-w-0 flex-1')
              .children(Alert.alert(h, { variant: 'destructive', size: 'sm', description: error })),
            button(h, {
              variant: 'ghost',
              size: 'sm',
              onPress: Screen.Message.RetryReadiness(),
            }).children('Retry bank readiness'),
          ),
        missingBank &&
          h.div.class('flex flex-wrap items-center justify-between gap-3').children(
            h.div.class('min-w-0 flex-1').children(
              Alert.alert(h, {
                size: 'sm',
                description:
                  'Add at least one role, project, and fact to your knowledge bank before writing a general resume.',
              }),
            ),
            button(h, {
              variant: 'secondary',
              size: 'sm',
              element: h.a.attr('href', StudioGate.studioPaths.bank),
            }).children('Open knowledge bank'),
          ),
        Workbench.ResumeWorkbench(h, {
          props: { resumeId: Resume.generalResumeId, pulseVersion: h.props.pulseVersion },
        }),
      ),
    });
  },
});
