import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import { z } from 'zod';
import { answerQuestion } from './assistant.js';
import { getAllLiveData, getGoldBalance, getGoldOffices, getGoldPrices } from './cbu.js';
import { loadKnowledgeIndex } from './knowledge.js';
import { inferLanguage } from './text.js';

dotenv.config();

export const app = express();

app.use(cors());
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    generatedDocuments: loadKnowledgeIndex().documents.length
  });
});

app.get('/api/live', async (_req, res, next) => {
  try {
    res.json(await getAllLiveData());
  } catch (error) {
    next(error);
  }
});

app.get('/api/live/prices', async (_req, res, next) => {
  try {
    res.json(await getGoldPrices());
  } catch (error) {
    next(error);
  }
});

app.get('/api/live/offices', async (_req, res, next) => {
  try {
    res.json(await getGoldOffices());
  } catch (error) {
    next(error);
  }
});

app.get('/api/live/balance', async (_req, res, next) => {
  try {
    res.json(await getGoldBalance());
  } catch (error) {
    next(error);
  }
});

app.get('/api/documents', (_req, res) => {
  res.json(loadKnowledgeIndex());
});

const askSchema = z.object({
  question: z.string().min(2).max(2000),
  language: z.enum(['en', 'ru', 'uz']).optional(),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(4000)
      })
    )
    .optional()
});

app.post('/api/ask', async (req, res, next) => {
  try {
    const body = askSchema.parse(req.body);
    const language = body.language || inferLanguage(body.question);
    res.json(await answerQuestion({ ...body, language }));
  } catch (error) {
    next(error);
  }
});

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const status = error instanceof z.ZodError ? 400 : 500;
  res.status(status).json({
    error: error instanceof Error ? error.message : 'Unknown server error'
  });
});
