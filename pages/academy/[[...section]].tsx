import type { GetServerSideProps } from 'next';
import Academy, { type AcademyProps } from '../../components/Academy';
import { sections } from '../../lib/academy';
import { languageFromCookie } from '../../lib/language';
import { academyUser, courses, leaderboard, learnerData } from '../../server/academy';
import { getSession } from '../../server/application';

export const getServerSideProps: GetServerSideProps<AcademyProps> = async ({ req, res, params }) => {
  res.setHeader('Cache-Control', 'no-store');
  const path = Array.isArray(params?.section) ? params.section : [];
  const section = path.length ? sections.find(item => item.id === path[0] && item.id !== 'home')?.id : 'home';
  const course = path.length === 2 && section === 'courses' ? courses.find(item => item.id === path[1])?.id : undefined;
  if (!section || path.length > 2 || (path.length === 2 && !course)) return { notFound: true };
  const session = await getSession(req);
  return { props: { section, courseId: course ?? null, courses, user: session ? academyUser(session) : null,
    data: session ? await learnerData(session) : null, leaders: session && section === 'leaderboard' ? await leaderboard(session) : [], language: languageFromCookie(req.headers.cookie) } };
};

export default Academy;
