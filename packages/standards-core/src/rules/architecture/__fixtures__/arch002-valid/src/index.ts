import { composeRoutes, buildRouter } from '@its/chassislibs';
import { routes } from './routes/router.js';
const router = buildRouter(composeRoutes([routes]));
export const handler = router;
