import LanguagePicker, { useTranslate } from '../components/LanguagePicker';
import { languageFromCookie } from '../lib/language';
import type { GetServerSideProps } from 'next';
import Head from 'next/head';
import { useEffect, useState, type MouseEvent } from 'react';
import ProductJourney from '../components/ProductJourney';
import LandingVideo from '../components/LandingVideo';
import ModuleRoadmap from '../components/ModuleRoadmap';
import { createChallenge, type IssuedChallenge } from '../server/challenge';
import LoginChallenge from '../components/LoginChallenge';
import { isPanel, loginTitles, type PanelRole } from '../server/panels';
import { crossDockEnabled, scanEnabled } from '../server/features';
import { contactTopics } from '../lib/contact-topics';

const contactNotices = {
  gonderildi: 'Mesajın alındı. En kısa sürede döneceğiz.',
  hata: 'Ad soyad, e-posta, konu, mesaj ve KVKK onayını kontrol et.',
  limit: 'Çok fazla deneme yapıldı. Birkaç dakika sonra tekrar dene.',
} as const;
type ContactStatus = keyof typeof contactNotices;

const errors: Record<string, string> = {
  dogrulama: 'Doğrulama kodu hatalı veya süresi dolmuş. Yeni görseldeki harfleri girin.',
  bilgi: 'Kullanıcı adı veya şifre hatalı.',
  yetki: 'Bu hesap seçilen panele erişemiyor.',
  limit: 'Çok fazla giriş denemesi yapıldı. Birkaç dakika sonra tekrar deneyin.',
  abonelik: 'Mağazanızın aboneliği sona erdi. Abonelik yöneticinizle iletişime geçin.',
  super: 'Bu hesap süper admin girişini kullanır.',
};

const steps = [
  { title: 'Ürünü kontrol edin', text: 'Barkodla ürünü bulun; lot, SKT ve fotoğraf kanıtını kaydedin.' },
  { title: 'Gerekçeyle karar verin', text: 'Personel gerekçeli talep oluşturur, yönetici tek ekrandan onaylar veya reddeder.' },
  { title: 'Geçmişi izleyin', text: 'Her karar ürün ve lot geçmişine işlenir; raporlar tek tıkla indirilir.' },
];

function androidApkUrl() {
  const configured = process.env.MUTERMINAL_ANDROID_APK_URL?.trim();
  if (configured === '/mobil/muterminal.apk') return configured;
  if (!configured) return null;

  try {
    const url = new URL(configured);
    if (url.protocol === 'https:' && !url.username && !url.password && /\.apk$/i.test(url.pathname)) return url.href;
  } catch {
    return null;
  }
  return null;
}

interface Props { role: PanelRole; loginTitle: string; error: string | null; passwordChanged: boolean; challenge: IssuedChallenge | null; handoff: string | null; mobile: boolean; apkUrl: string | null; dockAvailable: boolean; scanAvailable: boolean; contactStatus: ContactStatus | null; loginRequested: boolean }

export const getServerSideProps: GetServerSideProps<Props> = async ({ query, req, res }) => {
  const role = isPanel(query.panel) ? query.panel : 'admin';
  let error = typeof query.giris === 'string' && Object.hasOwn(errors, query.giris) ? errors[query.giris] : null;
  const handoff = role === 'manager' && typeof query.talep === 'string' && /^[a-f0-9]{24}$/.test(query.talep) ? query.talep : null;
  res.setHeader('Cache-Control', 'no-store');
  let challenge: IssuedChallenge | null = null;
  try {
    challenge = await createChallenge(req);
    if (!challenge) error = errors.limit;
  }
  catch (error) { console.error('Login challenge:', error); }
  return { props: { role, loginTitle: loginTitles[role], error, passwordChanged: query.password === 'changed', challenge,
    handoff, mobile: query.mobil === '1',
    loginRequested: ['panel', 'giris', 'talep', 'password', 'mobil'].some(key => typeof query[key] === 'string'), apkUrl: androidApkUrl(), dockAvailable: crossDockEnabled(),
    scanAvailable: scanEnabled(), language: languageFromCookie(req.headers.cookie),
    contactStatus: typeof query.iletisim === 'string' && Object.hasOwn(contactNotices, query.iletisim) ? query.iletisim as ContactStatus : null } };
};

const roadmapHash = /^#(moduller|asama-[0-9]|izlenebilirlik-ve-mobil)$/;
const loginHash = /^#admin-giris$/;

/** A landing section that opens from its header tab (or a link to its anchor) and closes again. */
function useFold(anchor: string, pattern: RegExp, initiallyOpen = false) {
  const [open, setOpen] = useState(initiallyOpen);
  useEffect(() => {
    const openFromHash = () => { if (pattern.test(location.hash)) setOpen(true); };
    openFromHash();
    window.addEventListener('hashchange', openFromHash);
    return () => window.removeEventListener('hashchange', openFromHash);
  }, [pattern]);
  useEffect(() => {
    if (open && pattern.test(location.hash)) document.getElementById(location.hash.slice(1))?.scrollIntoView({ block: 'start' });
  }, [open, pattern]);
  function toggle(event: MouseEvent<HTMLElement>) {
    event.preventDefault();
    const next = !open;
    setOpen(next);
    history.replaceState(null, '', next ? `#${anchor}` : location.pathname + location.search);
    if (next) requestAnimationFrame(() => document.getElementById(anchor)?.scrollIntoView({ block: 'start' }));
  }
  return [open, toggle] as const;
}

export default function Landing({ role, loginTitle, error, passwordChanged, challenge, handoff, mobile, apkUrl, dockAvailable, scanAvailable, contactStatus, loginRequested }: Props) {
  const t = useTranslate();
  const mobileParam = mobile ? '&mobil=1' : '';
  // The roadmap and the contact form stay folded away until their tab opens them.
  const [roadmapOpen, toggleRoadmap] = useFold('moduller', roadmapHash);
  // The login card opens only for defined panel accounts (panel links and redirects). The contact form stays
  // hidden until the Görüşelim or İletişime geç button opens it as a dialog.
  const [loginOpen, setLoginOpen] = useState(loginRequested);
  const [contactOpen, setContactOpen] = useState(contactStatus !== null);
  useEffect(() => {
    const openFromHash = () => {
      if (loginHash.test(location.hash)) setLoginOpen(true);
      if (location.hash === '#goruselim') setContactOpen(true);
    };
    openFromHash();
    window.addEventListener('hashchange', openFromHash);
    return () => window.removeEventListener('hashchange', openFromHash);
  }, []);
  useEffect(() => {
    if (!contactOpen) return;
    document.querySelector<HTMLInputElement>('#goruselim input[name="name"]')?.focus();
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') closeContact(); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [contactOpen]);
  function closeContact() {
    setContactOpen(false);
    if (location.hash === '#goruselim') history.replaceState(null, '', location.pathname + location.search);
  }
  function show(login: boolean) {
    return (event: MouseEvent<HTMLElement>) => {
      event.preventDefault();
      if (!login) {
        setContactOpen(true);
        history.replaceState(null, '', `${location.pathname}${location.search}#goruselim`);
        return;
      }
      setLoginOpen(true);
      history.replaceState(null, '', `${location.pathname}${location.search}#admin-giris`);
      requestAnimationFrame(() => document.getElementById('admin-giris')?.scrollIntoView({ block: 'center' }));
    };
  }
  return <>
    <Head>
      <title>{t("MuTerminal | Mağaza operasyonları ve ürün kararları")}</title>
      <meta name="description" content={t("MuTerminal, mağaza operasyonlarını ve ürün kararlarını tek bir çalışma alanında bir araya getirir.")} />
      <link rel="stylesheet" href="/public.css" />
    </Head>
  <a className="skip-link" href="#hero-title">{t("İçeriğe geç")}</a>
  <header className="site-header">
    <div className="wrap site-header-inner">
      <a className="brand" href="/" aria-label={t("MuTerminal ana sayfa")}>
        <img src="/muterminal-barcode-mark.svg" width="56" height="38" alt="" />
        <span>MuTerminal</span>
      </a>
      <nav className="site-nav" aria-label={t("Ana menü")}>
        <a href="#nasil-calisir">{t("Nasıl çalışır")}</a>
        <a href="#video-anlatim">{t("Video")}</a>
        <a href="#moduller" onClick={toggleRoadmap} aria-expanded={roadmapOpen} aria-controls="yol-haritasi">{t("Yol haritası")}</a>
        <a href="/pricing#paketler" target="_blank" rel="noopener">{t("Fiyatlandırma")}</a>
      </nav>
      <div className="header-tools">
        <LanguagePicker />
        <a className="button talk-button" href="#goruselim" onClick={show(false)}><span aria-hidden="true">💬</span> {t("Görüşelim")}</a>
      </div>
    </div>
  </header>
  <main>
    <section className="hero-surface" aria-labelledby="hero-title">
      <div className={loginOpen ? 'wrap hero' : 'wrap hero hero-solo'}>
        <div className="hero-copy">
          <p className="eyebrow">{t("Mağaza operasyonları")}</p>
          <h1 id="hero-title">{t("Operasyon kayıtları ve ürün kararları tek yerde")}</h1>
          <p className="hero-lead">{t("MuTerminal, mağaza ekiplerinin ürün ve lot bazında operasyonları takip etmesini, manuel kararları gerekçeleriyle kaydetmesini ve karar geçmişini incelemesini sağlar.")}</p>
          <ul className="hero-points">
            <li>{t("Firma admini, yönetici ve personel için ayrı paneller")}</li>
            <li>{t("Lot ve SKT bazında gerekçeli kayıt")}</li>
            <li>{t("Masaüstünde ve mobilde çalışır")}</li>
          </ul>
          <div className="hero-actions">
            <a className="button hero-secondary" href="#video-anlatim">{t("Videoyu izle")}</a>
            {apkUrl && !mobile && <a className="button hero-secondary" href={apkUrl} download="muterminal.apk">{t("Android APK indir")}</a>}
          </div>
        </div>
        {loginOpen && <section className="login-card" id="admin-giris" aria-labelledby="login-title">
          <p className="login-kicker">{t("Panel girişi")}</p>
          <div className="login-content">
            <h2 id="login-title">{t("Hesabınıza giriş yapın")}</h2>
            <p className="login-hint">{t("Firma admini, yönetici ve personel aynı formdan girer; hesabınız tanımlı olduğu panele otomatik açılır.")}</p>
            {handoff && <p role="status">{t("MuScan talebini incelemek için yönetici hesabınızla giriş yapın.") + " "}
              <a href={mobile ? '/staff/scan?mobil=1#islem-gecmisim' : '/staff/scan#islem-gecmisim'}>{t("Personel işlem geçmişine dön")}</a>
            </p>}
            {error && <p className="login-error" role="alert">{t(error)}</p>}
            {passwordChanged && <p role="status">{t("Şifreniz değiştirildi. Yeni şifrenizle giriş yapın.")}</p>}
            {challenge ? <form method="post" action="/admin/login">
              {handoff && <input type="hidden" name="role" value="manager" />}
              {mobile && <input type="hidden" name="mobil" value="1" />}
              {handoff && <input type="hidden" name="talep" value={handoff} />}
              <label htmlFor="email">{t("Kullanıcı adı veya e-posta")}</label>
              <input id="email" name="email" type="text" maxLength={100} autoComplete="username" autoCapitalize="none" spellCheck="false" required />
              <label htmlFor="password">{t("Şifre")}</label>
              <input id="password" name="password" type="password" autoComplete="current-password" maxLength={128} required />
              <LoginChallenge key={challenge.id} initial={challenge} imageClassName="login-challenge"
                refreshHref={`/admin/login?panel=${role}${mobileParam}${handoff ? `&talep=${handoff}` : ''}`} />
              <button className="button" type="submit">{t("Giriş yap")}</button>
            </form> : error !== errors.limit && <p role="status">{t("Veritabanı bağlantısı kurulamadı. Giriş için bağlantıyı kontrol edin.")}</p>}
          </div>
          <p className="login-switch"><a href="#goruselim" onClick={show(false)}>{t("Hesabınız yok mu? Görüşelim")}</a></p>
        </section>}
      </div>
    </section>
    {contactOpen && <div className="talk-overlay" onClick={event => { if (event.target === event.currentTarget) closeContact(); }}>
        <section className="talk-card" id="goruselim" role="dialog" aria-modal="true" aria-labelledby="contact-title">
          <button type="button" className="talk-close" onClick={closeContact} aria-label={t("Kapat")}>×</button>
          <p className="login-kicker">{t("İletişim")}</p>
          <h2 id="contact-title">{t("Görüşelim")}</h2>
          <p className="talk-lead">{t("Mağaza ve depo entegrasyonu, abonelik paketleri veya demo talebi için yazın; en kısa sürede dönelim.")}</p>
          <form className="contact-form" method="post" action="/api/contact-messages">
            {contactStatus && <p className={contactStatus === 'gonderildi' ? 'contact-success' : 'login-error'}
              role={contactStatus === 'gonderildi' ? 'status' : 'alert'}>{t(contactNotices[contactStatus])}</p>}
            <div className="contact-fields">
              <label>{t("Ad Soyad")}<input name="name" autoComplete="name" maxLength={100} placeholder={t("Adını yazarak başla")} required /></label>
              <label>{t("Telefon")}<input name="phone" type="tel" autoComplete="tel" maxLength={30} placeholder="+90..." /></label>
              <label>{t("E-posta")}<input name="email" type="email" autoComplete="email" maxLength={160} placeholder="senden@example.com" required /></label>
              <label>{t("Konu")}<select name="topic" defaultValue={contactTopics[0]} required>
                {contactTopics.map(topic => <option key={topic} value={topic}>{t(topic)}</option>)}
              </select></label>
            </div>
            <label>{t("Mesajın")}<textarea name="message" rows={5} maxLength={2000} placeholder={t("Detaylarını paylaş...")} required /></label>
            <label className="contact-consent"><input type="checkbox" name="kvkk" value="1" required />
              <span><a href="/kvkk" target="_blank" rel="noopener">{t("KVKK Aydınlatma Metni")}</a>{t("’ni okudum, kabul ediyorum.")}</span></label>
            <label className="contact-trap" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
            <button className="button" type="submit">{t("Mesaj Gönder")}</button>
            <p className="contact-note">{t("Gönderdiğin bilgiler sadece seninle iletişime geçmek için kullanılır.")}</p>
          </form>
        </section>
    </div>}
    <section className="wrap how-it-works" id="nasil-calisir" aria-labelledby="how-title">
      <div className="how-visual">
        <img src="/landing-stockroom.webp" alt="" width="960" height="1200" loading="lazy" />
        <ol className="hero-workflow" aria-label={t("Dijital işlem akışı")}>
          <li>{t("Kontrol")}</li><li>{t("Karar")}</li><li>{t("Kayıt")}</li>
        </ol>
      </div>
      <div className="how-copy">
        <p className="section-kicker">{t("Nasıl çalışır")}</p>
        <h2 id="how-title">{t("Üç adımda mağaza operasyonu")}</h2>
        <ol className="how-steps">
          {steps.map((step, index) => <li key={step.title}>
            <span className="how-number" aria-hidden="true">{index + 1}</span>
            <div><h3>{t(step.title)}</h3><p>{t(step.text)}</p></div>
          </li>)}
        </ol>
        <a className="how-link" href="#urun-akisi">{t("Ürün akışını izle")} <span aria-hidden="true">↓</span></a>
      </div>
    </section>
    <LandingVideo />
    <ProductJourney />
    <div id="yol-haritasi" hidden={!roadmapOpen}>
      {roadmapOpen && <ModuleRoadmap scanAvailable={scanAvailable} dockAvailable={dockAvailable} mobile={mobile} />}
      {roadmapOpen && <p className="wrap roadmap-close"><button type="button" className="button" onClick={toggleRoadmap}>{t("Yol haritasını kapat")}</button></p>}
    </div>
  </main>
  <footer className="site-footer">
    <div className="wrap footer-talk">
      <p><span aria-hidden="true">☕</span> {t("Bir çay içip konuşalım.")}</p>
      <a className="button footer-talk-button" href="#goruselim" onClick={show(false)}>{t("İletişime geç")} <span aria-hidden="true">→</span></a>
    </div>
    <div className="wrap site-footer-inner">
      <div><strong>MuTerminal</strong> <span>{t("Pilot uygulama")}</span></div>
      <nav aria-label={t("Alt menü")}>
        <a href="/pricing#paketler" target="_blank" rel="noopener">{t("Fiyatlandırma")}</a>
        <a href="/mobil">{t("Mobil")}</a>
        <a href="#goruselim" onClick={show(false)}>{t("Görüşelim")}</a>
        <a href={`/?panel=admin${mobileParam}#admin-giris`} onClick={show(true)}>{t("Panel girişi")}</a>
      </nav>
    </div>
  </footer>
  </>;
}
