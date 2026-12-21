# Trader

The private MZS workspace is served from /admin/workspaces/crypto-trader. Source files under ui are served as gzip/base64 rows in mzs_trader_files after the active profile and ownership checks. Keep owner_id fixed when updating assets. Verify revision and payload hash before and after deployment.

The Vercel hourly job reads only public markets at minute 03. Ticket decisions require a separate owner session and fresh quotes. No real trades. Only the server can call the snapshot and advance functions. They must be installed before deployment. Both desk and archive move in one transaction. Never initialize or overwrite them on error. Keep the optional personal read-only connection isolated.

The independent 30-day study uses scripts/trader/trial.mjs to project the confirmed journal into proef30.json. Run check.mjs on an owner-free snapshot to verify health. Neither script needs an access token.
