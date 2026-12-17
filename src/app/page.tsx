"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { localStore } from "../services/vaultStorage";
import { CloudStore, initialSync } from "../services/cloudStore";
import { cloudErrorMessage } from "../services/cloudVault";
import { saveChanges, type VaultSession } from "../services/vaultSession";
import { Dashboard } from "./Dashboard";
import { useAccount } from "./Account";
import { ConfirmDeletionDialog } from "./DeleteAccountDialog";
import { VaultAccess, type AccessScreen } from "./VaultAccess";
import { Landing } from "./Landing";
import { exampleVault } from "./examples";

type Screen =
	| { kind: AccessScreen; hasRecovery?: boolean; error?: string }
	| { kind: "demo" }
	| { kind: "open"; session: VaultSession };

const IDLE_TIMEOUT = 15 * 60 * 1000;

type Entry = "login" | "signup";

export default function Home() {
	const [view, setView] = useState<Entry | "demo" | "home">("home");

	useEffect(() => {
		function navigate() {
			const { hash, searchParams } = new URL(window.location.href);
			// OAuth returns to the site's root. Let useAccount consume the callback first.
			if (searchParams.has("code") || searchParams.has("error") ||
				new URLSearchParams(hash.slice(1)).has("error")) {
				setView("login");
			} else {
				setView(hash === "#demo" ? "demo" : hash === "#signup" ? "signup"
					: hash === "#login" ? "login" : "home");
			}
		}
		navigate();
		window.addEventListener("hashchange", navigate);
		return () => window.removeEventListener("hashchange", navigate);
	}, []);

	useEffect(() => {
		if (view !== "home") window.scrollTo(0, 0);
		else document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
	}, [view]);

	if (view === "home") return <Landing />;
	if (view === "demo") return <Demo onExit={() => { window.location.hash = "home"; }} />;
	return <VaultApp entry={view} />;
}

function Demo({ onExit }: { onExit: () => void }) {
	const [vault, setVault] = useState(exampleVault);
	return <Dashboard vault={vault} onChange={async next => setVault(next)} onExit={onExit} />;
}

function VaultApp({ entry }: { entry: Entry }) {
	const [generation, setGeneration] = useState(0);
	const lock = useCallback(() => setGeneration((value) => value + 1), []);
	const account = useAccount(lock);
	const owner = account?.identity?.id;
	// A lock or account switch discards the entire decrypted component tree.
	return (
		<>
			<Workspace
				entry={entry}
				key={(owner ?? "local") + generation}
				account={account}
				lock={lock}
			/>
			{account?.identity &&
				account.deletion?.ownerId === account.identity.id && (
					<ConfirmDeletionDialog
						verification={account.deletion}
						accountLabel={account.identity.label}
						close={account.cancelDeletion}
						onDeleted={account.accountDeleted}
					/>
				)}
		</>
	);
}

type WorkspaceProps = {
	entry: Entry;
	account: ReturnType<typeof useAccount>;
	lock: () => void;
};

function Workspace({ account, lock, entry }: WorkspaceProps) {
	const owner = account?.identity?.id;
	const preference = "linkvault:cloud:" + owner;
	const [useCloud, setUseCloud] = useState(() => {
		try {
			return !!owner && localStorage.getItem(preference) === "yes";
		} catch {
			return false;
		}
	});
	function switchVault(next: boolean) {
		try {
			localStorage.setItem(preference, next ? "yes" : "no");
		} catch {
			/* The picker can still switch vaults in this tab. */
		}
		setUseCloud(next);
	}
	return (
		<VaultView
			entry={entry}
			key={String(useCloud)}
			account={account}
			lock={lock}
			cloudOwner={useCloud ? owner : undefined}
			switchVault={switchVault}
		/>
	);
}

function VaultView({
	entry,
	account,
	lock,
	cloudOwner,
	switchVault,
}: WorkspaceProps & {
	cloudOwner: string | undefined;
	switchVault: (cloud: boolean) => void;
}) {
	const [screen, setScreen] = useState<Screen>({ kind: "checking" });
	const [status, setStatus] = useState(initialSync);
	const [cloud] = useState(() =>
		cloudOwner ? new CloudStore(cloudOwner, setStatus) : null,
	);
	const store = cloud ?? localStore;
	const securityChannel = useRef<BroadcastChannel | null>(null);

	useEffect(() => {
		if (!window.BroadcastChannel) return;
		let channel: BroadcastChannel;
		try {
			channel = new BroadcastChannel(
				"linkvault-security:" + (cloudOwner ?? "device"),
			);
		} catch {
			// Storage checks still reject stale saves if the browser blocks tab messaging.
			return;
		}
		securityChannel.current = channel;
		channel.onmessage = (event) => {
			if (event.data === "credentials-changed") lock();
		};
		return () => {
			securityChannel.current = null;
			channel.close();
		};
	}, [cloudOwner, lock]);

	useEffect(() => {
		if (screen.kind !== "checking") return;
		let cancelled = false;

		async function checkStorage() {
			try {
				if (!window.crypto.subtle)
					throw new Error("Web Crypto unavailable");
				const stored = await store.load();
				if (!cancelled)
					setScreen({
						kind: stored ? "locked" : "create",
						hasRecovery: !!stored?.recoveryWrap,
					});
			} catch (reason) {
				// A failed read must never send the user through new vault creation.
				if (!cancelled)
					setScreen({
						kind: "unavailable",
						error: cloud ? cloudErrorMessage(reason) : "",
					});
			}
		}

		void checkStorage();
		return () => {
			cancelled = true;
		};
	}, [screen.kind, cloud, store]);

	useEffect(() => {
		if (!cloud || screen.kind !== "open") return;
		function checkSync() {
			if (document.visibilityState === "visible") void cloud?.sync();
		}
		const timer = window.setInterval(checkSync, 60_000);
		window.addEventListener("online", checkSync);
		document.addEventListener("visibilitychange", checkSync);
		return () => {
			window.clearInterval(timer);
			window.removeEventListener("online", checkSync);
			document.removeEventListener("visibilitychange", checkSync);
		};
	}, [cloud, screen.kind]);

	function open(session: VaultSession) {
		// A delayed unlock or write must never reopen a locked screen.
		setScreen((current) =>
			current === screen ? { kind: "open", session } : current,
		);
	}

	function credentialsChanged(session: VaultSession) {
		securityChannel.current?.postMessage("credentials-changed");
		open(session);
	}

	const pullLatest = useCallback(
		async (signal: AbortSignal) => {
			if (!cloud || screen.kind !== "open") return;
			const result = await cloud.pull(screen.session, signal);
			if (result === "lock") {
				if (!signal.aborted) lock();
			} else if (result) {
				setScreen((current) =>
					current === screen
						? { kind: "open", session: result }
						: current,
				);
				return result.vault;
			}
		},
		[cloud, screen, lock],
	);

	useEffect(() => {
		// Setup, recovery and restore can also hold a decrypted session before confirmation.
		if (
			screen.kind === "checking" ||
			screen.kind === "demo" ||
			screen.kind === "unavailable"
		)
			return;
		let lastActivity = Date.now();
		let timer = window.setTimeout(lock, IDLE_TIMEOUT);

		function resetTimer() {
			if (Date.now() - lastActivity >= IDLE_TIMEOUT) return lock();
			lastActivity = Date.now();
			window.clearTimeout(timer);
			timer = window.setTimeout(lock, IDLE_TIMEOUT);
		}

		function checkTimeout() {
			if (Date.now() - lastActivity >= IDLE_TIMEOUT) lock();
		}

		const events = ["keydown", "pointerdown", "wheel", "touchmove"];
		for (const event of events)
			window.addEventListener(event, resetTimer, { passive: true });
		document.addEventListener("visibilitychange", checkTimeout);
		window.addEventListener("pagehide", lock);
		return () => {
			window.clearTimeout(timer);
			for (const event of events)
				window.removeEventListener(event, resetTimer);
			document.removeEventListener("visibilitychange", checkTimeout);
			window.removeEventListener("pagehide", lock);
		};
	}, [screen.kind, lock]);

	if (screen.kind === "demo") return <Demo onExit={lock} />;

	if (screen.kind === "open") {
		return (
			<Dashboard
				vault={screen.session.vault}
				onExit={lock}
				local={{
					account,
					cloud,
					status,
					pullLatest,
					switchVault,
					snapshot: screen.session.snapshot,
					vaultKey: screen.session.vaultKey,
					onUpdated: credentialsChanged,
				}}
				onChange={async (next) => {
					open(await saveChanges(screen.session, next, store));
				}}
			/>
		);
	}

	return (
		<VaultAccess
			entry={entry}
			key={screen.kind}
			mode={screen.kind}
			hasRecovery={!!screen.hasRecovery}
			account={account}
			cloud={cloud}
			switchVault={switchVault}
			storageError={screen.error ?? ""}
			status={status}
			onOpen={open}
			onUpdated={credentialsChanged}
			onDemo={() => setScreen({ kind: "demo" })}
			onRetry={lock}
		/>
	);
}
