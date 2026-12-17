// Only the decision is sent to the server. No date of birth or location is retained.
export const policyVersion = "2026-12-17";

export function eligible(age: string, region: string, independent: boolean) {
	if (age === "adult") return true;
	return age === "teen" && region === "other" && independent;
}
