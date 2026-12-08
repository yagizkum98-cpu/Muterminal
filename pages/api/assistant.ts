import type { NextApiRequest, NextApiResponse } from 'next';
import { answerChat, chatInput } from '../../server/assistant';

export const config = { api: { bodyParser: { sizeLimit: '64kb' } }, maxDuration: 60 };

export default async function handler(request: NextApiRequest, response: NextApiResponse) {
  response.setHeader('Cache-Control', 'no-store');
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST');
    return response.status(405).json({ error: 'Geçersiz istek.' });
  }
  const origin = request.headers.origin;
  if (origin && URL.parse(origin)?.host !== request.headers.host) return response.status(403).json({ error: 'Geçersiz istek kaynağı.' });
  if (request.headers['content-type']?.split(';')[0].trim() !== 'application/json') return response.status(415).json({ error: 'Geçersiz istek.' });
  const input = chatInput(request.body);
  if (!input) return response.status(400).json({ error: 'Mesajınız 1–600 karakter olmalıdır.' });
  try {
    const reply = await answerChat(request, input.messages, input.language);
    if (!reply) return response.status(429).json({ error: 'Çok fazla mesaj gönderildi. Birkaç dakika sonra tekrar deneyin.' });
    return response.status(200).json(reply);
  } catch (error) {
    console.error('MU assistant:', error);
    return response.status(500).json({ error: 'MU şu anda yanıt veremiyor. Lütfen tekrar deneyin.' });
  }
}
