import {
  AlertCircle,
  ArrowUpDown,
  Bot,
  Building2,
  CircleDollarSign,
  Database,
  FileText,
  Globe2,
  Loader2,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  UserRound
} from 'lucide-react';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import type {
  AskResponse,
  AssistantMessage,
  Citation,
  GoldBalanceSnapshot,
  GoldOfficesSnapshot,
  GoldPricesSnapshot,
  KnowledgeIndex,
  Language
} from '../shared/types.js';

type LiveData = {
  prices: GoldPricesSnapshot;
  offices: GoldOfficesSnapshot;
  balance: GoldBalanceSnapshot;
};

type Tab = 'sources' | 'offices' | 'balance';

const labels = {
  en: {
    title: 'CBU Gold Assistant',
    subtitle: 'Official gold-bar prices, CBU-listed branches, balances, and regulations',
    live: 'Live CBU Data',
    prices: 'Prices',
    sale: 'Sale',
    intact: 'Buyback intact',
    damaged: 'Buyback damaged',
    balance: 'Balance',
    offices: 'Offices',
    totalBars: 'Total listed bars',
    updated: 'Updated',
    ask: 'Ask',
    placeholder: 'Prices, branches, balances, policies',
    send: 'Send',
    sources: 'Sources',
    search: 'Search bank or region',
    noKey: 'Gemini key missing',
    configured: 'Gemini ready',
    warnings: 'Warnings'
  },
  ru: {
    title: 'CBU Gold Assistant',
    subtitle: 'Официальные цены, отделения, остатки и правила по золотым слиткам',
    live: 'Данные ЦБ',
    prices: 'Цены',
    sale: 'Продажа',
    intact: 'Выкуп: целая упаковка',
    damaged: 'Выкуп: повреждено',
    balance: 'Остатки',
    offices: 'Отделения',
    totalBars: 'Всего слитков',
    updated: 'Обновлено',
    ask: 'Вопрос',
    placeholder: 'Цены, отделения, остатки, правила',
    send: 'Отправить',
    sources: 'Источники',
    search: 'Банк или регион',
    noKey: 'Нет Gemini key',
    configured: 'Gemini готов',
    warnings: 'Предупреждения'
  },
  uz: {
    title: 'CBU Gold Assistant',
    subtitle: "Rasmiy oltin quyma narxlari, shoxobchalar, qoldiqlar va nizomlar",
    live: "MB ma'lumotlari",
    prices: 'Narxlar',
    sale: 'Sotish',
    intact: 'Qaytarib olish: qadoq but',
    damaged: 'Qaytarib olish: qadoq buzilgan',
    balance: 'Qoldiq',
    offices: 'Shoxobchalar',
    totalBars: 'Jami quymalar',
    updated: 'Yangilangan',
    ask: 'Savol',
    placeholder: 'Narx, bank, qoldiq, nizom',
    send: 'Yuborish',
    sources: 'Manbalar',
    search: 'Bank yoki viloyat',
    noKey: "Gemini kaliti yo'q",
    configured: 'Gemini tayyor',
    warnings: 'Ogohlantirishlar'
  }
} satisfies Record<Language, Record<string, string>>;

const suggested: Record<Language, string[]> = {
  en: [
    'What is the 10 gram sale and buyback price today?',
    'Where can I buy CBU gold bars in Tashkent?',
    'Which listed branches have the most 100 gram bars?',
    'What does regulation 412 say about buyback?'
  ],
  ru: [
    'Какая сегодня цена продажи и выкупа слитка 10 грамм?',
    'Где можно купить слитки ЦБ в Ташкенте?',
    'В каких отделениях больше всего слитков 100 грамм?',
    'Что говорит постановление 412 о выкупе?'
  ],
  uz: [
    'Bugun 10 gramm quyma sotish va qaytarib olish narxi qancha?',
    'Toshkentda MB oltin quymalarini qayerdan olish mumkin?',
    'Qaysi shoxobchalarda 100 grammli quymalar eng ko‘p?',
    '412-son qarorda qaytarib sotib olish haqida nima deyilgan?'
  ]
};

export function App() {
  const [language, setLanguage] = useState<Language>('en');
  const [live, setLive] = useState<LiveData | null>(null);
  const [documents, setDocuments] = useState<KnowledgeIndex | null>(null);
  const [health, setHealth] = useState<{ geminiConfigured: boolean } | null>(null);
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [citations, setCitations] = useState<Citation[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<Tab>('sources');
  const [filter, setFilter] = useState('');
  const t = labels[language];

  useEffect(() => {
    void loadInitial();
  }, []);

  async function loadInitial() {
    setRefreshing(true);
    try {
      const [liveResponse, docsResponse, healthResponse] = await Promise.all([
        fetch('/api/live'),
        fetch('/api/documents'),
        fetch('/api/health')
      ]);
      setLive(await liveResponse.json());
      setDocuments(await docsResponse.json());
      setHealth(await healthResponse.json());
    } finally {
      setRefreshing(false);
    }
  }

  const totalBars = useMemo(() => live?.balance.rows.reduce((sum, row) => sum + row.total, 0) ?? 0, [live]);
  const topBalances = useMemo(
    () => [...(live?.balance.rows ?? [])].sort((a, b) => b.total - a.total).slice(0, 6),
    [live]
  );
  const visibleOffices = useMemo(() => {
    const needle = filter.toLowerCase().trim();
    return (live?.offices.rows ?? [])
      .filter((row) => !needle || `${row.region} ${row.bankName} ${row.address}`.toLowerCase().includes(needle))
      .slice(0, 80);
  }, [filter, live]);
  const visibleBalances = useMemo(() => {
    const needle = filter.toLowerCase().trim();
    return (live?.balance.rows ?? [])
      .filter((row) => !needle || `${row.region} ${row.bankName}`.toLowerCase().includes(needle))
      .slice(0, 80);
  }, [filter, live]);

  async function ask(event?: FormEvent, override?: string) {
    event?.preventDefault();
    const value = (override ?? question).trim();
    if (!value || loading) return;

    const nextMessages: AssistantMessage[] = [...messages, { role: 'user', content: value }];
    setMessages(nextMessages);
    setQuestion('');
    setLoading(true);

    try {
      const response = await fetch('/api/ask', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          question: value,
          language,
          history: messages.slice(-6)
        })
      });
      const payload = (await response.json()) as AskResponse;
      if (!response.ok) throw new Error((payload as unknown as { error?: string }).error || 'Request failed');
      setMessages([...nextMessages, { role: 'assistant', content: payload.answer }]);
      setCitations(payload.citations);
      setWarnings(payload.warnings);
      if (payload.liveData.prices && payload.liveData.offices && payload.liveData.balance) {
        setLive(payload.liveData as LiveData);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Request failed';
      setMessages([...nextMessages, { role: 'assistant', content: message }]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="appShell">
      <header className="topBar">
        <div className="brandBlock">
          <img src="https://cbu.uz/bitrix/templates/main/img/logo-uz.svg" alt="CBU" />
          <div>
            <h1>{t.title}</h1>
            <p>{t.subtitle}</p>
          </div>
        </div>
        <div className="topActions">
          <div className="statusPill">
            <ShieldCheck size={16} />
            <span>{health?.geminiConfigured ? t.configured : t.noKey}</span>
          </div>
          <div className="segmented" aria-label="Language">
            {(['en', 'ru', 'uz'] as Language[]).map((item) => (
              <button key={item} className={language === item ? 'active' : ''} onClick={() => setLanguage(item)}>
                {item.toUpperCase()}
              </button>
            ))}
          </div>
          <button className="iconButton" onClick={loadInitial} disabled={refreshing} title="Refresh">
            <RefreshCw size={18} className={refreshing ? 'spin' : ''} />
          </button>
        </div>
      </header>

      <main className="workspace">
        <section className="marketPanel">
          <div className="sectionHeader">
            <div>
              <span>{t.live}</span>
              <h2>{t.prices}</h2>
            </div>
            <CircleDollarSign size={22} />
          </div>

          <div className="priceTable">
            <div className="priceHead">
              <span>g</span>
              <span>{t.sale}</span>
              <span>{t.intact}</span>
              <span>{t.damaged}</span>
            </div>
            {(live?.prices.rows ?? []).map((row) => (
              <div className="priceRow" key={row.weightGrams}>
                <strong>{row.weightGrams}</strong>
                <span>{formatMoney(row.salePriceUzs)}</span>
                <span>{formatMoney(row.buybackIntactUzs)}</span>
                <span>{formatMoney(row.buybackDamagedUzs)}</span>
              </div>
            ))}
          </div>

          <div className="metricGrid">
            <div className="metric">
              <Database size={18} />
              <span>{t.totalBars}</span>
              <strong>{formatNumber(totalBars)}</strong>
            </div>
            <div className="metric">
              <Building2 size={18} />
              <span>{t.offices}</span>
              <strong>{formatNumber(live?.offices.rows.length ?? 0)}</strong>
            </div>
          </div>

          <div className="updatedLine">
            <Globe2 size={15} />
            <span>
              {t.updated}: {live?.prices.updatedAt || live?.prices.pageDate || '-'}
            </span>
          </div>

          <div className="topList">
            <div className="minorTitle">
              <ArrowUpDown size={16} />
              <span>{t.balance}</span>
            </div>
            {topBalances.map((row) => (
              <div className="topItem" key={`${row.region}-${row.bankName}`}>
                <span>{row.bankName}</span>
                <strong>{row.total}</strong>
              </div>
            ))}
          </div>
        </section>

        <section className="chatPanel">
          <div className="messageList">
            {messages.length === 0 ? (
              <div className="emptyState">
                <Bot size={34} />
                <div className="suggestions">
                  {suggested[language].map((item) => (
                    <button key={item} onClick={() => void ask(undefined, item)}>
                      {item}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((message, index) => (
                <div className={`message ${message.role}`} key={`${message.role}-${index}`}>
                  <div className="avatar">{message.role === 'assistant' ? <Bot size={18} /> : <UserRound size={18} />}</div>
                  <div className="bubble">{message.content}</div>
                </div>
              ))
            )}
            {loading ? (
              <div className="message assistant">
                <div className="avatar">
                  <Bot size={18} />
                </div>
                <div className="bubble loadingBubble">
                  <Loader2 size={18} className="spin" />
                </div>
              </div>
            ) : null}
          </div>

          {warnings.length > 0 ? (
            <div className="warningStrip">
              <AlertCircle size={16} />
              <span>
                {t.warnings}: {warnings.join(' ')}
              </span>
            </div>
          ) : null}

          <form className="composer" onSubmit={(event) => void ask(event)}>
            <label htmlFor="question">{t.ask}</label>
            <input
              id="question"
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder={t.placeholder}
            />
            <button type="submit" disabled={loading || !question.trim()} title={t.send}>
              <Send size={18} />
              <span>{t.send}</span>
            </button>
          </form>
        </section>

        <aside className="dataPanel">
          <div className="tabs">
            <button className={tab === 'sources' ? 'active' : ''} onClick={() => setTab('sources')}>
              <FileText size={16} />
              <span>{t.sources}</span>
            </button>
            <button className={tab === 'offices' ? 'active' : ''} onClick={() => setTab('offices')}>
              <Building2 size={16} />
              <span>{t.offices}</span>
            </button>
            <button className={tab === 'balance' ? 'active' : ''} onClick={() => setTab('balance')}>
              <Database size={16} />
              <span>{t.balance}</span>
            </button>
          </div>

          {tab !== 'sources' ? (
            <div className="filterBox">
              <Search size={16} />
              <input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder={t.search} />
            </div>
          ) : null}

          <div className="tabBody">
            {tab === 'sources' ? <Sources citations={citations} documents={documents} /> : null}
            {tab === 'offices' ? <Offices rows={visibleOffices} /> : null}
            {tab === 'balance' ? <Balances rows={visibleBalances} /> : null}
          </div>
        </aside>
      </main>
    </div>
  );
}

function Sources({ citations, documents }: { citations: Citation[]; documents: KnowledgeIndex | null }) {
  const sourceRows = citations.length > 0 ? citations : [];
  return (
    <div className="sourceList">
      {sourceRows.map((source) => (
        <a className="sourceItem" href={source.url} target="_blank" rel="noreferrer" key={source.id}>
          <strong>{source.title}</strong>
          <span>{source.updatedAt || source.file || source.kind}</span>
          {source.excerpt ? <p>{source.excerpt}</p> : null}
        </a>
      ))}
      {sourceRows.length === 0
        ? documents?.documents.map((doc) => (
            <div className="sourceItem" key={`${doc.kind}-${doc.file || doc.url}`}>
              <strong>{doc.title}</strong>
              <span>{doc.chunkCount} chunks</span>
              {doc.notes ? <p>{doc.notes}</p> : null}
            </div>
          ))
        : null}
    </div>
  );
}

function Offices({ rows }: { rows: NonNullable<LiveData['offices']>['rows'] }) {
  return (
    <div className="denseList">
      {rows.map((row, index) => (
        <div className="denseItem" key={`${row.bankName}-${row.address}-${index}`}>
          <strong>{row.bankName}</strong>
          <span>{row.region}</span>
          <p>{row.address}</p>
          <small>{row.phone}</small>
        </div>
      ))}
    </div>
  );
}

function Balances({ rows }: { rows: NonNullable<LiveData['balance']>['rows'] }) {
  return (
    <div className="balanceTable">
      <div className="balanceHead">
        <span>Bank</span>
        <span>Total</span>
        <span>5</span>
        <span>10</span>
        <span>20</span>
        <span>50</span>
        <span>100</span>
      </div>
      {rows.map((row, index) => (
        <div className="balanceRow" key={`${row.bankName}-${index}`}>
          <span>
            <strong>{row.bankName}</strong>
            <small>{row.region}</small>
          </span>
          <b>{row.total}</b>
          <b>{row.gram5}</b>
          <b>{row.gram10}</b>
          <b>{row.gram20}</b>
          <b>{row.gram50}</b>
          <b>{row.gram100}</b>
        </div>
      ))}
    </div>
  );
}

function formatMoney(value: number): string {
  return new Intl.NumberFormat('uz-UZ', { maximumFractionDigits: 0 }).format(value);
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US').format(value);
}
