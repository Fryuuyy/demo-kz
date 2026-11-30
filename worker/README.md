# CSDEMO analysis worker

Separate long-running CS2 demo analysis service. Deploy as a Render Docker Web Service with root directory worker.

Current scope: accepts uncompressed .dem files and extracts real player_death events with @laihoe/demoparser2. It does not yet decompress .zst/.gz/.bz2, extract voice, or render MP4. The API reports these limitations honestly.

Set WORKER_SECRET on Render. Set DEMO_WORKER_URL and DEMO_WORKER_SECRET in Vercel after deployment.

Endpoints: GET /health; POST /analyze with multipart field demo and X-Worker-Secret header.