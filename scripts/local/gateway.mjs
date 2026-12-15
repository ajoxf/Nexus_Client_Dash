// LOCAL DEVELOPMENT ONLY. A tiny stand-in for Supabase's API gateway:
//   /auth/v1/*  -> GoTrue (auth server)      on 127.0.0.1:9999
//   /rest/v1/*  -> PostgREST (database API)  on 127.0.0.1:54331
// Logs method, route prefix and status only: never headers, bodies or query strings.
import http from "node:http";
import { readFileSync } from "node:fs";

const routes = [
  ["/auth/v1", 9999],
  ["/rest/v1", 54331],
];
const cors = {
  "access-control-allow-origin": "http://127.0.0.1:3000",
  "access-control-allow-credentials": "true",
  "access-control-allow-headers":
    "authorization, apikey, content-type, x-client-info, prefer, accept-profile, content-profile, range, x-supabase-api-version",
  "access-control-allow-methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS",
};

http
  .createServer((req, res) => {
    if (req.method === "OPTIONS") {
      res.writeHead(204, cors);
      return res.end();
    }
    // Email templates for the local auth server (served only on this local gateway).
    const tpl = /^\/templates\/(invite|recovery)\.html$/.exec(req.url);
    if (tpl) {
      res.writeHead(200, { "content-type": "text/html" });
      return res.end(readFileSync(new URL(`../../supabase/templates/${tpl[1]}.html`, import.meta.url)));
    }
    const match = routes.find(([prefix]) => req.url.startsWith(prefix + "/") || req.url === prefix);
    if (!match) {
      res.writeHead(404, cors);
      return res.end();
    }
    const [prefix, port] = match;
    const upstream = http.request(
      { host: "127.0.0.1", port, path: req.url.slice(prefix.length) || "/", method: req.method, headers: req.headers },
      (up) => {
        res.writeHead(up.statusCode ?? 502, { ...up.headers, ...cors });
        up.pipe(res);
        console.log(`${req.method} ${prefix} ${up.statusCode}`);
      },
    );
    upstream.on("error", () => {
      res.writeHead(502, cors);
      res.end();
    });
    req.pipe(upstream);
  })
  .listen(54321, "127.0.0.1", () => console.log("local gateway on 127.0.0.1:54321"));
