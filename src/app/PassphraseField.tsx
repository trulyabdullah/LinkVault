import { useState } from "react";
import { Eye, EyeOff, KeyRound } from "lucide-react";
import { MIN_PASSPHRASE_LENGTH } from "../services/vaultSession";

type Props = { label: string; name: string; creating?: boolean };

export function PassphraseField({ label, name, creating = false }: Props) {
	const [visible, setVisible] = useState(false);
	return <div className="passphrase">
		<label htmlFor={name}>{label}</label>
		<div className="password-box">
			<KeyRound size={18} aria-hidden />
			<input id={name} name={name} type={visible ? "text" : "password"} required
				autoComplete={creating ? "new-password" : "current-password"}
				spellCheck={false} autoCapitalize="none"
				placeholder={name === "confirmation" ? "Repeat your passphrase"
					: creating ? "At least " + MIN_PASSPHRASE_LENGTH + " characters" : "Enter your passphrase"} />
			<button type="button" className="icon" aria-label={(visible ? "Hide " : "Show ") + label.toLowerCase()}
				aria-pressed={visible} onClick={() => setVisible(!visible)}>
				{visible ? <EyeOff /> : <Eye />}
			</button>
		</div>
	</div>;
}
