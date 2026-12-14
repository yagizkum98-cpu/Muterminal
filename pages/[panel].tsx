import LanguagePicker, { useTranslate } from '../components/LanguagePicker';
import { addOnsInDevelopment } from '../lib/addons';
import ChangePassword from '../components/ChangePassword';
import ReportDownload from '../components/ReportDownload';
import NotificationSettings from '../components/NotificationSettings';
import ScanLite from '../components/ScanLite';
import EvidenceFields from '../components/EvidenceFields';
import UpgradeDialog, { LockedFeature } from '../components/UpgradeDialog';
import StaffMessages from '../components/StaffMessages';
import { languageFromCookie } from '../lib/language';
import type { GetServerSideProps } from 'next';
import Head from 'next/head';
import Script from 'next/script';
import { isPlatformAdmin } from '../server/subscription-access';
import { openAssignments } from '../server/academy';
import { getSession } from '../server/application';
import { scanEnabled } from '../server/features';
import { isPanel, panelTitles, type PanelRole } from '../server/panels';
import { mobileStaffState } from '../server/mobile-access';
import { mayManagePaidSubscriptions } from '../server/subscription-access';

interface Props { title: string; role: PanelRole; showScan: boolean; mobile: boolean; canSwitchPanels: boolean; showSubscriptions: boolean; openTrainings: number;
  subscription: { plan: string; seats: number; trial: boolean; expiresAt: string | null } | null }

export const getServerSideProps: GetServerSideProps<Props> = async ({ params, query, req, res }) => {
  const panel = params?.panel;
  if (!isPanel(panel)) return { notFound: true };
  res.setHeader('Cache-Control', 'no-store');
  const session = await getSession(req, panel);
  const showScan = scanEnabled(session);
  const mobile = query.mobil === '1' || session?.mobile === true;
  if (session && mobile && await mobileStaffState(session) !== 'allowed') {
    return { redirect: { destination: '/mobil', permanent: false } };
  }
  const mobileParam = mobile ? '&mobil=1' : '';
  const handoff = showScan && panel === 'manager' && typeof query.talep === 'string' && /^[a-f0-9]{24}$/.test(query.talep) ? query.talep : null;
  const destination = session?.role === panel ? null : handoff ? `/?panel=manager&talep=${handoff}${mobileParam}#admin-giris`
    : !session ? `/?panel=${panel}${mobileParam}#admin-giris` : session.role === 'company' ? '/firma' : mobile ? '/mobil' : `/${session.role}`;
  if (destination) return { redirect: { destination, permanent: false } };
  return { props: { title: panelTitles[panel], role: panel, openTrainings: session ? await openAssignments(session) : 0, showScan, mobile, canSwitchPanels: isPlatformAdmin(session),
    showSubscriptions: mayManagePaidSubscriptions(session),
    subscription: session?.subscription ? { plan: session.subscription.plan, seats: session.subscription.seats,
      trial: session.subscription.trial === true, expiresAt: session.subscription.expiresAt ?? null } : null,
    language: languageFromCookie(req.headers.cookie) } };
};

export default function Panel({ title, role, showScan, mobile, canSwitchPanels, showSubscriptions, openTrainings, subscription }: Props) {
  const t = useTranslate();
  const evidenceAvailable = !subscription || ['pro', 'business'].includes(subscription.plan);
  return <>
    <Head><title>{`${title} | MuTerminal Core`}</title><link rel="stylesheet" href="/panel.css" /></Head>
    <Script src="/app.js" strategy="afterInteractive" />
  <header className="admin-header">
    <div className="header-inner">
      <h1 className="panel-brand"><img src="/muterminal-barcode-mark.svg" width="56" height="38" alt="" /><span>MuTerminal <b>CORE</b></span></h1>
      <div className="panel-identity">
        <p id="panel-role">{t(title)}</p>
        <p id="panel-account"></p>
      </div>
      <div className="actions header-actions">
        <NotificationSettings panel={role} mobile={mobile} compact />
        <details className="header-settings">
          <summary>{t('Hesap ayarları')}</summary>
          <div className="settings-popover">
            <ChangePassword mobile={mobile} signIn={`/?panel=${role}&password=changed${mobile ? '&mobil=1' : ''}#admin-giris`} />
          </div>
        </details>
        <LanguagePicker /><form method="post" action={mobile ? '/admin/logout?mobil=1' : '/admin/logout'}>
        <button type="submit" className="secondary">{t("Oturumu kapat")}</button>
      </form></div>
    </div>
  </header>
  <main id="core-panel" data-panel={role} data-mobile={mobile ? '1' : '0'}>
    <aside className="workspace-sidebar" aria-labelledby="workspace-navigation-title">
      <h2 id="workspace-navigation-title">{t('Modüller')}</h2>
      <nav id="modules" className="modules" aria-labelledby="workspace-navigation-title">
        <button type="button" data-module="mudecision" aria-pressed="true">MuDecision</button>
      </nav>
      <a className="workspace-addon" href={`/magaza-operasyonlari?panel=${role}${mobile ? '&mobil=1' : ''}`}>{t('Mağaza operasyonları')}{addOnsInDevelopment && !canSwitchPanels && <span className="soon-badge">{t('Yakında')}</span>}</a>
      <a className="workspace-addon" href="/academy">{t('MuTerminal Akademi')}{openTrainings > 0 && <span className="soon-badge">{t('{count} atanan eğitim', { count: openTrainings })}</span>}</a>
      {showSubscriptions && <a className="workspace-addon" href="/admin/subscriptions">{t('Süper admin paneli')}</a>}
      {role !== 'staff' && <details className="workspace-links">
        <summary>{t('Bağlantılar')}</summary>
        <nav aria-label={t('Bağlantılar')}>
          {mobile && <a href="/mobil">{t('Mobil ana ekran')}</a>}
          {(!subscription || subscription.plan === 'business') ? <a href={mobile ? '/trace?mobil=1' : '/trace'}>{t('MU TRACE · Ürün izlenebilirliği')}</a>
            : <a href="/pricing#paketler" className="locked-link" data-locked-feature="MU TRACE" data-locked-plan="MuBusiness">
              {t('MU TRACE · Ürün izlenebilirliği')} <span className="lock-badge">MuBusiness</span></a>}
          {canSwitchPanels && <>
            {role !== 'admin' && <a href={mobile ? '/admin?mobil=1' : '/admin'}>Admin</a>}
            {role !== 'manager' && <a href={mobile ? '/manager?mobil=1' : '/manager'}>{t('Yönetici')}</a>}
            <a href={mobile ? '/staff?mobil=1' : '/staff'}>{t('Personel')}</a>
            <a href={mobile ? '/trace?panel=depo&mobil=1' : '/trace?panel=depo'}>{t('Depo paneli')}</a>
          </>}
          {showScan && canSwitchPanels &&
            <a href={mobile ? '/staff/scan?mobil=1' : '/staff/scan'}>{t('MuTerminal Scan · Barkodla kontrol')}</a>}
        </nav>
      </details>}
    </aside>
    <div className="workspace-body">
    {subscription && role !== 'admin' && <StaffMessages role={role} />}
    {subscription?.trial && subscription.expiresAt && <p className="trial-notice" role="status">
      {t('Ücretsiz deneme {date} tarihinde bitiyor. Sonrasında paket ücretlendirmesi başlar.', {
        date: new Date(subscription.expiresAt).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul' }) })}{' '}
      <a href="/pricing#paketler">{t('Paketleri gör')}</a>
    </p>}
    <section className="department-picker" aria-labelledby="departments-title">
      <div className="department-heading">
        <h2 id="departments-title">{t("Reyonlar")}</h2>
        <div id="store-filter-field" hidden><label htmlFor="store-filter">{t("Mağaza")}</label><select id="store-filter"></select></div>
      </div>
      <nav id="departments" className="modules" aria-labelledby="departments-title">
        <button type="button" data-department-group="" aria-pressed="true">{t("Tüm reyonlar")}</button>
      </nav>
      <div id="subdepartment-section" className="subdepartment-section" hidden>
        <h3 id="subdepartments-title">{t("Alt reyonlar")}</h3>
        <nav id="subdepartments" className="modules" aria-labelledby="subdepartments-title"></nav>
        <p id="subdepartments-empty" hidden>{t("Alt reyonlar daha sonra tanımlanacak.")}</p>
      </div>
      <details className="department-tools">
      <summary>{t('Takvim ve reyon raporu')}</summary>
      <div className="department-calendar" role="group" aria-labelledby="department-calendar-title">
        <h3 id="department-calendar-title">{t('Reyon takvimi')}</h3>
        <div className="calendar-layout">
          <div className="calendar-month">
            <div className="calendar-navigation">
              <button id="calendar-previous" type="button" className="secondary" aria-label={t('Önceki ay')}>‹</button>
              <strong id="calendar-month" role="status"></strong>
              <button id="calendar-next" type="button" className="secondary" aria-label={t('Sonraki ay')}>›</button>
            </div>
            <div id="calendar-days" className="calendar-days"></div>
          </div>
          <div className="calendar-agenda">
            <div className="calendar-controls">
              <label htmlFor="calendar-date">{t('Güne git')}<input id="calendar-date" type="date" min="0001-01-01" max="9999-12-31" /></label>
              <button id="calendar-today" type="button" className="secondary">{t('Bugün')}</button>
              <button id="calendar-all" type="button" className="secondary" aria-pressed="true">{t('Tüm tarihler')}</button>
            </div>
            <h4 id="calendar-agenda-title" aria-live="polite">{t('Günlük kayıtlar')}</h4>
            <p id="calendar-agenda-status">{t('Kayıtları görmek için bir gün seçin.')}</p>
            <ul id="calendar-agenda" aria-labelledby="calendar-agenda-title" hidden></ul>
          </div>
        </div>
      </div>
      <div className="department-report" role="group" aria-labelledby="department-report-title" aria-describedby="department-report-scope">
        <h3 id="department-report-title">{t('Reyon raporu')}</h3>
        <p id="department-report-scope"></p>
        <ReportDownload core="department" />
      </div>
      </details>
    </section>
    <p id="sync-status" role="status">{t("Kayıtlar yükleniyor…")}</p>
    <ScanLite role={role} mobile={mobile} allowImport={role === 'manager' && subscription?.plan === 'business'} />
    <section id="decision-files-panel" aria-labelledby="decision-files-title">
      <div className="panel-hero">
        <div>
          <h2 id="decision-files-title">MuDecision</h2>
          <p>{t('Ürün ve lot bazında kararlar')}</p>
        </div>
        <button type="button" className="hero-action" data-module-shortcut="scan-lite">MuScan Lite</button>
      </div>
      <div className="toolbar">
        <input id="decision-search" type="search" placeholder={t("Ürün, barkod veya lot ara")} aria-label={t("Karar dosyalarında ara")} />
      </div>
      <p id="decision-file-status" className="status" role="status"></p>
      <div id="decision-files"></div>
    </section>
    <div className="cards" id="stats" hidden></div>
    <section id="dashboard-panel" hidden>
      <div className="panel-hero">
        <div><h2>MuDashboard Lite</h2><p>{t('Operasyon panosu')}</p></div>
        <div className="actions">
          <button type="button" className="hero-action hero-action-secondary" data-module-shortcut="approval-lite">{t('Bekleyen onaylar')}</button>
          <button type="button" className="hero-action" data-module-shortcut="scan-lite">MuScan Lite</button>
        </div>
      </div>
      <div id="pilot-metrics" className="cards"></div>
      <div className="dashboard-block">
        <h3 id="pilot-risks-title">{t('SKT riskleri')}</h3>
        <ul id="pilot-risks" aria-labelledby="pilot-risks-title"></ul>
      </div>
      <div className="dashboard-block">
        <h3 id="pilot-history-title">{t('Ürün işlem geçmişi')}</h3>
        <label htmlFor="pilot-history-search">{t('Ürün, barkod veya lot ara')}</label>
        <input id="pilot-history-search" type="search" autoComplete="off" />
        <p id="pilot-history-limit" hidden>{t('En son 50 eşleşme gösteriliyor.')}</p>
        <div className="scroll"><table aria-labelledby="pilot-history-title">
          <thead><tr><th>{t('Tarih')}</th><th>{t('Ürün / Lot')}</th><th>{t('Operasyon')}</th><th>{t('Sonuç')}</th><th>{t('İşlem')}</th></tr></thead>
          <tbody id="pilot-history"></tbody>
        </table></div>
      </div>
      <div className="dashboard-block">
        <h3 id="report-title">{t("Operasyon raporu")}</h3>
        <div className="scroll"><table aria-labelledby="report-title"><thead><tr>
          <th id="report-group">{t("Mağaza")}</th><th>{t("Kontrol kayıtları")}</th><th>{t("Karar işlemleri")}</th><th>{t("Bekleyen talepler")}</th>
        </tr></thead><tbody id="report-rows"></tbody></table></div>
        <ReportDownload core="summary" />
      </div>
    </section>
    <section id="approval-panel" aria-labelledby="approval-title" hidden>
      <h2 id="approval-title">MuApproval Lite</h2>
      {role === 'staff' && <p><button type="button" id="approval-new">{t('Karar talebi oluştur')}</button></p>}
      <h3 id="bekleyen-onaylar">{t("Bekleyen onaylar")}</h3>
      <p id="review-status" className="status" role="status"></p>
      <div id="approval-list"></div>
      <div id="approval-history-panel" hidden>
        <h3 id="approval-history-title">{t('Talep ve inceleme geçmişi')}</h3>
        <div className="scroll"><table aria-labelledby="approval-history-title">
          <thead><tr><th>{t('Tarih')}</th><th>{t('Ürün / Lot')}</th><th>{t('Personel')}</th><th>{t('Karar ve gerekçe')}</th><th>{t('Sonuç')}</th></tr></thead>
          <tbody id="approval-history"></tbody>
        </table></div>
      </div>
    </section>
    <section id="management-panel" hidden>
      <h2>{t("Sistem yönetimi")}</h2>
      <p id="management-status" className="status" role="status"></p>
      <h3>{t("Mağazalar")}</h3>
      <ul id="managed-stores"></ul>
      <form id="store-form" className="management-form">
        <div className="fields">
          <div><label htmlFor="store-chain">{t("Market zinciri")}</label><select id="store-chain" name="tenantId" required></select></div>
          <div><label htmlFor="store-name">{t("Mağaza adı")}</label><input id="store-name" name="name" maxLength={100} required /></div>
          <div><label htmlFor="store-code">{t("Mağaza kodu")}</label><input id="store-code" name="id" pattern="[A-Za-z0-9\-]+" maxLength={50} required /></div>
          <div><label htmlFor="store-province">{t("İl")}</label><input id="store-province" name="province" maxLength={50} /></div>
          <div><label htmlFor="store-district">{t("İlçe")}</label><input id="store-district" name="district" maxLength={100} /></div>
        </div>
        <p><button type="submit">{t("Mağaza ekle")}</button></p>
      </form>
      <h3>{t("Market zincirleri")}</h3>
      <form id="chain-form" className="management-form">
        <div className="fields">
          <div><label htmlFor="chain-name">{t("Zincir adı")}</label><input id="chain-name" name="name" maxLength={100} required /></div>
          <div><label htmlFor="chain-code">{t("Zincir kodu")}</label><input id="chain-code" name="id" pattern="[A-Za-z0-9][A-Za-z0-9\-]*" maxLength={50} required /></div>
        </div>
        <p><button type="submit">{t("Zincir ekle")}</button></p>
      </form>
      <h3>{t("Reyon tanımları")}</h3>
      <ul id="managed-departments" className="managed-departments"></ul>
      <form id="department-form" className="management-form">
        <div className="fields">
          <div><label htmlFor="department-parent">{t("Ana reyon")}</label><select id="department-parent" name="parentId" required></select></div>
          <div><label htmlFor="subdepartment-name">{t("Alt reyon adı")}</label><input id="subdepartment-name" name="name" maxLength={80} required /></div>
        </div>
        <p><button type="submit">{t("Alt reyon ekle")}</button></p>
      </form>
      <h3>{t("Personel ve yönetici hesapları")}</h3>
      <ul id="managed-users"></ul>
      <form id="user-form" className="management-form">
        <div className="fields">
          <div id="user-name-field"><label htmlFor="user-name">{t("Ad soyad")}</label><input id="user-name" name="displayName" maxLength={100} required /></div>
          <div><label htmlFor="user-email">{t("Kullanıcı adı veya e-posta")}</label><input id="user-email" name="email" maxLength={100} required /></div>
          <div id="user-password-field"><label htmlFor="user-password">{t("Şifre")}</label><input id="user-password" name="password" type="password" minLength={8} maxLength={128} autoComplete="new-password" required /></div>
          <div><label htmlFor="user-role">{t("Rol")}</label><select id="user-role" name="role"><option value="staff">{t("Personel")}</option><option value="manager">{t("Yönetici")}</option><option value="admin">Admin</option></select></div>
          <div id="user-job-title-field"><label htmlFor="user-job-title">{t("İş unvanı")}</label><select id="user-job-title" name="staffDepartment" required><option value="">{t("İş unvanı seçin")}</option></select></div>
          <div><label htmlFor="user-store">{t("Mağaza")}</label><select id="user-store" name="storeId" required></select></div>
        </div>
        <label id="user-approval" hidden><input type="checkbox" name="canApprove" />{" " + t("Admin karar ve depo farkı onaylayabilir")}</label>
        <p><button type="submit" id="save-user">{t("Kullanıcı oluştur")}</button> <button type="button" className="secondary" id="cancel-user-edit" hidden>{t("Vazgeç")}</button></p>
      </form>
      <h3>{t("Veri kaynakları, kontrol kuralları ve entegrasyonlar")}</h3>
      <form id="settings-form" className="management-form">
        <div className="fields">
          <div><label htmlFor="product-source">{t("Ürün veri kaynağı")}</label><input id="product-source" name="productSource" maxLength={300} required /></div>
          <div><label htmlFor="expiry-warning">{t("SKT uyarı süresi (gün)")}</label><input id="expiry-warning" name="expiryWarningDays" type="number" min="0" max="90" required /></div>
          <div><label htmlFor="erp-endpoint">{t("ERP adresi")}</label><input id="erp-endpoint" name="erpEndpoint" type="url" maxLength={500} /></div>
          <div><label htmlFor="wms-endpoint">{t("WMS adresi")}</label><input id="wms-endpoint" name="wmsEndpoint" type="url" maxLength={500} /></div>
        </div>
        <label><input id="rks-scope" type="checkbox" name="blockRksAcrossLots" />{" " + t("Açık RKS blokajını aynı mağazadaki diğer lotlara da uygula")}</label>
        <p><button type="submit">{t("Ayarları kaydet")}</button></p>
        <p className="safety">{t("RKS blokajının kaldırılması, satışa açma ve resmî stok düzeltmesi yetkili ERP/WMS süreçlerinde yapılır.")}</p>
      </form>
    </section>
    <section id="staff-management-panel" hidden>
      <h2>{t("Personel yönetimi")}</h2>
      <p id="team-status" className="status" role="status"></p>
      {subscription && <p>{t('Paket sınırı mağaza başına {count} etkin kullanıcıdır.', { count: subscription.seats })}</p>}
      <ul id="team-members"></ul>
      <form id="team-create" className="management-form">
        <h3>{t("Personel ekle")}</h3>
        <div className="fields">
          <div><label htmlFor="member-name">{t("Ad soyad")}</label><input id="member-name" name="displayName" maxLength={100} required /></div>
          <div><label htmlFor="member-username">{t("Kullanıcı adı veya e-posta")}</label><input id="member-username" name="email" maxLength={100} required /></div>
          <div><label htmlFor="member-department">{t("İş unvanı")}</label><select id="member-department" name="staffDepartment" required><option value="">{t("İş unvanı seçin")}</option></select></div>
          <div><label htmlFor="member-password">{t("Başlangıç şifresi")}</label><input id="member-password" name="password" type="password" minLength={8} maxLength={128} autoComplete="new-password" required /></div>
          {role === 'admin' && <div><label htmlFor="member-store">{t("Mağaza")}</label><select id="member-store" name="storeId" required /></div>}
        </div>
        <p><button type="submit">{t("Personel ekle")}</button></p>
      </form>
      <form id="team-password" className="management-form" hidden>
        <h3>{t("Personel şifresini değiştir")}</h3>
        <p id="team-password-target"></p>
        <input id="team-password-user" name="email" type="hidden" />
        <label htmlFor="team-password-new">{t("Yeni şifre")}</label>
        <input id="team-password-new" name="password" type="password" minLength={8} maxLength={128} autoComplete="new-password" required />
        <p><button type="submit">{t("Personel şifresini kaydet")}</button> <button type="button" id="cancel-team-password" className="secondary">{t("Vazgeç")}</button></p>
      </form>
    </section>
    <section id="module-header" className="module-header" aria-labelledby="module-title" hidden>
      <small id="module-feature"></small>
      <h2 id="module-title">{t("Operasyon modülleri")}</h2>
      <p id="module-description"></p>
      <p className="safety" id="module-safety">{t("Satış ön onayı yalnızca MuTerminal’de kayda geçer. RKS blokajının kaldırılması, SKT uygunluğu ve stok hareketleri yetkili sistemlerde ayrıca doğrulanmalıdır.")}</p>
    </section>
    <section id="entry-panel" hidden>
      <h2 id="entry-title">{t("Manuel ürün kaydı")}</h2>
      <nav id="entry-operations" className="entry-operations" aria-label={t('İşlem türü')} hidden={role !== 'staff'}></nav>
      <p id="workflow-scan" hidden><button type="button" className="secondary" data-module-shortcut="scan-lite">{t("MuScan Lite ile ürün sorgula")}</button></p>
      <form id="product-form">
        <div id="entry-recipe" hidden></div>
        <div className="fields">
          <div><label htmlFor="name">{t("Ürün adı")}</label><input id="name" name="name" maxLength={150} required /></div>
          <div><label htmlFor="code">{t("Barkod")}</label><input id="code" name="code" maxLength={80} required /></div>
          <div><label htmlFor="lot">{t("Lot")}</label><input id="lot" name="lot" maxLength={80} required /></div>
          <div id="department-field"><label htmlFor="department">{t("Reyon")}</label><select id="department" name="department" required></select></div>
          <div id="entry-store-field" hidden><label htmlFor="entry-store">{t("Mağaza")}</label><select id="entry-store" name="storeId" disabled></select></div>
          <div id="quantity-field"><label htmlFor="qty" id="quantity-label">{t("Adet")}</label><input id="qty" name="qty" type="number" min="1" step="1" required /></div>
        </div>
        <div className="fields" id="operation-fields"></div>
        <div id="entry-reason-field" hidden>
          <label htmlFor="entry-reason">{t("Personel açıklaması")}</label>
          <textarea id="entry-reason" name="reason" maxLength={1000} disabled />
        </div>
        <p id="stock-preview" role="status" hidden></p>
        <label id="expired-field"><input id="expired" name="expired" type="checkbox" />{" " + t("Son kullanma tarihi geçmiş")}</label>
        <div hidden={!evidenceAvailable}><EvidenceFields prefix="entry" /></div>
        {!evidenceAvailable && <LockedFeature feature={t('Fotoğraflı kanıt')} plan="MuPro" />}
        <p><button type="submit" id="save-product">{t("Ürünü kaydet")}</button> <button type="button" className="secondary" id="cancel-edit" hidden>{t("Vazgeç")}</button></p>
      </form>
      <p id="product-status" className="status" role="status"></p>
    </section>
    <section id="records-panel" aria-labelledby="records-title" hidden>
      <h2 id="records-title">{t("Operasyon kayıtları")}</h2>
      <div className="toolbar records-toolbar">
        <input id="search" type="search" placeholder={t("Ürün, barkod veya lot ara")} aria-label={t("Ürün, barkod veya lot ara")} />
        <label htmlFor="records-date">{t('Kayıt tarihi')}<input id="records-date" type="date" min="0001-01-01" max="9999-12-31" /></label>
        <button id="records-all-dates" type="button" className="secondary" aria-pressed="true">{t('Tüm tarihler')}</button>
      </div>
      <p id="records-status" className="status" role="status"></p>
      <ReportDownload core="operation" />
      {role === 'staff' && <p className="records-export-note">{t('Yalnızca kendi oluşturduğunuz kayıtları indirebilirsiniz.')}</p>}
      <div className="scroll">
        <table id="records-table" aria-labelledby="records-title">
          <thead><tr><th scope="col">{t("Ürün")}</th><th scope="col">{t("Barkod / Lot")}</th><th scope="col" id="quantity-column">{t("Adet")}</th><th scope="col">{t("Operasyon bilgisi")}</th><th scope="col">{t("Durum ve risk")}</th><th scope="col">{t("İşlem")}</th></tr></thead>
        </table>
      </div>
    </section>
    <section id="decision" hidden>
      <h2 id="decision-title">{t("Operasyon kararı")}</h2>
      <p id="selected"></p>
      <p id="decision-recheck-note" hidden></p>
      <div id="decision-recipe" hidden></div>
      <form id="decision-form">
        <label htmlFor="staff">{t("Yetkili personel")}</label>
        <input id="staff" name="staff" maxLength={100} required />
        <div id="decision-choice-field">
          <label htmlFor="choice">{t("Karar")}</label>
          <select id="choice" name="choice" required></select>
        </div>
        <div className="fields" id="decision-workflow-fields"></div>
        <div id="destination-field" hidden>
          <label htmlFor="destination">{t("Varış noktası")}</label>
          <input id="destination" name="destination" maxLength={150} disabled />
        </div>
        <label htmlFor="reason">{t("Karar gerekçesi")}</label>
        <textarea id="reason" name="reason" placeholder={t("Kontrol sonucu ve gerekçe")} maxLength={1000} required></textarea>
        <div hidden={!evidenceAvailable}><EvidenceFields prefix="decision" /></div>
        {!evidenceAvailable && <LockedFeature feature={t('Fotoğraflı kanıt')} plan="MuPro" />}
        <label id="proposal-field" hidden><input id="submit-as-proposal" type="checkbox" />{" " + t("Onaya gönder")}</label>
        <p><button type="submit">{t("Kararı kaydet")}</button> <small>{t("Karar kayıtları ERP stok durumunu değiştirmez.")}</small></p>
        <p id="decision-status" className="status" role="status"></p>
      </form>
    </section>
    <section id="history-panel" hidden>
      <h2>{t("Karar kayıtları")}</h2>
      <div className="toolbar">
        <input id="history-search" placeholder={t("Ürün, lot, personel, sonuç ara")} aria-label={t("Karar geçmişinde ara")} />
        <input id="history-date" type="date" aria-label={t("Karar tarihi")} />
        <select id="history-operation" aria-label={t("Kararların operasyonu")}></select>
        <button id="clear-lot" type="button" className="secondary" hidden>{t("Lot filtresini kaldır")}</button>
        <button id="export" type="button" className="secondary" disabled>{t("Ham kayıtları indir (JSON)")}</button>
      </div>
      <ReportDownload core="history" />
      <p id="lot-filter" hidden></p>
      <div className="scroll">
        <table>
          <thead><tr><th>{t("Tarih")}</th><th>{t("Ürün / Lot")}</th><th>{t("Operasyon")}</th><th>{t("Personel")}</th><th>{t("Karar ve gerekçe")}</th><th>{t("Sonuç")}</th></tr></thead>
          <tbody id="history"></tbody>
        </table>
      </div>
    </section>
    {role === 'staff' && !showScan && <aside className="scan-notice" id="muscan-durum" aria-labelledby="muscan-durum-title">
      <h2 id="muscan-durum-title">{t('MuScan geliştirilmekte')}</h2>
      <p>{t('Gerekli prosedürler tamamlandıktan sonra kullanıma açılacak.')}</p>
    </aside>}
    </div>
  </main>
  {subscription && <UpgradeDialog canUpgrade={role === 'manager'} />}
  <footer>
    <strong>MuTerminal CORE</strong>
    <span>{t("Pilot uygulama")}</span>
  </footer>

  </>;
}
