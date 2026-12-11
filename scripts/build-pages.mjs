import { cp, readFile, writeFile } from "node:fs/promises";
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
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-title" content="FMS" />
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
  <meta name="mobile-web-app-capable" content="yes" />
  <link rel="manifest" href="manifest.webmanifest" />
  <link rel="apple-touch-icon" sizes="180x180" href="icons/apple-touch-icon.png?v=2" />
  <link rel="icon" type="image/png" sizes="192x192" href="icons/icon-192.png?v=2" />
  <link rel="icon" type="image/png" sizes="512x512" href="icons/icon-512.png?v=2" />
  <link rel="shortcut icon" type="image/png" href="favicon.png?v=2" />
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
await cp("public/icons", "icons", { recursive: true });
await cp("public/manifest.webmanifest", "manifest.webmanifest");
await cp("public/favicon.png", "favicon.png");
await cp("public/apple-touch-icon.png", "apple-touch-icon.png");
await writeFile(".nojekyll", "");
console.log(`GitHub Pages bundle updated: ${Math.round(Buffer.byteLength(html) / 1024)} KB`);
