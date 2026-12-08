import type { NextApiRequest, NextApiResponse } from 'next';
import { usdRate } from '../../server/exchange-rate';

export default async function handler(request: NextApiRequest, response: NextApiResponse) {
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    return response.status(405).json({ error: 'Geçersiz istek.' });
  }
  response.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60');
  return response.status(200).json(await usdRate());
}
