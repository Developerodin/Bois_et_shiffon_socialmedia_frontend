/**
 * What changed between two runs of `npm run test:visual`:
 *   node scripts/visual-diff.mjs <before folder> <after folder> [report folder]
 * Writes diff/<name>.png, report.json and index.html (every pair side by side) into the report folder (default: the
 * folder that holds <after>). Only a report: it exits 0 whatever it finds.
 */
import fs from "node:fs";
import path from "node:path";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";

const [before, after, out = after && path.dirname(path.resolve(after))] = process.argv.slice(2);
if (!before || !after) {
  console.error("Usage: node scripts/visual-diff.mjs <before folder> <after folder> [report folder]");
  process.exit(1);
}
const shots = (dir) => fs.readdirSync(dir).filter((f) => f.endsWith(".png"));
const names = [...new Set([...shots(before), ...shots(after)])].sort();
fs.mkdirSync(path.join(out, "diff"), { recursive: true });

const rows = names.map((name) => {
  const [a, b] = [before, after].map((dir) => path.join(dir, name));
  if (!fs.existsSync(a) || !fs.existsSync(b)) return { name, note: `only in ${fs.existsSync(a) ? "before" : "after"}` };
  const [p, q] = [a, b].map((f) => PNG.sync.read(fs.readFileSync(f)));
  if (p.width !== q.width || p.height !== q.height) return { name, note: `size ${p.width}x${p.height} → ${q.width}x${q.height}` };
  const diff = new PNG({ width: p.width, height: p.height });
  const changed = pixelmatch(p.data, q.data, diff.data, p.width, p.height, { threshold: 0.1 });
  fs.writeFileSync(path.join(out, "diff", name), PNG.sync.write(diff));
  return { name, changed, percent: Number(((changed / (p.width * p.height)) * 100).toFixed(3)) };
});

const src = (dir, name) => path.relative(out, path.join(dir, name)).split(path.sep).map(encodeURIComponent).join("/");
const cell = (dir, name) => `<td>${fs.existsSync(path.join(dir, name)) ? `<img loading="lazy" src="${src(dir, name)}">` : ""}</td>`;
fs.writeFileSync(path.join(out, "report.json"), JSON.stringify(rows, null, 2));
fs.writeFileSync(
  path.join(out, "index.html"),
  `<!doctype html><meta charset="utf-8"><title>Visual diff</title><style>body{font:14px system-ui}img{width:100%}td{width:33%;vertical-align:top}</style><table>${rows
    .map((r) => `<tr><th colspan="3" align="left">${r.name}: ${r.note ?? `${r.changed} px (${r.percent}%)`}</th></tr><tr>${cell(before, r.name)}${cell(after, r.name)}${cell(path.join(out, "diff"), r.name)}</tr>`)
    .join("")}</table>`,
);
const moved = rows.filter((r) => r.note || r.changed);
console.log(`${rows.length} pairs, ${moved.length} differ`);
for (const r of moved) console.log(`  ${r.name}: ${r.note ?? `${r.changed} px (${r.percent}%)`}`);
