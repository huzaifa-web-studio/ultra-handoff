"use client";

/**
 * Accessible colour picker for an avatar tile.
 *
 * Why React Aria and not the browser input: the native colour input cannot show
 * a brand swatch row, its popup is inconsistent across browsers and it is not
 * keyboard friendly on every platform. React Aria is already a dependency and
 * provides the ARIA wiring, the keyboard model and the colour maths.
 *
 * Why inline rather than a popover: the picker already lives inside the avatar
 * popover, where a second nested overlay would compete for focus. The swatch
 * row stays visible and the custom controls expand in place.
 *
 * `onChange` fires continuously while dragging, so the avatar preview stays
 * live. `onChangeEnd` fires when a gesture settles and the identity editor can
 * persist that value.
 *
 * The hex field is deliberately not committed on blur with a captured prop.
 * React Aria owns the field state, so a typed value only travels through
 * `onChange`; this file must never write back the previous prop or the fallback
 * colour, which used to discard the typed value and could apply a colour the
 * user never chose.
 *
 * Used by: `apps/web/src/components/identity/identity-editor.tsx`.
 */

import { Button } from "@org/ui/components/button";
import { cn } from "cn";
import { useEffect, useRef, useState } from "react";
import {
	ColorPicker as AriaColorPicker,
	ColorArea,
	ColorField,
	ColorSlider,
	ColorSwatch,
	ColorSwatchPicker,
	ColorSwatchPickerItem,
	ColorThumb,
	Input,
	Label,
} from "react-aria-components";

/**
 * Brand aligned presets.
 *
 * These mirror the palette in `styles/global.css`. They are literal values
 * because a swatch is data, not a Tailwind class, and React Aria needs a real
 * colour to parse. Keep them in sync with the brand and status tokens.
 */
const BRAND_SWATCHES = [
	"#19382d",
	"#315345",
	"#d8b65c",
	"#a4b4a7",
	"#2f6b6b",
	"#386b85",
	"#2f7651",
	"#946a16",
	"#b84242",
	"#5f5470",
	"#29332f",
	"#f5f2e9",
] as const;

/** The colour the controls open on when the avatar has none. */
const FALLBACK_COLOR = "#19382d";

export type ColorPickerProps = {
	/** Stored `#rrggbb` value, or null for the themed surface. */
	value: string | null;
	/** Live preview while dragging. */
	onChange: (value: string) => void;
	/** Committed value, used to persist. */
	onChangeEnd?: (value: string) => void;
	/** Clear the colour and fall back to the theme surface. */
	onClear?: () => void;
	disabled?: boolean;
	label?: string;
	className?: string;
};

export function ColorPicker({
	value,
	onChange,
	onChangeEnd,
	onClear,
	disabled = false,
	label = "Background colour",
	className,
}: ColorPickerProps) {
	const [expanded, setExpanded] = useState(false);
	const current = value ?? FALLBACK_COLOR;
	const customRef = useRef<HTMLDivElement>(null);

	// Opening the custom area grows the panel past the popover viewport. Bring
	// the controls into view so the hue slider and hex field are not hidden
	// behind inner scrolling.
	useEffect(() => {
		if (expanded) customRef.current?.scrollIntoView({ block: "nearest" });
	}, [expanded]);

	function commit(next: string) {
		onChange(next);
		onChangeEnd?.(next);
	}

	return (
		<div className={cn("flex flex-col gap-2", className)}>
			<div className="flex flex-wrap items-center justify-between gap-2">
				<span className="text-xs font-medium text-app-text">{label}</span>
				<div className="flex items-center gap-1">
					<Button
						type="button"
						size="sm"
						variant="ghost"
						className="h-6 px-1.5 text-[0.7rem]"
						onPress={() => setExpanded((next) => !next)}
						isDisabled={disabled}
						aria-expanded={expanded}
					>
						{expanded ? "Hide" : "Custom"}
					</Button>
					{onClear && (
						<Button
							type="button"
							size="sm"
							variant="ghost"
							className="h-6 px-1.5 text-[0.7rem]"
							onPress={onClear}
							isDisabled={disabled}
						>
							Default
						</Button>
					)}
				</div>
			</div>

			<ColorSwatchPicker
				aria-label={label}
				value={value ?? undefined}
				onChange={(color) => commit(color.toString("hex").toLowerCase())}
				className="flex flex-wrap gap-1.5"
			>
				{BRAND_SWATCHES.map((swatch) => (
					<ColorSwatchPickerItem
						key={swatch}
						color={swatch}
						isDisabled={disabled}
						className="relative size-5 border border-app-border data-[focus-visible]:outline-2 data-[focus-visible]:outline-app-focus data-[selected]:outline-2 data-[selected]:outline-offset-1 data-[selected]:outline-app-focus"
					>
						<ColorSwatch className="size-full" />
					</ColorSwatchPickerItem>
				))}
			</ColorSwatchPicker>

			{expanded && (
				<AriaColorPicker
					value={current}
					onChange={(color) => onChange(color.toString("hex").toLowerCase())}
				>
					<div
						ref={customRef}
						className="flex flex-col gap-2 border border-app-border bg-app-panel-subtle p-2"
					>
						<ColorArea
							aria-label="Saturation and brightness"
							colorSpace="hsb"
							xChannel="saturation"
							yChannel="brightness"
							onChangeEnd={(color) =>
								onChangeEnd?.(color.toString("hex").toLowerCase())
							}
							className="h-24 w-full"
						>
							<ColorThumb className="size-4 rounded-full border-2 border-app-panel shadow data-[focus-visible]:outline-2 data-[focus-visible]:outline-app-focus" />
						</ColorArea>

						<ColorSlider
							aria-label="Hue"
							colorSpace="hsb"
							channel="hue"
							onChangeEnd={(color) =>
								onChangeEnd?.(color.toString("hex").toLowerCase())
							}
							className="w-full"
						>
							<Label className="sr-only">Hue</Label>
							<ColorThumb className="size-4 rounded-full border-2 border-app-panel shadow data-[focus-visible]:outline-2 data-[focus-visible]:outline-app-focus" />
						</ColorSlider>

						<ColorField
							className="flex flex-col gap-1 text-xs text-app-text"
							onChange={(color) => {
								// A cleared field is not a colour. Keep the last value
								// rather than writing an empty one.
								if (color) onChange(color.toString("hex").toLowerCase());
							}}
						>
							<Label className="font-medium">Hex</Label>
							<Input
								className="h-8 border border-app-border bg-app-panel px-2 text-xs text-app-text"
								onKeyDown={(event) => {
									// The picker can sit inside a project form. Enter in
									// the hex field must apply the colour, not submit the
									// whole form. React Aria still commits the field.
									if (event.key === "Enter") event.preventDefault();
								}}
							/>
						</ColorField>
					</div>
				</AriaColorPicker>
			)}
		</div>
	);
}
