// Builds one self-contained HTML preview: CSS + core math + UI + the real
// captured CoinGecko sample, inlined. Source remains app/ + packages/core.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const [html, css, core, main, sample] = await Promise.all([
  readFile(resolve(root, "app/index.html"), "utf8"),
  readFile(resolve(root, "app/styles.css"), "utf8"),
  readFile(resolve(root, "packages/core/src/index.js"), "utf8"),
  readFile(resolve(root, "app/main.js"), "utf8"),
  readFile(resolve(root, "docs/live-sample-2026-12-05.json"), "utf8"),
]);

function stripExports(source) {
  return source.replace(/^export\s+(?=(?:class|function|const|async\s+function)\s)/gm, "");
}

const bundledJs = [
  "// Bundled from packages/core/src/index.js",
  stripExports(core),
  "\n// Bundled from app/main.js",
  main.replace(
    /^import \{[^}]*\} from "\.\.\/packages\/core\/src\/index\.js";\n/m,
    "",
  ),
].join("\n");

// Replacement functions (not strings): String.replace interprets `$`
// patterns ($$, $&, $', $`) in replacement strings, which would eat the
// literal `$` in formatUsd's `$${...}` template and any other `$` in the
// bundled JS/CSS. A function return value is inserted verbatim.
const preview = html
  .replace('<link rel="stylesheet" href="./styles.css">', () => `<style>\n${css}\n</style>`)
  .replace(
    "<script>\nwindow.SLIPTRACE_SAMPLE = null;\n</script>",
    () => `<script>\nwindow.SLIPTRACE_SAMPLE = ${sample};\n</script>`,
  )
  .replace(
    '<script type="module" src="./main.js"></script>',
    () => `<script>\n${bundledJs.replaceAll("</script", "<\\/script")}\n</script>`,
  );

if (preview.includes('href="./styles.css"') || preview.includes('src="./main.js"')) {
  throw new Error("Preview still contains relative CSS/JS references");
}
if (!preview.includes("window.SLIPTRACE_SAMPLE = {")) {
  throw new Error("Preview did not embed the sample");
}

await mkdir(resolve(root, "dist"), { recursive: true });
const output = resolve(root, "dist/sliptrace-preview.html");
await writeFile(output, preview);
console.log(output);
