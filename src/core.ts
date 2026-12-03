// Core business logic for CoinPaprika crypto market data with automatic zero-key CoinLore fallback on HTTP 402/429.
import type { FetchText } from './types.js';

export const REPO = 'coinpaprika-crypto-markets-mcp';
export const BUNDLE_URL = `https://mcp.zovo.one/buy/bundle?src=gh.${REPO}`;
export const CHECK_URL = 'https://www.mcpstamp.com/check/';
export const SERVICES_URL = 'https://www.mcpstamp.com/services/#audit';
export const FREE_SERVERS_URL = 'https://www.mcpstamp.com/free-servers/';

const API_BASE = 'https://api.coinpaprika.com/v1';
const COINLORE_BASE = 'https://api.coinlore.net/api';

export class InputError extends Error {}

function cleanCoinId(raw: string): string {
  const s = raw.trim().toLowerCase();
  if (!s) throw new InputError('coin_id is required (e.g. "btc-bitcoin", "eth-ethereum").');
  if (!/^[a-z0-9-]+$/.test(s)) {
    throw new InputError(`coin_id "${raw}" contains unsupported characters. Use CoinPaprika IDs like "btc-bitcoin" or "eth-ethereum".`);
  }
  return s;
}

function fmtUsd(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return 'n/a';
  const abs = Math.abs(n);
  if (abs >= 1e12) return `$${(n / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  if (abs >= 1) return `$${n.toFixed(2)}`;
  return `$${n.toFixed(6)}`;
}

function parseJson<T>(raw: string, ctx: string): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new Error(`Invalid JSON (${ctx}).`);
  }
}

function isQuotaOrBlock(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e);
  return /HTTP (402|403|429)/.test(msg);
}

function num(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function shapeTicker(t: Record<string, any>) {
  const usd = t.quotes?.USD ?? {};
  return {
    id: t.id ?? null,
    name: t.name ?? null,
    symbol: t.symbol ?? null,
    rank: t.rank ?? null,
    priceUsd: typeof usd.price === 'number' ? Number(usd.price.toFixed(usd.price >= 1 ? 2 : 6)) : null,
    marketCapUsd: typeof usd.market_cap === 'number' ? Math.round(usd.market_cap) : null,
    volume24hUsd: typeof usd.volume_24h === 'number' ? Math.round(usd.volume_24h) : null,
    percentChange1h: typeof usd.percent_change_1h === 'number' ? usd.percent_change_1h : null,
    percentChange24h: typeof usd.percent_change_24h === 'number' ? usd.percent_change_24h : null,
    percentChange7d: typeof usd.percent_change_7d === 'number' ? usd.percent_change_7d : null,
    athPriceUsd: typeof usd.ath_price === 'number' ? Number(usd.ath_price.toFixed(usd.ath_price >= 1 ? 2 : 6)) : null,
    percentFromAth: typeof usd.percent_from_price_ath === 'number' ? usd.percent_from_price_ath : null,
    totalSupply: t.total_supply ?? null,
    maxSupply: t.max_supply ?? null,
    lastUpdated: t.last_updated ?? null,
  };
}

function shapeCoinLoreTicker(c: Record<string, any>) {
  const price = num(c.price_usd);
  const mcap = num(c.market_cap_usd);
  const vol = num(c.volume24);
  const sym = String(c.symbol ?? '').toLowerCase();
  const nameid = String(c.nameid ?? '').toLowerCase();
  return {
    id: sym && nameid ? `${sym}-${nameid}` : String(c.id ?? ''),
    coinLoreId: String(c.id ?? ''),
    name: c.name ?? null,
    symbol: c.symbol ?? null,
    rank: num(c.rank),
    priceUsd: price != null ? Number(price.toFixed(price >= 1 ? 2 : 6)) : null,
    marketCapUsd: mcap != null ? Math.round(mcap) : null,
    volume24hUsd: vol != null ? Math.round(vol) : null,
    percentChange1h: num(c.percent_change_1h),
    percentChange24h: num(c.percent_change_24h),
    percentChange7d: num(c.percent_change_7d),
    athPriceUsd: null,
    percentFromAth: null,
    totalSupply: num(c.tsupply),
    maxSupply: num(c.msupply),
    lastUpdated: new Date().toISOString(),
  };
}

async function fetchCoinLoreTop(fetchText: FetchText, limit = 100): Promise<Array<Record<string, any>>> {
  const raw = await fetchText(`${COINLORE_BASE}/tickers/?start=0&limit=${limit}`, { cacheTtl: 120 });
  const parsed = parseJson<{ data?: Array<Record<string, any>> }>(raw, 'coinlore/tickers');
  return Array.isArray(parsed.data) ? parsed.data : [];
}

function matchCoinLoreCoin(list: Array<Record<string, any>>, id: string): Record<string, any> | undefined {
  const parts = id.split('-');
  const symGuess = parts[0] ?? id;
  const nameGuess = parts.slice(1).join('-') || id;
  return (
    list.find((c) => `${String(c.symbol ?? '').toLowerCase()}-${String(c.nameid ?? '').toLowerCase()}` === id) ??
    list.find((c) => String(c.nameid ?? '').toLowerCase() === nameGuess || String(c.nameid ?? '').toLowerCase() === id) ??
    list.find((c) => String(c.symbol ?? '').toLowerCase() === symGuess) ??
    list.find((c) => String(c.id ?? '') === id)
  );
}

export async function getGlobalCryptoStats(
  fetchText: FetchText
): Promise<Record<string, unknown> & { summary: string }> {
  try {
    const raw = await fetchText(`${API_BASE}/global`, { cacheTtl: 120 });
    const d = parseJson<Record<string, any>>(raw, 'global');
    const summary = `Global crypto market cap is ${fmtUsd(d.market_cap_usd)} (24h volume ${fmtUsd(d.volume_24h_usd)}, BTC dominance ${d.bitcoin_dominance_percentage ?? 'n/a'}%, ${d.cryptocurrencies_number ?? 0} tracked assets).`;
    return {
      summary,
      source: 'coinpaprika',
      marketCapUsd: d.market_cap_usd ?? null,
      volume24hUsd: d.volume_24h_usd ?? null,
      bitcoinDominancePct: d.bitcoin_dominance_percentage ?? null,
      cryptocurrenciesNumber: d.cryptocurrencies_number ?? null,
      marketCapChange24hPct: d.market_cap_change_24h ?? null,
      volume24hChange24hPct: d.volume_24h_change_24h ?? null,
      marketCapAthValueUsd: d.market_cap_ath_value ?? null,
      marketCapAthDate: d.market_cap_ath_date ?? null,
      volume24hAthValueUsd: d.volume_24h_ath_value ?? null,
      volume24hAthDate: d.volume_24h_ath_date ?? null,
      lastUpdated: typeof d.last_updated === 'number' ? new Date(d.last_updated * 1000).toISOString() : null,
    };
  } catch (e) {
    if (!isQuotaOrBlock(e)) throw e;
    const raw = await fetchText(`${COINLORE_BASE}/global/`, { cacheTtl: 120 });
    const arr = parseJson<Array<Record<string, any>>>(raw, 'coinlore/global');
    const g = arr[0] ?? {};
    const mcap = num(g.total_mcap);
    const vol = num(g.total_volume);
    const btcD = num(g.btc_d);
    const count = num(g.coins_count);
    const summary = `Global crypto market cap is ${fmtUsd(mcap)} (24h volume ${fmtUsd(vol)}, BTC dominance ${btcD ?? 'n/a'}%, ${count ?? 0} tracked assets).`;
    return {
      summary,
      source: 'coinlore-fallback',
      marketCapUsd: mcap != null ? Math.round(mcap) : null,
      volume24hUsd: vol != null ? Math.round(vol) : null,
      bitcoinDominancePct: btcD,
      ethereumDominancePct: num(g.eth_d),
      cryptocurrenciesNumber: count,
      marketCapChange24hPct: num(g.mcap_change),
      volume24hChange24hPct: num(g.volume_change),
      marketCapAthValueUsd: num(g.mcap_ath),
      volume24hAthValueUsd: num(g.volume_ath),
      lastUpdated: new Date().toISOString(),
    };
  }
}

export async function getCoinTicker(
  fetchText: FetchText,
  args: { coin_id: string }
): Promise<Record<string, unknown> & { summary: string }> {
  const id = cleanCoinId(args.coin_id);
  try {
    const raw = await fetchText(`${API_BASE}/tickers/${encodeURIComponent(id)}`, { cacheTtl: 120 });
    const t = parseJson<Record<string, any>>(raw, `tickers/${id}`);
    const shaped = shapeTicker(t);
    const changeStr = shaped.percentChange24h != null ? `${shaped.percentChange24h >= 0 ? '+' : ''}${shaped.percentChange24h}%` : 'n/a';
    const summary = `${shaped.name} (${shaped.symbol}, rank #${shaped.rank}) trades at ${fmtUsd(shaped.priceUsd)} (${changeStr} 24h), market cap ${fmtUsd(shaped.marketCapUsd)}, 24h volume ${fmtUsd(shaped.volume24hUsd)}.`;
    return { summary, source: 'coinpaprika', ...shaped };
  } catch (e) {
    if (!isQuotaOrBlock(e)) throw e;
    const list = await fetchCoinLoreTop(fetchText, 100);
    const hit = matchCoinLoreCoin(list, id);
    if (!hit) throw new InputError(`Coin "${id}" was not found in the live top-100 fallback catalog.`);
    const shaped = shapeCoinLoreTicker(hit);
    const changeStr = shaped.percentChange24h != null ? `${shaped.percentChange24h >= 0 ? '+' : ''}${shaped.percentChange24h}%` : 'n/a';
    const summary = `${shaped.name} (${shaped.symbol}, rank #${shaped.rank}) trades at ${fmtUsd(shaped.priceUsd)} (${changeStr} 24h), market cap ${fmtUsd(shaped.marketCapUsd)}, 24h volume ${fmtUsd(shaped.volume24hUsd)}.`;
    return { summary, source: 'coinlore-fallback', ...shaped };
  }
}

export async function listTopTickers(
  fetchText: FetchText,
  args: { limit?: number }
): Promise<Record<string, unknown> & { summary: string }> {
  const limit = Math.min(Math.max(args.limit ?? 20, 1), 100);
  try {
    const raw = await fetchText(`${API_BASE}/tickers?limit=${limit}`, { cacheTtl: 120 });
    const list = parseJson<Array<Record<string, any>>>(raw, 'tickers');
    const tickers = list.slice(0, limit).map(shapeTicker);
    const leader = tickers[0];
    const summary = leader
      ? `Returned top ${tickers.length} crypto tickers by rank. #1 is ${leader.name} (${leader.symbol}) at ${fmtUsd(leader.priceUsd)} (market cap ${fmtUsd(leader.marketCapUsd)}).`
      : 'No crypto tickers returned.';
    return { summary, source: 'coinpaprika', count: tickers.length, tickers };
  } catch (e) {
    if (!isQuotaOrBlock(e)) throw e;
    const list = await fetchCoinLoreTop(fetchText, limit);
    const tickers = list.slice(0, limit).map(shapeCoinLoreTicker);
    const leader = tickers[0];
    const summary = leader
      ? `Returned top ${tickers.length} crypto tickers by rank. #1 is ${leader.name} (${leader.symbol}) at ${fmtUsd(leader.priceUsd)} (market cap ${fmtUsd(leader.marketCapUsd)}).`
      : 'No crypto tickers returned.';
    return { summary, source: 'coinlore-fallback', count: tickers.length, tickers };
  }
}

export async function searchCryptoAssets(
  fetchText: FetchText,
  args: { query: string; limit?: number }
): Promise<Record<string, unknown> & { summary: string }> {
  const q = args.query.trim();
  if (!q) throw new InputError('query is required to search crypto assets.');
  const limit = Math.min(Math.max(args.limit ?? 10, 1), 50);

  try {
    const raw = await fetchText(`${API_BASE}/search/?q=${encodeURIComponent(q)}&limit=${limit}`, { cacheTtl: 300 });
    const data = parseJson<Record<string, any>>(raw, 'search');
    const currencies = (Array.isArray(data.currencies) ? data.currencies : []).slice(0, limit).map((c: any) => ({
      id: c.id ?? null,
      name: c.name ?? null,
      symbol: c.symbol ?? null,
      rank: c.rank ?? null,
      type: c.type ?? null,
      isActive: Boolean(c.is_active),
    }));
    const exchanges = (Array.isArray(data.exchanges) ? data.exchanges : []).slice(0, 5).map((e: any) => ({
      id: e.id ?? null,
      name: e.name ?? null,
      rank: e.rank ?? null,
    }));
    const top = currencies[0];
    const summary = top
      ? `Found ${currencies.length} currency matches and ${exchanges.length} exchange matches for "${q}". Top match: ${top.name} (${top.symbol}, id "${top.id}").`
      : `No crypto assets matched "${q}".`;
    return { summary, source: 'coinpaprika', query: q, currencies, exchanges };
  } catch (e) {
    if (!isQuotaOrBlock(e)) throw e;
    const list = await fetchCoinLoreTop(fetchText, 100);
    const needle = q.toLowerCase();
    const matched = list
      .filter(
        (c) =>
          String(c.name ?? '').toLowerCase().includes(needle) ||
          String(c.symbol ?? '').toLowerCase().includes(needle) ||
          String(c.nameid ?? '').toLowerCase().includes(needle)
      )
      .slice(0, limit)
      .map((c) => {
        const shaped = shapeCoinLoreTicker(c);
        return {
          id: shaped.id,
          name: shaped.name,
          symbol: shaped.symbol,
          rank: shaped.rank,
          type: 'coin',
          isActive: true,
        };
      });
    const top = matched[0];
    const summary = top
      ? `Found ${matched.length} currency matches for "${q}". Top match: ${top.name} (${top.symbol}, id "${top.id}").`
      : `No crypto assets matched "${q}".`;
    return { summary, source: 'coinlore-fallback', query: q, currencies: matched, exchanges: [] };
  }
}

export async function getCoinDetails(
  fetchText: FetchText,
  args: { coin_id: string }
): Promise<Record<string, unknown> & { summary: string }> {
  const id = cleanCoinId(args.coin_id);
  try {
    const raw = await fetchText(`${API_BASE}/coins/${encodeURIComponent(id)}`, { cacheTtl: 600 });
    const c = parseJson<Record<string, any>>(raw, `coins/${id}`);
    const tags = Array.isArray(c.tags) ? c.tags.slice(0, 10).map((t: any) => t.name).filter(Boolean) : [];
    const team = Array.isArray(c.team)
      ? c.team.slice(0, 10).map((m: any) => ({ name: m.name ?? null, position: m.position ?? null }))
      : [];
    const links =
      c.links && typeof c.links === 'object'
        ? {
            website: Array.isArray(c.links.website) ? c.links.website[0] ?? null : null,
            sourceCode: Array.isArray(c.links.source_code) ? c.links.source_code[0] ?? null : null,
            explorer: Array.isArray(c.links.explorer) ? c.links.explorer[0] ?? null : null,
          }
        : {};
    const summary = `${c.name ?? id} (${c.symbol ?? 'n/a'}, rank #${c.rank ?? 'n/a'}) is an ${c.is_active ? 'active' : 'inactive'} ${c.type ?? 'crypto'} asset (${c.proof_type ?? 'consensus n/a'}, open source: ${Boolean(c.open_source)}).`;
    return {
      summary,
      source: 'coinpaprika',
      id: c.id ?? id,
      name: c.name ?? null,
      symbol: c.symbol ?? null,
      rank: c.rank ?? null,
      type: c.type ?? null,
      isActive: Boolean(c.is_active),
      openSource: Boolean(c.open_source),
      orgStructure: c.org_structure ?? null,
      proofType: c.proof_type ?? null,
      hashAlgorithm: c.hash_algorithm ?? null,
      startedAt: c.started_at ?? null,
      developmentStatus: c.development_status ?? null,
      description: typeof c.description === 'string' ? c.description.slice(0, 600) : null,
      whitepaperUrl: c.whitepaper?.link ?? null,
      tags,
      team,
      links,
    };
  } catch (e) {
    if (!isQuotaOrBlock(e)) throw e;
    const list = await fetchCoinLoreTop(fetchText, 100);
    const hit = matchCoinLoreCoin(list, id);
    if (!hit) throw new InputError(`Coin "${id}" was not found in the live top-100 fallback catalog.`);
    const shaped = shapeCoinLoreTicker(hit);
    let topMarkets: Array<{ exchange: string; pair: string; priceUsd: number | null; volumeUsd: number | null }> = [];
    try {
      const mRaw = await fetchText(`${COINLORE_BASE}/coin/markets/?id=${encodeURIComponent(shaped.coinLoreId)}`, { cacheTtl: 300 });
      const mList = parseJson<Array<Record<string, any>>>(mRaw, 'coinlore/markets');
      topMarkets = mList.slice(0, 5).map((m) => ({
        exchange: String(m.name ?? ''),
        pair: `${m.base ?? ''}/${m.quote ?? ''}`,
        priceUsd: num(m.price_usd),
        volumeUsd: num(m.volume_usd) != null ? Math.round(num(m.volume_usd) as number) : null,
      }));
    } catch {
      // Optional markets enrichment
    }
    const summary = `${shaped.name} (${shaped.symbol}, rank #${shaped.rank}) is an active crypto asset trading at ${fmtUsd(shaped.priceUsd)} with market cap ${fmtUsd(shaped.marketCapUsd)} across ${topMarkets.length} top reported markets.`;
    return {
      summary,
      source: 'coinlore-fallback',
      id: shaped.id,
      name: shaped.name,
      symbol: shaped.symbol,
      rank: shaped.rank,
      type: 'coin',
      isActive: true,
      priceUsd: shaped.priceUsd,
      marketCapUsd: shaped.marketCapUsd,
      totalSupply: shaped.totalSupply,
      maxSupply: shaped.maxSupply,
      topMarkets,
    };
  }
}
