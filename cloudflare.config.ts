import { bindings, defineConfig } from "cf/config";

/**
 * Secret-like files were detected but not read or migrated: .dev.vars.example. Only `secrets.required` entries are migrated.
 * @see https://developers.cloudflare.com/workers/configuration/secrets/
 */

export default defineConfig({
	worker: {
		name: "opencode-go-proxy",
		compatibilityDate: "2026-01-01",
		entrypoint: "src/index.ts",
		observability: {
			enabled: true,
		},
		env: {
			UPSTREAM_URL: bindings.text("https://opencode.ai/inference/go/openai"),
		},
	},
});
