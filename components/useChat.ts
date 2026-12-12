import { useState } from 'react';
import type { AssistantLink } from '../lib/assistant-knowledge';

export type ChatMessage = { role: 'user' | 'assistant'; content: string; source?: 'ai' | 'guide'; link?: AssistantLink };

/** A conversation with MU. The server keeps nothing, so the last messages travel with every question. */
export function useChat(url: string, extra: Record<string, unknown>) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function ask(question: string) {
    const content = question.trim();
    if (!content || busy) return;
    const next: ChatMessage[] = [...messages, { role: 'user', content }];
    setMessages(next);
    setDraft('');
    setError('');
    setBusy(true);
    try {
      const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...extra, messages: next.slice(-13).map(message => ({ role: message.role, content: message.content })) }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setMessages([...next, { role: 'assistant', content: result.reply, source: result.source, link: result.link }]);
    } catch (problem) {
      // The question goes back to the box so that it can be sent again.
      setMessages(messages);
      setDraft(content);
      setError(problem instanceof Error && !(problem instanceof TypeError) && !(problem instanceof SyntaxError) && problem.message
        ? problem.message : 'MU şu anda yanıt veremiyor. Lütfen tekrar deneyin.');
    }
    setBusy(false);
  }
  return { messages, draft, setDraft, busy, error, ask };
}
