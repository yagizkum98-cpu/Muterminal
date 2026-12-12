import type { NextApiRequest, NextApiResponse } from 'next';
import { AcademyError, assignCourses, completeLesson, removeAssignment, saveMission, startExam, submitExam } from '../../server/academy';
import { getSession } from '../../server/application';

const accountActions = { lesson: completeLesson, mission: saveMission, assign: assignCourses, unassign: removeAssignment };

export default async function handler(request: NextApiRequest, response: NextApiResponse) {
  response.setHeader('Cache-Control', 'no-store');
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST');
    return response.status(405).json({ error: 'Geçersiz istek.' });
  }
  const origin = request.headers.origin;
  if (origin && URL.parse(origin)?.host !== request.headers.host) return response.status(403).json({ error: 'Geçersiz istek kaynağı.' });
  if (request.headers['content-type']?.split(';')[0].trim() !== 'application/json') return response.status(415).json({ error: 'Geçersiz istek.' });
  const body = request.body && typeof request.body === 'object' && !Array.isArray(request.body) ? request.body : {};
  try {
    const session = await getSession(request);
    // Visitors may take an exam too; their result is not stored with an account.
    if (body.action === 'exam-start') return response.status(200).json(await startExam(session, body, request));
    if (body.action === 'exam-submit') return response.status(200).json(await submitExam(session, body));
    if (!Object.hasOwn(accountActions, body.action)) return response.status(400).json({ error: 'Geçersiz istek.' });
    if (!session) return response.status(401).json({ error: 'MuTerminal paneline giriş yapın.' });
    await accountActions[body.action as keyof typeof accountActions](session, body);
    return response.status(204).end();
  } catch (error) {
    if (error instanceof AcademyError) return response.status(error.status).json({ error: error.message });
    console.error('Akademi:', error);
    return response.status(500).json({ error: 'İşlem tamamlanamadı. Lütfen tekrar deneyin.' });
  }
}
