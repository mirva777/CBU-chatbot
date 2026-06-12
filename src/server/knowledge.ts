import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type {
  Citation,
  GoldBalanceSnapshot,
  GoldOfficesSnapshot,
  GoldPricesSnapshot,
  KnowledgeChunk,
  KnowledgeIndex
} from '../shared/types.js';
import { CBU_URLS } from './cbu.js';
import { cleanText, excerpt, expandQuery, formatUzs, tokenize } from './text.js';

const indexPath = resolve(process.cwd(), 'data/generated/knowledge.json');

let loadedIndex: KnowledgeIndex | undefined;

export function loadKnowledgeIndex(): KnowledgeIndex {
  if (loadedIndex) return loadedIndex;
  if (!existsSync(indexPath)) {
    loadedIndex = { generatedAt: new Date(0).toISOString(), chunks: [], documents: [] };
    return loadedIndex;
  }
  loadedIndex = JSON.parse(readFileSync(indexPath, 'utf8')) as KnowledgeIndex;
  return loadedIndex;
}

export function searchKnowledge(question: string, limit = 8): KnowledgeChunk[] {
  const index = loadKnowledgeIndex();
  const queryTokens = tokenize(expandQuery(question));
  const querySet = new Set(queryTokens);

  return index.chunks
    .map((chunk) => {
      const textTokens = tokenize(`${chunk.title} ${chunk.tags.join(' ')} ${chunk.text}`);
      let score = 0;
      for (const token of textTokens) {
        if (querySet.has(token)) score += token.length > 4 ? 2 : 1;
      }
      for (const tag of chunk.tags) {
        if (expandQuery(question).toLowerCase().includes(tag.toLowerCase())) score += 4;
      }
      return { chunk, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((item) => item.chunk);
}

export function sourceFromChunk(chunk: KnowledgeChunk): Citation {
  return {
    id: chunk.id,
    title: chunk.title,
    kind: chunk.kind,
    url: chunk.url,
    file: chunk.file,
    sheet: chunk.sheet,
    excerpt: excerpt(chunk.text)
  };
}

export function buildLiveContext(options: {
  question: string;
  prices?: GoldPricesSnapshot;
  offices?: GoldOfficesSnapshot;
  balance?: GoldBalanceSnapshot;
}): { context: string; citations: Citation[] } {
  const question = options.question.toLowerCase();
  const citations: Citation[] = [];
  const sections: string[] = [];

  if (options.prices) {
    const prices = options.prices;
    sections.push(
      [
        `LIVE CBU GOLD BAR PRICES (${prices.updatedAt || prices.pageDate || prices.fetchedAt})`,
        `Source: ${prices.url}`,
        ...prices.rows.map(
          (row) =>
            `${row.label}: sale ${formatUzs(row.salePriceUzs, 'en')}; buyback intact ${formatUzs(
              row.buybackIntactUzs,
              'en'
            )}; buyback damaged/technical-exam ${formatUzs(row.buybackDamagedUzs, 'en')}`
        ),
        prices.note ? `CBU note: ${prices.note}` : ''
      ]
        .filter(Boolean)
        .join('\n')
    );
    citations.push({
      id: 'cbu-live-prices',
      title: prices.title,
      kind: 'cbu-live',
      url: prices.url,
      updatedAt: prices.updatedAt,
      excerpt: prices.rows.map((row) => `${row.label}: ${row.salePriceUzs}`).join('; ')
    });
  }

  if (options.offices) {
    const offices = options.offices;
    const relevant = filterRows(
      offices.rows,
      question,
      (row) => `${row.region} ${row.bankName} ${row.address} ${row.phone}`,
      18
    );
    sections.push(
      [
        `LIVE CBU OFFICIAL GOLD-BAR SALE/BUYBACK OFFICES (${offices.updatedAt || offices.fetchedAt})`,
        `Source: ${offices.url}`,
        ...relevant.map((row) => `${row.region || ''} | ${row.bankName} | ${row.address} | ${row.phone}`)
      ].join('\n')
    );
    citations.push({
      id: 'cbu-live-offices',
      title: offices.title,
      kind: 'cbu-live',
      url: offices.url,
      updatedAt: offices.updatedAt,
      excerpt: `${offices.rows.length} official CBU-listed offices parsed`
    });
  }

  if (options.balance) {
    const balance = options.balance;
    const relevant = filterRows(balance.rows, question, (row) => `${row.region} ${row.bankName}`, 24);
    const total = balance.rows.reduce((sum, row) => sum + row.total, 0);
    sections.push(
      [
        `LIVE CBU GOLD-BAR BALANCES (${balance.updatedAt || balance.pageDate || balance.fetchedAt})`,
        `Source: ${balance.url}`,
        `Parsed total across listed banks/branches: ${total} bars`,
        ...relevant.map(
          (row) =>
            `${row.region} | ${row.bankName}: total ${row.total}; 5g ${row.gram5}; 10g ${row.gram10}; 20g ${row.gram20}; 50g ${row.gram50}; 100g ${row.gram100}`
        )
      ].join('\n')
    );
    citations.push({
      id: 'cbu-live-balance',
      title: balance.title,
      kind: 'cbu-live',
      url: balance.url,
      updatedAt: balance.updatedAt,
      excerpt: `${balance.rows.length} balance rows parsed; total ${total} bars`
    });
  }

  return { context: sections.join('\n\n'), citations };
}

function filterRows<T>(rows: T[], question: string, getText: (row: T) => string, limit: number): T[] {
  const queryTokens = new Set(tokenize(expandQuery(question)));
  const scored = rows.map((row, index) => {
    const rowTokens = tokenize(getText(row));
    let score = 0;
    for (const token of rowTokens) {
      if (queryTokens.has(token)) score += token.length > 4 ? 2 : 1;
    }
    return { row, score, index };
  });

  const direct = scored.filter((item) => item.score > 0).sort((a, b) => b.score - a.score || a.index - b.index);
  const selected = direct.length > 0 ? direct : scored.slice(0, limit);
  return selected.slice(0, limit).map((item) => item.row);
}

export function buildStaticContext(chunks: KnowledgeChunk[]): { context: string; citations: Citation[] } {
  return {
    context: chunks
      .map((chunk, index) =>
        cleanText(
          [
            `STATIC SOURCE ${index + 1}: ${chunk.title}`,
            chunk.file ? `File: ${chunk.file}` : undefined,
            chunk.sheet ? `Sheet: ${chunk.sheet}` : undefined,
            chunk.url ? `URL: ${chunk.url}` : undefined,
            chunk.text
          ]
            .filter(Boolean)
            .join('\n')
        )
      )
      .join('\n\n'),
    citations: chunks.map(sourceFromChunk)
  };
}

export function alwaysRelevantSourceUrls(): string[] {
  return [CBU_URLS.prices, CBU_URLS.offices, CBU_URLS.balance];
}
