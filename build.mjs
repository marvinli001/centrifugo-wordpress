import { build } from "esbuild";
import { readFile, writeFile, readdir } from "node:fs/promises";

const { metafile } = await build({
  entryPoints: ["src/chat.tsx"],
  outfile: "dist/chat.js",
  bundle: true,
  minify: true,
  target: "es2022",
  format: "iife",
  metafile: true,
  legalComments: "eof",
  define: { "process.env.NODE_ENV": '"production"' },
});
let notices = await readFile("src/arc/LICENSE", "utf8");
const packages = new Set();
for (const path of Object.keys(metafile.inputs)) {
  const root = path.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//)?.[1];
  if (!root || packages.has(root)) continue;
  packages.add(root);
  const file = (await readdir(root)).find((name) =>
    /^licen[cs]e(\.(md|txt))?$/i.test(name),
  );
  if (file)
    notices +=
      "\n\n" + root + "\n" + (await readFile(root + "/" + file, "utf8"));
}
await writeFile("dist/NOTICES.txt", notices);
