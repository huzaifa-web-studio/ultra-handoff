/**
 * Fake `window.localStorage` for the milestone memory unit tests.
 *
 * Why a helper: Bun runs every web test file in one process. A plain
 * `globalThis.window = ...` throws once another file has defined `window` with
 * `Object.defineProperty`, because that defaults to `writable: false`. That is
 * exactly how CI failed: the filter memory test and the selection memory test
 * shared a process, and the second assignment hit a read only property.
 *
 * Installing the property as writable and restoring the previous descriptor
 * keeps one file from poisoning the next, whatever order the files run in.
 *
 * Used by: milestone-filter-memory.test.ts and selection-memory.test.ts.
 */

/** The storage surface the memories use. */
export type TestStorage = {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
};

/** Install `window.localStorage` and return the fake store plus its undo. */
export function installWindowStorage(): {
	storage: TestStorage;
	restore: () => void;
} {
	const data = new Map<string, string>();

	const storage: TestStorage = {
		getItem: (key) => data.get(key) ?? null,
		setItem: (key, value) => {
			data.set(key, value);
		},
		removeItem: (key) => {
			data.delete(key);
		},
	};

	const previous = Object.getOwnPropertyDescriptor(globalThis, "window");

	Object.defineProperty(globalThis, "window", {
		value: { localStorage: storage },
		configurable: true,
		// A plain assignment in a later test file must still work.
		writable: true,
	});

	return {
		storage,
		restore() {
			if (previous) {
				Object.defineProperty(globalThis, "window", previous);
				return;
			}

			delete (globalThis as { window?: unknown }).window;
		},
	};
}
