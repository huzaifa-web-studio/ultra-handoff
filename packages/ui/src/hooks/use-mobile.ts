import * as React from "react";

/**
 * The breakpoint below which the sidebar renders as an off-canvas sheet.
 *
 * Why 1024 and not 768: from 768 to 1023 the expanded sidebar left too little
 * room for the milestone toolbar and board, so a tablet portrait viewport
 * clipped both. Below `lg` the sidebar becomes a sheet and the content gets the
 * full width. This value must match the `lg:` classes in `sidebar.tsx`.
 */
const MOBILE_BREAKPOINT = 1024;

export function useIsMobile() {
	const [isMobile, setIsMobile] = React.useState<boolean | undefined>(
		undefined,
	);

	React.useEffect(() => {
		const mql = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`);
		const onChange = () => {
			setIsMobile(window.innerWidth < MOBILE_BREAKPOINT);
		};
		mql.addEventListener("change", onChange);
		setIsMobile(window.innerWidth < MOBILE_BREAKPOINT);
		return () => mql.removeEventListener("change", onChange);
	}, []);

	return !!isMobile;
}
