import { cn } from "cn";
import { XIcon } from "lucide-react";
import type * as React from "react";
import {
	Heading,
	ModalOverlay as ModalOverlayPrimitive,
	type ModalOverlayProps as ModalOverlayPrimitiveProps,
	Modal as ModalPrimitive,
	Dialog as SheetPrimitive,
	type DialogProps as SheetPrimitiveProps,
	DialogTrigger as SheetTriggerPrimitive,
	type DialogTriggerProps as SheetTriggerPrimitiveProps,
} from "react-aria-components";
import { Button } from "./button";

function SheetTrigger({ ...props }: SheetTriggerPrimitiveProps) {
	return <SheetTriggerPrimitive data-slot="sheet-trigger" {...props} />;
}

function SheetClose({
	className,
	variant = "outline",
	size = "default",
	...props
}: React.ComponentProps<typeof Button>) {
	return (
		<Button
			slot="close"
			data-slot="sheet-close"
			variant={variant}
			size={size}
			className={cn(className)}
			{...props}
		/>
	);
}

function SheetOverlay({
	className,
	children,
	...props
}: Omit<ModalOverlayPrimitiveProps, "className" | "children"> & {
	className?: string;
	children: React.ReactNode;
}) {
	return (
		<ModalOverlayPrimitive
			data-slot="sheet-overlay"
			isDismissable
			className={cn(
				"fixed inset-0 z-50 bg-black/20 transition-opacity duration-150 data-entering:opacity-0 data-exiting:opacity-0 supports-backdrop-filter:backdrop-blur-sm",
				className,
			)}
			{...props}
		>
			{children}
		</ModalOverlayPrimitive>
	);
}

/**
 * Width presets for a side sheet.
 *
 * Why a prop instead of passing classes: the base component hardcodes a width
 * per side, and overriding it from the call site depends on class order and
 * tailwind-merge behaviour. A named preset keeps the widths in one place and
 * makes the intent readable at the call site.
 *
 * `full` is used by the mobile milestone detail, where the sheet replaces the
 * whole screen.
 */
export type SheetSize = "default" | "wide" | "detail" | "full";

const SHEET_SIZE_CLASSES: Record<SheetSize, string> = {
	default: "",
	wide: "data-[side=left]:sm:max-w-lg! data-[side=right]:sm:max-w-lg!",
	/*
	 * A detail pane that needs to sit beside a board: wide enough for the
	 * milestone tabs and the discussion, but never the whole screen, so the
	 * board stays visible behind it on a desktop.
	 */
	detail:
		"data-[side=left]:sm:max-w-[min(46rem,65vw)]! data-[side=right]:sm:max-w-[min(46rem,65vw)]!",
	full: "data-[side=left]:w-full! data-[side=right]:w-full! data-[side=left]:sm:max-w-none! data-[side=right]:sm:max-w-none!",
};

function Sheet({
	className,
	children,
	side = "right",
	size = "default",
	showCloseButton = true,
	"aria-label": ariaLabel,
	"aria-labelledby": ariaLabelledBy,
	...props
}: Omit<ModalOverlayPrimitiveProps, "className" | "children"> &
	Pick<React.ComponentProps<typeof ModalPrimitive>, "isDismissable"> & {
		className?: string;
		children: React.ReactNode;
		side?: "top" | "right" | "bottom" | "left";
		size?: SheetSize;
		showCloseButton?: boolean;
		/**
		 * The accessible name of the sheet dialog. A sheet that does not render a
		 * `SheetTitle` must pass one of these, otherwise the dialog is unnamed.
		 */
		"aria-label"?: string;
		"aria-labelledby"?: string;
	}) {
	return (
		<SheetOverlay {...props}>
			<ModalPrimitive
				data-slot="sheet-content"
				data-side={side}
				className={cn(
					"fixed z-50 flex flex-col bg-popover bg-clip-padding text-sm text-popover-foreground shadow-md transition duration-200 ease-in-out data-entering:opacity-0 data-exiting:opacity-0 data-[side=bottom]:inset-x-0 data-[side=bottom]:bottom-0 data-[side=bottom]:h-auto data-[side=bottom]:border-t data-[side=bottom]:data-entering:translate-y-[2.5rem] data-[side=bottom]:data-exiting:translate-y-[2.5rem] data-[side=left]:inset-y-0 data-[side=left]:left-0 data-[side=left]:h-full data-[side=left]:w-3/4 data-[side=left]:border-r data-[side=left]:data-entering:translate-x-[-2.5rem] data-[side=left]:data-exiting:translate-x-[-2.5rem] data-[side=right]:inset-y-0 data-[side=right]:right-0 data-[side=right]:h-full data-[side=right]:w-3/4 data-[side=right]:border-l data-[side=right]:data-entering:translate-x-[2.5rem] data-[side=right]:data-exiting:translate-x-[2.5rem] data-[side=top]:inset-x-0 data-[side=top]:top-0 data-[side=top]:h-auto data-[side=top]:border-b data-[side=top]:data-entering:translate-y-[-2.5rem] data-[side=top]:data-exiting:translate-y-[-2.5rem] data-[side=left]:sm:max-w-sm data-[side=right]:sm:max-w-sm",
					className,
					SHEET_SIZE_CLASSES[size],
				)}
			>
				<SheetPrimitive
					data-slot="sheet"
					aria-label={ariaLabel}
					aria-labelledby={ariaLabelledBy}
					className="[display:inherit] h-full max-h-[inherit] [flex-direction:inherit] [gap:inherit] outline-none"
				>
					{children}
					{showCloseButton && (
						<SheetClose
							variant="ghost"
							className="absolute top-4 right-4 bg-secondary"
							size="icon-sm"
						>
							<XIcon />
							<span className="sr-only">Close</span>
						</SheetClose>
					)}
				</SheetPrimitive>
			</ModalPrimitive>
		</SheetOverlay>
	);
}

function SheetContent({
	className,
	children,
	side = "right",
	size = "default",
	showCloseButton = true,
	...props
}: React.ComponentProps<typeof Sheet> & {
	side?: "top" | "right" | "bottom" | "left";
	size?: SheetSize;
	showCloseButton?: boolean;
}) {
	return (
		<Sheet
			className={className}
			side={side}
			size={size}
			showCloseButton={showCloseButton}
			{...props}
		>
			{children}
		</Sheet>
	);
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="sheet-header"
			className={cn("flex flex-col gap-1.5 p-8", className)}
			{...props}
		/>
	);
}

function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="sheet-footer"
			className={cn("mt-auto flex flex-col gap-2 p-8", className)}
			{...props}
		/>
	);
}

function SheetTitle({
	className,
	...props
}: Omit<React.ComponentProps<typeof Heading>, "slot">) {
	return (
		<Heading
			slot="title"
			data-slot="sheet-title"
			className={cn(
				"text-lg font-semibold tracking-wider text-foreground uppercase",
				className,
			)}
			{...props}
		/>
	);
}

function SheetDescription({
	className,
	...props
}: Omit<React.ComponentProps<"div">, "slot">) {
	return (
		<div
			data-slot="sheet-description"
			className={cn(
				"mt-0.5 text-sm leading-relaxed text-muted-foreground",
				className,
			)}
			{...props}
		/>
	);
}

export {
	type SheetPrimitiveProps,
	type SheetTriggerPrimitiveProps,
	Sheet,
	SheetTrigger,
	SheetClose,
	SheetContent,
	SheetHeader,
	SheetFooter,
	SheetTitle,
	SheetDescription,
};
