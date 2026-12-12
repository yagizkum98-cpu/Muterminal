import { useEffect, useRef } from 'react';
import type { Track } from '../lib/academy';
import { useLanguage, useTranslate } from './LanguagePicker';
import styles from './Academy.module.css';
import { useChat } from './useChat';

const questions: Record<Track, string[]> = {
  personel: ['STT ile TETT arasındaki fark nedir?', 'Blokajlı ürünü nasıl ayırırım?', 'İade adedini nasıl belirlerim?', 'Stok farkı bulunca ne yaparım?', 'Sıradaki eğitimim ne?'],
  yonetici: ['Bekleyen talepleri nasıl önceliklendiririm?', 'Stok farkında kök nedeni nasıl bulurum?', 'İyi bir ret gerekçesi nasıl yazılır?', 'KPI oranları nasıl karşılaştırılır?', 'Sıradaki eğitimim ne?'],
};

/** MU as a teacher: answers from the lessons that this person may open. */
export default function AcademyChat({ track }: { track: Track }) {
  const t = useTranslate();
  const language = useLanguage();
  const { messages, draft, setDraft, busy, error, ask } = useChat('/api/academy', { action: 'ask' });
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); }, [messages, busy, error]);
  return <>
    <h1>{t('MU Öğretmen')}</h1>
    <p className={styles.lead}>{t('Derslerle ilgili sorunuzu yazın; MU eğitim içeriğinden yanıt verir ve ilgili dersi açar.')}</p>
    <section className={styles.chat}>
      <img src="/muterminal-maskot-mu.webp" width="220" height="220" alt="" />
      <div>
        <div ref={log} className={styles.log} role="log" aria-live="polite" tabIndex={0} aria-label={t('Sohbet')}>
          <p>{t('Merhaba! Ben MU. Hangi konuyu birlikte çalışalım?')}</p>
          {messages.map((message, index) => <div key={index} data-role={message.role}>{message.content}
            {message.link && <a href={message.link.href}>{message.link.label[language]} →</a>}
            {message.source && <small>{t(message.source === 'ai' ? 'Yapay zekâ yanıtı' : 'Ders içeriğinden hazır yanıt')}</small>}</div>)}
          {busy && <p>{t('MU yazıyor')}…</p>}
          {error && <p className={styles.error} role="alert">{t(error)}</p>}
        </div>
        {messages.length === 0 && <div className={styles.suggestions}>{questions[track].map(question => <button key={question} type="button" className={styles.secondary} disabled={busy} onClick={() => ask(t(question))}>{t(question)}</button>)}</div>}
        <form className={styles.toolbar} onSubmit={event => { event.preventDefault(); void ask(draft); }}>
          <input value={draft} maxLength={600} onChange={event => setDraft(event.target.value)} placeholder={t('Sorunuzu yazın')} aria-label={t('Sorunuzu yazın')} autoComplete="off" />
          <button disabled={busy || !draft.trim()}>{t('Sor')}</button>
        </form>
        <small>{t('Şifre veya kişisel veri yazmayın. MU mağaza kayıtlarınıza erişemez ve hata yapabilir.')}</small>
      </div>
    </section>
  </>;
}
