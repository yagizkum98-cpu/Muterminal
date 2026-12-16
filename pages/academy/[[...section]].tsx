import type { GetServerSideProps } from 'next';
import Academy, { type AcademyProps, type Section } from '../../components/Academy';
import { courseHref, courseTrack, hasGames, trackOfSlug, tracks } from '../../lib/academy';
import { languageFromCookie } from '../../lib/language';
import { academySession, academyUser, certificatesOf, leaderboard, learnerData, mayOpen, openCourse, outlines } from '../../server/academy';
import { academySettings } from '../../server/academy-content';

const trackSections: Section[] = ['dashboard', 'courses', 'simulations', 'exams', 'certificates'];
const sharedSections: Section[] = ['practice', 'leaderboard', 'ai'];
/** Links to the first edition of the academy keep working. */
const firstEdition: Record<string, string> = {
  'AK-001': 'P01', 'AK-002': 'P02', 'AK-003': 'P03', 'AK-004': 'P04', 'AK-005': 'P05', 'AK-006': 'P06', 'AK-007': 'P07', 'AK-008': 'Y08',
  'AK-009': 'P09', 'AK-010': 'Y11', 'AK-011': 'P10', 'AK-012': 'P12',
};

export const getServerSideProps: GetServerSideProps<AcademyProps> = async ({ req, res, params }) => {
  res.setHeader('Cache-Control', 'no-store');
  const path = Array.isArray(params?.section) ? params.section : [];
  const [first, second, third, fourth] = path;
  const go = (destination: string) => ({ redirect: { destination, permanent: false } });
  const session = await academySession(req);
  const user = session ? academyUser(session) : null;
  const own = `/academy/${tracks[user?.track ?? 'personel'].slug}`;

  if (first === 'admin') return go(second === undefined || second === 'assignments' || second === 'users' ? '/admin/academy' : '/admin/academy/content');
  // A company admin assigns and follows training; the courses are for managers and staff.
  if (user && !user.learns && first !== 'practice' && first !== 'leaderboard') return go('/admin/academy');
  if (first === undefined && user) return go(`${own}/dashboard`);
  if (first === 'my-learning' && path.length === 1) return go(`${own}/dashboard`);
  if ((first === 'courses' || first === 'exams' || first === 'certificates') && path.length === 1) return go(`${own}/${first}`);
  if (first === 'courses' && path.length === 2) {
    return Object.hasOwn(firstEdition, second) ? go(courseHref(firstEdition[second])) : /^[PY]\d+$/.test(second) ? go(courseHref(second)) : { notFound: true };
  }

  const shared = sharedSections.find(item => item === first);
  const track = first === undefined || shared ? user?.track ?? 'personel' : trackOfSlug(first);
  if (!track || ((first === undefined || shared) && path.length > 1)) return { notFound: true };
  let section: Section = shared ?? 'home';
  if (first !== undefined && !shared) {
    // Staff always land in their own academy.
    if (session && !mayOpen(session, track)) return go(`${own}/dashboard`);
    if (second === undefined && user) return go(`/academy/${first}/dashboard`);
    if (second === 'team-progress' && path.length === 2) return go('/admin/academy');
    const found = second === undefined ? 'courses' : trackSections.find(item => item === second);
    if (!found || path.length > (found === 'courses' ? 4 : 2)) return { notFound: true };
    if (found === 'dashboard' && !session) return go('/?giris=form#admin-giris');
    section = found;
  }

  const language = languageFromCookie(req.headers.cookie);
  let course: AcademyProps['course'] = null;
  if (third !== undefined) {
    if (courseTrack(third) !== track) return { notFound: true };
    if (!mayOpen(session, track)) return go(`/academy/${first}/courses`);
    course = await openCourse(session, third, language);
    if (!course) return { notFound: true };
    const step = fourth === undefined || fourth === 'exam' || (fourth === 'simulation' && course.simulation.length > 0)
      || (fourth === 'games' && hasGames(course)) || (/^[1-9]\d?$/.test(fourth) && Number(fourth) <= course.lessons.length);
    if (!step) return { notFound: true };
  }
  const settings = await academySettings();
  const [courses, data, certificates, leaders] = await Promise.all([
    outlines(session, language), session ? learnerData(session) : null,
    session && (section === 'certificates' || section === 'dashboard') ? certificatesOf(session, req, language) : [],
    session && section === 'leaderboard' ? leaderboard(session, settings) : [],
  ]);
  return { props: { section, track, language, courses, course, step: fourth ?? null, settings, user, data, certificates, leaders } };
};

export default Academy;
