# Persistent Junnu signaling server

This deployment keeps Junnu 1:1 media peer-to-peer while moving Junnu HTTP
signaling, WebSocket signaling, snapshots, shared files, and LiveKit token
minting onto a long-lived Node host. The Vercel frontend keeps serving all
other APIs.

The public reverse proxy only exposes:

- `/api/junnu/*`
- `/junnu-ws`
- `/junnu-snapshots/*`
- `/healthz`

## Requirements

- A Linux VPS with Docker and Docker Compose.
- A public subdomain whose A/AAAA record points to the VPS.
- Inbound ports 80 and 443 (Caddy obtains the HTTPS certificate).
- The VPS can reach the production PostgreSQL database (usually Supabase).
- The same `DATABASE_URL`, `LIVEKIT_*`, and token-signing secret values used by
  the Vercel deployment.

## Deploy

1. Authorize the deployment SSH key for a sudo-capable VPS user.
2. Point the subdomain at the VPS. The default in Compose is
   `junnu.crablearn.co.in`.
3. Install Docker and the Compose plugin (Ubuntu example):

   ```bash
   curl -fsSL https://get.docker.com | sudo sh
   sudo usermod -aG docker "$USER"
   ```

4. Put the repository on the VPS (clone it with the account's GitHub access, or
   upload it from the development machine).
5. Create the server environment file:

   ```bash
   cp deploy/signaling.env.example .env.signaling
   chmod 600 .env.signaling
   # Fill in DATABASE_URL, LIVEKIT_*, and JUNNU_TOKEN_SECRET/CRON_SECRET.
   ```

6. Build and start:

   ```bash
   docker compose --env-file .env.signaling -f docker-compose.signaling.yml up -d --build
   docker compose --env-file .env.signaling -f docker-compose.signaling.yml ps
   ```

7. Verify:

   ```bash
   curl -fsS "https://junnu.crablearn.co.in/healthz"
   ```

8. In Vercel Production, set:

   ```text
   VITE_JUNNU_API_BASE_URL=https://junnu.crablearn.co.in
   ```

   Redeploy the frontend. The browser will use Junnu API/WebSocket/snapshot
   traffic on the VPS and keep the rest of the API on Vercel.

9. Verify Junnu room tokens and then run the controlled scale test:

   ```bash
   LOAD_BASE_URL=https://junnu.crablearn.co.in \
   LOAD_IDENTIFIER=... LOAD_PASSWORD=... LOAD_ROLE=supervisor \
   LOAD_ROOMS=201 LOAD_ROOM_START=970001 LOAD_DURATION_SEC=10 \
   node scripts/junnu-ws-load.mjs
   ```

## Persistence and operations

- Shared files and board snapshots are stored in the `signaling_snapshots`
  Docker volume, so they survive container restarts.
- Caddy automatically handles TLS certificates and WebSocket upgrades.
- The server advertises WebSocket signaling whenever it is not running on
  Vercel. Set `JUNNU_WS_SIGNALING=0` only to force polling.
- A single signaling instance is preferred so WebSocket signaling and polling
  stay consistent without an extra publish/subscribe bus. Durable PostgreSQL
  polling still acts as the fallback.
- Remove the temporary deployment SSH key from the VPS after the deployment is
  verified.
