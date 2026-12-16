import { useEffect, useRef, useState } from "react";
import { LogIn, LogOut, UserRound } from "lucide-react";
import {
	accountsEnabled, finishGoogleSignIn, getAccountClient, signInWithGoogle, signOutOfBrowser,
} from "../services/account";
import "./account.css";

type Identity = { id: string; label: string };

// Account state never contains a vault key or a decrypted library.
export function useAccount(lock: () => void) {
	const [identity, setIdentity] = useState<Identity | null>(null);
	const [pending, setPending] = useState(accountsEnabled);
	const [error, setError] = useState("");
	const previousId = useRef<string | null | undefined>(undefined);

	useEffect(() => {
		if (!accountsEnabled) return;
		let active = true;
		let unsubscribe: (() => void) | undefined;

		async function connect() {
			try {
				const client = getAccountClient();
				try {
					await finishGoogleSignIn();
				} catch {
					if (active) setError("Google sign-in didn’t finish. Try again in this browser.");
				}
				if (!active) return;
				const { data } = client.auth.onAuthStateChange((event, session) => {
					if (!active) return;
					const user = session?.user;
					const id = user?.id ?? null;
					if (previousId.current !== undefined && previousId.current !== id) lock();
					previousId.current = id;
					setIdentity(user ? { id: user.id, label: user.email ?? "Google account" } : null);
					if (event === "SIGNED_IN") setError("");
					setPending(false);
				});
				unsubscribe = () => data.subscription.unsubscribe();
			} catch {
				if (!active) return;
				setError("Account setup is incomplete. Your local vault is still available.");
				setPending(false);
			}
		}

		void connect();
		return () => {
			active = false;
			unsubscribe?.();
		};
	}, [lock]);

	async function handleAccount() {
		if (pending) return;
		setPending(true);
		setError("");
		try {
			if (identity) {
				lock();
				await signOutOfBrowser();
			} else {
				await signInWithGoogle();
			}
		} catch {
			setError(identity
				? "Your vault is locked. Sign-out failed. Check your connection and try again."
				: "Couldn’t start Google sign-in. Check your connection and account setup.");
			setPending(false);
		}
	}

	if (!accountsEnabled) return null;
	return { identity, pending, error, handleAccount };
}

type Props = { account: ReturnType<typeof useAccount>; disabled?: boolean };

export function AccountControls({ account, disabled }: Props) {
	if (!account) return null;
	const { identity, pending, error, handleAccount } = account;
	return <section aria-label="LinkVault account" className="account-panel" aria-busy={pending}>
		{identity ? <div className="account-row">
			<UserRound size={18} aria-hidden />
			<span title={identity.label} className="truncate">{identity.label}</span>
			<button type="button" disabled={disabled || pending} onClick={handleAccount}>
				<LogOut size={15} /> Sign out
			</button>
		</div> : <button className="secondary" disabled={disabled || pending} type="button" onClick={handleAccount}>
			<LogIn size={17} /> {pending ? "Connecting…" : "Continue with Google"}
		</button>}
		{error ? <p className="error" role="alert">{error}</p>
			: <p>{identity ? "Signed in. This vault still lives only in this browser."
				: "Sign in or create an account. Your vault stays local."}</p>}
	</section>;
}
