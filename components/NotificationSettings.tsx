import { useEffect, useState } from 'react';
import { useLanguage, useTranslate } from './LanguagePicker';
import { notificationCategories, type NotificationCategory } from '../lib/notification-categories';
import { welcomeNotification } from '../lib/notification-tips';
import styles from './NotificationSettings.module.css';

const categoryKeys = Object.keys(notificationCategories) as NotificationCategory[];

function publicKeyBytes(value: string) {
  const data = atob(value.replaceAll('-', '+').replaceAll('_', '/').padEnd(Math.ceil(value.length / 4) * 4, '='));
  return Uint8Array.from(data, char => char.charCodeAt(0));
}

async function deviceId(subscription: PushSubscription) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(subscription.endpoint));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

interface DeviceSettings {
  publicKey: string | null;
  categories: NotificationCategory[];
}

/** iPhone and iPad deliver Web Push only to MuTerminal opened from the Home Screen. */
type Device = 'ready' | 'ios-browser' | 'unsupported';

function detectDevice(): Device {
  if (window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) return 'ready';
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
  return ios && !standalone ? 'ios-browser' : 'unsupported';
}

/** The "Bildirimleri aç / kapat" switch. compact puts it in a panel header; otherwise it is a card. */
export default function NotificationSettings({ panel, mobile = false, compact = false }: { panel: string; mobile?: boolean; compact?: boolean }) {
  const t = useTranslate();
  const language = useLanguage();
  const [settings, setSettings] = useState<DeviceSettings>();
  const [registration, setRegistration] = useState<ServiceWorkerRegistration>();
  const [device, setDevice] = useState<Device>('ready');
  const [selected, setSelected] = useState(categoryKeys);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
  const active = Boolean(settings?.categories.length);
  const changed = settings?.categories.length !== selected.length || selected.some(key => !settings.categories.includes(key));

  useEffect(() => {
    const controller = new AbortController();
    const headers = new Headers({ 'X-MuTerminal-Panel': panel, 'X-MuTerminal-Mobile': mobile ? '1' : '0' });
    const found = detectDevice();
    const available = found === 'ready';
    setDevice(found);
    setSettings(undefined);
    setRegistration(undefined);
    setError('');
    void (async () => {
      try {
        const worker = available ? await navigator.serviceWorker.getRegistration('/') : undefined;
        const subscription = await worker?.pushManager.getSubscription();
        if (subscription) headers.set('X-MuTerminal-Push-Id', await deviceId(subscription));
        const response = await fetch('/api/notifications', { headers, signal: controller.signal });
        if (!response.ok) throw new Error();
        const saved: DeviceSettings = await response.json();
        if (controller.signal.aborted) return;
        // A device that was subscribed but the browser lost its subscription counts as closed.
        const live = available && Boolean(subscription) ? saved : { ...saved, categories: [] };
        setSettings(live);
        setSelected(live.categories.length ? live.categories : categoryKeys);
        if (subscription && !saved.categories.length) await subscription.unsubscribe().catch(() => false);
        if (!available || !saved.publicKey) return;
        await navigator.serviceWorker.register('/mu-notifications-sw.js', { scope: '/' });
        const current = await navigator.serviceWorker.ready;
        if (!controller.signal.aborted) setRegistration(current);
      } catch {
        if (!controller.signal.aborted) setError('Bildirim ayarları yüklenemedi.');
      }
    })();
    return () => controller.abort();
  }, [mobile, panel]);

  async function update(enable: boolean, categories = selected) {
    if (!settings || busy) return;
    if (device !== 'ready' || !settings.publicKey || !registration) { setNote(true); return; }
    const headers = new Headers({ 'X-MuTerminal-Panel': panel, 'X-MuTerminal-Mobile': mobile ? '1' : '0' });
    setBusy(true);
    setError('');
    let created: PushSubscription | undefined;
    try {
      if (enable) {
        if (Notification.permission === 'denied') throw new Error('denied');
        // On iPhone this call must run directly in the button press.
        const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKeyBytes(settings.publicKey) });
        if (!active) created = subscription;
        headers.set('Content-Type', 'application/json');
        const response = await fetch('/api/notifications', { method: 'POST', headers,
          body: JSON.stringify({ ...subscription.toJSON(), categories }) });
        if (!response.ok) throw new Error();
        const result = await response.json().catch(() => ({})) as { welcome?: boolean };
        if (!active && !result.welcome) {
          // The server could not reach the push service: MU greets from this device instead.
          const [title, body] = welcomeNotification[language === 'en' ? 'en' : 'tr'];
          await registration.showNotification(title, { body, icon: '/notifications/mu-icon.png', badge: '/notifications/mu-badge.png',
            tag: 'mu-welcome', data: { target: '/academy/practice' } }).catch(() => undefined);
        }
        if (!active) { setCelebrate(true); setTimeout(() => setCelebrate(false), 2600); }
        setSettings({ ...settings, categories });
        setSelected(categories);
      } else {
        const subscription = await registration.pushManager.getSubscription();
        if (subscription) headers.set('X-MuTerminal-Push-Id', await deviceId(subscription));
        const response = await fetch('/api/notifications', { method: 'DELETE', headers });
        if (!response.ok) throw new Error();
        await subscription?.unsubscribe().catch(() => false);
        setSettings({ ...settings, categories: [] });
        setSelected(categoryKeys);
      }
    } catch {
      await created?.unsubscribe().catch(() => false);
      setError(Notification.permission === 'denied' ? 'Bildirim izni kapalı. Cihaz veya tarayıcı ayarlarından MuTerminal için bildirimlere izin verin.' : 'Bildirim ayarları kaydedilemedi.');
      setNote(true);
    } finally {
      setBusy(false);
    }
  }

  const off = settings && !settings.publicKey;
  const guide = <>
    {device === 'ios-browser' && <div className={styles.steps}>
      <b>{t('iPhone ve iPad’de bildirim için 3 adım')}</b>
      <ol>
        <li>{t('Safari’de Paylaş düğmesine dokunun.')}</li>
        <li>{t('“Ana Ekrana Ekle”yi seçin.')}</li>
        <li>{t('MuTerminal’i Ana Ekran’dan açın ve “Bildirimleri aç”a dokunun.')}</li>
      </ol>
    </div>}
    {device === 'unsupported' && <p>{t('Bu tarayıcı anlık bildirimleri desteklemiyor. Chrome, Edge, Firefox veya Safari’nin güncel sürümünü kullanın.')}</p>}
    {device === 'ready' && off && <p>{t('Bildirimler şu anda kapalı.')}</p>}
    {error && <p className={styles.error} role="alert">{t(error)}</p>}
  </>;
  const toggle = <button type="button" className={`${styles.toggle} ${active ? styles.on : ''}`} aria-pressed={active}
    onClick={() => void update(!active)} disabled={!settings || busy || (active && !registration)}>
    <span aria-hidden="true">{active ? '🔕' : '🔔'}</span>{t(active ? 'Bildirimleri kapat' : 'Bildirimleri aç')}
  </button>;
  const sparkle = celebrate && <span className={styles.burst} aria-hidden="true">⭐ 🎉 ⭐</span>;

  if (compact) return <div className={styles.compact}>
    {toggle}{sparkle}
    {note && (device !== 'ready' || off || error) && <div className={styles.bubble} role="dialog" aria-label={t('MU bildirimleri')}>
      <img src="/muterminal-maskot-mu.webp" width="52" height="52" alt="" />
      <div>{guide}</div>
      <button type="button" className={styles.close} onClick={() => setNote(false)} aria-label={t('Kapat')}>×</button>
    </div>}
  </div>;

  return <section className={styles.card} aria-busy={busy}>
    <div className={styles.head}>
      <img src="/muterminal-maskot-mu.webp" width="56" height="56" alt="" />
      <div>
        <h3>{t('MU bildirimleri')}</h3>
        <p>{t(active ? 'Açık · Kontroller, SKT uyarıları ve günün ipuçları anında gelir.' : 'Kapalı · Aç, MU sana görevleri ve günün ipuçlarını anında göndersin.')}</p>
      </div>
      {sparkle}
    </div>
    <div className={styles.actions}>{toggle}</div>
    {guide}
    {active && registration && <details className={styles.types}>
      <summary>{t('Bildirim türleri')}</summary>
      <fieldset disabled={busy}>
        {categoryKeys.map(key => <label key={key}>
          <input type="checkbox" checked={selected.includes(key)} onChange={event => {
            const checked = event.target.checked;
            setSelected(previous => checked ? [...previous, key] : previous.filter(category => category !== key));
          }} />{t(notificationCategories[key])}
        </label>)}
      </fieldset>
      <button type="button" className={styles.save} onClick={() => void update(true)} disabled={busy || !selected.length || !changed}>{t('Bildirim tercihlerini kaydet')}</button>
    </details>}
  </section>;
}
