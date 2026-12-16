/** Shared by the Akademi pages and the server. Exam questions and their answers stay on the server. */
export type Track = 'personel' | 'yonetici';
export const sceneNames = ['store', 'scan', 'product', 'form', 'calendar', 'lock', 'send', 'approve', 'info', 'truck', 'count', 'route', 'log', 'chart', 'shield', 'camera', 'logout'] as const;
export type SceneName = typeof sceneNames[number];
export const statusNames = { draft: 'Taslak', published: 'Yayında', archived: 'Arşivde' };
export type CourseStatus = keyof typeof statusNames;

/** One step of the animated explanation at the top of a course. */
export type Frame = { scene: SceneName; title: string; text: string };
export type Concept = { term: string; text: string };
export type Lesson = {
  title: string; body: string; concepts: Concept[]; steps: string[]; inApp: string; mistakes: string[]; story: string; exercise: string; summary: string; video?: string;
};
export type SimulationStep = { item: string; info: string; question: string; options: { text: string; feedback: string }[]; answer: number };
export type Question = { prompt: string; options: string[]; answer: number; why: string };

/** What lists and progress rules need. `locked` courses are shown but cannot be opened by this visitor. */
export type Outline = {
  id: string; module: string; icon: string; role: Track; level: number; minutes: number; title: string; description: string;
  lessons: string[]; games: boolean; simulation: number; locked?: boolean;
};
/** An opened course in one language, without its exam questions. */
export type Course = Omit<Outline, 'lessons' | 'games' | 'simulation' | 'locked'> & {
  status: CourseStatus; about: string; why: string; goals: string[]; note?: string; video?: string; frames: Frame[]; lessons: Lesson[]; simulation: SimulationStep[];
};

/* The editable course document: Turkish text with an optional English copy beside every part. */
type Translated<T, Key extends keyof T> = T & { en?: Pick<T, Key> };
export type CourseDocument = {
  module: string; icon: string; level: number; minutes: number; title: string; description: string; about: string; why: string; goals: string[]; note?: string; video?: string;
  en?: { title: string; description: string; about: string; why: string; goals: string[]; note?: string };
  frames: Translated<Frame, 'title' | 'text'>[];
  lessons: Translated<Lesson, 'title' | 'body' | 'concepts' | 'steps' | 'inApp' | 'mistakes' | 'story' | 'exercise' | 'summary'>[];
  simulation: Translated<SimulationStep, 'item' | 'info' | 'question' | 'options'>[];
  questions: Translated<Question, 'prompt' | 'options' | 'why'>[];
};

/** The browser gets the drawn questions only, never which answer is correct. */
export type Exam = { id: string; secondsLeft: number; pass: number; questions: { prompt: string; options: string[] }[] };
export type ExamResult = {
  score: number; pass: number; passed: boolean; expired: boolean; wrong: { index: number; why: string; correct: string | null }[]; certificates: string[];
};
export const examRules = { questions: 10, minutes: 20 };
export type Settings = { pass: number; points: { lesson: number; pass: number; perfect: number; star: number } };
export const defaultSettings: Settings = { pass: 80, points: { lesson: 10, pass: 50, perfect: 25, star: 10 } };

export type CourseProgress = { lessons: number[]; passed: boolean; score: number };
/** Best result (0–3 stars) of each game and, as `sim:P01` and `game:P01`, of the simulation and the games of each course. */
export type Missions = Record<string, number>;
export type Progress = Record<string, CourseProgress>;
export type Assignment = { courseId: string; dueDate: string | null };
export type ExamRecord = { courseId: string; score: number; passed: boolean; date: string };
/** Favourite, note and feedback of one account for one course. */
export type Personal = Record<string, { favourite: boolean; note: string; rating: number | null; comment: string }>;
/** `award` is a course id or a key of `awards`. The server fills in the texts and the QR code. */
export type Certificate = {
  id: string; award: string; holder: string; company: string | null; score: number | null; issuedAt: string;
  subject: string; title: string; level: string; icon: string;
};
export type CertificateWithQr = Certificate & { qr: { size: number; path: string }; link: string };
export type LeaderRow = { name: string; points: number; badges: number; level: string; me: boolean };

export const tracks: Record<Track, { slug: string; name: string; program: string; text: string }> = {
  personel: { slug: 'personnel', name: 'Personel Akademisi', program: 'MuTerminal Temel Personel Eğitim Programı',
    text: 'Barkod okutma, ürün kontrolü, SKT, iade, sayım ve talep oluşturma: reyonda her gün yaptığınız işler.' },
  yonetici: { slug: 'manager', name: 'Yönetici Akademisi', program: 'MuTerminal Yönetici Eğitim Programı',
    text: 'Denetim, risk, onay, kök neden, KPI, ekip gelişimi ve güvenlik: kararı veren kişinin işleri.' },
};
export const trackNames = Object.keys(tracks) as Track[];
export const trackOfSlug = (slug: string) => trackNames.find(track => tracks[track].slug === slug);
export const courseTrack = (id: string): Track => id.startsWith('Y') ? 'yonetici' : 'personel';
export const courseHref = (id: string, step?: number | 'games' | 'simulation' | 'exam') =>
  `/academy/${tracks[courseTrack(id)].slug}/courses/${id}${step === undefined ? '' : `/${step}`}`;

/** Certificates besides the one of each course. */
export const awards: Record<string, { title: string; program: string; icon: string }> = {
  personel: { title: 'MuCertified Personnel', program: 'MuTerminal Temel Personel Eğitim Programı', icon: '🎓' },
  yonetici: { title: 'MuCertified Manager', program: 'MuTerminal Yönetici Eğitim Programı', icon: '🏛️' },
  operator: { title: 'MuCertified Operator', program: 'MuTerminal Ürün Operasyonları Programı', icon: '🛠️' },
  uzman: { title: 'MuCertified Expert', program: 'MuTerminal Uzmanlık Programı', icon: '👑' },
};
export const operatorCourses = ['P02', 'P03', 'P04', 'P05', 'P06', 'P07'];
export function awardCourses<T extends Pick<Outline, 'id' | 'role'>>(award: string, courses: T[]) {
  return courses.filter(course => award === 'uzman' || (award === 'operator' ? operatorCourses.includes(course.id) : course.role === award));
}

export const levels = [
  { name: 'MuBasic', text: 'Temel uygulama kullanımı ve oryantasyon', rule: 'Başlangıç' },
  { name: 'MuOperator', text: 'Ürün kontrolleri ve mağaza operasyonları', rule: 'Personel programının üçte biri' },
  { name: 'MuProfessional', text: 'İleri operasyon ve hata yönetimi', rule: 'Personel programının tamamı' },
  { name: 'MuManager', text: 'Yönetici kararları, onay ve raporlama', rule: 'Yönetici programının yarısı' },
  { name: 'MuExpert', text: 'Kurumsal operasyon yönetimi ve uzmanlık', rule: 'Yönetici programının tamamı' },
  { name: 'MuMaster', text: 'İki programın tamamı ve örnek uygulama', rule: 'Personel ve yönetici programlarının tamamı' },
] as const;

type Steps = Pick<Outline, 'id'> & { lessons: unknown[] };
export const lessonsDone = (course: Steps, progress: Progress) => course.lessons.every((_, index) => progress[course.id]?.lessons.includes(index));
export const isFinished = (course: Steps, progress: Progress) => progress[course.id]?.passed === true && lessonsDone(course, progress);

/** Percentage over all lessons plus one step for each exam. */
export function completion(courses: Steps[], progress: Progress) {
  const steps = courses.reduce((sum, course) => sum + course.lessons.length + 1, 0);
  const done = courses.reduce((sum, course) => sum + (progress[course.id]?.passed ? 1 : 0)
    + course.lessons.filter((_, index) => progress[course.id]?.lessons.includes(index)).length, 0);
  return steps ? Math.round(done / steps * 100) : 0;
}

/** Index in `levels`; it only depends on the finished courses. */
export function learnerLevel(courses: (Steps & Pick<Outline, 'role'>)[], progress: Progress) {
  const share = (track: Track) => {
    const list = courses.filter(course => course.role === track);
    return list.length ? list.filter(course => isFinished(course, progress)).length / list.length : 0;
  };
  const staff = share('personel'), manager = share('yonetici');
  return staff === 1 && manager === 1 ? 5 : manager === 1 ? 4 : manager >= .5 ? 3 : staff === 1 ? 2 : staff >= 1 / 3 ? 1 : 0;
}

/* Game rules: points and badges are always derived from the saved results. */

export const missionIds = ['expiry-hunt', 'decision', 'dock', 'shelf-count', 'order', 'match'] as const;
export type MissionId = typeof missionIds[number];

export function points(progress: Progress, missions: Missions, rules: Settings['points']) {
  return Object.values(progress).reduce((sum, { lessons, passed, score }) => sum + lessons.length * rules.lesson
    + (passed ? rules.pass : 0) + (score === 100 ? rules.perfect : 0), 0)
    + Object.values(missions).reduce((sum, stars) => sum + stars * rules.star, 0);
}

export type Badge = { id: string; icon: string; name: string; text: string; earned: boolean };
export function badges(courses: Pick<Outline, 'id' | 'icon' | 'module' | 'title'>[], progress: Progress, missions: Missions): Badge[] {
  const entries = Object.values(progress);
  return [
    ...courses.map(course => ({ id: course.id, icon: course.icon, name: course.module, text: course.title, earned: progress[course.id]?.passed === true })),
    { id: 'first', icon: '👣', name: 'İlk Adım', text: 'İlk dersini tamamla', earned: entries.some(entry => entry.lessons.length > 0) },
    { id: 'perfect', icon: '💯', name: 'Tam Puan', text: 'Bir sınavdan 100 al', earned: entries.some(entry => entry.score === 100) },
    { id: 'simulator', icon: '🧪', name: 'Simülasyon Ustası', text: 'Beş simülasyonu hatasız bitir', earned: Object.entries(missions).filter(([id, stars]) => id.startsWith('sim:') && stars === 3).length >= 5 },
    { id: 'player', icon: '🎮', name: 'Görev Avcısı', text: 'Üç görevden yıldız al', earned: missionIds.filter(id => missions[id] > 0).length >= 3 },
    { id: 'stars', icon: '🌟', name: 'Yıldız Ustası', text: 'Bütün görevlerden üç yıldız al', earned: missionIds.every(id => missions[id] === 3) },
  ];
}

/* The games of a course use its own concepts and steps, so an edited or added course gets them too. */
type GameSource = { lessons: Pick<Lesson, 'title' | 'concepts' | 'steps'>[] };
export function courseConcepts({ lessons }: GameSource): Concept[] {
  return [...new Map(lessons.flatMap(lesson => lesson.concepts).map(concept => [concept.term, concept])).values()];
}
/** Concepts whose name is long enough to be a puzzle and short enough for a phone. */
export const courseWords = (course: GameSource) => courseConcepts(course).filter(({ term }) => {
  const letters = term.match(/[\p{L}\p{N}]/gu) ?? [];
  return letters.length >= 5 && letters.length <= 16 && new Set(letters).size > 1;
});
export const courseOrders = ({ lessons }: GameSource) => lessons.filter(({ steps }) => steps.length >= 3 && new Set(steps).size === steps.length);
export const hasGames = (course: GameSource) => courseConcepts(course).length >= 4 && courseWords(course).length > 0 && courseOrders(course).length > 0;

/** How many cases one play of a simulation draws from the cases of the course. */
export const simulationLength = (cases: number) => cases >= 8 ? 5 : Math.min(3, cases);

/** The exam opens after the games and the simulation were finished once, with any result. Whoever already passed may take it again without them. */
export function practiceLeft({ id, games, simulation }: Pick<Outline, 'id' | 'games' | 'simulation'>, progress: Progress, missions: Missions): 'games' | 'simulation' | null {
  if (progress[id]?.passed) return null;
  return games && missions[`game:${id}`] === undefined ? 'games' : simulation > 0 && missions[`sim:${id}`] === undefined ? 'simulation' : null;
}

/** Lesson and course videos are links; only these hosts and plain video files are played. */
export function videoSource(link: string): { kind: 'frame' | 'file'; src: string } | null {
  const url = URL.canParse(link) ? new URL(link) : null;
  if (url?.protocol !== 'https:') return null;
  const host = url.hostname.replace(/^(www|m)\./, '');
  const youtube = host === 'youtu.be' ? url.pathname.slice(1) : host === 'youtube.com' || host === 'youtube-nocookie.com'
    ? url.searchParams.get('v') ?? /^\/(?:embed|shorts)\/([^/]+)/.exec(url.pathname)?.[1] ?? '' : '';
  if (/^[\w-]{11}$/.test(youtube)) return { kind: 'frame', src: `https://www.youtube-nocookie.com/embed/${youtube}?rel=0&autoplay=1` };
  const vimeo = host === 'vimeo.com' || host === 'player.vimeo.com' ? /\/(\d+)(?:\/|$)/.exec(url.pathname)?.[1] : undefined;
  if (vimeo) return { kind: 'frame', src: `https://player.vimeo.com/video/${vimeo}?dnt=1&autoplay=1` };
  return /\.(mp4|webm)$/i.test(url.pathname) ? { kind: 'file', src: url.href } : null;
}
