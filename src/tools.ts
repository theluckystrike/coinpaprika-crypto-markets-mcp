// Tool registry shared by the stdio and Cloudflare Worker entries.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  getCoinDetails,
  getCoinTicker,
  getGlobalCryptoStats,
  InputError,
  listTopTickers,
  REPO,
  searchCryptoAssets,
} from './core.js';
import type { FetchText } from './types.js';

export const VERSION = '1.0.0';

export const META = {
  alias: 'coinpaprika-crypto-markets',
  metaDescription:
    'Live CoinPaprika global crypto market stats, coin tickers, rankings, asset search, and fundamental profiles over MCP.',
  intro:
    'Live CoinPaprika crypto market intelligence for trading desks, portfolio monitors, and research analysts.',
};

export const TOOL_INFO = [
  {
    name: 'get_global_crypto_stats',
    blurb: 'Fetch global crypto market cap, 24h volume, BTC dominance, ATH benchmarks, and tracked asset count.',
  },
  {
    name: 'get_coin_ticker',
    blurb: 'Get live USD price, market cap, 24h volume, 1h/24h/7d changes, and ATH distance for a coin ID.',
  },
  {
    name: 'list_top_tickers',
    blurb: 'List top cryptocurrencies by market rank with live USD pricing, volume, and supply metrics.',
  },
  {
    name: 'search_crypto_assets',
    blurb: 'Search CoinPaprika currencies and exchanges by name or symbol to discover canonical coin IDs.',
  },
  {
    name: 'get_coin_details',
    blurb: 'Retrieve fundamental metadata including consensus proof type, open-source status, tags, team, and links.',
  },
];

const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true } as const;

function ok(data: Record<string, unknown> & { summary: string }) {
  return {
    content: [{ type: 'text' as const, text: `${data.summary}\n\n${JSON.stringify(data, null, 2)}` }],
    structuredContent: data,
  };
}

function fail(e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  return {
    isError: true,
    content: [{ type: 'text' as const, text: `${e instanceof InputError ? 'Error' : 'Upstream CoinPaprika API error'}: ${msg}` }],
  };
}

const wrap = <A>(fn: (a: A) => Promise<Record<string, unknown> & { summary: string }>) => async (a: A) => {
  try {
    return ok(await fn(a));
  } catch (e) {
    return fail(e);
  }
};

export function createServer(fetchText: FetchText): McpServer {
  const server = new McpServer({ name: REPO, version: VERSION });

  server.registerTool(
    'get_global_crypto_stats',
    {
      title: 'Get global cryptocurrency market statistics',
      description: 'Fetch live total crypto market cap, 24-hour volume, Bitcoin dominance, all-time high benchmarks, and active coin counts.',
      inputSchema: {},
      annotations: { title: 'Get global cryptocurrency market statistics', ...RO },
    },
    wrap(() => getGlobalCryptoStats(fetchText))
  );

  server.registerTool(
    'get_coin_ticker',
    {
      title: 'Get live cryptocurrency ticker',
      description: 'Fetch live USD price, market cap, 24h volume, percentage changes, and supply for a CoinPaprika coin ID.',
      inputSchema: {
        coin_id: z.string().min(1).describe('CoinPaprika coin ID (e.g. "btc-bitcoin", "eth-ethereum", "sol-solana").'),
      },
      annotations: { title: 'Get live cryptocurrency ticker', ...RO },
    },
    wrap((a: any) => getCoinTicker(fetchText, a))
  );

  server.registerTool(
    'list_top_tickers',
    {
      title: 'List top cryptocurrency tickers',
      description: 'List top cryptocurrencies ranked by market capitalization with live prices, volumes, and 24h/7d returns.',
      inputSchema: {
        limit: z.number().int().min(1).max(100).optional().describe('Maximum tickers to return (default 20, max 100).'),
      },
      annotations: { title: 'List top cryptocurrency tickers', ...RO },
    },
    wrap((a: any) => listTopTickers(fetchText, a))
  );

  server.registerTool(
    'search_crypto_assets',
    {
      title: 'Search crypto currencies and exchanges',
      description: 'Search CoinPaprika for coins, tokens, and exchanges by name or ticker symbol to resolve CoinPaprika IDs.',
      inputSchema: {
        query: z.string().min(1).describe('Search term such as "ethereum", "solana", or "chainlink".'),
        limit: z.number().int().min(1).max(50).optional().describe('Maximum currency matches to return (default 10).'),
      },
      annotations: { title: 'Search crypto currencies and exchanges', ...RO },
    },
    wrap((a: any) => searchCryptoAssets(fetchText, a))
  );

  server.registerTool(
    'get_coin_details',
    {
      title: 'Get cryptocurrency fundamental details',
      description: 'Fetch fundamental coin profile including consensus mechanism, open-source status, launch date, whitepaper, tags, team, and official links.',
      inputSchema: {
        coin_id: z.string().min(1).describe('CoinPaprika coin ID (e.g. "btc-bitcoin", "eth-ethereum").'),
      },
      annotations: { title: 'Get cryptocurrency fundamental details', ...RO },
    },
    wrap((a: any) => getCoinDetails(fetchText, a))
  );

  return server;
}
