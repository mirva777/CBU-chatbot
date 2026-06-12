import type { AskRequest, AskResponse, Citation } from '../shared/types.js';
import { getAllLiveData } from './cbu.js';
import { generateAnswer, hasGeminiKey } from './gemini.js';
import { buildLiveContext, buildStaticContext, searchKnowledge } from './knowledge.js';
import { cleanText, formatUzs, inferLanguage, tokenize } from './text.js';

export async function answerQuestion(input: AskRequest): Promise<AskResponse> {
  const question = cleanText(input.question);
  const language = input.language || inferLanguage(question);
  const warnings: string[] = [];

  let liveData: Awaited<ReturnType<typeof getAllLiveData>> | undefined;
  try {
    liveData = await getAllLiveData();
  } catch (error) {
    warnings.push(error instanceof Error ? error.message : 'Failed to fetch live CBU data.');
  }

  const staticChunks = searchKnowledge(question, 10);
  const liveContext = liveData
    ? buildLiveContext({
        question,
        prices: liveData.prices,
        offices: liveData.offices,
        balance: liveData.balance
      })
    : { context: '', citations: [] };
  const staticContext = buildStaticContext(staticChunks);

  const history = (input.history ?? [])
    .slice(-6)
    .map((message) => `${message.role}: ${message.content}`)
    .join('\n');

  const context = [liveContext.context, staticContext.context].filter(Boolean).join('\n\n');
  const answer = hasGeminiKey()
    ? await generateAnswer({
        question,
        language,
        context,
        history
      })
    : deterministicAnswer({ question, language, liveData, staticChunks, warnings });

  return {
    answer,
    language,
    citations: dedupeCitations([...liveContext.citations, ...staticContext.citations]).slice(0, 12),
    liveData: liveData ?? {},
    warnings
  };
}

function deterministicAnswer(params: {
  question: string;
  language: AskResponse['language'];
  liveData?: Awaited<ReturnType<typeof getAllLiveData>>;
  staticChunks: ReturnType<typeof searchKnowledge>;
  warnings: string[];
}): string {
  params.warnings.push('GEMINI_API_KEY is not set; using deterministic data-only response.');
  const question = params.question.toLowerCase();
  const language = params.language;

  if (!params.liveData) {
    return language === 'ru'
      ? 'Живые данные ЦБ сейчас недоступны.'
      : language === 'uz'
        ? "MBning jonli ma'lumotlari hozircha mavjud emas."
        : 'Live CBU data is not available right now.';
  }

  const weight = question.match(/\b(5|10|20|50|100)\s*(g|gr|gramm|г|гр|грамм)?\b/)?.[1];
  const asksPrice = /(price|narx|цена|стоим|buyback|sotib|qaytar|выкуп|продаж)/i.test(question);
  const asksOffice = /(office|branch|where|manzil|shoxob|filial|адрес|офис|купить|qayer)/i.test(question);
  const asksBalance = /(balance|stock|available|qoldiq|остат|налич|сколько|how many)/i.test(question);

  if (asksPrice) {
    const rows = weight
      ? params.liveData.prices.rows.filter((row) => row.weightGrams === Number(weight))
      : params.liveData.prices.rows;
    return [
      liveIntro(language, params.liveData.prices.updatedAt || params.liveData.prices.pageDate),
      ...rows.map((row) =>
        language === 'ru'
          ? `${row.label}: продажа ${formatUzs(row.salePriceUzs, language)}, выкуп при целой упаковке ${formatUzs(
              row.buybackIntactUzs,
              language
            )}, выкуп при поврежденной/неподходящей упаковке ${formatUzs(row.buybackDamagedUzs, language)}.`
          : language === 'uz'
            ? `${row.label}: sotish ${formatUzs(row.salePriceUzs, language)}, qadoq but holatda qaytarib sotib olish ${formatUzs(
                row.buybackIntactUzs,
                language
              )}, qadoq buzilgan yoki texnik talablarga mos kelmasa ${formatUzs(row.buybackDamagedUzs, language)}.`
            : `${row.label}: sale ${formatUzs(row.salePriceUzs, language)}, buyback with intact packaging ${formatUzs(
                row.buybackIntactUzs,
                language
              )}, buyback with damaged/non-compliant packaging ${formatUzs(row.buybackDamagedUzs, language)}.`
      )
    ].join('\n');
  }

  if (asksBalance) {
    const total = params.liveData.balance.rows.reduce((sum, row) => sum + row.total, 0);
    const top = [...params.liveData.balance.rows].sort((a, b) => b.total - a.total).slice(0, 8);
    return [
      liveIntro(language, params.liveData.balance.updatedAt || params.liveData.balance.pageDate),
      language === 'ru'
        ? `Всего по опубликованным строкам: ${total} слитков.`
        : language === 'uz'
          ? `E'lon qilingan satrlar bo'yicha jami: ${total} ta quyma.`
          : `Total across published rows: ${total} bars.`,
      ...top.map((row) => `${row.region} | ${row.bankName}: ${row.total} (5g ${row.gram5}, 10g ${row.gram10}, 20g ${row.gram20}, 50g ${row.gram50}, 100g ${row.gram100})`)
    ].join('\n');
  }

  if (asksOffice) {
    const queryTokens = new Set(tokenize(question));
    const offices = params.liveData.offices.rows
      .map((row) => {
        const rowTokens = tokenize(`${row.region} ${row.bankName} ${row.address}`);
        return { row, score: rowTokens.filter((token) => queryTokens.has(token)).length };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 10)
      .map((item) => item.row);
    return [
      liveIntro(language, params.liveData.offices.updatedAt),
      ...offices.map((row) => `${row.region || ''} | ${row.bankName} | ${row.address} | ${row.phone}`)
    ].join('\n');
  }

  const firstStatic = params.staticChunks[0];
  if (firstStatic) {
    return [
      language === 'ru'
        ? 'Найден наиболее близкий источник. Для полноценного синтеза добавьте GEMINI_API_KEY.'
        : language === 'uz'
          ? "Eng yaqin manba topildi. To'liq izoh uchun GEMINI_API_KEY qo'shing."
          : 'The closest source is available. Add GEMINI_API_KEY for a synthesized answer.',
      firstStatic.text.slice(0, 700)
    ].join('\n\n');
  }

  return language === 'ru'
    ? 'Данных для ответа недостаточно.'
    : language === 'uz'
      ? "Javob berish uchun ma'lumot yetarli emas."
      : 'There is not enough evidence to answer.';
}

function liveIntro(language: AskResponse['language'], updatedAt?: string): string {
  if (language === 'ru') return `По данным ЦБ${updatedAt ? `, обновлено ${updatedAt}` : ''}:`;
  if (language === 'uz') return `MB ma'lumotlariga ko'ra${updatedAt ? `, yangilangan sana ${updatedAt}` : ''}:`;
  return `According to CBU live data${updatedAt ? `, updated ${updatedAt}` : ''}:`;
}

function dedupeCitations(citations: Citation[]): Citation[] {
  const seen = new Set<string>();
  const result: Citation[] = [];
  for (const citation of citations) {
    const key = citation.url || `${citation.file}:${citation.sheet}:${citation.title}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(citation);
  }
  return result;
}
