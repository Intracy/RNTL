// Bündelt die Dienste für den Container, damit dort weder tsx noch die Entwicklungspakete liegen.
import { build } from "esbuild";
await build({
  entryPoints: ["migrate", "worker", "admin", "demo"].map((n) => `scripts/${n}.ts`), outdir: "dist", outExtension: { ".js": ".mjs" }, bundle: true, platform: "node", target: "node22", format: "esm", external: ["pg-native", "sharp"], logLevel: "warning",
  banner: { js: "import { createRequire as __cr } from 'node:module'; import { fileURLToPath as __fu } from 'node:url'; import { dirname as __dn } from 'node:path'; const require = __cr(import.meta.url), __filename = __fu(import.meta.url), __dirname = __dn(__filename);" },
});
