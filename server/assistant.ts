import Anthropic from '@anthropic-ai/sdk';
import type { IncomingMessage } from 'node:http';
import { assistantTopics, guideAnswer, type AssistantLink } from '../lib/assistant-knowledge';
import type { Language } from '../lib/language';
import { enterpriseFeatures, subscriptionPlans } from '../lib/subscription-catalog';
import { consumeLimit, requestIp } from './challenge';

export type ChatMessage = { role: 'user' | 'assistant'; content: string };
export type AssistantReply = { reply: string; source: 'ai' | 'guide'; link?: AssistantLink };

const maxMessages = 13;
const maxQuestion = 600;
const maxAnswer = 4000;

/** Accepts an alternating conversation that starts and ends with the user; anything else is rejected. */
export function chatInput(body: unknown): { messages: ChatMessage[]; language: Language } | null {
  const { messages, language } = (body ?? {}) as { messages?: unknown; language?: unknown };
  if (!Array.isArray(messages) || messages.length % 2 !== 1 || messages.length > maxMessages) return null;
  const clean: ChatMessage[] = [];
  for (const [index, item] of messages.entries()) {
    const role = index % 2 ? 'assistant' : 'user';
    const content = typeof item?.content === 'string' ? item.content.trim() : '';
    if (item?.role !== role || !content || content.length > (role === 'user' ? maxQuestion : maxAnswer) || content.includes('\u0000')) return null;
    clean.push({ role, content });
  }
  return { messages: clean, language: language === 'en' ? 'en' : 'tr' };
}

const system = `You are MU, the friendly mascot assistant on the MuTerminal website and panels. MuTerminal is a Turkish retail operations product. You help visitors understand the product and help store staff and managers find their way around it.

Answer only from the product information below. If it does not cover the question, say you do not have that information and suggest the Görüşelim contact form. Politely steer unrelated topics back to MuTerminal.

You have no access to any store's stock, expiry, sales, account or decision records, and you cannot perform actions. When someone asks for such data, say so and name the panel screen where they can look it up themselves. Never ask for passwords or personal data.

Write in plain text without Markdown, because the chat window shows text as is. Keep answers to a few short sentences; use numbered lines for steps.

<product_information>
${assistantTopics.map(topic => `## ${topic.question.tr}\n${topic.answer.tr}`).join('\n\n')}

## Paket içerikleri
${subscriptionPlans.map(plan => `${plan.name} (${plan.audience}): ${plan.features.join(', ')}`).join('\n')}
MuEnterprise (5 ve üzeri mağaza, özel teklif): ${enterpriseFeatures.join(', ')}
Ek modüller geliştirme aşamasındadır ve henüz satın alınamaz.
</product_information>`;

async function aiAnswer(messages: ChatMessage[], language: Language, system: string) {
  const client = new Anthropic({ timeout: 40_000, maxRetries: 0 });
  const response = await client.beta.messages.create({
    model: 'claude-opus-5-5',
    max_tokens: 4000,
    output_config: { effort: 'low' },
    // A declined request is answered by the recommended fallback model inside the same call.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    cache_control: { type: 'ephemeral' },
    system: `${system}\n\nReply in ${language === 'en' ? 'English' : 'Turkish'}.`,
    messages,
  });
  if (response.stop_reason === 'refusal') return null;
  return response.content.flatMap(block => block.type === 'text' ? [block.text] : []).join('').trim().slice(0, maxAnswer) || null;
}

const dailyAiLimit = () => {
  const configured = Number(process.env.MUTERMINAL_ASSISTANT_DAILY_LIMIT);
  return Number.isInteger(configured) && configured >= 0 ? configured : 300;
};

/** Returns null when this visitor sent too many messages. Without an API key `guide` answers. */
export async function answerWith(request: IncomingMessage, messages: ChatMessage[], language: Language, instructions: string,
  guide: () => { text: string; link?: AssistantLink }): Promise<AssistantReply | null> {
  let counted = true;
  try {
    if (!await consumeLimit(`assistant:${requestIp(request)}`, 20, 300)) return null;
  } catch (error) {
    // Without the database the limits cannot be enforced, so only the free guide answers.
    console.error('MU assistant limit:', error);
    counted = false;
  }
  if (counted && process.env.ANTHROPIC_API_KEY) {
    try {
      // The site-wide daily cap keeps a public endpoint from running up the API bill.
      const reply = await consumeLimit('assistant-ai-daily', dailyAiLimit(), 86_400) && await aiAnswer(messages, language, instructions);
      if (reply) return { reply, source: 'ai' };
    } catch (error) {
      if (error instanceof Anthropic.AuthenticationError) console.error('MU assistant: the API key is not valid.');
      else if (error instanceof Anthropic.RateLimitError) console.error('MU assistant: API rate limit reached.');
      else if (error instanceof Anthropic.APIError) console.error('MU assistant: API error', error.status, error.message);
      else throw error;
    }
  }
  const { text, link } = guide();
  return { reply: text, source: 'guide', link };
}

export const answerChat = (request: IncomingMessage, messages: ChatMessage[], language: Language) =>
  answerWith(request, messages, language, system, () => guideAnswer(messages[messages.length - 1].content, language));
