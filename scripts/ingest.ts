import * as cheerio from 'cheerio';
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, extname, resolve } from 'node:path';
import { PDFParse } from 'pdf-parse';
import readXlsxFile from 'read-excel-file/node';
import type { KnowledgeChunk, KnowledgeIndex, SourceKind } from '../src/shared/types.js';
import { cleanText, compactRows } from '../src/server/text.js';

const generatedDir = resolve(process.cwd(), 'data/generated');
const outputPath = resolve(generatedDir, 'knowledge.json');
const lex412Url = 'https://lex.uz/docs/4877282';

type DocumentSummary = KnowledgeIndex['documents'][number];

const chunks: KnowledgeChunk[] = [];
const documents: DocumentSummary[] = [];

function idFor(input: string): string {
  return createHash('sha1').update(input).digest('hex').slice(0, 12);
}

function addChunk(chunk: Omit<KnowledgeChunk, 'id'>): void {
  const text = cleanText(chunk.text);
  if (text.length < 40) return;
  chunks.push({
    ...chunk,
    id: idFor(`${chunk.kind}:${chunk.file ?? chunk.url}:${chunk.sheet ?? ''}:${chunk.rowStart ?? ''}:${text.slice(0, 120)}`),
    text
  });
}

function chunkText(params: {
  title: string;
  kind: SourceKind;
  text: string;
  file?: string;
  url?: string;
  tags: string[];
  maxLength?: number;
}): number {
  const paragraphs = cleanText(params.text)
    .split(/\n{2,}|(?=\b\d+\.\s)/)
    .map(cleanText)
    .filter((part) => part.length > 20);
  const maxLength = params.maxLength ?? 1800;
  let buffer = '';
  let count = 0;

  for (const paragraph of paragraphs) {
    if ((buffer + '\n' + paragraph).length > maxLength && buffer) {
      addChunk({ ...params, text: buffer });
      count += 1;
      buffer = '';
    }
    buffer = [buffer, paragraph].filter(Boolean).join('\n');
  }
  if (buffer) {
    addChunk({ ...params, text: buffer });
    count += 1;
  }
  return count;
}

async function ingestPdf(file: string): Promise<number> {
  const parser = new PDFParse({ data: readFileSync(file) });
  try {
    const result = await parser.getText();
    const text = cleanText(result.text);
    const title = file.includes('3698')
      ? "Nizom 3698: Banklar tomonidan qimmatbaho metallar bilan operatsiyalar"
      : `Local PDF: ${basename(file)}`;
    const usableText = text.replace(/-- \d+ of \d+ --/g, '').trim();
    if (usableText.length < 1200) {
      addChunk({
        title,
        kind: 'local-pdf',
        file: basename(file),
        text: `Local PDF was detected but contains little extractable text. File: ${basename(file)}. Use official fallback sources where available.`,
        tags: ['pdf', 'regulation', 'gold', 'scanned']
      });
      return 1;
    }
    return chunkText({
      title,
      kind: 'local-pdf',
      file: basename(file),
      text,
      tags: ['pdf', 'regulation', 'nizom', 'gold', 'precious metals', 'qimmatbaho metallar']
    });
  } finally {
    await parser.destroy();
  }
}

async function ingestLex412(): Promise<number> {
  const response = await fetch(lex412Url, {
    headers: { 'user-agent': 'CBU-Gold-Assistant/1.0 (+local ingestion)' }
  });
  if (!response.ok) throw new Error(`Lex.uz fetch failed: ${response.status}`);
  const html = await response.text();
  const $ = cheerio.load(html);
  const parts: string[] = [];

  $('#divCont .lx_elem').each((_, element) => {
    const clone = $(element).clone();
    clone.find('.lx_elem2, script, style').remove();
    const text = cleanText(clone.text());
    if (text) parts.push(text);
  });

  const text = parts.join('\n');
  return chunkText({
    title:
      'Lex.uz 412-son qaror: O‘zbekiston Respublikasida ishlab chiqarilgan o‘lchovli yombilarni sotish va qaytarib sotib olish tartibi',
    kind: 'lex-official',
    url: lex412Url,
    text,
    tags: ['lex', '412', 'nizom', 'qaror', 'gold bars', 'yombi', 'sale', 'buyback', 'expertise']
  });
}

async function ingestWorkbook(file: string): Promise<number> {
  const sheets = await readXlsxFile(file);
  let chunkCount = 0;

  for (const sheet of sheets) {
    const nonEmptyRows = sheet.data
      .map((row) => row.map((cell) => cleanText(cell instanceof Date ? cell.toISOString().slice(0, 10) : cell)))
      .map((row) => row.slice(0, 28))
      .filter((row) => row.some(Boolean));

    if (nonEmptyRows.length === 0) continue;
    const title = nonEmptyRows[0].join(' | ').slice(0, 220) || `${basename(file)} ${sheet.sheet}`;
    addChunk({
      title: `${basename(file)} / ${sheet.sheet}`,
      kind: 'local-xlsx',
      file: basename(file),
      sheet: sheet.sheet,
      text: [`Sheet title: ${title}`, `Rows: ${nonEmptyRows.length}`, compactRows(nonEmptyRows.slice(0, 12), 12)].join('\n'),
      tags: tagsForWorkbook(file, sheet.sheet, title)
    });
    chunkCount += 1;

    const batchSize = 18;
    for (let start = 0; start < nonEmptyRows.length; start += batchSize) {
      const batch = nonEmptyRows.slice(start, start + batchSize);
      addChunk({
        title: `${basename(file)} / ${sheet.sheet}`,
        kind: 'local-xlsx',
        file: basename(file),
        sheet: sheet.sheet,
        rowStart: start + 1,
        rowEnd: start + batch.length,
        text: compactRows(batch, batch.length),
        tags: tagsForWorkbook(file, sheet.sheet, title)
      });
      chunkCount += 1;
    }
  }

  return chunkCount;
}

function tagsForWorkbook(file: string, sheet: string, title: string): string[] {
  const value = `${file} ${sheet} ${title}`.toLowerCase();
  const tags = ['xlsx', 'gold bars', 'quymalar'];
  if (/сот|sot|свод|sale/.test(value)) tags.push('sales', 'sotish');
  if (/қайтар|обрат|buyback/.test(value)) tags.push('buyback', 'qaytarib sotib olish');
  if (/қолдиқ|qoldiq|balance/.test(value)) tags.push('balance', 'stock');
  if (/ажрат|allocation/.test(value)) tags.push('allocation');
  if (/вилоят|region/.test(value)) tags.push('region');
  if (/танга|coin|амир/.test(value)) tags.push('coins', 'commemorative');
  if (/2020-2026|годовой|йил/.test(value)) tags.push('historical');
  return Array.from(new Set(tags));
}

async function main() {
  mkdirSync(generatedDir, { recursive: true });
  const files = readdirSync(process.cwd())
    .filter((file) => ['.pdf', '.xlsx'].includes(extname(file).toLowerCase()))
    .sort();

  for (const file of files) {
    const before = chunks.length;
    if (file.toLowerCase().endsWith('.pdf')) {
      await ingestPdf(resolve(process.cwd(), file));
    } else if (file.toLowerCase().endsWith('.xlsx')) {
      await ingestWorkbook(resolve(process.cwd(), file));
    }
    documents.push({
      title: basename(file),
      kind: file.toLowerCase().endsWith('.pdf') ? 'local-pdf' : 'local-xlsx',
      file: basename(file),
      chunkCount: chunks.length - before
    });
  }

  const beforeLex = chunks.length;
  try {
    await ingestLex412();
    documents.push({
      title: 'Lex.uz official fallback for Cabinet decision 412',
      kind: 'lex-official',
      url: lex412Url,
      chunkCount: chunks.length - beforeLex,
      notes: 'Used because the local Nizom 412 PDF is scanned and has little extractable text.'
    });
  } catch (error) {
    documents.push({
      title: 'Lex.uz official fallback for Cabinet decision 412',
      kind: 'lex-official',
      url: lex412Url,
      chunkCount: 0,
      notes: error instanceof Error ? error.message : 'Failed to fetch Lex.uz fallback.'
    });
  }

  const index: KnowledgeIndex = {
    generatedAt: new Date().toISOString(),
    chunks,
    documents
  };
  writeFileSync(outputPath, JSON.stringify(index, null, 2));
  console.log(`Wrote ${chunks.length} chunks from ${documents.length} documents to ${outputPath}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
