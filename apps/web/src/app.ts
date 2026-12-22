import * as PublicGate from '@features/public-page/gate';
import * as Routes from '@repo/application/ui/routes';
import * as Workspace from '@repo/design-system/ui/web/workspace';
import * as JobsClient from '@repo/jobs/ui/client';
import { Option, Schema, Stream } from 'effect';
import { Command, Head, Router, Subscription, UiSchema } from 'effect/ui';
import { Html } from 'effect/ui/html';
import { Briefcase, Building2, Home, Layers, User } from 'lucide';

import * as StudioScreens from '@/src/studio-screens';

const destinationIcons = {
  home: Home,
  jobs: Briefcase,
  companies: Building2,
  bank: Layers,
  profile: User,
} as const;

const pulseSchema = Schema.Struct({
  jobsRev: Schema.Int,
  companiesRev: Schema.Int,
  resumesRev: Schema.Int,
  boardsRev: Schema.Int,
});

const Message = UiSchema.TaggedEnum({
  ChangedRoute: {
    route: Routes.WebRoute,
    index: Schema.Int,
    action: Schema.Literals(['push', 'replace', 'pop', 'initial']),
  },
  Navigate: { href: Schema.String },
  PulseReceived: { pulse: pulseSchema },
});

const pulseSubscription = Subscription.make(
  'studio-pulse',
  JobsClient.studioPulse.pipe(
    Stream.map((pulse) =>
      Message.PulseReceived({
        pulse: pulse
          ? {
              jobsRev: pulse.jobsRev,
              companiesRev: pulse.companiesRev,
              resumesRev: pulse.resumesRev,
              boardsRev: pulse.boardsRev,
            }
          : { jobsRev: 0, companiesRev: 0, resumesRev: 0, boardsRev: 0 },
      }),
    ),
  ),
);

export const WebApp = Html.component({
  name: 'EggersDevStudio',
  props: Schema.Struct({ route: Routes.WebRoute, index: Schema.Int }),
  model: Schema.Struct({
    route: Routes.WebRoute,
    index: Schema.Int,
    pulse: pulseSchema,
    lastCompanyPath: Schema.String,
  }),
  message: Message,
}).make({
  init: ({ props }) => ({
    route: props.route,
    index: props.index,
    pulse: { jobsRev: 0, companiesRev: 0, resumesRev: 0, boardsRev: 0 },
    lastCompanyPath: props.route._tag === 'Company' ? Routes.WebRoute.printPath(props.route) : '',
  }),
  update: {
    ChangedRoute: ($, { route, index }) => {
      const next = Routes.redirect(route);
      if (next) {
        return $.evolve({ route: next, index }).run(
          Router.replace(Routes.WebRoute, next).pipe(Command.asNoop),
        );
      }
      let { lastCompanyPath } = $.model;
      if (route._tag === 'Company') {
        lastCompanyPath = Routes.WebRoute.printPath(route);
      } else if (route._tag === 'Companies') {
        lastCompanyPath = '';
      }
      return $.evolve({ route, index, lastCompanyPath });
    },
    Navigate: ($, { href }) => {
      const target =
        href === '/studio/companies' &&
        $.model.lastCompanyPath &&
        Routes.destinationOf($.model.route) !== 'companies'
          ? $.model.lastCompanyPath
          : href;
      const next = Routes.WebRoute.parse(target);
      if (Option.isNone(next)) {
        return $;
      }
      return $.run(Router.push(Routes.WebRoute, next.value).pipe(Command.asNoop));
    },
    PulseReceived: ($, { pulse }) => $.evolve({ pulse }),
  },
  subscriptions: ({ model }) => {
    const redirectTarget = Routes.redirect(model.route);
    const routerSub = Router.subscription(Routes.WebRoute, model.route, (route, location) =>
      Message.ChangedRoute({ route, action: location.action, index: location.index }),
    );
    if (!redirectTarget) {
      return [pulseSubscription, routerSub];
    }
    return [
      pulseSubscription,
      routerSub,
      Subscription.make('route-redirect', Routes.WebRoute.printPath(model.route), () =>
        Stream.succeed(
          Message.ChangedRoute({ route: model.route, action: 'replace', index: model.index }),
        ),
      ),
    ];
  },
  head: () => [Head.titleTemplate((title) => (title === 'Studio' ? title : `${title} · Studio`))],
  view: (h, { route, pulse, lastCompanyPath }) => {
    const active = Routes.destinationOf(route);
    return Workspace.workspace(h, {
      name: 'Eggers.dev',
      navLabel: 'Places',
      destinations: StudioScreens.studioDestinations.map((item) => {
        const href =
          item.key === 'companies' && active !== 'companies' && lastCompanyPath
            ? lastCompanyPath
            : item.href;
        return {
          label: item.label,
          icon: destinationIcons[item.key],
          href,
          active: active === item.key,
          onPress: Message.Navigate({ href }),
        };
      }),
      footer: h.a
        .attr('href', PublicGate.publicPageHref)
        .class(
          'workspace-destination font-sans text-label text-fg-muted hover:text-fg focus-visible:outline-2 focus-visible:outline-focus',
        )
        .children('View public page'),
      content: StudioScreens.renderStudioScreen(h, route, pulse),
    });
  },
});
