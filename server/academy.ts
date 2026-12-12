import { randomInt, randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { PoolClient } from 'pg';
import { badges, examRules, isFinished, lessonsDone, missionIds, points, trackCourses, tracks, type Assignment, type Certificate, type Course, type Exam,
  type ExamResult, type LeaderRow, type Missions, type Progress, type Track } from '../lib/academy';
import content from './academy-courses.json';
import { consumeLimit, requestIp } from './challenge';
import { tenantStoreIds } from './company';
import { query, transaction } from './database';
import { isPlatformAdmin } from './subscription-access';

type Session = { role: string; email: string; displayName?: string; storeId: string; canSwitchPanels?: boolean; coreWarehouseId?: string;
  demoStoreIds?: string[]; subscription?: { tenantId: string } };
type Body = Record<string, unknown>;
type ProgressRow = { account: string; courseId: string; lessons: number[]; passed: boolean; score: number; attempts: number; updatedAt: Date };

type MissionRow = { account: string; missionId: string; stars: number };

export class AcademyError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** What the browser gets: the courses without their exam questions. */
export const courses = content.map(({ questions: _, ...course }) => course) as Course[];

const trackOf = (role: string): Track => role === 'staff' || role === 'trace' ? 'personel' : 'yonetici';
// MU TRACE users live in their own table, so their user names are kept apart from the panel accounts.
const accountKey = (session: Session) => session.role === 'trace' && !session.coreWarehouseId ? `trace:${session.email}` : session.email;

export function academyUser(session: Session) {
  return { name: session.displayName || session.email, track: trackOf(session.role), canManage: canManage(session),
    panel: session.role === 'company' ? '/firma' : session.role === 'trace' ? '/trace' : `/${session.role}` };
}

const toProgress = (rows: ProgressRow[]): Progress =>
  Object.fromEntries(rows.map(row => [row.courseId, { lessons: row.lessons, passed: row.passed, score: row.score }]));
const toMissions = (rows: MissionRow[]): Missions => Object.fromEntries(rows.map(row => [row.missionId, row.stars]));
const progressColumns = `account, course_id AS "courseId", lessons, passed_at IS NOT NULL AS passed, best_score AS score, attempts, updated_at AS "updatedAt"`;

const missionColumns = 'account, mission_id AS "missionId", stars';

export async function learnerData(session: Session): Promise<{ progress: Progress; missions: Missions; assignments: Assignment[]; certificates: Certificate[] }> {
  const account = accountKey(session);
  const [progress, missions, assignments, certificates] = await Promise.all([
    query<ProgressRow>(`SELECT ${progressColumns} FROM academy_progress WHERE account = $1`, [account]),
    query<MissionRow>(`SELECT ${missionColumns} FROM academy_missions WHERE account = $1`, [account]),
    query<Assignment>(`SELECT course_id AS "courseId", due_date::text AS "dueDate" FROM academy_assignments
      WHERE account = $1 ORDER BY due_date NULLS LAST, course_id`, [account]),
    query<Omit<Certificate, 'issuedAt'> & { issuedAt: Date }>(`SELECT id, award, holder, issued_at AS "issuedAt" FROM academy_certificates
      WHERE account = $1 ORDER BY issued_at DESC, award`, [account]),
  ]);
  return { progress: toProgress(progress.rows), missions: toMissions(missions.rows), assignments: assignments.rows,
    certificates: certificates.rows.map(row => ({ ...row, issuedAt: row.issuedAt.toISOString() })) };
}

/** Number of assigned courses this account has not passed yet, for the panel menu. */
export async function openAssignments(session: Session) {
  const { rows: [row] } = await query<{ count: number }>(`SELECT count(*)::int AS count FROM academy_assignments a
    WHERE a.account = $1 AND NOT EXISTS (SELECT 1 FROM academy_progress p
      WHERE p.account = a.account AND p.course_id = a.course_id AND p.passed_at IS NOT NULL)`, [accountKey(session)]);
  return row.count;
}

const courseOf = (id: unknown) => content.find(course => course.id === id) ?? fail(404, 'Eğitim bulunamadı.');
function fail(status: number, message: string): never { throw new AcademyError(status, message); }

export async function completeLesson(session: Session, body: Body) {
  const course = courseOf(body.course);
  const lesson = body.lesson;
  if (typeof lesson !== 'number' || !Object.hasOwn(course.lessons, lesson)) fail(400, 'Geçerli bir ders seçin.');
  await query(`INSERT INTO academy_progress (account, course_id, lessons) VALUES ($1, $2, ARRAY[$3::int])
    ON CONFLICT (account, course_id) DO UPDATE SET updated_at = clock_timestamp(),
      lessons = ARRAY(SELECT DISTINCT unnest(academy_progress.lessons || EXCLUDED.lessons) ORDER BY 1)`, [accountKey(session), course.id, lesson]);
}

const certificateId = () => 'MU-ACA-' + Array.from({ length: 8 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[randomInt(32)]).join('');

/** A passed exam earns the certificate of its course; the last one of the account's own track also earns the programme certificate. */
async function issueCertificates(client: PoolClient, session: Session, courseId: string) {
  const account = accountKey(session);
  const track = trackOf(session.role);
  const { rows } = await client.query<ProgressRow>(`SELECT ${progressColumns} FROM academy_progress WHERE account = $1`, [account]);
  const progress = toProgress(rows);
  const issued: string[] = [];
  for (const award of [courseId, ...trackCourses(courses, track).every(course => isFinished(course, progress)) ? [track] : []]) {
    const { rows: [row] } = await client.query<{ id: string }>(`INSERT INTO academy_certificates (id, account, award, holder) VALUES ($1,$2,$3,$4)
      ON CONFLICT (account, award) DO NOTHING RETURNING id`, [certificateId(), account, award, session.displayName || session.email]);
    if (row) issued.push(row.id);
  }
  return issued;
}

type Draw = { question: number; options: number[] };
type ExamRow = { id: string; courseId: string; questions: Draw[]; secondsLeft: number; submitted: boolean };
const examColumns = `id, course_id AS "courseId", questions, EXTRACT(EPOCH FROM expires_at - now())::float8 AS "secondsLeft", submitted_at IS NOT NULL AS submitted`;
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
export async function startExam(session: Session | undefined, body: Body, request: IncomingMessage): Promise<Exam> {
  const course = courseOf(body.course);
  const account = session ? accountKey(session) : null;
  if (!await consumeLimit(`academy-exam:${account ?? requestIp(request)}`, 30, 600)) fail(429, 'Çok fazla deneme yapıldı. Birkaç dakika sonra tekrar deneyin.');
  const exam = await transaction(async client => {
    if (account) {
      await lockAccount(client, account);
      const { rows } = await client.query<ProgressRow>(`SELECT ${progressColumns} FROM academy_progress WHERE account = $1 AND course_id = $2`, [account, course.id]);
      if (!lessonsDone(course as unknown as Course, toProgress(rows))) fail(409, 'Sınavdan önce tüm dersleri tamamlayın.');
      const { rows: [open] } = await client.query<ExamRow>(`SELECT ${examColumns} FROM academy_exams
        WHERE account = $1 AND course_id = $2 AND submitted_at IS NULL AND expires_at > now()`, [account, course.id]);
      if (open) return open;
    } else await client.query(`DELETE FROM academy_exams WHERE account IS NULL AND expires_at < now() - interval '1 hour'`);
    const draw = shuffled(course.questions.map((question, index): Draw => ({ question: index, options: shuffled(question.options.map((_, option) => option)) })))
      .slice(0, examRules.questions);
    const { rows: [created] } = await client.query<ExamRow>(`INSERT INTO academy_exams (id, account, course_id, questions, expires_at)
      VALUES ($1,$2,$3,$4, now() + make_interval(mins => $5)) RETURNING ${examColumns}`,
    [randomUUID(), account, course.id, JSON.stringify(draw), examRules.minutes]);
    return created;
  });
  return { id: exam.id, secondsLeft: Math.floor(exam.secondsLeft), questions: exam.questions.map(({ question, options }) =>
    ({ prompt: course.questions[question].prompt, options: options.map(option => course.questions[question].options[option]) })) };
}

/** Grades an exam once. Correct answers are only revealed after passing. */
export async function submitExam(session: Session | undefined, body: Body): Promise<Omit<ExamResult, 'firstPass'>> {
  const account = session ? accountKey(session) : null;
  const answers = body.answers;
  if (typeof body.exam !== 'string' || !/^[a-f0-9-]{36}$/.test(body.exam)) return fail(400, 'Geçersiz istek.');
  if (!Array.isArray(answers) || answers.length !== examRules.questions) return fail(400, 'Geçersiz istek.');
  return transaction(async client => {
    if (account) await lockAccount(client, account);
    const { rows: [exam] } = await client.query<ExamRow>(`SELECT ${examColumns} FROM academy_exams
      WHERE id = $1 AND account IS NOT DISTINCT FROM $2 FOR UPDATE`, [body.exam, account]);
    if (!exam) return fail(404, 'Sınav bulunamadı.');
    if (exam.submitted) return fail(409, 'Bu sınav daha önce değerlendirildi. Yeni bir sınav başlatın.');
    const { questions } = courseOf(exam.courseId);
    const expired = exam.secondsLeft < -graceSeconds;
    const correct = exam.questions.map(({ question, options }) => options.indexOf(questions[question].answer));
    const wrong = correct.flatMap((answer, index) => !expired && answers[index] === answer ? [] : [index]);
    const score = Math.round((correct.length - wrong.length) / correct.length * 100);
    const passed = score >= examRules.pass;
    await client.query('UPDATE academy_exams SET submitted_at = now(), score = $2 WHERE id = $1', [exam.id, score]);
    let certificates: string[] = [];
    if (session) {
      await client.query(`UPDATE academy_progress SET attempts = attempts + 1, updated_at = clock_timestamp(), best_score = GREATEST(best_score, $3),
        passed_at = COALESCE(passed_at, CASE WHEN $4 THEN clock_timestamp() END) WHERE account = $1 AND course_id = $2`, [account, exam.courseId, score, passed]);
      if (passed) certificates = await issueCertificates(client, session, exam.courseId);
    }
    return { score, passed, expired, wrong, correct: passed ? correct : null, certificates };
  });
}

/** Missions are games scored in the browser, so a result is worth little and only the best one counts. */
export async function saveMission(session: Session, body: Body) {
  if (!missionIds.some(id => id === body.mission)) fail(400, 'Geçersiz istek.');
  if (typeof body.stars !== 'number' || ![0, 1, 2, 3].includes(body.stars)) fail(400, 'Geçersiz istek.');
  await query(`INSERT INTO academy_missions (account, mission_id, stars) VALUES ($1,$2,$3)
    ON CONFLICT (account, mission_id) DO UPDATE SET stars = GREATEST(academy_missions.stars, EXCLUDED.stars), plays = academy_missions.plays + 1`,
  [accountKey(session), body.mission, body.stars]);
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
export async function leaderboard(session: Session): Promise<LeaderRow[]> {
  if (session.role === 'trace') return [];
  const stores = session.role === 'company' ? await tenantStoreIds(session.subscription?.tenantId ?? '') : [session.storeId];
  const { rows: people } = await query<{ account: string; name: string }>(`SELECT id AS account, COALESCE(document->>'displayName', split_part(id, '@', 1)) AS name
    FROM accounts WHERE store_id = ANY($1) AND document->>'active' = 'true' AND NOT document->'roles' ? 'admin' AND document->'roles' ?| ARRAY['staff','manager']`, [stores]);
  const resultOf = await results(people.map(person => person.account));
  return people.map(({ account, name }) => {
    const { progress, missions } = resultOf(account);
    return { name, points: points(progress, missions), badges: badges(courses, progress, missions).filter(badge => badge.earned).length, me: account === session.email };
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
  const stores = await managedStores(session);
  const store = stores.find(option => option.id === requested)?.id ?? stores.find(option => option.id === session.storeId)?.id ?? stores[0]?.id ?? null;
  const people = store ? await managedPeople(session, store) : [];
  const accounts = people.map(person => person.account);
  const [resultOf, assignments, certificates] = await Promise.all([
    results(accounts),
    query<Assignment & { account: string }>(`SELECT account, course_id AS "courseId", due_date::text AS "dueDate" FROM academy_assignments
      WHERE account = ANY($1) ORDER BY due_date NULLS LAST, course_id`, [accounts]),
    query<{ account: string; count: number }>('SELECT account, count(*)::int AS count FROM academy_certificates WHERE account = ANY($1) GROUP BY account', [accounts]),
  ]);
  const now = today();
  return { stores, store, people: people.map(person => {
    const { rows, progress: own, missions } = resultOf(person.account);
    const track = trackCourses(courses, trackOf(person.role));
    const last = rows.reduce<Date | null>((latest, row) => !latest || row.updatedAt > latest ? row.updatedAt : latest, null);
    return { ...person, finished: track.filter(course => isFinished(course, own)).length, total: track.length,
      attempts: rows.reduce((sum, row) => sum + row.attempts, 0), lastActivity: last?.toISOString() ?? null,
      points: points(own, missions), certificates: certificates.rows.find(row => row.account === person.account)?.count ?? 0,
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
  return accounts as string[];
}

/** `course` is a course id or a track name, which assigns the whole programme. */
export async function assignCourses(session: Session, body: Body) {
  const accounts = await managedAccounts(session, body);
  const selected = typeof body.course === 'string' && Object.hasOwn(tracks, body.course)
    ? trackCourses(courses, body.course as Track).map(course => course.id) : [courseOf(body.course).id];
  const due = body.dueDate || null;
  if (due !== null && (typeof due !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(due) || Number.isNaN(Date.parse(due)) ||
    new Date(due).toISOString().slice(0, 10) !== due || due < today())) return fail(400, 'Son tarih bugün veya sonrası olmalıdır.');
  await query(`INSERT INTO academy_assignments (account, course_id, due_date, assigned_by)
    SELECT account, course_id, $3, $4 FROM unnest($1::text[]) account CROSS JOIN unnest($2::text[]) course_id
    ON CONFLICT (account, course_id) DO UPDATE SET due_date = EXCLUDED.due_date, assigned_by = EXCLUDED.assigned_by`,
  [[...new Set(accounts)], selected, due, session.email]);
}

export async function removeAssignment(session: Session, body: Body) {
  const accounts = await managedAccounts(session, body);
  await query('DELETE FROM academy_assignments WHERE account = ANY($1) AND course_id = $2', [accounts, courseOf(body.course).id]);
}
