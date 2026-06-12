import { GoogleGenAI } from '@google/genai';
import type { Language } from '../shared/types.js';

const languageNames: Record<Language, string> = {
  en: 'English',
  ru: 'Russian',
  uz: 'Uzbek'
};

export function hasGeminiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY);
}

export async function generateAnswer(params: {
  question: string;
  language: Language;
  context: string;
  history: string;
}): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return fallbackAnswer(params.language);

  const ai = new GoogleGenAI({ apiKey });
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const targetLanguage = languageNames[params.language];

  const prompt = [
    `You are a gold-bar assistant for the Central Bank of Uzbekistan (CBU).`,
    `Answer in ${targetLanguage}.`,
    '',
    'Operating rules:',
    '- Use only the evidence in the provided context.',
    '- Treat CBU live website data as authoritative for current prices, offices, and balances.',
    '- Explain whether a number is sale price, intact-package buyback price, damaged-package buyback price, or stock count.',
    '- Mention update dates when using live data.',
    '- If a user asks about banks selling their own gold outside CBU-listed gold bars, say this dataset covers CBU-listed gold bars only unless evidence says otherwise.',
    '- Do not provide investment advice or price predictions. You may explain historical/official data and operational rules.',
    '- If the evidence is insufficient, say what is missing instead of guessing.',
    '- Keep answers concise, but include exact numbers and bank/branch names when relevant.',
    '',
    params.history ? `Recent conversation:\n${params.history}` : '',
    `Context:\n${params.context}`,
    '',
    `User question: ${params.question}`
  ].join('\n');

  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      temperature: 0.15,
      topP: 0.9
    }
  });

  return response.text?.trim() || fallbackAnswer(params.language);
}

function fallbackAnswer(language: Language): string {
  if (language === 'ru') {
    return 'Я подготовил релевантные данные и источники, но для полноценного ответа нужен GEMINI_API_KEY в .env.';
  }
  if (language === 'uz') {
    return "Tegishli ma'lumotlar va manbalar tayyorlandi, lekin to'liq javob uchun .env faylida GEMINI_API_KEY kerak.";
  }
  return 'I prepared the relevant data and sources, but a full answer needs GEMINI_API_KEY in .env.';
}
