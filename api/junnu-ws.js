import http from "node:http";
import { attachJunnuWs } from "../server/junnuWs.js";

const server = http.createServer((_request, response) => {
  response.statusCode = 426;
  response.setHeader("Content-Type", "text/plain; charset=utf-8");
  response.end("WebSocket upgrade required.");
});

// Vercel serves this function at /api/junnu-ws. The legacy /junnu-ws rewrite
// also reaches this function, so let the function accept either upgrade path.
attachJunnuWs(server, { path: null });

export default server;
