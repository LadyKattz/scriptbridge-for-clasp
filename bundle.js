const claspBundle = require("esbuild");

async function build() {
  await claspBundle.build({
    entryPoints: ["src/extension.ts"],
    bundle: true,
    outfile: "out/extension.js",
    external: ["vscode"], // code editor injects "vscode" at runtime so we need to exclude it
    format: "cjs",
    platform: "node",
    target: "node20",
    minify: true,
    sourcemap: false,
  });

  // bundling @google/clasp CLI + its req deps into one file: out/clasp-cli.js
  await claspBundle.build({
    entryPoints: ["node_modules/@google/clasp/build/src/index.js"],
    bundle: true,
    outfile: "out/clasp-cli.mjs",
    external: ["fsevents"],
    format: "esm",
    platform: "node",
    target: "node20",
    minify: true,
    sourcemap: false,
    // allow CommonJS deps inside an ES Module bundle to use require()
    banner: {
      js: 'import { createRequire } from "module"; const require = createRequire(import.meta.url);',
    },
  });

  console.log("esbuild clasp bundle complete: out/extension.js & out/clasp-cli.mjs");
}

build().catch((err) => {
  console.error(err);
  process.exit(1);
});
