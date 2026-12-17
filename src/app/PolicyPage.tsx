import { Brand } from "./Brand";
import type { ReactNode } from "react";
import { policyVersion } from "../services/eligibility";

export const email = "coursesmailesp@gmail.com";
export function Contact() {
	return <a href={"mailto:" + email}>{email}</a>;
}

export function PolicyPage({ title, children }: { title: string; children: ReactNode }) {
	return <main className="policy-page">
		<Brand />
		<h1>{title}</h1>
		<p>Last updated <time dateTime={policyVersion}>17 December 2026</time> · LinkVault, India · <Contact /></p>
		{children}
		<footer><a href="/terms">Terms of Use</a><a href="/privacy">Privacy Policy</a><a href="/copyright">Copyright</a></footer>
	</main>;
}
