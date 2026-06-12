export type Language = 'en' | 'ru' | 'uz';

export type SourceKind = 'cbu-live' | 'local-pdf' | 'local-xlsx' | 'lex-official';

export interface Citation {
  id: string;
  title: string;
  kind: SourceKind;
  url?: string;
  file?: string;
  sheet?: string;
  updatedAt?: string;
  excerpt?: string;
}

export interface GoldPrice {
  weightGrams: number;
  label: string;
  salePriceUzs: number;
  buybackIntactUzs: number;
  buybackDamagedUzs: number;
}

export interface GoldPricesSnapshot {
  title: string;
  url: string;
  pageDate?: string;
  updatedAt?: string;
  fetchedAt: string;
  rows: GoldPrice[];
  note?: string;
}

export interface GoldOffice {
  ordinal?: string;
  region?: string;
  bankName: string;
  address: string;
  phone: string;
}

export interface GoldOfficesSnapshot {
  title: string;
  url: string;
  updatedAt?: string;
  fetchedAt: string;
  rows: GoldOffice[];
}

export interface GoldBalance {
  ordinal?: string;
  region: string;
  bankName: string;
  total: number;
  gram5: number;
  gram10: number;
  gram20: number;
  gram50: number;
  gram100: number;
}

export interface GoldBalanceSnapshot {
  title: string;
  url: string;
  pageDate?: string;
  updatedAt?: string;
  fetchedAt: string;
  rows: GoldBalance[];
}

export interface KnowledgeChunk {
  id: string;
  title: string;
  kind: SourceKind;
  text: string;
  file?: string;
  sheet?: string;
  url?: string;
  page?: number;
  rowStart?: number;
  rowEnd?: number;
  tags: string[];
}

export interface KnowledgeIndex {
  generatedAt: string;
  chunks: KnowledgeChunk[];
  documents: Array<{
    title: string;
    kind: SourceKind;
    file?: string;
    url?: string;
    chunkCount: number;
    notes?: string;
  }>;
}

export interface AssistantMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AskRequest {
  question: string;
  language: Language;
  history?: AssistantMessage[];
}

export interface AskResponse {
  answer: string;
  language: Language;
  citations: Citation[];
  liveData: {
    prices?: GoldPricesSnapshot;
    offices?: GoldOfficesSnapshot;
    balance?: GoldBalanceSnapshot;
  };
  warnings: string[];
}
