# Trader

The private MZS workspace is served from /admin/workspaces/crypto-trader. Source files under ui are served as gzip/base64 rows in mzs_trader_files after the active profile and ownership checks. Keep owner_id fixed when updating assets. Verify revision and payload hash before and after deployment.

The Vercel hourly job reads only public markets at minute 03. Ticket decisions require a separate owner session and fresh quotes. No real trades. Only the server can call the snapshot and advance functions. They must be installed before deployment. Both desk and archive move in one transaction. Never initialize or overwrite them on error. Keep the optional personal read-only connection isolated.

The independent 30-day study uses scripts/trader/trial.mjs to project the confirmed journal into proef30.json. Run check.mjs on an owner-free snapshot to verify health. Neither script needs an access token.

## Solana growth and exit research (B2 / B3)

Only the authenticated hourly process writes `desk.obs.discovery`. It reuses the
existing GeckoTerminal pool snapshots and the public Bitvavo ticker response.
No connection to the personal account, trial journal, tickets or real orders.
A sample is a pool and its initial observation hour, not a unique token.

* B2 screens at least USD 1,000 liquidity, USD 100 hourly volume and three
  distinct sellers at both observations. At +1h it requires a higher USD
  price and retention of at least 80% of the first liquidity. Address, mint
  and creation time must match. These are research thresholds only.
* B3 estimates separate €10, €25 and €50 round trips without funding them.
  Immediate tests of initial candidates are diagnostics only. Delayed tests
  buy at confirmation, not at discovery. Exit checks use +24h and +168h from
  discovery. Each uses independent balanced constant-product reserves,
  assumed 1% plus €0.05 on each leg, USDC/EUR ask then bid as a USD proxy.
  These are scenarios, not quotes. Token controls, taxes and MEV are unknown.
* Keep pending entries for at most seven days, rolling details for the most
  recent 24 per horizon and cumulative counts. Missing outcomes are separate
  from gains and losses. Do not re-enter, backfill orders or mark missing as zero.
  Monitored pools never become eligible for tickets.
* Run `node --test tests/trader*.test.mjs`. Deploy the owner UI assets as one
  version-checked transaction using the same owner as index.html.
