// Minimal path-style S3 stand-in for the local e2e run: PUT (incl. CopyObject), GET (Range), HEAD, DELETE, CORS.
// Stores objects in memory. Signatures are not checked. Local only (127.0.0.1:59999).
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const store = new Map(); // "bucket/key" -> { body, type, etag }
const seed = process.argv[2]; // optional: key=file to preload
if (seed) for (const pair of seed.split(",")) { const [k, f] = pair.split("="); const body = readFileSync(f); store.set(k, { body, type: "video/mp4", etag: `"${createHash("md5").update(body).digest("hex")}"` }); }

const cors = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET,PUT,HEAD,DELETE,OPTIONS", "access-control-allow-headers": "*", "access-control-expose-headers": "etag" };
createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  const key = decodeURIComponent(url.pathname.slice(1));
  console.log(req.method, key, req.headers.range ?? "");
  if (req.method === "OPTIONS") { res.writeHead(204, cors); return res.end(); }
  if (req.method === "PUT") {
    const src = req.headers["x-amz-copy-source"];
    if (src) {
      const from = store.get(decodeURIComponent(String(src)).replace(/^\//, ""));
      if (!from) { res.writeHead(404, cors); return res.end("<Error><Code>NoSuchKey</Code></Error>"); }
      store.set(key, { ...from, type: req.headers["content-type"] ?? from.type });
      res.writeHead(200, { ...cors, "content-type": "application/xml" });
      return res.end(`<?xml version="1.0" encoding="UTF-8"?><CopyObjectResult><ETag>${from.etag}</ETag><LastModified>${new Date().toISOString()}</LastModified></CopyObjectResult>`);
    }
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const body = Buffer.concat(chunks);
      const etag = `"${createHash("md5").update(body).digest("hex")}"`;
      store.set(key, { body, type: req.headers["content-type"] ?? "application/octet-stream", etag });
      res.writeHead(200, { ...cors, etag });
      res.end();
    });
    return;
  }
  const obj = store.get(key);
  if (req.method === "DELETE") { store.delete(key); res.writeHead(204, cors); return res.end(); }
  if (!obj) { res.writeHead(404, { ...cors, "content-type": "application/xml" }); return res.end(req.method === "HEAD" ? undefined : "<Error><Code>NoSuchKey</Code></Error>"); }
  const head = { ...cors, etag: obj.etag, "content-type": obj.type, "accept-ranges": "bytes", "last-modified": new Date().toUTCString() };
  const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? "");
  if (m) {
    const start = Number(m[1]);
    const end = Math.min(m[2] ? Number(m[2]) : obj.body.length - 1, obj.body.length - 1);
    const part = obj.body.subarray(start, end + 1);
    res.writeHead(206, { ...head, "content-length": part.length, "content-range": `bytes ${start}-${end}/${obj.body.length}` });
    return res.end(req.method === "HEAD" ? undefined : part);
  }
  res.writeHead(200, { ...head, "content-length": obj.body.length });
  res.end(req.method === "HEAD" ? undefined : obj.body);
}).listen(59999, "127.0.0.1", () => console.log("fake-s3 on 59999"));
