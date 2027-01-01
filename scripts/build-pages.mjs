import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import postcss from "postcss";
import tailwindPlugin from "@tailwindcss/postcss";

const root = fileURLToPath(new URL("../", import.meta.url));
process.chdir(root);

// The Pages app is served below /FMS/, unlike the Next.js app at /.
const site = new URL("https://bobbysabila.github.io/FMS/");
const manifest = JSON.parse(await readFile("public/manifest.webmanifest", "utf8"));
manifest.id = manifest.start_url = manifest.scope = site.pathname;

const css = await postcss([tailwindPlugin()]).process(await readFile("src/app/globals.css", "utf8"), {
  from: "src/app/globals.css",
});
const outputDir = "pages-assets";
await rm(outputDir, { recursive: true, force: true });
await mkdir(outputDir, { recursive: true });

const result = await build({
  entryPoints: ["src/main.tsx"],
  outdir: outputDir,
  bundle: true,
  splitting: true,
  minify: true,
  format: "esm",
  platform: "browser",
  target: ["es2020"],
  // Escape embedded spreadsheet code pages instead of writing raw tabs at EOL.
  supported: { "template-literal": false },
  write: false,
  jsx: "automatic",
  legalComments: "none",
  entryNames: "entry-[hash]",
  chunkNames: "chunk-[hash]",
  assetNames: "asset-[hash]",
  metafile: true,
  define: {
    "process.env.NODE_ENV": '"production"',
    "process.env.NEXT_PUBLIC_STATIC_PAGES": '"true"',
  },
});

const entryOutput = Object.entries(result.metafile.outputs).find(([, output]) =>
  output.entryPoint?.endsWith("src/main.tsx")
)?.[0];
if (!entryOutput) throw new Error("Could not find the Pages application entry point.");

for (const output of result.outputFiles) {
  const outputPath = resolve(root, output.path);
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, output.contents);
}

// Next serves /fonts/... from public/. The Pages site needs project-relative URLs.
const style = css.css
  .replace(/url\((["'])\/fonts\/([^"')]+)\1\)/g, "url($1./fonts/$2$1)")
  .replace(/<\/style/gi, "<\\/style");
const entryName = entryOutput.replaceAll("\\", "/").split("/").pop();
const html = `<!doctype html>
<!-- Generated from src/main.tsx by node scripts/build-pages.mjs. Edit source, then rebuild. -->
<html lang="en" data-theme="dark">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <meta name="description" content="Fleet Management System: fuel planning, live dispatch, actuals, editable equipment reports, operators and burn rates." />
  <meta name="theme-color" content="${manifest.theme_color}" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-title" content="FMS" />
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
  <meta name="mobile-web-app-capable" content="yes" />
  <link rel="canonical" href="${site.href}" />
  <link rel="manifest" href="./manifest.webmanifest?v=3" />
  <link rel="apple-touch-icon" sizes="180x180" href="./apple-touch-icon.png?v=3" />
  <link rel="icon" type="image/png" sizes="192x192" href="./icons/icon-192.png?v=3" />
  <link rel="icon" type="image/png" sizes="512x512" href="./icons/icon-512.png?v=3" />
  <link rel="shortcut icon" type="image/png" href="./favicon.png?v=3" />
  <link rel="modulepreload" href="./${outputDir}/${entryName}" />
  <title>Fleet Management System</title>
  <script>try{var t=localStorage.getItem("ffp_theme");if(t==="dark"||t==="light")document.documentElement.dataset.theme=t;}catch(e){}</script>
  <style>${style}</style>
</head>
<body class="antialiased">
  <div id="root"></div>
  <script type="module" src="./${outputDir}/${entryName}"></script>
</body>
</html>
`;

await writeFile("index.html", html);
await cp("public/icons", "icons", { recursive: true });
await cp("public/fonts", "fonts", { recursive: true });
await writeFile("manifest.webmanifest", JSON.stringify(manifest, null, 2) + "\n");
// Older home-screen shortcuts can still point at stale paths inside /FMS/.
await writeFile("404.html", `<!doctype html>
<html lang="en"><head>
  <meta charset="utf-8" />
  <meta http-equiv="refresh" content="0; url=${site.pathname}" />
  <link rel="canonical" href="${site.href}" />
  <title>Fleet Management System</title>
</head><body><a href="${site.pathname}">Open Fleet Management System</a></body></html>
`);
await cp("public/favicon.png", "favicon.png");
await cp("public/apple-touch-icon.png", "apple-touch-icon.png");
await writeFile(".nojekyll", "");

const jsOutputs = result.outputFiles.filter((file) => file.path.endsWith(".js"));
const jsBytes = jsOutputs.reduce((total, file) => total + file.contents.byteLength, 0);
console.log(
  `GitHub Pages output updated: HTML ${Math.round(Buffer.byteLength(html) / 1024)} KB, ` +
    `entry ${Math.round(Buffer.byteLength(result.outputFiles.find((file) => file.path.endsWith(entryName))?.contents ?? 0) / 1024)} KB, ` +
    `${jsOutputs.length} JS files / ${Math.round(jsBytes / 1024)} KB total.`
);
