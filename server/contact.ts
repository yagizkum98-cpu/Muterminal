import { randomUUID } from 'node:crypto';
import { query } from './database';

import { contactTopics } from '../lib/contact-topics';
export { contactTopics };

export class ContactError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

type ContactMessage = { id: string; name: string; phone: string; email: string; topic: string; message: string;
  createdAt: string; readAt: string | null };

const clean = (value: string | null, max: number) => {
  const text = value?.trim() ?? '';
  return text && text.length <= max && !text.includes('\u0000') ? text : null;
};

/** Validates the landing page contact form. Returns null when a field is invalid. */
export function contactInput(fields: URLSearchParams) {
  const name = clean(fields.get('name'), 100);
  const phone = clean(fields.get('phone'), 30) ?? '';
  const email = clean(fields.get('email'), 160)?.toLowerCase();
  const topic = clean(fields.get('topic'), 60);
  const message = clean(fields.get('message'), 2000);
  if (!name || !email || !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email) || !message ||
    !topic || !(contactTopics as readonly string[]).includes(topic) || (phone && !/^[+\d][\d\s()-]{6,29}$/.test(phone))) return null;
  return { name, phone, email, topic, message };
}

export async function saveContactMessage(input: NonNullable<ReturnType<typeof contactInput>>) {
  await query(`INSERT INTO contact_messages (id, name, phone, email, topic, message) VALUES ($1,$2,$3,$4,$5,$6)`,
    [randomUUID(), input.name, input.phone, input.email, input.topic, input.message]);
}

export async function listContactMessages() {
  const { rows } = await query<Omit<ContactMessage, 'createdAt' | 'readAt'> & { createdAt: Date; readAt: Date | null }>(`
    SELECT id, name, phone, email, topic, message, created_at AS "createdAt", read_at AS "readAt"
    FROM contact_messages ORDER BY read_at IS NOT NULL, created_at DESC LIMIT 300`);
  return rows.map(row => ({ ...row, createdAt: row.createdAt.toISOString(), readAt: row.readAt?.toISOString() ?? null }));
}

const messageId = (id: unknown) => {
  if (typeof id !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)) throw new ContactError(400, 'Geçersiz mesaj.');
  return id;
};

export async function markContactMessage(id: unknown, read: unknown) {
  await query(`UPDATE contact_messages SET read_at = CASE WHEN $2 THEN now() ELSE NULL END WHERE id = $1`, [messageId(id), read === true]);
}

export async function deleteContactMessage(id: unknown) {
  await query('DELETE FROM contact_messages WHERE id = $1', [messageId(id)]);
}
