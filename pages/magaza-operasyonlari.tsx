import type { GetServerSideProps } from 'next';
import Head from 'next/head';
import LanguagePicker, { useTranslate } from '../components/LanguagePicker';
import StoreOperations from '../components/StoreOperations';
import UpgradeDialog from '../components/UpgradeDialog';
import ComingSoon from '../components/ComingSoon';
import { addOnsInDevelopment } from '../lib/addons';
import { isPlatformAdmin } from '../server/subscription-access';
import { languageFromCookie } from '../lib/language';
import { getSession } from '../server/application';
import { mobileStaffState } from '../server/mobile-access';
import { isPanel, panelTitles, type PanelRole } from '../server/panels';

interface Props { role: PanelRole; mobile: boolean; subscribed: boolean; inDevelopment: boolean }

export const getServerSideProps: GetServerSideProps<Props> = async ({ query, req, res }) => {
  res.setHeader('Cache-Control', 'no-store');
  const panel = isPanel(query.panel) ? query.panel : undefined;
  const session = await getSession(req, panel);
  const mobile = query.mobil === '1' || session?.mobile === true;
  if (session && mobile && await mobileStaffState(session) !== 'allowed') {
    return { redirect: { destination: '/mobil', permanent: false } };
  }
  if (!session) {
    return { redirect: { destination: `/?panel=${panel ?? 'staff'}${mobile ? '&mobil=1' : ''}#admin-giris`, permanent: false } };
  }
  if (!isPanel(session.role)) {
    return { redirect: { destination: session.role === 'company' ? '/firma' : mobile ? '/mobil' : '/trace', permanent: false } };
  }
  return { props: { role: session.role, mobile, subscribed: Boolean(session.subscription),
    // While the add-ons are in development only the super admin works with them.
    inDevelopment: addOnsInDevelopment && !isPlatformAdmin(session), language: languageFromCookie(req.headers.cookie) } };
};

export default function StoreOperationsPage({ role, mobile, subscribed, inDevelopment }: Props) {
  const t = useTranslate();
  const title = t('Mağaza operasyonları');
  return <>
    <Head><title>{`${title} | MuTerminal`}</title></Head>
    <header className="admin-header">
      <div className="header-inner">
        <h1 className="panel-brand"><img src="/muterminal-barcode-mark.svg" width="56" height="38" alt="" />
          <span>MuTerminal <b>CORE</b></span></h1>
        <div className="panel-identity">
          <p id="panel-role">{t(panelTitles[role])}</p>
          <a href={`/${role}${mobile ? '?mobil=1' : ''}`}>{t('CORE paneline dön')}</a>
        </div>
        <div className="actions header-actions">
          <LanguagePicker />
          <form method="post" action={mobile ? '/admin/logout?mobil=1' : '/admin/logout'}>
            <button type="submit" className="secondary">{t('Oturumu kapat')}</button>
          </form>
        </div>
      </div>
    </header>
    {inDevelopment ? <main className="coming-soon-page"><ComingSoon title={t('Mağaza operasyonları yakında')}
      text={t('Sıcaklık, kasa, depo, fiyat, raf ve fire takibi gibi ek modüller geliştiriliyor. Hazır olduğunda paketinize göre bu alanda açılacak.')} /></main>
      : <><StoreOperations role={role} mobile={mobile} showLocked={subscribed} />
        {subscribed && <UpgradeDialog canUpgrade={role === 'manager'} />}</>}
  </>;
}
