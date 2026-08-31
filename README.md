# Next Anime Consumet Backend

Small Node/Express service for `@consumet/extensions@1.8.8`. It keeps provider scraping off the Next.js host and provides fallback providers.

## Local
```bash
npm install
npm start
```

Health: `/health`

## Render
Create a **Web Service** from this repository. Build Command: `npm install`. Start Command: `npm start`. No database or environment variables are required. Render's current free web services are suitable for testing but spin down after 15 minutes of inactivity.

## API
- `GET /health`
- `GET /api/provider/info?title=...`
- `GET /api/provider/search?q=...`
- `GET /api/provider/watch?episodeId=...`
