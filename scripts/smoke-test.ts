import { getGoldBalance, getGoldOffices, getGoldPrices } from '../src/server/cbu.js';
import { loadKnowledgeIndex, searchKnowledge } from '../src/server/knowledge.js';

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const index = loadKnowledgeIndex();
assert(index.chunks.length > 20, 'Expected generated knowledge chunks.');
assert(searchKnowledge('412 qaytarib sotib olish narxi', 5).length > 0, 'Expected 412 regulation retrieval result.');

const prices = await getGoldPrices();
assert(prices.rows.length === 5, 'Expected five CBU gold price rows.');
assert(prices.rows.every((row) => row.salePriceUzs > 0), 'Expected positive sale prices.');

const offices = await getGoldOffices();
assert(offices.rows.length > 20, 'Expected CBU office rows.');

const balance = await getGoldBalance();
assert(balance.rows.length > 20, 'Expected CBU balance rows.');
assert(balance.rows.reduce((sum, row) => sum + row.total, 0) > 0, 'Expected positive CBU balance total.');

console.log('Smoke test passed', {
  chunks: index.chunks.length,
  prices: prices.rows.length,
  offices: offices.rows.length,
  balance: balance.rows.length
});
