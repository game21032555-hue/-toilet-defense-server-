# Toilet Defense V26 Auth Server

## Deploy on Railway
1. Push `server.js`, `package.json`, and this README to the GitHub repository.
2. In Railway, set **Start Command** to `npm start` if it is not detected automatically.
3. Add a Railway Volume mounted at `/data` so accounts persist across redeploys.
4. Add Variables:
   - `DATA_FILE=/data/users.json`
   - `DEVELOPER_PASSWORD` = a private numeric password with at least 9 digits (do not put it in GitHub or APK)
   - `DEVELOPER_SALT` = a long random private value
5. Redeploy and check `/health`.

## Account behavior
- First login with a new username registers it.
- Later logins verify the password.
- Usernames are globally unique, case-insensitive, 3–14 characters, letters/numbers/underscore.
- Passwords are numeric and at least 9 digits.
- `gameGMTTD` is reserved for the single developer account and authenticated against Railway environment variables.
- Guest sessions are temporary and get unique guest display names.

## Important
The JSON database is stored at `DATA_FILE`. Without a persistent Railway Volume, accounts may be lost when the service is recreated. Keep `DEVELOPER_PASSWORD` private. The current developer panel supports server-broadcast event announcements and validates model JSON input; a full visual model editor and permanent model catalog are not included yet.
