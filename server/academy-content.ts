import { isDeepStrictEqual } from 'node:util';
import type { PoolClient } from 'pg';
import { courseTrack, defaultSettings, examRules, hasGames, sceneNames, tracks, videoSource, type Course, type CourseDocument, type CourseStatus, type Outline, type Settings, type Track } from '../lib/academy';
import type { Language } from '../lib/language';
import content from './academy-courses.json';
import { query, transaction } from './database';
import { isPlatformAdmin } from './subscription-access';

export class AcademyError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export function fail(status: number, message: string): never { throw new AcademyError(status, message); }

type Body = Record<string, unknown>;
type Editor = { role: string; email: string; canSwitchPanels?: boolean; demoStoreIds?: string[] };
export type StoredCourse = { id: string; role: Track; document: CourseDocument; status: CourseStatus; revision: number; builtIn: boolean; changed: boolean; updatedAt: string | null };

const builtIn = new Map(content.map(({ id, role: _, ...document }) => [id, document as unknown as CourseDocument]));

/** Course content belongs to the platform: the demo tester may look at it but not change it. */
export const mayEditContent = (session: Editor) => isPlatformAdmin(session) && !session.demoStoreIds;
export const requireEditor = (session: Editor) => { if (!mayEditContent(session)) fail(403, 'İçerik düzenleme süper admin yetkisi gerektirir.'); };

type Row = { id: string; document: CourseDocument | null; status: CourseStatus; revision: number; updatedAt: Date };
const rowColumns = 'id, document, status, revision, updated_at AS "updatedAt"';

function fromRow(id: string, row?: Row): StoredCourse | null {
  const original = builtIn.get(id);
  const document = row?.document ?? original;
  return document ? { id, role: courseTrack(id), document, status: row?.status ?? 'published', revision: row?.revision ?? 0,
    builtIn: Boolean(original), changed: Boolean(row?.document), updatedAt: row?.updatedAt.toISOString() ?? null } : null;
}

/** Every course in programme order: the built-in ones with their changes, then the added ones. */
export async function storedCourses(): Promise<StoredCourse[]> {
  const { rows } = await query<Row>(`SELECT ${rowColumns} FROM academy_courses`);
  return [...new Set([...builtIn.keys(), ...rows.map(row => row.id)])].sort().flatMap(id => fromRow(id, rows.find(row => row.id === id)) ?? []);
}
export const published = async () => (await storedCourses()).filter(course => course.status === 'published');

const pick = <T extends object, E extends object>(part: T & { en?: E }, language: Language): T => {
  const { en, ...own } = part;
  return { ...own, ...(language === 'en' && en) } as T;
};
/** One course in one language. A part without an English copy stays Turkish. */
export function localized({ id, role, status, document }: StoredCourse, language: Language): Course {
  const { questions: _, ...rest } = pick(document, language);
  return { id, role, status, ...rest, frames: document.frames.map(part => pick(part, language)), lessons: document.lessons.map(part => pick(part, language)),
    simulation: document.simulation.map(part => pick(part, language)) } as Course;
}
export function outline({ id, role, document }: StoredCourse, language: Language): Outline {
  const { module, icon, level, minutes } = document;
  const { title, description } = pick(document, language);
  return { id, role, module, icon, level, minutes, title, description, lessons: document.lessons.map(part => pick(part, language).title), games: hasGames(document), simulation: document.simulation.length };
}

/* Checking an edited course. Every message names the part, so the editor can find it. */

const place = (...parts: (string | number)[]) => parts.join(' ');
function text(value: unknown, where: string, max: number, optional = false): string {
  const clean = typeof value === 'string' ? value.replace(/\r\n/g, '\n').trim() : '';
  if (!clean && !optional) fail(400, `${where}: bu alan boş bırakılamaz.`);
  if (clean.length > max) fail(400, `${where}: en fazla ${max} karakter olabilir.`);
  if (/[\u0000-\u0008\u000b-\u001f]/.test(clean)) fail(400, `${where}: geçersiz karakter var.`);
  return clean;
}
function list(value: unknown, where: string, min: number, max: number): Body[] {
  if (!Array.isArray(value) || value.length < min || value.length > max) return fail(400, `${where}: ${min === max ? min : `${min}–${max}`} adet olmalıdır.`);
  return value.map(item => item && typeof item === 'object' ? item as Body : {});
}
function texts(value: unknown, where: string, min: number, max: number, length: number): string[] {
  if (!Array.isArray(value) || value.length < min || value.length > max) return fail(400, `${where}: ${min === max ? min : `${min}–${max}`} madde olmalıdır.`);
  return value.map((item, index) => text(item, place(where, index + 1), length));
}
const whole = (value: unknown, where: string, min: number, max: number) =>
  Number.isInteger(value) && Number(value) >= min && Number(value) <= max ? Number(value) : fail(400, `${where}: ${min}–${max} arasında bir sayı olmalıdır.`);
function video(value: unknown, where: string) {
  const link = text(value, where, 300, true);
  if (link && !videoSource(link)) fail(400, `${where}: YouTube, Vimeo veya .mp4/.webm uzantılı bir https bağlantısı girin.`);
  return link ? { video: link } : {};
}
const distinct = (items: string[], where: string) => new Set(items).size === items.length ? items : fail(400, `${where}: seçenekler birbirinden farklı olmalıdır.`);
/** The English copy is either complete or left out. */
function english<T>(value: unknown, read: (part: Body) => T): { en?: T } {
  const filled = (part: unknown): boolean => typeof part === 'string' ? Boolean(part.trim()) : part !== null && typeof part === 'object' && Object.values(part).some(filled);
  return filled(value) ? { en: read(value as Body) } : {};
}

export function cleanDocument(input: unknown, status: CourseStatus): CourseDocument {
  const course = (input && typeof input === 'object' ? input : {}) as Body;
  const head = (part: Body, where: string, goals?: number) => ({
    title: text(part.title, place(where, 'Başlık'), 120), description: text(part.description, place(where, 'Kısa açıklama'), 300),
    about: text(part.about, place(where, 'Tanıtım'), 2000), why: text(part.why, place(where, 'Neden önemli'), 1000),
    goals: texts(part.goals, place(where, 'Hedefler'), goals ?? 1, goals ?? 6, 200),
    ...(text(part.note, place(where, 'Not'), 500, true) && { note: text(part.note, 'Not', 500) }),
  });
  const main = head(course, '');
  const lesson = (part: Body, where: string, size?: { concepts: number; steps: number; mistakes: number }) => ({
    title: text(part.title, place(where, 'Başlık'), 120), body: text(part.body, place(where, 'Konu anlatımı'), 5000),
    concepts: list(part.concepts, place(where, 'Kavramlar'), size?.concepts ?? 1, size?.concepts ?? 8).map((item, index) => ({
      term: text(item.term, place(where, 'Kavram', index + 1), 80), text: text(item.text, place(where, 'Kavram açıklaması', index + 1), 400) })),
    steps: texts(part.steps, place(where, 'Adımlar'), size?.steps ?? 1, size?.steps ?? 10, 400),
    inApp: text(part.inApp, place(where, 'MuTerminal’de nerede'), 600),
    mistakes: texts(part.mistakes, place(where, 'Sık hatalar'), size?.mistakes ?? 1, size?.mistakes ?? 8, 400),
    story: text(part.story, place(where, 'Örnek olay'), 2000), exercise: text(part.exercise, place(where, 'Uygulama görevi'), 1000),
    summary: text(part.summary, place(where, 'Özet'), 500),
  });
  const options = (part: Body, where: string, size?: number) => {
    const found = list(part.options, place(where, 'Seçenekler'), size ?? 2, size ?? 5).map((item, index) => ({
      text: text(item.text, place(where, 'Seçenek', index + 1), 300), feedback: text(item.feedback, place(where, 'Geri bildirim', index + 1), 500) }));
    distinct(found.map(option => option.text), where);
    return found;
  };
  const document: CourseDocument = {
    module: text(course.module, 'Modül adı', 60), icon: text(course.icon, 'Simge', 16), level: whole(course.level, 'Seviye', 1, 6), minutes: whole(course.minutes, 'Süre', 5, 600),
    ...main, ...video(course.video, 'Eğitim videosu'), ...english(course.en, part => head(part, 'English', main.goals.length)),
    frames: list(course.frames, 'Animasyon adımları', 1, 8).map((part, index) => {
      const where = place('Animasyon', index + 1);
      const own = (item: Body, at: string) => ({ title: text(item.title, place(at, 'Başlık'), 80), text: text(item.text, place(at, 'Metin'), 400) });
      return { scene: sceneNames.find(name => name === part.scene) ?? fail(400, `${where}: bir sahne seçin.`), ...own(part, where), ...english(part.en, item => own(item, place(where, 'English'))) };
    }),
    lessons: list(course.lessons, 'Dersler', 1, 12).map((part, index) => {
      const where = place('Ders', index + 1);
      const own = lesson(part, where);
      return { ...own, ...video(part.video, place(where, 'Video')), ...english(part.en, item => lesson(item, place(where, 'English'),
        { concepts: own.concepts.length, steps: own.steps.length, mistakes: own.mistakes.length })) };
    }),
    simulation: list(course.simulation, 'Simülasyon adımları', 0, 12).map((part, index) => {
      const where = place('Simülasyon', index + 1);
      const own = (item: Body, at: string, size?: number) => ({ item: text(item.item, place(at, 'Başlık'), 200), info: text(item.info, place(at, 'Durum'), 800),
        question: text(item.question, place(at, 'Soru'), 300), options: options(item, at, size) });
      const turkish = own(part, where);
      return { ...turkish, answer: whole(part.answer, place(where, 'Doğru seçenek'), 0, turkish.options.length - 1),
        ...english(part.en, item => own(item, place(where, 'English'), turkish.options.length)) };
    }),
    questions: list(course.questions, 'Sorular', 0, 200).map((part, index) => {
      const where = place('Soru', index + 1);
      const own = (item: Body, at: string, size?: number) => ({ prompt: text(item.prompt, place(at, 'Metin'), 500),
        options: distinct(texts(item.options, place(at, 'Seçenekler'), size ?? 2, size ?? 5, 300), at), why: text(item.why, place(at, 'Açıklama'), 600) });
      const { prompt, options: choices, why } = own(part, where);
      return { prompt, options: choices, answer: whole(part.answer, place(where, 'Doğru seçenek'), 0, choices.length - 1), why,
        ...english(part.en, item => own(item, place(where, 'English'), choices.length)) };
    }),
  };
  if (new Set(document.questions.map(question => question.prompt)).size !== document.questions.length) fail(400, 'Aynı soru iki kez yazılmış.');
  if (status === 'published' && document.questions.length < examRules.questions) fail(400, `Yayımlamak için en az ${examRules.questions} soru gerekir.`);
  return document;
}

const cleanStatus = (value: unknown): CourseStatus => value === 'draft' || value === 'published' || value === 'archived' ? value : fail(400, 'Geçerli bir durum seçin.');

/** Stores a new version. `revision` is the one the editor opened, so two people cannot overwrite each other. */
async function write(client: PoolClient, session: Editor, id: string, revision: unknown, next: (current: StoredCourse) => { document: CourseDocument | null; status: CourseStatus }) {
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', ['academy-content']);
  const { rows: [row] } = await client.query<Row>(`SELECT ${rowColumns} FROM academy_courses WHERE id = $1`, [id]);
  const current = fromRow(id, row) ?? fail(404, 'Eğitim bulunamadı.');
  if (current.revision !== revision) fail(409, 'Bu eğitim siz açtıktan sonra değiştirildi. Sayfayı yenileyip tekrar deneyin.');
  const { document, status } = next(current);
  const stored = document && isDeepStrictEqual(document, builtIn.get(id)) ? null : document;
  const values = [id, stored && JSON.stringify(stored), status, current.revision + 1, session.email];
  await client.query(`INSERT INTO academy_courses (id, document, status, revision, updated_by) VALUES ($1,$2,$3,$4,$5)
    ON CONFLICT (id) DO UPDATE SET document = EXCLUDED.document, status = EXCLUDED.status, revision = EXCLUDED.revision,
      updated_by = EXCLUDED.updated_by, updated_at = clock_timestamp()`, values);
  await client.query('INSERT INTO academy_course_versions (course_id, document, status, revision, updated_by) VALUES ($1,$2,$3,$4,$5)', values);
  return { id, revision: current.revision + 1 };
}

export async function saveCourse(session: Editor, body: Body) {
  requireEditor(session);
  const status = cleanStatus(body.status);
  const document = cleanDocument(body.document, status);
  if (typeof body.id === 'string' && body.id) return transaction(client => write(client, session, body.id as string, body.revision, () => ({ document, status })));
  if (typeof body.role !== 'string' || !Object.hasOwn(tracks, body.role)) return fail(400, 'Personel veya yönetici programını seçin.');
  const prefix = body.role === 'yonetici' ? 'Y' : 'P';
  return transaction(async client => {
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', ['academy-content']);
    const { rows } = await client.query<{ id: string }>('SELECT DISTINCT course_id AS id FROM academy_course_versions');
    const used = [...builtIn.keys(), ...rows.map(row => row.id)].filter(id => id.startsWith(prefix)).map(id => Number(id.slice(1)));
    const id = prefix + String(Math.max(...used) + 1).padStart(2, '0');
    const values = [id, JSON.stringify(document), status, 1, session.email];
    await client.query('INSERT INTO academy_courses (id, document, status, revision, updated_by) VALUES ($1,$2,$3,$4,$5)', values);
    await client.query('INSERT INTO academy_course_versions (course_id, document, status, revision, updated_by) VALUES ($1,$2,$3,$4,$5)', values);
    return { id, revision: 1 };
  });
}

/** Draft, publish or archive without touching the text. */
export async function setCourseStatus(session: Editor, body: Body) {
  requireEditor(session);
  const status = cleanStatus(body.status);
  return transaction(client => write(client, session, String(body.id), body.revision, current => {
    if (status === 'published') cleanDocument(current.document, status);
    return { document: current.changed || !current.builtIn ? current.document : null, status };
  }));
}

/** Brings back an earlier version, or the built-in text when `version` is 0. */
export async function restoreCourse(session: Editor, body: Body) {
  requireEditor(session);
  const id = String(body.id);
  return transaction(async client => {
    let document: CourseDocument | null = null;
    if (body.version !== 0) {
      const { rows: [version] } = await client.query<{ document: CourseDocument | null }>('SELECT document FROM academy_course_versions WHERE course_id = $1 AND revision = $2',
        [id, whole(body.version, 'Sürüm', 1, 1_000_000)]);
      if (!version) fail(404, 'Sürüm bulunamadı.');
      document = version.document;
    }
    if (!document && !builtIn.has(id)) fail(400, 'Bu eğitimin hazır metni yok.');
    return write(client, session, id, body.revision, current => {
      if (document) cleanDocument(document, current.status);
      return { document, status: current.status };
    });
  });
}

/** Only an added course that nobody has started can be deleted; the others are archived. */
export async function deleteCourse(session: Editor, body: Body) {
  requireEditor(session);
  const id = String(body.id);
  if (builtIn.has(id)) fail(400, 'Hazır eğitimler silinmez; arşivleyebilirsiniz.');
  await transaction(async client => {
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', ['academy-content']);
    const { rows: [used] } = await client.query(`SELECT 1 FROM academy_progress WHERE course_id = $1 UNION ALL SELECT 1 FROM academy_certificates WHERE award = $1
      UNION ALL SELECT 1 FROM academy_assignments WHERE course_id = $1 LIMIT 1`, [id]);
    if (used) fail(409, 'Bu eğitim atanmış veya başlanmış. Silmek yerine arşivleyin.');
    const { rowCount } = await client.query('DELETE FROM academy_courses WHERE id = $1 AND revision = $2', [id, body.revision]);
    if (!rowCount) fail(409, 'Bu eğitim siz açtıktan sonra değiştirildi. Sayfayı yenileyip tekrar deneyin.');
  });
}

export async function courseForEditor(id: string) {
  const course = (await storedCourses()).find(item => item.id === id);
  if (!course) return null;
  const { rows } = await query<{ revision: number; status: CourseStatus; updatedBy: string; updatedAt: Date }>(`SELECT revision, status, updated_by AS "updatedBy", updated_at AS "updatedAt"
    FROM academy_course_versions WHERE course_id = $1 ORDER BY revision DESC LIMIT 50`, [id]);
  return { course, versions: rows.map(row => ({ ...row, updatedAt: row.updatedAt.toISOString() })) };
}

export async function academySettings(): Promise<Settings> {
  const { rows: [row] } = await query<{ document: Partial<Settings> }>('SELECT document FROM academy_settings WHERE id');
  return { pass: row?.document.pass ?? defaultSettings.pass, points: { ...defaultSettings.points, ...row?.document.points } };
}

export async function saveSettings(session: Editor, body: Body) {
  requireEditor(session);
  const points = (body.points && typeof body.points === 'object' ? body.points : {}) as Body;
  const settings: Settings = { pass: whole(body.pass, 'Geçme puanı', 50, 100), points: { lesson: whole(points.lesson, 'Ders puanı', 0, 500), pass: whole(points.pass, 'Sınav puanı', 0, 500),
    perfect: whole(points.perfect, 'Tam puan ödülü', 0, 500), star: whole(points.star, 'Yıldız puanı', 0, 500) } };
  if (settings.pass % 10) fail(400, 'Geçme puanı 10’un katı olmalıdır; sınavda 10 soru vardır.');
  await query(`INSERT INTO academy_settings (id, document, updated_by) VALUES (true, $1, $2)
    ON CONFLICT (id) DO UPDATE SET document = EXCLUDED.document, updated_by = EXCLUDED.updated_by, updated_at = clock_timestamp()`, [JSON.stringify(settings), session.email]);
}
