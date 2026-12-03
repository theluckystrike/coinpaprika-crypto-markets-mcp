# coinpaprika-crypto-markets-mcp

Live CoinPaprika global crypto market stats, coin tickers, market-cap rankings, asset search, and fundamental profiles over Model Context Protocol (MCP). Quant researchers, treasury analysts, and market-data workflows can inspect live pricing and fundamentals with zero API keys and zero sign-up. It connects right away.

## Hosted endpoint

Point any Streamable HTTP MCP client at the free hosted Cloudflare Worker endpoint.

```text
https://coinpaprika-crypto-markets-mcp.lipmichal.workers.dev/mcp
```

## Available tools

| Tool | Purpose |
| --- | --- |
| `get_global_crypto_stats` | Fetch total crypto market cap, 24h volume, BTC dominance, and ATH benchmarks |
| `get_coin_ticker` | Get live USD price, market cap, 24h volume, and 1h/24h/7d returns for a coin ID |
| `list_top_tickers` | List top cryptocurrencies ranked by market cap with live pricing and supply metrics |
| `search_crypto_assets` | Search CoinPaprika currencies and exchanges by name or symbol to find canonical IDs |
| `get_coin_details` | Retrieve consensus mechanism, open-source status, whitepaper, tags, team, and official links |

## Client configuration

Add the remote URL to Claude Desktop, Cursor, or VS Code MCP settings.

```json
{
  "mcpServers": {
    "coinpaprika-crypto-markets": {
      "url": "https://coinpaprika-crypto-markets-mcp.lipmichal.workers.dev/mcp"
    }
  }
}
```

## Run locally over stdio

You can also run the server locally on Node 20 or newer over stdio.

```bash
npm install
npm run build
npm start
```

## Compliance and reliability

Every upstream request queries `api.coinpaprika.com/v1/` with a polite `User-Agent` header (`mcpstamp-coinpaprika/1.0 (hello@mcpstamp.com)`) and automatic retry on transient network or 5xx errors. If CoinPaprika returns HTTP 402 or 429 on shared cloud egress IPs, the Worker falls back automatically to the keyless public CoinLore market API so responses stay live. Cloudflare edge caching applies only to HTTP 2xx responses, so upstream faults don't linger in cache. All five tools declare read-only, non-destructive, idempotent, open-world annotations, and the Worker negotiates protocol version `2026-07-28` down to the SDK version cleanly.

## More MCP Servers and Readiness Check

This server belongs to the public MCP directory maintained by MCPStamp and Zovo.

- [Free live-data MCP directory](https://www.mcpstamp.com/free-servers/) with hosted keyless endpoints and client setup guides.
- [Free MCP readiness checker](https://www.mcpstamp.com/check/) to score any MCP server for Claude, ChatGPT, and registry submission.
- [MCP Readiness Audit ($490)](https://www.mcpstamp.com/services/#audit) for teams shipping a production server who want a hands-on security, schema, and store review.
- [Zovo Pro MCP Bundle ($39 one-time)](https://mcp.zovo.one/buy/bundle?src=gh.coinpaprika-crypto-markets-mcp) with hosted commercial servers and priority endpoints.
