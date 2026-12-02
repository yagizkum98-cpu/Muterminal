import type { GetServerSideProps } from 'next';
import Head from 'next/head';
import { useState, type FormEvent } from 'react';
import { getSession } from '../../server/application';
import { query } from '../../server/database';
import { mayManagePaidSubscriptions, mayViewSubscriptionRequests } from '../../server/subscription-access';
import { listSubscriptionOrders } from '../../server/subscriptions';
import { formatSubscriptionPrice, subscriptionPlans } from '../../lib/subscription-catalog';
import { billingPeriods } from '../../lib/subscription-selection';
import styles from '../../components/Pricing.module.css';

type Application = { type: 'trial' | 'enterprise'; company: string; email: string; createdAt: string };
type Order = Awaited<ReturnType<typeof listSubscriptionOrders>>[number];
type Props = { applications: Application[]; orders: Order[] };

export const getServerSideProps: GetServerSideProps<Props> = async ({ req, res }) => {
  res.setHeader('Cache-Control', 'no-store');
  const session = await getSession(req, 'admin');
  if (!session) return { redirect: { destination: '/?panel=admin#admin-giris', permanent: false } };
  if (!mayManagePaidSubscriptions(session)) return { notFound: true };
  const requests = mayViewSubscriptionRequests(session) ? query<Omit<Application, 'createdAt'> & { createdAt: Date }>(`
    SELECT type, company, email, created_at AS "createdAt" FROM subscription_requests
    ORDER BY created_at DESC, type, email LIMIT 100`).then(result => result.rows) : [];
  const [orders, rows] = await Promise.all([listSubscriptionOrders(), requests]);
  return { props: { orders, applications: rows.map(row => ({ ...row, createdAt: row.createdAt.toISOString() })) } };
};

const date = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Istanbul' });

function ApproveOrder({ order }: { order: Order }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function approve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/admin/subscription-orders/approve', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-muterminal-panel': 'admin' },
        body: JSON.stringify({ id: order.id, reference: fields.get('reference'), amount: fields.get('amount'), confirmed: fields.has('verified') }),
      });
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.error ?? 'Abonelik açılamadı.');
      }
      window.location.reload();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Abonelik açılamadı.');
      setBusy(false);
    }
  }

  return <form onSubmit={approve} className={styles.orderApproval}>
    <label>Ödeme referansı<input name="reference" minLength={3} maxLength={100} required /></label>
    <label>Doğrulanan tutar (TL)<input name="amount" inputMode="decimal" required /></label>
    <label><input type="checkbox" name="verified" required /> Banka veya sağlayıcı ödeme kaydını doğruladım.</label>
    <button disabled={busy}>Aboneliği ve yönetici erişimini aç</button>
    {error && <p role="alert">{error}</p>}
  </form>;
}

export default function Subscriptions({ applications, orders }: Props) {
  return <div className={styles.page}>
    <Head><title>Abonelik başvuruları | MuTerminal</title><meta name="robots" content="noindex" /></Head>
    <header className={styles.top}><a href="/admin" className={styles.brand}>
      <img src="/muterminal-barcode-mark.svg" width="48" height="32" alt="" />CORE paneline dön
    </a></header>
    <main className={styles.content}>
      <h1>Abonelik başvuruları</h1>
      <h2>Ücretli paket başvuruları</h2>
      {orders.length ? <ul className={styles.requests}>{orders.map(order => <li key={order.id}>
        <strong>{order.company}</strong> · {order.approvedAt ? 'Onaylandı' : 'Ödeme onayı bekliyor'}
        <div>{order.managerName} · {order.email}</div>
        <div>{subscriptionPlans.find(plan => plan.id === order.selection.plan)?.name} · {billingPeriods[order.selection.period]} · {order.selection.stores} mağaza · {order.seats} kullanıcı / mağaza</div>
        <div>KDV dahil <strong>{formatSubscriptionPrice(order.amountKurus / 100)}</strong></div>
        <div>Başvuru numarası <code>{order.id}</code></div>
        {order.expiresAt ? <div>Erişim bitişi <time dateTime={order.expiresAt}>{date.format(new Date(order.expiresAt))}</time></div>
          : <ApproveOrder order={order} />}
      </li>)}</ul> : <p>Henüz ücretli paket başvurusu yok.</p>}
      {applications.length > 0 && <><h2>Deneme ve kurumsal başvurular</h2><ul className={styles.requests}>{applications.map(application => <li key={`${application.type}:${application.email}`}>
        <strong>{application.company}</strong> · {application.type === 'trial' ? 'Ücretsiz deneme' : 'Kurumsal teklif'}
        <div>{application.email} · <time dateTime={application.createdAt}>{date.format(new Date(application.createdAt))}</time></div>
      </li>)}</ul></>}
    </main>
  </div>;
}
