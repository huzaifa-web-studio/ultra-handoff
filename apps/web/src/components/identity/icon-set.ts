/**
 * The curated avatar icon set.
 *
 * Why a fixed map instead of the whole Lucide library: the avatar is a small
 * identity tile, and a searchable set of on topic icons stays coherent and
 * keeps the bundle small. The keys must match `AVATAR_ICON_KEYS` in
 * `apps/api/src/lib/identity.ts`; the API rejects anything not on that list.
 *
 * Used by: `entity-avatar.tsx` and `icon-tab.tsx`.
 */

import {
	AnchorIcon,
	AwardIcon,
	BookOpenIcon,
	BoxIcon,
	BriefcaseIcon,
	BrushIcon,
	Building2Icon,
	CalendarIcon,
	CameraIcon,
	ChartBarIcon,
	CloudIcon,
	CodeIcon,
	CoffeeIcon,
	CompassIcon,
	CpuIcon,
	CrownIcon,
	DatabaseIcon,
	FeatherIcon,
	FilmIcon,
	FlagIcon,
	FlameIcon,
	FolderIcon,
	Gamepad2Icon,
	GiftIcon,
	GitBranchIcon,
	GlobeIcon,
	GraduationCapIcon,
	HeartIcon,
	ImageIcon,
	LayersIcon,
	LeafIcon,
	LightbulbIcon,
	type LucideIcon,
	MailIcon,
	MapIcon,
	MegaphoneIcon,
	MoonIcon,
	MountainIcon,
	MusicIcon,
	PaletteIcon,
	PenToolIcon,
	PhoneIcon,
	PlaneIcon,
	PuzzleIcon,
	RocketIcon,
	ScissorsIcon,
	ServerIcon,
	ShieldIcon,
	ShoppingCartIcon,
	SnowflakeIcon,
	SparklesIcon,
	StarIcon,
	SunIcon,
	TargetIcon,
	TerminalIcon,
	TrophyIcon,
	TruckIcon,
	UsersIcon,
	WavesIcon,
	WrenchIcon,
	ZapIcon,
} from "lucide-react";

export type AvatarIconKey =
	| "rocket"
	| "palette"
	| "code"
	| "megaphone"
	| "target"
	| "chart"
	| "briefcase"
	| "building"
	| "camera"
	| "globe"
	| "layers"
	| "wrench"
	| "lightbulb"
	| "folder"
	| "brush"
	| "pen"
	| "box"
	| "users"
	| "star"
	| "heart"
	| "flag"
	| "compass"
	| "map"
	| "shield"
	| "zap"
	| "coffee"
	| "music"
	| "film"
	| "image"
	| "gamepad"
	| "gift"
	| "graduation-cap"
	| "truck"
	| "phone"
	| "mail"
	| "database"
	| "server"
	| "cpu"
	| "terminal"
	| "git-branch"
	| "calendar"
	| "book"
	| "cart"
	| "sparkles"
	| "leaf"
	| "crown"
	| "award"
	| "trophy"
	| "puzzle"
	| "plane"
	| "flame"
	| "snowflake"
	| "sun"
	| "moon"
	| "cloud"
	| "waves"
	| "mountain"
	| "anchor"
	| "scissors"
	| "feather";

export type AvatarIconDefinition = {
	icon: LucideIcon;
	label: string;
};

/**
 * Key to component and a human label for the picker.
 *
 * The order is deliberate: the first rows are the most common project and
 * channel themes, so the common choice is visible without searching.
 */
export const AVATAR_ICONS: Record<AvatarIconKey, AvatarIconDefinition> = {
	rocket: { icon: RocketIcon, label: "Launch" },
	palette: { icon: PaletteIcon, label: "Design" },
	code: { icon: CodeIcon, label: "Code" },
	megaphone: { icon: MegaphoneIcon, label: "Marketing" },
	target: { icon: TargetIcon, label: "Goals" },
	chart: { icon: ChartBarIcon, label: "Analytics" },
	briefcase: { icon: BriefcaseIcon, label: "Business" },
	building: { icon: Building2Icon, label: "Company" },
	camera: { icon: CameraIcon, label: "Photo" },
	globe: { icon: GlobeIcon, label: "Website" },
	layers: { icon: LayersIcon, label: "Layers" },
	wrench: { icon: WrenchIcon, label: "Tools" },
	lightbulb: { icon: LightbulbIcon, label: "Idea" },
	folder: { icon: FolderIcon, label: "Folder" },
	brush: { icon: BrushIcon, label: "Branding" },
	pen: { icon: PenToolIcon, label: "Design tool" },
	box: { icon: BoxIcon, label: "Package" },
	users: { icon: UsersIcon, label: "Team" },
	star: { icon: StarIcon, label: "Featured" },
	heart: { icon: HeartIcon, label: "Favourite" },
	flag: { icon: FlagIcon, label: "Milestone" },
	compass: { icon: CompassIcon, label: "Direction" },
	map: { icon: MapIcon, label: "Roadmap" },
	shield: { icon: ShieldIcon, label: "Security" },
	zap: { icon: ZapIcon, label: "Fast" },
	coffee: { icon: CoffeeIcon, label: "Break" },
	music: { icon: MusicIcon, label: "Audio" },
	film: { icon: FilmIcon, label: "Video" },
	image: { icon: ImageIcon, label: "Image" },
	gamepad: { icon: Gamepad2Icon, label: "Game" },
	gift: { icon: GiftIcon, label: "Gift" },
	"graduation-cap": { icon: GraduationCapIcon, label: "Learning" },
	truck: { icon: TruckIcon, label: "Delivery" },
	phone: { icon: PhoneIcon, label: "Phone" },
	mail: { icon: MailIcon, label: "Email" },
	database: { icon: DatabaseIcon, label: "Data" },
	server: { icon: ServerIcon, label: "Server" },
	cpu: { icon: CpuIcon, label: "Hardware" },
	terminal: { icon: TerminalIcon, label: "Terminal" },
	"git-branch": { icon: GitBranchIcon, label: "Repository" },
	calendar: { icon: CalendarIcon, label: "Schedule" },
	book: { icon: BookOpenIcon, label: "Docs" },
	cart: { icon: ShoppingCartIcon, label: "Commerce" },
	sparkles: { icon: SparklesIcon, label: "Sparkles" },
	leaf: { icon: LeafIcon, label: "Nature" },
	crown: { icon: CrownIcon, label: "Premium" },
	award: { icon: AwardIcon, label: "Award" },
	trophy: { icon: TrophyIcon, label: "Trophy" },
	puzzle: { icon: PuzzleIcon, label: "Integration" },
	plane: { icon: PlaneIcon, label: "Travel" },
	flame: { icon: FlameIcon, label: "Trending" },
	snowflake: { icon: SnowflakeIcon, label: "Winter" },
	sun: { icon: SunIcon, label: "Sun" },
	moon: { icon: MoonIcon, label: "Moon" },
	cloud: { icon: CloudIcon, label: "Cloud" },
	waves: { icon: WavesIcon, label: "Waves" },
	mountain: { icon: MountainIcon, label: "Mountain" },
	anchor: { icon: AnchorIcon, label: "Anchor" },
	scissors: { icon: ScissorsIcon, label: "Scissors" },
	feather: { icon: FeatherIcon, label: "Writing" },
};

/** Narrow a stored string to a key this map can render. */
export function isAvatarIconKey(value: unknown): value is AvatarIconKey {
	return typeof value === "string" && value in AVATAR_ICONS;
}

/** Icon size classes for each avatar size. */
export const ICON_SIZES = {
	sm: "size-3.5",
	default: "size-4",
	lg: "size-5",
	xl: "size-10",
} as const;

/** Emoji size classes for each avatar size. */
export const EMOJI_SIZES = {
	sm: "text-sm",
	default: "text-base",
	lg: "text-xl",
	xl: "text-5xl",
} as const;
