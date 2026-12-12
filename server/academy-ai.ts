import type { IncomingMessage } from 'node:http';
import { completion, courseHref, isFinished, learnerLevel, levels, type Course } from '../lib/academy';
import { normalizeText } from '../lib/assistant-knowledge';
import type { Language } from '../lib/language';
import { learnerData, mayOpen, type Session } from './academy';
import { localized, published } from './academy-content';
import { answerWith, type AssistantReply, type ChatMessage } from './assistant';

// Words that appear in most questions and say nothing about the topic.
const commonWords = new Set(['acaba', 'ama', 'bana', 'ben', 'benim', 'bir', 'biz', 'bu', 'cok', 'da', 'daha', 'de', 'diye', 'en', 'gibi', 'hangi', 'icin', 'ile', 'ise', 'mi', 'mu', 'nasil', 'ne',
  'neden', 'nedir', 'nerede', 'niye', 'o', 'olur', 'siz', 'su', 've', 'veya', 'var', 'yok', 'yapilir', 'yaparim', 'yapmaliyim', 'urun', 'urunu', 'muterminal', 'anlat', 'ders', 'egitim',
  'a', 'about', 'an', 'and', 'are', 'can', 'do', 'does', 'explain', 'for', 'how', 'i', 'in', 'is', 'it', 'me', 'my', 'of', 'on', 'or', 'product', 'the', 'this', 'to', 'what', 'when', 'where', 'which', 'why', 'you',
  'lesson', 'course']);

type Passage = { course: Course; index: number; score: number };

/** The lessons that fit a question best. Turkish endings vary, so words match by their first letters and rare words count more. */
function search(courses: Course[], question: string): Passage[] {
  const words = [...new Set(normalizeText(question).split(' '))].filter(word => word.length > 2 && !commonWords.has(word)).map(word => ` ${word.slice(0, Math.max(3, Math.min(6, word.length - 1)))}`);
  const lessons = courses.flatMap(course => course.lessons.map((lesson, index) => ({ course, index,
    title: ` ${normalizeText([course.title, course.module, lesson.title, ...lesson.concepts.map(concept => concept.term)].join(' '))}`,
    body: ` ${normalizeText([lesson.body, lesson.summary, lesson.inApp, ...lesson.steps, ...lesson.mistakes, ...lesson.concepts.map(concept => concept.text)].join(' '))}` })));
  const weights = words.map(word => Math.log(1 + lessons.length / (1 + lessons.filter(lesson => lesson.title.includes(word) || lesson.body.includes(word)).length)));
  return lessons.map(({ course, index, title, body }) => ({ course, index, score: words.reduce((sum, word, at) => sum + weights[at] * (title.includes(word) ? 3 : body.includes(word) ? 1 : 0), 0) }))
    .filter(passage => passage.score > 0).sort((a, b) => b.score - a.score).slice(0, 4);
}

const progressWords = /\b(siradaki|sonraki|devam|ilerleme|seviye|oner|eksik|zayif|hangi egitim|next|progress|level|recommend|suggest|weak|continue)/;

/** MU as a teacher: answers from the lessons that this person may open. */
export async function askTeacher(session: Session, request: IncomingMessage, messages: ChatMessage[], language: Language): Promise<AssistantReply | null> {
  const [stored, data] = await Promise.all([published(), learnerData(session)]);
  const courses = stored.filter(course => mayOpen(session, course.role)).map(course => localized(course, language));
  const progress = data.progress;
  const question = messages[messages.length - 1].content;
  const found = search(courses, question);
  const next = courses.find(course => progress[course.id] && !isFinished(course, progress)) ?? courses.find(course => !isFinished(course, progress));
  const failed = [...new Set(data.exams.filter(exam => !exam.passed && !progress[exam.courseId]?.passed).map(exam => exam.courseId))];
  const weak = courses.filter(course => failed.includes(course.id));
  const level = levels[learnerLevel(courses, progress)].name;
  const en = language === 'en';

  const instructions = `You are MU, the mascot teacher of MuTerminal Akademi, which trains the staff and managers of retail stores. Explain the topics of the lessons below in simple words, with a short example from a store when it helps.

Answer from the lessons and the learner information below. If they do not cover the question, say so and name the closest lesson. The company's own procedures and authorised people always come before the lessons. Never say that food past its use-by date or a blocked product may be sold. If someone asks for exam answers or pastes an exam question, explain the idea behind it and name the lesson, but do not give the answer. You cannot see or change any store record.

Write in plain text without Markdown. Keep answers to a few short sentences; use numbered lines for steps. Name the course and lesson you used.

<learner>
Level: ${level}. Programme progress: ${completion(courses, progress)} percent.
Next course: ${next ? `${next.id} ${next.title}` : 'all finished'}
Courses with a failed exam: ${weak.map(course => `${course.id} ${course.title}`).join(', ') || 'none'}
</learner>

<courses>
${courses.map(course => `${course.id} ${course.title}: ${course.lessons.map(lesson => lesson.title).join('; ')}`).join('\n')}
</courses>

<lessons>
${found.map(({ course, index }) => {
    const lesson = course.lessons[index];
    return `## ${course.id} ${course.title} / ${lesson.title}\n${lesson.body}\nSteps: ${lesson.steps.join(' ')}\nIn the app: ${lesson.inApp}\nMistakes: ${lesson.mistakes.join(' ')}\nSummary: ${lesson.summary}`;
  }).join('\n\n')}
</lessons>`;

  return answerWith(request, messages, language, instructions, () => {
    if (progressWords.test(normalizeText(question)) && next) {
      const lines = [
        en ? `Your level is ${level}; you have completed ${completion(courses, progress)}% of your programme.` : `Seviyen ${level}; programının %${completion(courses, progress)} kadarını tamamladın.`,
        weak.length ? en ? `I suggest repeating: ${weak.map(course => course.title).join(', ')}.` : `Tekrar etmeni önerdiğim eğitim: ${weak.map(course => course.title).join(', ')}.` : '',
        en ? `Next: ${next.title}.` : `Sıradaki eğitimin: ${next.title}.`,
      ];
      return { text: lines.filter(Boolean).join('\n'), link: { href: courseHref(next.id), label: { tr: next.title, en: next.title } } };
    }
    const [best] = found;
    if (!best) return { text: en ? 'I could not find this in your lessons. Try other words, such as expiry date, batch, block, return, count or approval.'
      : 'Bunu derslerinde bulamadım. SKT, lot, blokaj, iade, sayım veya onay gibi başka sözcüklerle sorabilirsin.' };
    const lesson = best.course.lessons[best.index];
    return { text: `${lesson.summary}\n\n${lesson.steps.map((step, index) => `${index + 1}. ${step}`).join('\n')}\n\n${en ? 'Lesson' : 'Ders'}: ${best.course.title} – ${lesson.title}`,
      link: { href: courseHref(best.course.id, best.index + 1), label: { tr: 'Dersi aç', en: 'Open the lesson' } } };
  });
}
