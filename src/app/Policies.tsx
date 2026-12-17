"use client";

import { useState } from "react";
import { Cookie } from "lucide-react";
import { eligible } from "../services/eligibility";
import { Dialog } from "./dialogs";

export function PolicyLinks({ notice = false }: { notice?: boolean }) {
	const [expanded, setExpanded] = useState(notice);
	return <div className="policy-links">
		{expanded && <aside className="cookie-note" aria-label="Cookies and device storage">
			<Cookie size={18} aria-hidden />
			<div><strong>Essential storage only</strong>
				<p>We store your encrypted vault on this device. Google sign-in adds secure session cookies.
				We use no ad, analytics or replay cookies. <a href="/privacy#storage" target="_blank" rel="noopener noreferrer">Storage details</a></p>
			</div>
			<button type="button" onClick={() => setExpanded(false)}>Got it</button>
		</aside>}
		<nav aria-label="Policies">
			<a href="/terms" target="_blank" rel="noopener noreferrer">Terms of use</a>
			<a href="/privacy" target="_blank" rel="noopener noreferrer">Privacy policy</a>
			<button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>Cookies</button>
			<a href="/copyright" target="_blank" rel="noopener noreferrer">Copyright</a>
		</nav>
	</div>;
}

export function SignInGate({ close, continueLogin }: { close: () => void; continueLogin: () => void }) {
	const [age, setAge] = useState("");
	const [region, setRegion] = useState("");
	const [independent, setIndependent] = useState(false);
	const [accepted, setAccepted] = useState(false);
	const allowed = eligible(age, region, independent);
	return <Dialog title="Before you sign in" close={close}>
		<div className="gate">
			<p>Google sign-in can create a LinkVault account. Your answers about age and location stay in this dialog.</p>
			<label>Age range
				<select data-focus value={age} onChange={e => {
					setAge(e.target.value); setRegion(""); setIndependent(false); setAccepted(false);
				}}>
					<option value="">Choose your age range</option>
					<option value="child">Under 13</option>
					<option value="teen">13–17</option>
					<option value="adult">18 or older</option>
				</select>
			</label>
			{age === "teen" && <label>Where do you live?
				<select value={region} onChange={e => { setRegion(e.target.value); setIndependent(false); setAccepted(false); }}>
					<option value="">Choose a location</option>
					<option value="india">India</option><option value="other">Outside India</option>
				</select>
			</label>}
			{(age === "child" || region === "india") && <p role="alert">You can’t create an account in this age group. We haven’t contacted Google.</p>}
			{region === "other" && <label className="gate-check">
				<input type="checkbox" checked={independent} onChange={e => setIndependent(e.target.checked)} />
				I can legally agree to these terms and the use of my data on my own where I live. If I need a parent’s consent or I’m unsure, I won’t continue.
			</label>}
			<PolicyLinks />
			{allowed && <label className="gate-check">
				<input type="checkbox" checked={accepted} onChange={e => setAccepted(e.target.checked)} />
				I agree to the Terms of Use and have read the Privacy Policy. Sign-in uses essential cookies.
			</label>}
			<div className="actions">
				<button className="secondary" type="button" onClick={close}>Cancel</button>
				<button className="primary" type="button" disabled={!allowed || !accepted}
					onClick={() => { if (allowed && accepted) continueLogin(); }}>Go to Google</button>
			</div>
		</div>
	</Dialog>;
}
