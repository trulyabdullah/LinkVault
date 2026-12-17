import { handleDeleteAccount } from "./handler.ts";

function apiKey(dictionary: string, legacy: string) {
	const keys = JSON.parse(Deno.env.get(dictionary) || "{}");
	return keys.default || Deno.env.get(legacy) || "";
}

const config = {
	url: Deno.env.get("SUPABASE_URL") ?? "",
	publicKey: apiKey("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY"),
	adminKey: apiKey("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY"),
};

Deno.serve(request => handleDeleteAccount(request, config));
