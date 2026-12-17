// Next inlines NEXT_PUBLIC_ values in browser bundles. Reject accidental secret keys.
const publicKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
if (publicKey && !publicKey.startsWith("sb_publishable_")) {
	throw new Error("Use the Supabase publishable key (sb_publishable_…) in .env.local.");
}

/** @type {import("next").NextConfig} */
const config = {
	output: "export",
	// The OAuth redirect can carry a single-use code in the query string.
	logging: { incomingRequests: false },
	devIndicators: false,
};

export default config;
