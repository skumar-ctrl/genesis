import type { composeRoutes as ComposeRoutes, buildRouter as BuildRouter } from '@its/chassislibs';
import httpRouterHandler from '@middy/http-router';
import chassislibs from '@its/chassislibs';
import { routes } from './routes/router.js';

const chassisRouterExports = chassislibs as Partial<{
  composeRoutes: ComposeRoutes;
  buildRouter: BuildRouter;
}>;
const composeRoutes: ComposeRoutes =
  chassisRouterExports.composeRoutes ?? ((groupedRoutes) => groupedRoutes.flat());
const buildRouter: BuildRouter =
  chassisRouterExports.buildRouter ?? ((composedRoutes) => httpRouterHandler(composedRoutes));
const router = buildRouter(composeRoutes([routes]));
export const handler = router;
