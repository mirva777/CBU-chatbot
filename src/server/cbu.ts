import * as cheerio from 'cheerio';
import type {
  GoldBalance,
  GoldBalanceSnapshot,
  GoldOffice,
  GoldOfficesSnapshot,
  GoldPricesSnapshot
} from '../shared/types.js';
import { cleanText, parseInteger, parseUzs } from './text.js';

const CBU_BASE = 'https://cbu.uz';

export const CBU_URLS = {
  prices: `${CBU_BASE}/uz/banknotes-coins/gold-bars/prices/`,
  offices: `${CBU_BASE}/uz/banknotes-coins/gold-bars/sale-and-buy-back-offices/`,
  balance: `${CBU_BASE}/uz/banknotes-coins/gold-bars/balance/`
} as const;

type CacheEntry<T> = {
  expiresAt: number;
  data: T;
};

const cache = new Map<string, CacheEntry<unknown>>();
const cacheTtlMs = 5 * 60 * 1000;

async function cached<T>(key: string, loader: () => Promise<T>): Promise<T> {
  const existing = cache.get(key);
  if (existing && existing.expiresAt > Date.now()) return existing.data as T;
  const data = await loader();
  cache.set(key, { data, expiresAt: Date.now() + cacheTtlMs });
  return data;
}

async function fetchHtml(url: string): Promise<string> {
  const response = await fetch(url, {
    headers: {
      'user-agent': 'CBU-Gold-Assistant/1.0 (+local development)'
    }
  });
  if (!response.ok) {
    throw new Error(`CBU request failed: ${response.status} ${response.statusText}`);
  }
  return response.text();
}

function cellText($: cheerio.CheerioAPI, node: any): string {
  return cleanText($(node).text());
}

function tableToMatrix($: cheerio.CheerioAPI, table: any): string[][] {
  const active = new Map<number, { value: string; rowsLeft: number }>();
  const rows: string[][] = [];
  let maxColumns = 0;

  $(table)
    .find('tr')
    .each((_, tr) => {
      const row: string[] = [];
      let column = 0;

      const fillActive = () => {
        while (active.has(column)) {
          const span = active.get(column)!;
          row[column] = span.value;
          span.rowsLeft -= 1;
          if (span.rowsLeft <= 0) active.delete(column);
          column += 1;
        }
      };

      fillActive();
      $(tr)
        .children('th,td')
        .each((__, cell) => {
          fillActive();
          const value = cellText($, cell);
          const colspan = Number.parseInt($(cell).attr('colspan') ?? '1', 10) || 1;
          const rowspan = Number.parseInt($(cell).attr('rowspan') ?? '1', 10) || 1;

          for (let i = 0; i < colspan; i += 1) {
            row[column + i] = value;
            if (rowspan > 1) {
              active.set(column + i, { value, rowsLeft: rowspan - 1 });
            }
          }
          column += colspan;
          fillActive();
        });

      while (column < maxColumns) {
        if (active.has(column)) fillActive();
        else column += 1;
      }

      maxColumns = Math.max(maxColumns, row.length);
      if (row.some(Boolean)) rows.push(row.map((value) => value ?? ''));
    });

  return rows;
}

function contentContext(html: string) {
  const $ = cheerio.load(html);
  const content = $('.js-content-block').first();
  const title = cleanText(content.find('h1').first().text()) || cleanText($('title').first().text());
  const updatedAt = cleanText(content.find('.lastmodify-page .item-date').first().text());
  const pageDate = cleanText(content.find('b').first().text()).match(/\d{2}\.\d{2}\.\d{4}/)?.[0];
  const table = content.find('table').first().get(0);
  if (!table) throw new Error(`No CBU table found for "${title}"`);
  return { $, content, title, updatedAt, pageDate, matrix: tableToMatrix($, table) };
}

export async function getGoldPrices(): Promise<GoldPricesSnapshot> {
  return cached('prices', async () => {
    const html = await fetchHtml(CBU_URLS.prices);
    const { title, updatedAt, pageDate, matrix, content } = contentContext(html);
    const rows = matrix
      .filter((row) => /gramm/i.test(row[0] ?? ''))
      .map((row) => ({
        weightGrams: parseInteger(row[0]),
        label: row[0],
        salePriceUzs: parseUzs(row[1]),
        buybackIntactUzs: parseUzs(row[2]),
        buybackDamagedUzs: parseUzs(row[3])
      }))
      .filter((row) => row.weightGrams > 0);
    const note = cleanText(content.find('table').first().nextAll('p').first().text());

    return {
      title,
      url: CBU_URLS.prices,
      pageDate,
      updatedAt,
      fetchedAt: new Date().toISOString(),
      rows,
      note
    };
  });
}

export async function getGoldOffices(): Promise<GoldOfficesSnapshot> {
  return cached('offices', async () => {
    const html = await fetchHtml(CBU_URLS.offices);
    const { title, updatedAt, matrix } = contentContext(html);
    const rows: GoldOffice[] = [];
    let currentRegion = '';

    for (const row of matrix.slice(2)) {
      const ordinal = cleanText(row[0]);
      const bankName = cleanText(row[1]);
      const address = cleanText(row[2]);
      const phone = cleanText(row[3]);

      if (!bankName || /банк номи|bank nomi/i.test(bankName)) continue;
      if (!address && !phone) {
        currentRegion = bankName;
        continue;
      }
      rows.push({
        ordinal,
        region: currentRegion || undefined,
        bankName,
        address,
        phone
      });
    }

    return {
      title,
      url: CBU_URLS.offices,
      updatedAt,
      fetchedAt: new Date().toISOString(),
      rows
    };
  });
}

export async function getGoldBalance(): Promise<GoldBalanceSnapshot> {
  return cached('balance', async () => {
    const html = await fetchHtml(CBU_URLS.balance);
    const { title, updatedAt, pageDate, matrix } = contentContext(html);
    const rows: GoldBalance[] = [];

    for (const row of matrix.slice(3)) {
      const bankName = cleanText(row[2]);
      const total = parseInteger(row[3]);
      if (!bankName || bankName.toLowerCase() === 'viloyat / bank' || total <= 0) continue;

      rows.push({
        ordinal: cleanText(row[0]),
        region: cleanText(row[1]),
        bankName,
        total,
        gram5: parseInteger(row[4]),
        gram10: parseInteger(row[5]),
        gram20: parseInteger(row[6]),
        gram50: parseInteger(row[7]),
        gram100: parseInteger(row[8])
      });
    }

    return {
      title,
      url: CBU_URLS.balance,
      pageDate,
      updatedAt,
      fetchedAt: new Date().toISOString(),
      rows
    };
  });
}

export async function getAllLiveData() {
  const [prices, offices, balance] = await Promise.all([getGoldPrices(), getGoldOffices(), getGoldBalance()]);
  return { prices, offices, balance };
}
