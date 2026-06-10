import { getUser } from '../handlers/getUser.js';
import { createUser } from '../handlers/createUser.js';

export const routes = [
  { method: 'GET', path: '/v1/user/{id}', handler: getUser },
  { method: 'POST', path: '/v1/user', handler: createUser },
];
