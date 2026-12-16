import type { StoredVault } from "./vaultStorage.ts";
import { isStoredVault } from "./vaultValidation.ts";

// Both formats use the same passphrase wrapper. Only v2 has a recovery slot.
const BACKUP_HEADER = "LinkVault/1\n";
const RECOVERY_HEADER = "LinkVault/2\n";
const RECOVERY_SLOT = 1;
const SALT_BYTES = 16;
const WRAPPED_KEY_BYTES = 40;
const IV_BYTES = 12;
const TAG_BYTES = 16;

export function createVaultBackup(snapshot: StoredVault): Blob {
	if (!isStoredVault(snapshot)) throw new Error("Invalid vault snapshot.");

	const { wrappedVaultKey, encryptedVault, recoveryWrap } = snapshot;
	return new Blob(
		[
			recoveryWrap ? RECOVERY_HEADER : BACKUP_HEADER,
			wrappedVaultKey.salt,
			wrappedVaultKey.wrappedKey,
			...(recoveryWrap ? [new Uint8Array([RECOVERY_SLOT]), recoveryWrap] : []),
			encryptedVault.iv,
			encryptedVault.ciphertext,
		],
		{ type: "application/octet-stream" },
	);
}

export class BackupFormatError extends Error {
	constructor() {
		super("This file is incomplete or uses an unsupported LinkVault format. Choose another backup.");
	}
}

// Check the small, fixed-size prefix before reading the encrypted payload.
export async function readVaultBackup(file: Blob): Promise<StoredVault> {
	const header = new TextEncoder().encode(BACKUP_HEADER);
	const recoveryHeader = new TextEncoder().encode(RECOVERY_HEADER);
	const saltStart = header.byteLength;
	const keyStart = saltStart + SALT_BYTES;
	const slotStart = keyStart + WRAPPED_KEY_BYTES;
	const prefix = await file.slice(0, slotStart + 1 + WRAPPED_KEY_BYTES + IV_BYTES).arrayBuffer();
	const bytes = new Uint8Array(prefix);
	const hasRecovery = recoveryHeader.every((byte, index) => bytes[index] === byte);
	if (hasRecovery ? bytes[slotStart] !== RECOVERY_SLOT : !header.every((byte, index) => bytes[index] === byte)) {
		throw new BackupFormatError();
	}
	const ivStart = slotStart + (hasRecovery ? 1 + WRAPPED_KEY_BYTES : 0);
	const dataStart = ivStart + IV_BYTES;
	if (file.size < dataStart + TAG_BYTES) throw new BackupFormatError();

	const snapshot: StoredVault = {
		wrappedVaultKey: {
			version: 1,
			salt: bytes.slice(saltStart, keyStart),
			wrappedKey: prefix.slice(keyStart, slotStart),
		},
		...(hasRecovery && { recoveryWrap: prefix.slice(slotStart + 1, ivStart) }),
		encryptedVault: {
			iv: bytes.slice(ivStart, dataStart),
			ciphertext: await file.slice(dataStart).arrayBuffer(),
		},
	};
	if (!isStoredVault(snapshot)) throw new BackupFormatError();
	return snapshot;
}
