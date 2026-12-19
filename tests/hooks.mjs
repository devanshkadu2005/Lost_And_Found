// Lets Node run the server actions: resolves "@/..." and replaces the parts
// that only exist inside a Next.js request (session, redirect, cache).
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";

const stub = (code) => ({ url: `data:text/javascript,${encodeURIComponent(code)}`, shortCircuit: true });
const stubs = {
  "@/lib/supabase/server":
    "export const createClient = async () => ({ auth: { getUser: async () => ({ data: { user: globalThis.authUser ?? null } }) } });",
  "next/navigation": "export function redirect(url) { throw new Error('redirect ' + url); }",
  "next/cache": "export function revalidatePath() {}",
  "next/server": "export const after = (task) => task();",
};

registerHooks({
  resolve(specifier, context, next) {
    if (stubs[specifier]) return stub(stubs[specifier]);
    const base = specifier.startsWith("@/")
      ? new URL(`../src/${specifier.slice(2)}`, import.meta.url)
      : specifier.startsWith(".") && context.parentURL?.includes("/src/")
        ? new URL(specifier, context.parentURL)
        : null;
    if (base && existsSync(new URL(`${base.href}.ts`))) return { url: `${base.href}.ts`, shortCircuit: true };
    return next(specifier, context);
  },
});
