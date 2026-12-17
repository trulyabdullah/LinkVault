import { useEffect, useRef, useState } from "react";
import { LogIn, LogOut, UserRound } from "lucide-react";
import {
	accountsEnabled, currentUser, listenForAccountChanges, signInWithGoogle, signOutOfBrowser,
} from "../services/account";
import {
	cleanUpDeletedAccount, DeletionError, finishAccountRedirect, type VerifiedDeletion,
} from "../services/accountDeletion";
import "./account.css";
import { SignInGate } from "./Policies";

type Identity = { id: string; label: string };

// Account state never contains a vault key or a decrypted library.
export function useAccount(lock: () => void) {
	const [identity, setIdentity] = useState<Identity | null>(null);
	const [pending, setPending] = useState(accountsEnabled);
	const [error, setError] = useState("");
	const [deletion, setDeletion] = useState<VerifiedDeletion | null>(null);
	const [notice, setNotice] = useState("");
	const previousId = useRef<string | null | undefined>(undefined);

	useEffect(() => {
		if (!accountsEnabled) return;
		let active = true;
		let unsubscribe: (() => void) | undefined;

		async function connect() {
			try {
				try {
					const verified = await finishAccountRedirect();
					if (active) setDeletion(verified);
				} catch (reason) {
					if (active) setError(reason instanceof DeletionError ? reason.message
						: "Google sign-in didn’t finish. Try again in this browser.");
				}
				if (!active) return;
				let sequence = 0;
				const refresh = async () => {
					const version = ++sequence;
					const user = await currentUser();
					if (!active || version !== sequence) return;
					const id = user?.id ?? null;
					if (previousId.current !== undefined && previousId.current !== id) lock();
					previousId.current = id;
					setIdentity(user ? { id: user.id, label: user.email ?? "Google account" } : null);
					setPending(false);
				};
				unsubscribe = listenForAccountChanges(() => { void refresh().catch(() => {}); });
				await refresh();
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

	// A second tab may sign out or switch accounts during confirmation.
	useEffect(() => {
		if (!pending && deletion && deletion.ownerId !== identity?.id) {
			deletion.cancel();
			setDeletion(null);
		}
	}, [deletion, pending, identity?.id]);

	function cancelDeletion() {
		deletion?.cancel();
		setDeletion(null);
	}

	async function accountDeleted(ownerId: string) {
		setDeletion(null);
		lock();
		const complete = await cleanUpDeletedAccount(ownerId);
		if (previousId.current === ownerId) {
			setIdentity(null);
			previousId.current = null;
		}
		setNotice(complete
			? "LinkVault account and cloud vault deleted. Your separate local vault is unchanged."
			: "Account deleted. Some browser data couldn’t be cleared. Back up any local vault before clearing site data.");
	}

	async function handleAccount() {
		if (pending) return;
		setPending(true);
		setError("");
		setNotice("");
		try {
			if (identity) {
				lock();
				await signOutOfBrowser();
				previousId.current = null;
				setIdentity(null);
				setPending(false);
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
	return { identity, pending, error, notice, handleAccount, deletion, cancelDeletion, accountDeleted };
}

type Props = { account: ReturnType<typeof useAccount>; disabled?: boolean };

export function AccountControls({ account, disabled }: Props) {
	const [checking, setChecking] = useState(false);
	if (!account) return null;
	const { identity, pending, error, handleAccount } = account;
	return <section aria-label="LinkVault account" className="account-panel" aria-busy={pending}>
		{identity ? <div className="account-row">
			<UserRound size={18} aria-hidden />
			<span title={identity.label} className="truncate">{identity.label}</span>
			<button type="button" disabled={disabled || pending} onClick={handleAccount}>
				<LogOut size={15} /> Sign out
			</button>
		</div> : <button className="secondary" disabled={disabled || pending} type="button" onClick={() => setChecking(true)}>
			<LogIn size={17} /> {pending ? "Connecting…" : "Continue with Google"}
		</button>}
		{checking && !identity && <SignInGate close={() => setChecking(false)}
			continueLogin={() => { setChecking(false); void handleAccount(); }} />}
		{error ? <p className="error" role="alert">{error}</p>
			: account.notice ? <p role="status">{account.notice}</p>
			: !identity && <p>Sign in to access an encrypted cloud vault, or continue locally.</p>}
	</section>;
}
