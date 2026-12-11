import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import postcss from "postcss";
import tailwindPlugin from "@tailwindcss/postcss";

const root = fileURLToPath(new URL("../", import.meta.url));
process.chdir(root);

const css = await postcss([tailwindPlugin()]).process(await readFile("src/app/globals.css", "utf8"), {
  from: "src/app/globals.css",
});
const result = await build({
  entryPoints: ["src/main.tsx"],
  bundle: true,
  minify: true,
  format: "iife",
  platform: "browser",
  target: ["es2020"],
  write: false,
  jsx: "automatic",
  legalComments: "none",
  define: { "process.env.NODE_ENV": '"production"' },
});

const script = result.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const style = css.css.replace(/<\/style/gi, "<\\/style");
const html = `<!doctype html>
<!-- Generated from src/main.tsx by node scripts/build-pages.mjs. Edit source, then rebuild. -->
<html lang="en" data-theme="dark">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <meta name="description" content="Fleet Management System: fuel planning, live dispatch, actuals, editable equipment reports, operators and burn rates." />
  <meta name="theme-color" content="#0a0b09" />
  <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' fill='%230a0b09'/%3E%3Cpath d='M16 4c5 6.5 8 10.8 8 15a8 8 0 0 1-16 0c0-4.2 3-8.5 8-15z' fill='%23FF5A1F'/%3E%3C/svg%3E" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Archivo:ital,wdth,wght@0,62..125,100..900;1,62..125,100..900&family=Space+Grotesk:wght@300..700&family=Space+Mono:ital,wght@0,400;0,700;1,400&display=swap" rel="stylesheet" />
  <title>Fleet Management System</title>
  <script>try{var t=localStorage.getItem("ffp_theme");if(t==="dark"||t==="light")document.documentElement.dataset.theme=t;}catch(e){}</script>
  <style>${style}</style>
</head>
<body class="antialiased">
  <div id="root"></div>
  <script>${script}</script>
</body>
</html>
`;

await writeFile("index.html", html);
await writeFile(".nojekyll", "");
console.log(`GitHub Pages bundle updated: ${Math.round(Buffer.byteLength(html) / 1024)} KB`);
