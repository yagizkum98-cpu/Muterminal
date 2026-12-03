import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslate } from './LanguagePicker';

type Message = { id: string; senderName: string; body: string; createdAt: string; readAt: string | null };

const time = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Istanbul' });

/** Staff send information only to the managers of their own branch; managers read their branch's messages. */
export default function StaffMessages({ role }: { role: 'staff' | 'manager' }) {
  const t = useTranslate();
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    fetch('/api/staff-messages', { headers: { 'x-muterminal-panel': role } })
      .then(response => response.ok ? response.json() : Promise.reject(new Error()))
      .then(setMessages).catch(() => setStatus(t('Mesajlar yüklenemedi.')));
  }, [role, t]);
  useEffect(load, [load]);

  async function post(path: string, body: Record<string, unknown>) {
    const response = await fetch(path, { method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-muterminal-panel': role }, body: JSON.stringify(body) });
    if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? t('İşlem tamamlanamadı.'));
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setStatus('');
    try {
      await post('/api/staff-messages', { message: new FormData(form).get('message') });
      form.reset();
      setStatus(t('Bilgi yöneticinize gönderildi.'));
      load();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : t('İşlem tamamlanamadı.'));
    }
    setBusy(false);
  }

  const unread = messages?.filter(message => !message.readAt).length ?? 0;
  return <details className="staff-messages">
    <summary>{role === 'staff' ? t('Yöneticime bilgi gönder') : t('Personelden gelen bilgiler')}
      {role === 'manager' && unread > 0 && <span className="message-count">{unread}</span>}</summary>
    {role === 'staff' && <form onSubmit={send}>
      <label htmlFor="staff-message">{t('Mesajınız yalnızca şube yöneticinize iletilir.')}</label>
      <textarea id="staff-message" name="message" maxLength={1000} required />
      <p><button type="submit" disabled={busy}>{t('Gönder')}</button></p>
    </form>}
    {status && <p role="status">{status}</p>}
    {messages && (messages.length ? <ul className="message-list">{messages.map(message => <li key={message.id} data-unread={!message.readAt || undefined}>
      <div className="message-meta">
        <strong>{role === 'manager' ? message.senderName : t('Gönderdiğim bilgi')}</strong>
        <time dateTime={message.createdAt}>{time.format(new Date(message.createdAt))}</time>
        <span>{message.readAt ? t('Okundu') : role === 'manager' ? t('Yeni') : t('Henüz okunmadı')}</span>
      </div>
      <p>{message.body}</p>
      {role === 'manager' && !message.readAt && <button type="button" className="secondary"
        onClick={() => post('/api/staff-messages/read', { id: message.id }).then(load).catch(() => undefined)}>{t('Okundu işaretle')}</button>}
    </li>)}</ul> : <p className="message-empty">{role === 'manager' ? t('Personelinizden henüz bilgi gelmedi.') : t('Henüz bilgi göndermediniz.')}</p>)}
  </details>;
}
