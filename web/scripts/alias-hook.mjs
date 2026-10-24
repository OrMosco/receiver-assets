import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../src/", import.meta.url));

/** Resolve the app's `@/` alias so `node --test` can load TypeScript sources. */
export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("@/")) {
    const base = `${root}${specifier.slice(2)}`;
    const file = [".ts", ".tsx", ".js"].map((extension) => `${base}${extension}`).find((candidate) => existsSync(candidate));
    if (file) return nextResolve(pathToFileURL(file).href, context);
  }
  return nextResolve(specifier, context);
}
