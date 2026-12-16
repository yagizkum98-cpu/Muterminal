import { randomInt, randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { QRCodeDecoderErrorCorrectionLevel, QRCodeEncoder } from '@zxing/library';
import type { PoolClient } from 'pg';
import { awardCourses, awards, badges, courseTrack, examRules, isFinished, learnerLevel, lessonsDone, levels, hasGames, missionIds, practiceLeft, points, tracks, type Assignment, type Certificate,
  type CertificateWithQr, type Course, type Exam, type ExamRecord, type ExamResult, type LeaderRow, type Missions, type Outline, type Personal, type Progress, type Settings, type Track } from '../lib/academy';
import { languageFromCookie, translate, type Language } from '../lib/language';
import { AcademyError, academySettings, fail, localized, mayEditContent, outline, published, requireEditor, storedCourses, type StoredCourse } from './academy-content';
import { getSession } from './application';
import { consumeLimit, requestIp } from './challenge';
import { tenantStoreIds } from './company';
import { query, transaction } from './database';
import { mobileStaffState } from './mobile-access';
import { isPlatformAdmin } from './subscription-access';

export { AcademyError };
export type Session = { role: string; email: string; displayName?: string; storeId: string; canSwitchPanels?: boolean; coreWarehouseId?: string;
  mobile?: boolean; mobileApproval?: string; demoStoreIds?: string[]; subscription?: { tenantId: string } };
type Body = Record<string, unknown>;
type ProgressRow = { account: string; courseId: string; lessons: number[]; passed: boolean; score: number; attempts: number; updatedAt: Date };
type MissionRow = { account: string; missionId: string; stars: number };

const trackOf = (role: string): Track => role === 'staff' ? 'personel' : 'yonetici';
/**
 * Courses need a MuTerminal Core account: staff open the staff programme, managers open the manager programme and the staff programme below it.
 * The platform admins (tester, super admin) open both. Visitors, MU TRACE users and company admins open no course.
 */
export const mayOpen = (session: Session | undefined, track: Track) => session !== undefined
  && (session.canSwitchPanels === true || session.role === 'manager' || (session.role === 'staff' && track === 'personel'));
/** The signed-in Core account, checked like the panels: active package, and an approved phone for staff in the mobile app. */
export async function academySession(request: IncomingMessage): Promise<Session | undefined> {
  const session = await getSession(request);
  if (!session || !(session.canSwitchPanels || ['staff', 'manager', 'company'].includes(session.role))) return undefined;
  return session.mobile && await mobileStaffState(session) !== 'allowed' ? undefined : session;
}
// MU TRACE users live in their own table, so their user names are kept apart from the panel accounts.
const accountKey = (session: Session) => session.role === 'trace' && !session.coreWarehouseId ? `trace:${session.email}` : session.email;

export function academyUser(session: Session) {
  return { name: session.displayName || session.email, track: trackOf(session.role), learns: mayOpen(session, 'personel'), canManage: canManage(session), canEdit: mayEditContent(session),
    panel: session.role === 'company' ? '/firma' : session.role === 'trace' ? '/trace' : `/${session.role}` };
}

/** The course lists of a page. Visitors see titles only; everyone else sees the programmes that are open to them. */
export async function outlines(session: Session | undefined, language: Language): Promise<Outline[]> {
  return (await published()).filter(course => !session || mayOpen(session, course.role))
    .map(course => ({ ...outline(course, language), ...(!mayOpen(session, course.role) && { locked: true }) }));
}

/** The full course, or null when it does not exist or is not open to this person. Editors also preview drafts. */
export async function openCourse(session: Session | undefined, id: string, language: Language): Promise<Course | null> {
  const course = (await storedCourses()).find(item => item.id === id);
  return course && mayOpen(session, course.role) && (course.status === 'published' || (session && mayEditContent(session))) ? localized(course, language) : null;
}

const toProgress = (rows: ProgressRow[]): Progress =>
  Object.fromEntries(rows.map(row => [row.courseId, { lessons: row.lessons, passed: row.passed, score: row.score }]));
const toMissions = (rows: MissionRow[]): Missions => Object.fromEntries(rows.map(row => [row.missionId, row.stars]));
const progressColumns = `account, course_id AS "courseId", lessons, passed_at IS NOT NULL AS passed, best_score AS score, attempts, updated_at AS "updatedAt"`;
const missionColumns = 'account, mission_id AS "missionId", stars';

export type LearnerData = { progress: Progress; missions: Missions; assignments: Assignment[]; exams: ExamRecord[]; personal: Personal };
export async function learnerData(session: Session): Promise<LearnerData> {
  const account = accountKey(session);
  const [progress, missions, assignments, exams, personal] = await Promise.all([
    query<ProgressRow>(`SELECT ${progressColumns} FROM academy_progress WHERE account = $1`, [account]),
    query<MissionRow>(`SELECT ${missionColumns} FROM academy_missions WHERE account = $1`, [account]),
    query<Assignment>(`SELECT course_id AS "courseId", due_date::text AS "dueDate" FROM academy_assignments
      WHERE account = $1 ORDER BY due_date NULLS LAST, course_id`, [account]),
    query<{ courseId: string; score: number; pass: number; date: Date }>(`SELECT course_id AS "courseId", score, pass_mark AS pass, submitted_at AS date FROM academy_exams
      WHERE account = $1 AND score IS NOT NULL ORDER BY submitted_at DESC LIMIT 30`, [account]),
    query<Personal[string] & { courseId: string }>('SELECT course_id AS "courseId", favourite, note, rating, comment FROM academy_personal WHERE account = $1', [account]),
  ]);
  return { progress: toProgress(progress.rows), missions: toMissions(missions.rows), assignments: assignments.rows,
    exams: exams.rows.map(({ pass, date, ...row }) => ({ ...row, passed: row.score >= pass, date: date.toISOString() })),
    personal: Object.fromEntries(personal.rows.map(({ courseId, ...row }) => [courseId, row])) };
}

/** Number of assigned courses this account has not passed yet, for the panel menu. */
export async function openAssignments(session: Session) {
  const { rows: [row] } = await query<{ count: number }>(`SELECT count(*)::int AS count FROM academy_assignments a
    WHERE a.account = $1 AND ($2 OR a.course_id LIKE 'P%') AND NOT EXISTS (SELECT 1 FROM academy_progress p
      WHERE p.account = a.account AND p.course_id = a.course_id AND p.passed_at IS NOT NULL)
    AND NOT EXISTS (SELECT 1 FROM academy_courses c WHERE c.id = a.course_id AND c.status <> 'published')`, [accountKey(session), mayOpen(session, 'yonetici')]);
  return row.count;
}

/** A published course that this person may work on. */
async function courseOf(session: Session | undefined, id: unknown): Promise<StoredCourse> {
  const course = (await published()).find(item => item.id === id) ?? fail(404, 'Eğitim bulunamadı.');
  return mayOpen(session, course.role) ? course : fail(403, 'Bu eğitim hesabınıza açık değil.');
}

export async function completeLesson(session: Session, body: Body) {
  const course = await courseOf(session, body.course);
  const lesson = body.lesson;
  if (typeof lesson !== 'number' || !Object.hasOwn(course.document.lessons, lesson)) fail(400, 'Geçerli bir ders seçin.');
  await query(`INSERT INTO academy_progress (account, course_id, lessons) VALUES ($1, $2, ARRAY[$3::int])
    ON CONFLICT (account, course_id) DO UPDATE SET updated_at = clock_timestamp(),
      lessons = ARRAY(SELECT DISTINCT unnest(academy_progress.lessons || EXCLUDED.lessons) ORDER BY 1)`, [accountKey(session), course.id, lesson]);
}

/* Favourite, note and feedback. */

async function savePersonal(session: Session, body: Body, column: 'favourite' | 'note', value: unknown) {
  const course = await courseOf(session, body.course);
  await query(`INSERT INTO academy_personal (account, course_id, ${column}) VALUES ($1,$2,$3)
    ON CONFLICT (account, course_id) DO UPDATE SET ${column} = EXCLUDED.${column}, updated_at = clock_timestamp()`, [accountKey(session), course.id, value]);
}
const cleanText = (value: unknown, max: number) => typeof value === 'string' && value.length <= max && !value.includes('\u0000') ? value.trim()
  : fail(400, 'Metin çok uzun veya geçersiz.');
export const saveFavourite = (session: Session, body: Body) => savePersonal(session, body, 'favourite', body.on === true);
export const saveNote = async (session: Session, body: Body) => savePersonal(session, body, 'note', cleanText(body.note, 4000));
export async function saveFeedback(session: Session, body: Body) {
  const course = await courseOf(session, body.course);
  const rating = [1, 2, 3, 4, 5].find(value => value === body.rating) ?? fail(400, '1–5 arasında bir puan seçin.');
  await query(`INSERT INTO academy_personal (account, course_id, rating, comment) VALUES ($1,$2,$3,$4)
    ON CONFLICT (account, course_id) DO UPDATE SET rating = EXCLUDED.rating, comment = EXCLUDED.comment, updated_at = clock_timestamp()`,
  [accountKey(session), course.id, rating, cleanText(body.comment, 1000)]);
}

/* Certificates. */

const certificateId = () => 'MU-ACA-' + Array.from({ length: 8 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[randomInt(32)]).join('');

/** A passed exam earns the certificate of its course; finishing a whole programme also earns the programme certificate. */
async function issueCertificates(client: PoolClient, session: Session, courseId: string, stored: StoredCourse[]) {
  const account = accountKey(session);
  const { rows } = await client.query<ProgressRow>(`SELECT ${progressColumns} FROM academy_progress WHERE account = $1`, [account]);
  const progress = toProgress(rows);
  const courses = stored.map(course => ({ id: course.id, role: course.role, lessons: course.document.lessons }));
  const earned = Object.keys(awards).flatMap(award => {
    const list = awardCourses(award, courses);
    return list.length && list.every(course => isFinished(course, progress))
      ? [{ award, score: Math.round(list.reduce((sum, course) => sum + progress[course.id].score, 0) / list.length) }] : [];
  });
  const { rows: [{ company }] } = await client.query<{ company: string | null }>(`SELECT COALESCE(
    (SELECT o.company FROM subscription_stores s JOIN subscription_orders o ON o.id = s.order_id WHERE s.store_id = $1),
    (SELECT document->>'name' FROM stores WHERE id = $1)) AS company`, [session.storeId ?? '']);
  const issued: string[] = [];
  for (const { award, score } of [{ award: courseId, score: progress[courseId]?.score ?? 0 }, ...earned]) {
    const { rows: [row] } = await client.query<{ id: string }>(`INSERT INTO academy_certificates (id, account, award, holder, company, score) VALUES ($1,$2,$3,$4,$5,$6)
      ON CONFLICT (account, award) DO NOTHING RETURNING id`, [certificateId(), account, award, session.displayName || session.email, company, score]);
    if (row) issued.push(row.id);
  }
  return issued;
}

type CertificateRow = { id: string; award: string; holder: string; company: string | null; score: number | null; issuedAt: Date; revoked: boolean };
const certificateColumns = 'id, award, holder, company, score, issued_at AS "issuedAt", revoked_at IS NOT NULL AS revoked';
const awardLevels: Record<string, number> = { personel: 2, yonetici: 4, operator: 1, uzman: 5 };
function describe({ issuedAt, revoked: _, ...row }: CertificateRow, courses: StoredCourse[], language: Language): Certificate {
  const program = Object.hasOwn(awards, row.award) ? awards[row.award] : null;
  const found = courses.find(course => course.id === row.award);
  const course = found && outline(found, language);
  return { ...row, issuedAt: issuedAt.toISOString(), icon: program?.icon ?? course?.icon ?? '🏅',
    subject: program ? translate(language, program.program) : course ? `${course.module} · ${course.title}` : row.award,
    title: program?.title ?? `MuCertified · ${course?.module ?? row.award}`, level: levels[(program ? awardLevels[row.award] : (course?.level ?? 1) - 1)].name };
}

function qrCode(value: string) {
  const matrix = QRCodeEncoder.encode(value, QRCodeDecoderErrorCorrectionLevel.M).getMatrix();
  const size = matrix.getWidth();
  let path = '';
  const dark = (x: number, y: number) => x < size && matrix.get(x, y) === 1;
  // One bar for each run of dark squares in a row.
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const start = x;
    while (dark(x, y)) x++;
    if (x > start) path += `M${start} ${y}h${x - start}v1H${start}z`;
  }
  return { size, path };
}

export async function certificatesOf(session: Session, request: IncomingMessage, language: Language): Promise<CertificateWithQr[]> {
  const [{ rows }, courses] = await Promise.all([
    query<CertificateRow>(`SELECT ${certificateColumns} FROM academy_certificates WHERE account = $1 AND revoked_at IS NULL ORDER BY issued_at DESC, award`, [accountKey(session)]),
    storedCourses(),
  ]);
  const host = request.headers.host ?? '';
  const origin = process.env.MUTERMINAL_PUBLIC_ORIGIN ?? `${/^(localhost|127\.)/.test(host) ? 'http' : 'https'}://${host}`;
  return rows.map(row => {
    const link = `${origin}/academy/verify/${row.id}`;
    return { ...describe(row, courses, language), link, qr: qrCode(link) };
  });
}

/** Public check of a certificate number. An account name that looks like an address is shortened. */
export async function verifyCertificate(request: IncomingMessage, number: string, language: Language): Promise<{ state: 'limit' | 'unknown' | 'revoked' } | { state: 'valid'; certificate: Certificate }> {
  if (!await consumeLimit(`academy-verify:${requestIp(request)}`, 40, 600)) return { state: 'limit' };
  const { rows: [row] } = await query<CertificateRow>(`SELECT ${certificateColumns} FROM academy_certificates WHERE id = $1`, [number.trim().toUpperCase()]);
  if (!row) return { state: 'unknown' };
  if (row.revoked) return { state: 'revoked' };
  return { state: 'valid', certificate: describe({ ...row, holder: row.holder.replace(/^(.{1,2})[^@]*(@.*)$/, '$1•••') }, await storedCourses(), language) };
}

/* Exams. A started exam keeps its own copy of the questions, so editing a course never changes an exam that is running. */

type Draw = { prompt: string; options: string[]; answer: number; why: string };
type ExamRow = { id: string; courseId: string; questions: Draw[]; pass: number; secondsLeft: number; submitted: boolean };
const examColumns = `id, course_id AS "courseId", questions, pass_mark AS pass, EXTRACT(EPOCH FROM expires_at - now())::float8 AS "secondsLeft", submitted_at IS NOT NULL AS submitted`;
// Time for the last answers to arrive when the browser submits at zero.
const graceSeconds = 30;

function shuffled<T>(items: T[]) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const other = randomInt(index + 1);
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

const lockAccount = (client: PoolClient, account: string) =>
  client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`academy:${account}`]);

/** Draws ten random questions. Reloading the page continues the same exam, so neither questions nor time can be renewed. */
export async function startExam(session: Session, body: Body, request: IncomingMessage): Promise<Exam> {
  const [course, settings] = await Promise.all([courseOf(session, body.course), academySettings()]);
  const language = languageFromCookie(request.headers.cookie);
  const account = accountKey(session);
  if (!await consumeLimit(`academy-exam:${account}`, 30, 600)) fail(429, 'Çok fazla deneme yapıldı. Birkaç dakika sonra tekrar deneyin.');
  const exam = await transaction(async client => {
    await lockAccount(client, account);
    const { rows } = await client.query<ProgressRow>(`SELECT ${progressColumns} FROM academy_progress WHERE account = $1 AND course_id = $2`, [account, course.id]);
    if (!lessonsDone({ id: course.id, lessons: course.document.lessons }, toProgress(rows))) fail(409, 'Sınavdan önce tüm dersleri tamamlayın.');
    const { rows: [open] } = await client.query<ExamRow>(`SELECT ${examColumns} FROM academy_exams
      WHERE account = $1 AND course_id = $2 AND submitted_at IS NULL AND expires_at > now()`, [account, course.id]);
    if (open) return open;
    const { rows: played } = await client.query<MissionRow>(`SELECT ${missionColumns} FROM academy_missions WHERE account = $1 AND mission_id = ANY($2)`, [account, [`game:${course.id}`, `sim:${course.id}`]]);
    const left = practiceLeft({ id: course.id, games: hasGames(course.document), simulation: course.document.simulation.length }, toProgress(rows), toMissions(played));
    if (left) fail(409, left === 'games' ? 'Sınavdan önce oyunları tamamlayın.' : 'Sınavdan önce simülasyonu tamamlayın.');
    const draw = shuffled(course.document.questions).slice(0, examRules.questions).map((question): Draw => {
      const { prompt, options, why } = language === 'en' && question.en ? question.en : question;
      const order = shuffled(options.map((_, option) => option));
      return { prompt, options: order.map(option => options[option]), answer: order.indexOf(question.answer), why };
    });
    const { rows: [created] } = await client.query<ExamRow>(`INSERT INTO academy_exams (id, account, course_id, questions, pass_mark, expires_at)
      VALUES ($1,$2,$3,$4,$5, now() + make_interval(mins => $6)) RETURNING ${examColumns}`,
    [randomUUID(), account, course.id, JSON.stringify(draw), settings.pass, examRules.minutes]);
    return created;
  });
  return { id: exam.id, secondsLeft: Math.floor(exam.secondsLeft), pass: exam.pass, questions: exam.questions.map(({ prompt, options }) => ({ prompt, options })) };
}

/** Grades an exam once. Every wrong answer is explained; the right option itself is only shown after passing. */
export async function submitExam(session: Session, body: Body): Promise<ExamResult> {
  const account = accountKey(session);
  const answers = body.answers;
  if (typeof body.exam !== 'string' || !/^[a-f0-9-]{36}$/.test(body.exam)) return fail(400, 'Geçersiz istek.');
  if (!Array.isArray(answers) || answers.length !== examRules.questions) return fail(400, 'Geçersiz istek.');
  const courses = await published();
  return transaction(async client => {
    await lockAccount(client, account);
    const { rows: [exam] } = await client.query<ExamRow>(`SELECT ${examColumns} FROM academy_exams
      WHERE id = $1 AND account = $2 FOR UPDATE`, [body.exam, account]);
    if (!exam) return fail(404, 'Sınav bulunamadı.');
    if (exam.submitted) return fail(409, 'Bu sınav daha önce değerlendirildi. Yeni bir sınav başlatın.');
    const expired = exam.secondsLeft < -graceSeconds;
    const wrong = exam.questions.flatMap((question, index) => !expired && answers[index] === question.answer ? [] : [index]);
    const score = Math.round((exam.questions.length - wrong.length) / exam.questions.length * 100);
    const passed = score >= exam.pass;
    await client.query('UPDATE academy_exams SET submitted_at = now(), score = $2, wrong = $3 WHERE id = $1', [exam.id, score, wrong]);
    await client.query(`UPDATE academy_progress SET attempts = attempts + 1, updated_at = clock_timestamp(), best_score = GREATEST(best_score, $3),
        passed_at = COALESCE(passed_at, CASE WHEN $4 THEN clock_timestamp() END) WHERE account = $1 AND course_id = $2`, [account, exam.courseId, score, passed]);
    const certificates = passed ? await issueCertificates(client, session, exam.courseId, courses) : [];
    return { score, pass: exam.pass, passed, expired, certificates, wrong: wrong.map(index => {
      const { why, options, answer } = exam.questions[index];
      return { index, why, correct: passed ? options[answer] : null };
    }) };
  });
}

/** Games, course simulations (`sim:P01`) and course games (`game:P01`) are scored in the browser, so a result is worth little and only the best one counts. */
export async function saveMission(session: Session, body: Body) {
  const mission = typeof body.mission === 'string' ? body.mission : '';
  if (mission.startsWith('sim:')) {
    if (!(await courseOf(session, mission.slice(4))).document.simulation.length) fail(404, 'Simülasyon bulunamadı.');
  } else if (mission.startsWith('game:')) {
    if (!hasGames((await courseOf(session, mission.slice(5))).document)) fail(404, 'Oyun bulunamadı.');
  } else if (!missionIds.some(id => id === mission)) fail(400, 'Geçersiz istek.');
  if (typeof body.stars !== 'number' || ![0, 1, 2, 3].includes(body.stars)) fail(400, 'Geçersiz istek.');
  await query(`INSERT INTO academy_missions (account, mission_id, stars) VALUES ($1,$2,$3)
    ON CONFLICT (account, mission_id) DO UPDATE SET stars = GREATEST(academy_missions.stars, EXCLUDED.stars), plays = academy_missions.plays + 1`,
  [accountKey(session), mission, body.stars]);
}

async function results(accounts: string[]) {
  const [progress, missions] = await Promise.all([
    query<ProgressRow>(`SELECT ${progressColumns} FROM academy_progress WHERE account = ANY($1)`, [accounts]),
    query<MissionRow>(`SELECT ${missionColumns} FROM academy_missions WHERE account = ANY($1)`, [accounts]),
  ]);
  return (account: string) => {
    const rows = progress.rows.filter(row => row.account === account);
    return { rows, progress: toProgress(rows), missions: toMissions(missions.rows.filter(row => row.account === account)) };
  };
}

/** Staff and managers compete inside their own branch; a company admin sees all of the company's branches. */
export async function leaderboard(session: Session, settings: Settings): Promise<LeaderRow[]> {
  const courses = (await published()).map(course => outline(course, 'tr'));
  const stores = session.role === 'company' ? await tenantStoreIds(session.subscription?.tenantId ?? '') : [session.storeId];
  const { rows: people } = await query<{ account: string; name: string }>(`SELECT id AS account, COALESCE(document->>'displayName', split_part(id, '@', 1)) AS name
    FROM accounts WHERE store_id = ANY($1) AND document->>'active' = 'true' AND NOT document->'roles' ? 'admin' AND document->'roles' ?| ARRAY['staff','manager']`, [stores]);
  const resultOf = await results(people.map(person => person.account));
  return people.map(({ account, name }) => {
    const { progress, missions } = resultOf(account);
    return { name, points: points(progress, missions, settings.points), level: levels[learnerLevel(courses, progress)].name, badges: badges(courses, progress, missions).filter(badge => badge.earned).length, me: account === session.email };
  }).filter(row => row.points > 0 || row.me).sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, 'tr')).slice(0, 100);
}

/* Assignment and reports: super admin, company admin (own branches) and branch manager (own staff). */

export const canManage = (session: Session) => isPlatformAdmin(session) || session.role === 'company' || session.role === 'manager';

async function managedStores(session: Session) {
  if (!canManage(session)) return fail(403, 'Eğitim yönetimi yönetici yetkisi gerektirir.');
  const ids = isPlatformAdmin(session) ? session.demoStoreIds ?? null
    : session.role === 'company' ? await tenantStoreIds(session.subscription?.tenantId ?? '') : [session.storeId];
  const { rows } = await query<{ id: string; name: string }>(`SELECT id, COALESCE(document->>'name', id) AS name FROM stores
    WHERE $1::text[] IS NULL OR id = ANY($1) ORDER BY name, id`, [ids]);
  return rows;
}

async function managedPeople(session: Session, storeId: string) {
  // A branch manager trains the staff; the company and super admins also see the managers.
  const roles = isPlatformAdmin(session) || session.role === 'company' ? ['staff', 'manager'] : ['staff'];
  const { rows } = await query<{ account: string; name: string; role: 'staff' | 'manager' }>(`
    SELECT id AS account, COALESCE(document->>'displayName', id) AS name,
      CASE WHEN document->'roles' ? 'manager' THEN 'manager' ELSE 'staff' END AS role
    FROM accounts WHERE store_id = $1 AND document->>'active' = 'true' AND NOT document->'roles' ? 'admin' AND document->'roles' ?| $2
    ORDER BY 3 DESC, 2, 1`, [storeId, roles]);
  return rows;
}

const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Istanbul', dateStyle: 'short' }).format(new Date());

export async function academyReport(session: Session, requested: unknown) {
  const [stores, all, settings] = await Promise.all([managedStores(session), published(), academySettings()]);
  const courses = all.map(course => ({ id: course.id, role: course.role, lessons: course.document.lessons }));
  const store = stores.find(option => option.id === requested)?.id ?? stores.find(option => option.id === session.storeId)?.id ?? stores[0]?.id ?? null;
  const people = store ? await managedPeople(session, store) : [];
  const accounts = people.map(person => person.account);
  const [resultOf, assignments, certificates] = await Promise.all([
    results(accounts),
    query<Assignment & { account: string }>(`SELECT account, course_id AS "courseId", due_date::text AS "dueDate" FROM academy_assignments
      WHERE account = ANY($1) ORDER BY due_date NULLS LAST, course_id`, [accounts]),
    query<{ account: string; count: number }>('SELECT account, count(*)::int AS count FROM academy_certificates WHERE account = ANY($1) AND revoked_at IS NULL GROUP BY account', [accounts]),
  ]);
  const now = today();
  return { stores, store, people: people.map(person => {
    const { rows, progress: own, missions } = resultOf(person.account);
    const track = courses.filter(course => course.role === trackOf(person.role));
    const tried = rows.filter(row => row.attempts > 0);
    const last = rows.reduce<Date | null>((latest, row) => !latest || row.updatedAt > latest ? row.updatedAt : latest, null);
    return { ...person, finished: track.filter(course => isFinished(course, own)).length, total: track.length,
      attempts: rows.reduce((sum, row) => sum + row.attempts, 0), lastActivity: last?.toISOString() ?? null,
      level: levels[learnerLevel(courses, own)].name, average: tried.length ? Math.round(tried.reduce((sum, row) => sum + row.score, 0) / tried.length) : null,
      simulations: Object.keys(missions).filter(id => id.startsWith('sim:')).length,
      // Courses with a failed exam, or passed only after several tries.
      weak: rows.filter(row => row.attempts > 0 && (!row.passed || row.attempts >= 3)).map(row => row.courseId),
      points: points(own, missions, settings.points), certificates: certificates.rows.find(row => row.account === person.account)?.count ?? 0,
      assignments: assignments.rows.filter(row => row.account === person.account).map(({ courseId, dueDate }) => ({ courseId, dueDate,
        done: own[courseId]?.passed === true, late: !own[courseId]?.passed && dueDate !== null && dueDate < now })) };
  }) };
}

async function managedAccounts(session: Session, body: Body) {
  const stores = await managedStores(session);
  if (!stores.some(store => store.id === body.store)) return fail(403, 'Bu mağaza için yetkiniz yok.');
  const people = await managedPeople(session, body.store as string);
  const accounts = body.accounts;
  if (!Array.isArray(accounts) || !accounts.length || !accounts.every(account => people.some(person => person.account === account))) {
    return fail(400, 'Listeden en az bir kişi seçin.');
  }
  return people.filter(person => accounts.includes(person.account));
}

/** `course` is a course id or a track name, which assigns the whole programme. */
export async function assignCourses(session: Session, body: Body) {
  const [people, all] = await Promise.all([managedAccounts(session, body), published()]);
  const selected = all.filter(course => course.id === body.course || course.role === body.course).map(course => course.id);
  if (!selected.length) return fail(404, 'Eğitim bulunamadı.');
  if (selected.some(id => courseTrack(id) === 'yonetici') && people.some(person => person.role === 'staff')) return fail(400, 'Yönetici eğitimleri yalnızca yönetici hesaplarına atanabilir.');
  const due = body.dueDate || null;
  if (due !== null && (typeof due !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(due) || Number.isNaN(Date.parse(due)) ||
    new Date(due).toISOString().slice(0, 10) !== due || due < today())) return fail(400, 'Son tarih bugün veya sonrası olmalıdır.');
  await query(`INSERT INTO academy_assignments (account, course_id, due_date, assigned_by)
    SELECT account, course_id, $3, $4 FROM unnest($1::text[]) account CROSS JOIN unnest($2::text[]) course_id
    ON CONFLICT (account, course_id) DO UPDATE SET due_date = EXCLUDED.due_date, assigned_by = EXCLUDED.assigned_by`,
  [people.map(person => person.account), selected, due, session.email]);
}

export async function removeAssignment(session: Session, body: Body) {
  const people = await managedAccounts(session, body);
  await query('DELETE FROM academy_assignments WHERE account = ANY($1) AND course_id = $2', [people.map(person => person.account), String(body.course)]);
}

/* Platform-wide figures for the content editors. */

export async function contentOverview(session: Session, search: string) {
  requireEditor(session);
  const [courses, settings, figures, missed, feedback, certificates] = await Promise.all([
    storedCourses(), academySettings(),
    query<{ courseId: string; learners: number; passed: number; attempts: number; score: number | null; rating: number | null }>(`SELECT p.course_id AS "courseId", count(*)::int AS learners,
      count(p.passed_at)::int AS passed, sum(p.attempts)::int AS attempts, round(avg(p.best_score) FILTER (WHERE p.attempts > 0))::int AS score,
      (SELECT round(avg(rating), 1)::float8 FROM academy_personal r WHERE r.course_id = p.course_id) AS rating FROM academy_progress p GROUP BY p.course_id`),
    query<{ courseId: string; prompt: string; count: number }>(`SELECT e.course_id AS "courseId", e.questions->w.index->>'prompt' AS prompt, count(*)::int AS count
      FROM academy_exams e CROSS JOIN LATERAL unnest(e.wrong) AS w(index) WHERE e.account IS NOT NULL AND e.submitted_at > now() - interval '180 days'
      GROUP BY 1, 2 ORDER BY count DESC, 1, 2 LIMIT 15`),
    query<{ courseId: string; rating: number; comment: string; date: Date }>(`SELECT course_id AS "courseId", rating, comment, updated_at AS date FROM academy_personal
      WHERE rating IS NOT NULL ORDER BY updated_at DESC LIMIT 100`),
    query<CertificateRow>(`SELECT ${certificateColumns} FROM academy_certificates WHERE $1 = '' OR strpos(lower(id), lower($1)) > 0 OR strpos(lower(holder), lower($1)) > 0
      OR strpos(lower(company), lower($1)) > 0 ORDER BY issued_at DESC LIMIT 100`, [search]),
  ]);
  return {
    settings,
    courses: courses.map(({ id, role, document, status, revision, builtIn, changed, updatedAt }) => ({ id, role, status, revision, builtIn, changed, updatedAt, module: document.module, icon: document.icon,
      title: document.title, lessons: document.lessons.length, questions: document.questions.length, simulation: document.simulation.length,
      english: [document, ...document.frames, ...document.lessons, ...document.simulation, ...document.questions].every(part => part.en !== undefined),
      ...(figures.rows.find(row => row.courseId === id) ?? { learners: 0, passed: 0, attempts: 0, score: null, rating: null }) })),
    missed: missed.rows,
    feedback: feedback.rows.map(row => ({ ...row, date: row.date.toISOString() })),
    certificates: certificates.rows.map(row => ({ ...describe(row, courses, 'tr'), revoked: row.revoked })),
  };
}

export async function revokeCertificate(session: Session, body: Body) {
  requireEditor(session);
  const { rowCount } = await query('UPDATE academy_certificates SET revoked_at = CASE WHEN $2 THEN now() END WHERE id = $1', [String(body.id), body.on === true]);
  if (!rowCount) fail(404, 'Sertifika bulunamadı.');
}
