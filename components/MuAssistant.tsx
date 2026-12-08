import { useEffect, useRef, useState, type FormEvent } from 'react';
import { assistantTopics, type AssistantLink } from '../lib/assistant-knowledge';
import { useLanguage, useTranslate } from './LanguagePicker';
import styles from './MuAssistant.module.css';

type Message = { role: 'user' | 'assistant'; content: string; source?: 'ai' | 'guide'; link?: AssistantLink };

const visitorQuestions = ['general', 'pricing', 'trial', 'expiry'];
const panelQuestions = ['expiry', 'block', 'approval', 'difference'];

/** MU: the mascot assistant that opens from the bottom right corner. */
export default function MuAssistant({ panel }: { panel: boolean }) {
  const t = useTranslate();
  const language = useLanguage();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const launcher = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); }, [messages, busy, error, open]);

  function close() {
    setOpen(false);
    requestAnimationFrame(() => launcher.current?.focus());
  }

  async function ask(question: string) {
    const content = question.trim();
    if (!content || busy) return;
    const next: Message[] = [...messages, { role: 'user', content }];
    setMessages(next);
    setDraft('');
    setError('');
    setBusy(true);
    try {
      const response = await fetch('/api/assistant', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ language, messages: next.slice(-13).map(message => ({ role: message.role, content: message.content })) }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setMessages([...next, { role: 'assistant', content: result.reply, source: result.source, link: result.link }]);
    } catch (problem) {
      // The question goes back to the box so that the visitor can send it again.
      setMessages(messages);
      setDraft(content);
      setError(problem instanceof Error && !(problem instanceof TypeError) && !(problem instanceof SyntaxError) && problem.message
        ? problem.message : 'MU şu anda yanıt veremiyor. Lütfen tekrar deneyin.');
    }
    setBusy(false);
    input.current?.focus();
  }

  const suggestions = (panel ? panelQuestions : visitorQuestions).flatMap(id => assistantTopics.filter(topic => topic.id === id));
  return <div className={styles.root}>
    {open && <section id="mu-assistant" className={styles.window} role="dialog" aria-labelledby="mu-title">
      <header className={styles.header}>
        <span className={styles.avatar} data-busy={busy || undefined}><img src="/mu-maskot.webp" width="52" height="52" alt="" /></span>
        <div className={styles.heading}>
          <h2 id="mu-title" className={styles.title}>MU <img src="/muterminal-barcode-mark.svg" width="32" height="22" alt="MuTerminal" /></h2>
          <p className={styles.subtitle}>{t('Akıllı Perakende Asistanı')}</p>
        </div>
        <button type="button" className={styles.close} onClick={close} aria-label={t('Kapat')}>×</button>
      </header>
      <div ref={log} className={styles.log} role="log" aria-live="polite" tabIndex={0} aria-label={t('Sohbet')}>
        <p className={styles.bubble}>{t('Merhaba! Ben MU. MuTerminal hakkında size nasıl yardımcı olabilirim?')}</p>
        {messages.map((message, index) => <div key={index} className={styles.bubble} data-role={message.role}>
          {message.content}
          {message.link && <a className={styles.link} href={message.link.href} onClick={() => setOpen(false)}>{message.link.label[language]} →</a>}
          {message.source && <small className={styles.source}>{t(message.source === 'ai' ? 'Yapay zekâ yanıtı' : 'Hazır rehber yanıtı')}</small>}
        </div>)}
        {busy && <p className={styles.bubble} aria-label={t('MU yazıyor')}><span className={styles.typing}><i /><i /><i /></span></p>}
        {error && <p className={styles.error} role="alert">{t(error)}</p>}
        {messages.length === 0 && !busy && <div className={styles.suggestions}>
          {suggestions.map(topic => <button key={topic.id} type="button" className={styles.suggestion}
            onClick={() => ask(topic.question[language])}>{topic.question[language]}</button>)}
        </div>}
      </div>
      <form className={styles.form} onSubmit={(event: FormEvent) => { event.preventDefault(); void ask(draft); }}>
        <input ref={input} className={styles.input} value={draft} onChange={event => setDraft(event.target.value)} maxLength={600}
          placeholder={t('Mesajınızı yazın...')} aria-label={t('Mesajınızı yazın...')} autoComplete="off" />
        <button type="submit" className={styles.send} disabled={busy || !draft.trim()} aria-label={t('Gönder')}>➤</button>
      </form>
      <p className={styles.note}>{t('Şifre veya kişisel veri yazmayın. MU mağaza kayıtlarınıza erişemez ve hata yapabilir.')}</p>
    </section>}
    <button ref={launcher} type="button" className={styles.launcher} data-open={open || undefined} onClick={() => open ? close() : setOpen(true)}
      aria-expanded={open} aria-controls="mu-assistant" aria-label={t('MU asistanı')}>
      <span className={styles.greeting} aria-hidden="true">{t('Ben MU, sorabilirsiniz!')}</span>
      <span className={styles.mascot}><img src="/mu-maskot.webp" width="72" height="72" alt="" /></span>
      <span className={styles.badge} aria-hidden="true"><img src="/muterminal-barcode-mark.svg" width="30" height="20" alt="" /></span>
    </button>
  </div>;
}
