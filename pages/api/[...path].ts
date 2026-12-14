import type { NextApiRequest, NextApiResponse } from 'next';
import { serveApi } from '../../server/application';
import { dispatchNotifications, pushConfiguration } from '../../server/notifications';

export const config = { api: { bodyParser: false } };

export default async function handler(request: NextApiRequest, response: NextApiResponse) {
  if (!Array.isArray(request.query.path)) {
    response.status(404).end();
    return;
  }
  const path = '/api/' + request.query.path.join('/');
  await serveApi(request, response, path);
  // A change may have queued notifications: send them now, after the answer, so they arrive at once.
  if (request.method !== 'GET' && request.method !== 'HEAD' && !path.startsWith('/api/notifications') && response.statusCode < 400 && pushConfiguration()) {
    await dispatchNotifications().catch(error => console.error('Notification dispatch failed', error));
  }
}
