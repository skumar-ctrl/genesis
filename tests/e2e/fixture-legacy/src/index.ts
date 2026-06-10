import { buildRouter, composeRoutes } from '@its/chassislibs/router.js';
import { routes } from './router.js';

const router = buildRouter(composeRoutes(routes));
export const handler = router;
