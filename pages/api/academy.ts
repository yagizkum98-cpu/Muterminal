import type { NextApiRequest, NextApiResponse } from 'next';
import { languageFromCookie } from '../../lib/language';
import { AcademyError, academySession, assignCourses, completeLesson, removeAssignment, revokeCertificate, saveFavourite, saveFeedback, saveMission, saveNote, startExam, mayOpen, submitExam } from '../../server/academy';
import { askTeacher } from '../../server/academy-ai';
import { deleteCourse, restoreCourse, saveCourse, saveSettings, setCourseStatus } from '../../server/academy-content';
import { chatInput } from '../../server/assistant';

export const config = { api: { bodyParser: { sizeLimit: '2mb' } }, maxDuration: 60 };

/** Actions of a signed-in account. Each one checks its own permission; a returned object is sent to the browser. */
const accountActions = {
  lesson: completeLesson, mission: saveMission, favourite: saveFavourite, note: saveNote, feedback: saveFeedback, assign: assignCourses, unassign: removeAssignment,
  'course-save': saveCourse, 'course-status': setCourseStatus, 'course-restore': restoreCourse, 'course-delete': deleteCourse, settings: saveSettings, certificate: revokeCertificate,
};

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
    const session = await academySession(request);
    if (!session) return response.status(401).json({ error: 'MuTerminal paneline giriş yapın.' });
    if (body.action === 'exam-start') return response.status(200).json(await startExam(session, body, request));
    if (body.action === 'exam-submit') return response.status(200).json(await submitExam(session, body));
    if (body.action === 'ask') {
      if (!mayOpen(session, 'personel')) return response.status(403).json({ error: 'Bu eğitim hesabınıza açık değil.' });
      const input = chatInput(body);
      if (!input) return response.status(400).json({ error: 'Mesajınız 1–600 karakter olmalıdır.' });
      const reply = await askTeacher(session, request, input.messages, languageFromCookie(request.headers.cookie));
      return reply ? response.status(200).json(reply) : response.status(429).json({ error: 'Çok fazla mesaj gönderildi. Birkaç dakika sonra tekrar deneyin.' });
    }
    if (!Object.hasOwn(accountActions, body.action)) return response.status(400).json({ error: 'Geçersiz istek.' });
    const result = await accountActions[body.action as keyof typeof accountActions](session, body);
    return result ? response.status(200).json(result) : response.status(204).end();
  } catch (error) {
    if (error instanceof AcademyError) return response.status(error.status).json({ error: error.message });
    console.error('Akademi:', error);
    return response.status(500).json({ error: 'İşlem tamamlanamadı. Lütfen tekrar deneyin.' });
  }
}
