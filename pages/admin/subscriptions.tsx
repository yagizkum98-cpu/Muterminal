import type { GetServerSideProps } from 'next';
import Head from 'next/head';
import { getSession } from '../../server/application';
import { query } from '../../server/database';
import { mayViewSubscriptionRequests } from '../../server/subscription-access';
import styles from '../../components/Pricing.module.css';

type Application = { type: 'trial' | 'enterprise'; company: string; email: string; createdAt: string };

export const getServerSideProps: GetServerSideProps<{ applications: Application[] }> = async ({ req, res }) => {
  res.setHeader('Cache-Control', 'no-store');
  const session = await getSession(req, 'admin');
  if (!session) return { redirect: { destination: '/?panel=admin#admin-giris', permanent: false } };
  if (!mayViewSubscriptionRequests(session)) return { notFound: true };
  const { rows } = await query<Omit<Application, 'createdAt'> & { createdAt: Date }>(`
    SELECT type, company, email, created_at AS "createdAt" FROM subscription_requests
    ORDER BY created_at DESC, type, email LIMIT 100`);
  return { props: { applications: rows.map(row => ({ ...row, createdAt: row.createdAt.toISOString() })) } };
};

const date = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Istanbul' });

export default function Subscriptions({ applications }: { applications: Application[] }) {
  return <div className={styles.page}>
    <Head><title>Abonelik başvuruları | MuTerminal</title><meta name="robots" content="noindex" /></Head>
    <header className={styles.top}><a href="/admin" className={styles.brand}>
      <img src="/muterminal-barcode-mark.svg" width="48" height="32" alt="" />CORE paneline dön
    </a></header>
    <main className={styles.content}>
      <h1>Abonelik başvuruları</h1>
      {applications.length ? <ul className={styles.requests}>{applications.map(application => <li key={`${application.type}:${application.email}`}>
        <strong>{application.company}</strong> · {application.type === 'trial' ? 'Ücretsiz deneme' : 'Kurumsal teklif'}
        <div>{application.email} · <time dateTime={application.createdAt}>{date.format(new Date(application.createdAt))}</time></div>
      </li>)}</ul> : <p>Henüz başvuru yok.</p>}
    </main>
  </div>;
}
