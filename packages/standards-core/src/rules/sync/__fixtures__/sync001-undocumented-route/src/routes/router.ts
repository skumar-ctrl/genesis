export const routes = [
  { method: 'POST', path: '/v1/order', handler: createOrder },
  { method: 'GET', path: '/v1/order/:orderId', handler: getOrder },
  { method: 'DELETE', path: '/v1/order/:orderId', handler: cancelOrder },
];
