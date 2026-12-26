// Writes the site's real address into the page, for link previews: node scripts/set-address.mjs https://example.org
import { readFileSync, writeFileSync } from "node:fs";
const url = new URL(process.argv[2]);
if (url.protocol !== "https:") throw new Error("The address must start with https://");
const base = url.href.replace(/\/?$/, "/"), file = new URL("../public/index.html", import.meta.url);
const tags = `<link rel="canonical" href="${base}"><meta property="og:url" content="${base}"><meta property="og:image" content="${base}preview.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">`;
writeFileSync(file, readFileSync(file, "utf8").replace(/<!-- address:start -->.*?<!-- address:end -->/s, () => `<!-- address:start -->${tags}<!-- address:end -->`));
