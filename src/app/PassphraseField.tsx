import { useState } from "react";
import { Eye, EyeOff, KeyRound } from "lucide-react";
import { MIN_PASSPHRASE_LENGTH } from "../services/vaultSession";

type Props = { label: string; name: string; creating?: boolean; recovery?: boolean };

export function PassphraseField({ label, name, creating = false, recovery = false }: Props) {
	const [visible, setVisible] = useState(false);
	return <div className="passphrase">
		<label htmlFor={name}>{label}</label>
		<div className="password-box">
			<KeyRound size={18} aria-hidden />
			<input id={name} name={name} type={visible ? "text" : "password"} required
				autoComplete={recovery ? "off" : creating ? "new-password" : "current-password"}
				spellCheck={false} autoCapitalize="none"
				placeholder={recovery ? "Enter your recovery key"
					: name === "confirmation" || name === "newConfirmation" ? "Repeat your passphrase"
					: creating ? "At least " + MIN_PASSPHRASE_LENGTH + " characters" : "Enter your passphrase"} />
			<button type="button" className="icon" aria-label={(visible ? "Hide " : "Show ") + label.toLowerCase()}
				aria-pressed={visible} onClick={() => setVisible(!visible)}>
				{visible ? <EyeOff /> : <Eye />}
			</button>
		</div>
	</div>;
}

export function NewPassphraseFields() {
	return <>
		<PassphraseField name="newPassphrase" label="New passphrase" creating />
		<PassphraseField name="newConfirmation" label="Confirm new passphrase" creating />
	</>;
}

export function newPassphraseError(fields: FormData) {
	const next = String(fields.get("newPassphrase") ?? "");
	if (next.trim().length < MIN_PASSPHRASE_LENGTH) {
		return "Use at least " + MIN_PASSPHRASE_LENGTH + " characters, excluding spaces at either end.";
	}
	if (next !== fields.get("newConfirmation")) return "The two passphrases don’t match.";
	if (next === fields.get("currentPassphrase")) return "Choose a different passphrase.";
	return "";
}
