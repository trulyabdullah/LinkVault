import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
const build = [next, "build"];

function run(args, overrides = {}) {
	const result = spawnSync(process.execPath, args, {
		stdio: "inherit",
		env: { ...process.env, ...overrides },
	});
	if (result.error) throw result.error;
	if (result.status !== 0) throw new Error("Failed to run " + args.join(" "));
}

// Next.js embeds the public client settings at build time. Never write test
// settings to .env.local or run the simulated sign-in against a live project.
try {
	run(build, {
		NEXT_PUBLIC_SUPABASE_URL: "https://linkvault-test.supabase.co",
		NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_linkvault_test",
	});
	run(["server/buildHeaders.js"]);
	run(["checks/browser.js"], { LINKVAULT_TEST_AUTH: "1" });
} finally {
	console.log("Rebuilding the static export with the usual project settings.");
	run(build);
	run(["server/buildHeaders.js"]);
}
