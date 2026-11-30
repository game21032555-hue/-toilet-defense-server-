# Toilet Defense V26 — Server

## Deploy on Railway (new service; not the old Render service)
1. Create a GitHub account and a new **private** repository named `toilet-defense-v26-server`.
2. Upload `server.js`, `package.json`, and this README to the repository root.
3. Open https://railway.app/ and sign in with GitHub.
4. Choose **New Project → Deploy from GitHub repo**, then select `toilet-defense-v26-server`.
5. Railway installs dependencies from `package.json` and runs `npm start`.
6. In the service settings, add a public domain (Networking → Generate Domain).
7. Copy the generated domain. The game needs a secure WebSocket address: change `https://` to `wss://`.
   Example: `https://your-app.up.railway.app` becomes `wss://your-app.up.railway.app`.
8. In Toilet Defense V26, open Online, paste the `wss://` address, connect, then choose a server or enter your friend's server number.

## Health check
Open `https://YOUR-DOMAIN/health`. It should return JSON with `ok:true`.

## Current scope and important limitations
- Rooms are created automatically and capped at 20 connected players.
- Server list, join-by-number, movement sync, chat, and the existing lobby room/match relay are supported.
- The server process is in-memory: a redeploy/restart clears rooms and disconnects players.
- Account authentication, persistent cloud saves, secure inventory ownership, fully atomic unit trading, and cross-server friend invites are not implemented yet. The V26 APK currently disables the old offline code-trading method rather than pretending it is a secure online trade.
- Do not publish admin credentials or private account data in this repository.
