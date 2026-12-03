import { describe, expect, it } from 'vitest';
import {
  getCoinDetails,
  getCoinTicker,
  getGlobalCryptoStats,
  InputError,
  listTopTickers,
  searchCryptoAssets,
} from '../src/core.js';
import { normalizeProtocolVersion } from '../src/worker.js';
import type { FetchText } from '../src/types.js';

const mockRoutes: Record<string, unknown> = {
  'https://api.coinpaprika.com/v1/global': {
    market_cap_usd: 2000000000000,
    volume_24h_usd: 150000000000,
    bitcoin_dominance_percentage: 54.2,
    cryptocurrencies_number: 13500,
    market_cap_change_24h: 1.8,
    volume_24h_change_24h: 12.4,
    market_cap_ath_value: 4800000000000,
    market_cap_ath_date: '2025-10-05T10:10:00Z',
    volume_24h_ath_value: 2461621335224,
    volume_24h_ath_date: '2022-03-26T03:05:00Z',
    last_updated: 1796300000,
  },
  'https://api.coinpaprika.com/v1/tickers/btc-bitcoin': {
    id: 'btc-bitcoin',
    name: 'Bitcoin',
    symbol: 'BTC',
    rank: 1,
    total_supply: 20120000,
    max_supply: 21000000,
    last_updated: '2026-12-03T12:00:00Z',
    quotes: {
      USD: {
        price: 51200.45,
        market_cap: 1030000000000,
        volume_24h: 42000000000,
        percent_change_1h: 0.3,
        percent_change_24h: 2.1,
        percent_change_7d: -1.4,
        ath_price: 125000,
        percent_from_price_ath: -59.04,
      },
    },
  },
  'https://api.coinpaprika.com/v1/tickers?limit=2': [
    {
      id: 'btc-bitcoin',
      name: 'Bitcoin',
      symbol: 'BTC',
      rank: 1,
      quotes: { USD: { price: 51200.45, market_cap: 1030000000000, volume_24h: 42000000000, percent_change_24h: 2.1 } },
    },
    {
      id: 'eth-ethereum',
      name: 'Ethereum',
      symbol: 'ETH',
      rank: 2,
      quotes: { USD: { price: 2950.12, market_cap: 355000000000, volume_24h: 18000000000, percent_change_24h: 1.5 } },
    },
  ],
  'https://api.coinpaprika.com/v1/search/?q=ethereum&limit=5': {
    currencies: [
      { id: 'eth-ethereum', name: 'Ethereum', symbol: 'ETH', rank: 2, type: 'coin', is_active: true },
    ],
    exchanges: [
      { id: 'binance', name: 'Binance', rank: 1 },
    ],
  },
  'https://api.coinpaprika.com/v1/coins/btc-bitcoin': {
    id: 'btc-bitcoin',
    name: 'Bitcoin',
    symbol: 'BTC',
    rank: 1,
    type: 'coin',
    is_active: true,
    open_source: true,
    org_structure: 'Decentralized',
    proof_type: 'Proof of Work',
    hash_algorithm: 'SHA256',
    started_at: '2009-01-03T00:00:00Z',
    development_status: 'Working product',
    description: 'Peer-to-peer electronic cash system.',
    whitepaper: { link: 'https://bitcoin.org/bitcoin.pdf' },
    tags: [{ name: 'Segwit' }, { name: 'Cryptocurrency' }],
    team: [{ name: 'Satoshi Nakamoto', position: 'Founder' }],
    links: {
      website: ['https://bitcoin.org/'],
      source_code: ['https://github.com/bitcoin/bitcoin'],
      explorer: ['https://blockchain.info/'],
    },
  },
};

const mockFetch: FetchText = async (url) => {
  const hit = mockRoutes[url];
  if (!hit) throw new Error(`HTTP 404 for ${url}`);
  return JSON.stringify(hit);
};

describe('coinpaprika-crypto-markets-mcp', () => {
  it('getGlobalCryptoStats parses global market cap and BTC dominance', async () => {
    const res = await getGlobalCryptoStats(mockFetch);
    expect(res.marketCapUsd).toBe(2000000000000);
    expect(res.bitcoinDominancePct).toBe(54.2);
    expect(res.summary).toContain('$2.00T');
  });

  it('getCoinTicker returns price, market cap, and 24h change', async () => {
    const res = await getCoinTicker(mockFetch, { coin_id: 'btc-bitcoin' });
    expect(res.symbol).toBe('BTC');
    expect(res.priceUsd).toBe(51200.45);
    expect(res.percentChange24h).toBe(2.1);
  });

  it('getCoinTicker rejects invalid coin_id characters', async () => {
    await expect(getCoinTicker(mockFetch, { coin_id: 'btc/bad!' })).rejects.toThrow(InputError);
  });

  it('listTopTickers returns top N coins in order', async () => {
    const res = await listTopTickers(mockFetch, { limit: 2 });
    expect(res.count).toBe(2);
    expect((res.tickers as any[])[0].id).toBe('btc-bitcoin');
    expect((res.tickers as any[])[1].id).toBe('eth-ethereum');
  });

  it('searchCryptoAssets returns currencies and exchanges', async () => {
    const res = await searchCryptoAssets(mockFetch, { query: 'ethereum', limit: 5 });
    expect((res.currencies as any[])[0].id).toBe('eth-ethereum');
    expect((res.exchanges as any[])[0].name).toBe('Binance');
  });

  it('searchCryptoAssets rejects blank query', async () => {
    await expect(searchCryptoAssets(mockFetch, { query: '   ' })).rejects.toThrow(InputError);
  });

  it('getCoinDetails extracts proof type, tags, team, and links', async () => {
    const res = await getCoinDetails(mockFetch, { coin_id: 'btc-bitcoin' });
    expect(res.proofType).toBe('Proof of Work');
    expect(res.openSource).toBe(true);
    expect(res.tags).toEqual(['Segwit', 'Cryptocurrency']);
    expect((res.links as any).website).toBe('https://bitcoin.org/');
  });

  it('getCoinDetails rejects empty coin_id', async () => {
    await expect(getCoinDetails(mockFetch, { coin_id: '' })).rejects.toThrow(InputError);
  });

  it('getCoinTicker propagates upstream 404 errors cleanly', async () => {
    await expect(getCoinTicker(mockFetch, { coin_id: 'nonexistent-coin' })).rejects.toThrow('HTTP 404');
  });

  it('getCoinDetails normalizes uppercase coin_id to lowercase', async () => {
    const res = await getCoinDetails(mockFetch, { coin_id: 'BTC-BITCOIN' });
    expect(res.id).toBe('btc-bitcoin');
  });

  it('normalizeProtocolVersion clamps future 2026-07-28 header down to SDK version', () => {
    const req = new Request('https://example.com/mcp', {
      method: 'POST',
      headers: { 'mcp-protocol-version': '2026-07-28' },
    });
    const norm = normalizeProtocolVersion(req);
    expect(norm.headers.get('mcp-protocol-version')).not.toBe('2026-07-28');
  });
});
