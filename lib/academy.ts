/** Shared by the Akademi pages and the server. Correct answers stay on the server (server/academy-courses.json). */
export type Track = 'personel' | 'yonetici';
export type SceneName = 'store' | 'scan' | 'product' | 'form' | 'calendar' | 'lock' | 'send' | 'approve' | 'info' | 'truck' | 'count' | 'route'
  | 'log' | 'chart' | 'shield' | 'camera' | 'logout';
/** One step of the animated explanation at the top of a course. */
export type Frame = { scene: SceneName; title: string; text: string };
export type Course = {
  id: string; module: string; title: string; role: Track | 'both'; level: number; minutes: number; description: string;
  about: string; frames: Frame[];
  lessons: { title: string; body: string; exercise: string; inApp: string; steps: string[]; mistakes: string[] }[];
};
/** The browser gets the drawn questions only, never which answer is correct. */
export type Exam = { id: string; secondsLeft: number; questions: { prompt: string; options: string[] }[] };
export type ExamResult = { score: number; passed: boolean; expired: boolean; wrong: number[]; correct: number[] | null; firstPass: boolean; certificates: string[] };
export const examRules = { questions: 10, minutes: 20, pass: 70 };
export type CourseProgress = { lessons: number[]; passed: boolean; score: number };
/** Best result (0–3 stars) of each mission. */
export type Missions = Record<string, number>;
export type Progress = Record<string, CourseProgress>;
export type Assignment = { courseId: string; dueDate: string | null };
/** `award` is a course id or a track name. */
export type Certificate = { id: string; award: string; holder: string; issuedAt: string };
export type LeaderRow = { name: string; points: number; badges: number; me: boolean };

export const tracks: Record<Track, { name: string; program: string; title: string; text: string; href: string }> = {
  personel: { name: 'Personel Akademisi', program: 'MuTerminal Temel Personel Eğitim Programı', title: 'MuTerminal Certified Operator',
    text: 'Barkod okutma, ürün kontrolü, talep oluşturma ve mağaza operasyonları.', href: '/academy/personnel' },
  yonetici: { name: 'Yönetici Akademisi', program: 'MuTerminal Yönetici Eğitim Programı', title: 'MuTerminal Certified Manager',
    text: 'Talep değerlendirme, onay ve red kararları, riskli ürünler ve KPI analizi.', href: '/academy/manager' },
};

export const levels = [
  { name: 'MuBasic', text: 'Temel uygulama kullanımı ve oryantasyon' },
  { name: 'MuOperator', text: 'Ürün kontrolleri ve mağaza operasyonları' },
  { name: 'MuProfessional', text: 'İleri operasyon ve hata yönetimi' },
  { name: 'MuManager', text: 'Yönetici kararları, onay ve raporlama' },
  { name: 'MuExpert', text: 'Kurumsal operasyon yönetimi ve uzmanlık' },
] as const;

export const sections = [
  { id: 'home', href: '/academy', label: 'Akademi' },
  { id: 'courses', href: '/academy/courses', label: 'Eğitimler' },
  { id: 'personnel', href: '/academy/personnel', label: 'Personel' },
  { id: 'manager', href: '/academy/manager', label: 'Yönetici' },
  { id: 'my-learning', href: '/academy/my-learning', label: 'Eğitimlerim' },
  { id: 'exams', href: '/academy/exams', label: 'Sınavlar' },
  { id: 'certificates', href: '/academy/certificates', label: 'Sertifikalar' },
  { id: 'practice', href: '/academy/practice', label: 'Görevler' },
  { id: 'leaderboard', href: '/academy/leaderboard', label: 'Liderlik' },
] as const;
export type Section = typeof sections[number]['id'];

type Outline = Pick<Course, 'id' | 'role'> & { lessons: unknown[] };
/** Managers follow every course; staff skip the manager-only ones. */
export const inTrack = (course: Pick<Course, 'role'>, track: Track) => track === 'yonetici' || course.role !== 'yonetici';
export const trackCourses = <T extends Pick<Course, 'role'>>(courses: T[], track: Track) => courses.filter(course => inTrack(course, track));
export const lessonsDone = (course: Outline, progress: Progress) =>
  course.lessons.every((_, index) => progress[course.id]?.lessons.includes(index));
export const isFinished = (course: Outline, progress: Progress) => progress[course.id]?.passed === true && lessonsDone(course, progress);

/** Percentage over all lessons plus one step for each exam. */
export function completion(courses: Outline[], progress: Progress) {
  const steps = courses.reduce((sum, course) => sum + course.lessons.length + 1, 0);
  const done = courses.reduce((sum, course) => sum + (progress[course.id]?.passed ? 1 : 0)
    + course.lessons.filter((_, index) => progress[course.id]?.lessons.includes(index)).length, 0);
  return steps ? Math.round(done / steps * 100) : 0;
}

/* Game rules: points, ranks and badges are always derived from the saved results. */

export const missionIds = ['expiry-hunt', 'decision', 'dock', 'shelf-count', 'order', 'match'] as const;
export type MissionId = typeof missionIds[number];
export const pointRules = { lesson: 10, pass: 50, perfect: 25, star: 10 };

export function points(progress: Progress, missions: Missions) {
  return Object.values(progress).reduce((sum, { lessons, passed, score }) => sum + lessons.length * pointRules.lesson
    + (passed ? pointRules.pass : 0) + (score === 100 ? pointRules.perfect : 0), 0)
    + missionIds.reduce((sum, id) => sum + (missions[id] ?? 0) * pointRules.star, 0);
}

const ranks = [[0, 'Çırak'], [150, 'Operatör'], [400, 'Usta'], [750, 'Uzman'], [1100, 'Şampiyon']] as const;
export function rankOf(total: number) {
  const index = ranks.findLastIndex(([from]) => total >= from);
  const next = ranks[index + 1];
  return { name: ranks[index][1], from: ranks[index][0], next: next ? { name: next[1], from: next[0] } : null };
}

const moduleIcons: Record<string, string> = { MuStart: '🚀', MuScan: '📷', MuExpiry: '📅', MuBlock: '🔒', MuReturn: '🚚', MuDifference: '⚖️',
  MuDock: '🔀', MuDecision: '✅', MuLog: '📜', MuAnalytics: '📊', MuSecurity: '🛡️', MuPractice: '🎯' };
export const courseIcon = (course: Pick<Course, 'module'>) => moduleIcons[course.module] ?? '🏅';

export type Badge = { id: string; icon: string; name: string; text: string; earned: boolean };
export function badges(courses: (Outline & Pick<Course, 'module' | 'title'>)[], progress: Progress, missions: Missions): Badge[] {
  const entries = Object.values(progress);
  return [
    ...courses.map(course => ({ id: course.id, icon: courseIcon(course), name: course.module, text: course.title, earned: progress[course.id]?.passed === true })),
    { id: 'first', icon: '👣', name: 'İlk Adım', text: 'İlk dersini tamamla', earned: entries.some(entry => entry.lessons.length > 0) },
    { id: 'perfect', icon: '💯', name: 'Tam Puan', text: 'Bir sınavdan 100 al', earned: entries.some(entry => entry.score === 100) },
    { id: 'player', icon: '🎮', name: 'Görev Avcısı', text: 'Üç görevden yıldız al', earned: missionIds.filter(id => missions[id] > 0).length >= 3 },
    { id: 'stars', icon: '🌟', name: 'Yıldız Ustası', text: 'Bütün görevlerden üç yıldız al', earned: missionIds.every(id => missions[id] === 3) },
  ];
}
