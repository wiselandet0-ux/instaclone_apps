const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = Number(process.env.PORT || 3000);
const ROOT = __dirname;
const types = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "application/javascript; charset=utf-8", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".mp4": "video/mp4" };

http.createServer((req, res) => {
  if (req.url.startsWith("/api/")) {
    const proxy = http.request({ hostname: "localhost", port: 5000, path: req.url, method: req.method, headers: req.headers }, (apiResponse) => {
      res.writeHead(apiResponse.statusCode || 502, apiResponse.headers);
      apiResponse.pipe(res);
    });
    proxy.on("error", () => res.writeHead(503, { "Content-Type": "application/json" }).end(JSON.stringify({ error: "Backend offline" })));
    req.pipe(proxy);
    return;
  }
  const requestPath = decodeURIComponent(new URL(req.url, `http://${req.headers.host}`).pathname);
  const filePath = path.normalize(path.join(ROOT, requestPath === "/" || !path.extname(requestPath) ? "index.html" : requestPath));
  if (!filePath.startsWith(ROOT)) return res.writeHead(403).end("Forbidden");
  fs.readFile(filePath, (error, data) => {
    if (error) return res.writeHead(404).end("Not found");
    res.writeHead(200, { "Content-Type": types[path.extname(filePath).toLowerCase()] || "application/octet-stream", "Cache-Control": "no-store" });
    res.end(data);
  });
}).listen(PORT, () => console.log(`Frontend running at http://localhost:${PORT}`));
