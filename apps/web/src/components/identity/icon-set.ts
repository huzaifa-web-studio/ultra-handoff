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

/**
 * Search aliases for the picker.
 *
 * The visible label is the on-topic name ("Launch", "Photo"), but people search
 * for what they see ("rocket", "camera"). Searching the key alone covers those,
 * and these aliases add the common synonyms a theme name misses.
 *
 * Used by: `icon-tab.tsx`.
 */
export const AVATAR_ICON_KEYWORDS: Partial<Record<AvatarIconKey, string[]>> = {
	rocket: ["rocket", "spaceship", "startup", "ship"],
	palette: ["palette", "paint", "colour", "color", "brand", "design"],
	code: ["developer", "dev", "engineering", "programming", "software"],
	megaphone: ["announce", "campaign", "promo", "ads", "marketing"],
	target: ["objective", "okr", "goals", "target"],
	chart: ["graph", "report", "analytics", "data"],
	briefcase: ["work", "consulting", "business"],
	building: ["office", "agency", "enterprise", "company"],
	camera: ["photo", "photography", "picture", "camera"],
	globe: ["web", "international", "world", "website"],
	layers: ["stack", "design", "layers"],
	wrench: ["settings", "fix", "tools"],
	lightbulb: ["innovation", "idea", "lightbulb"],
	folder: ["files", "documents", "folder"],
	brush: ["creative", "paint", "branding"],
	pen: ["draw", "writing", "edit", "design"],
	box: ["product", "package", "box"],
	users: ["people", "group", "community", "team"],
	star: ["favourite", "favorite", "rating", "star"],
	heart: ["love", "like", "favourite", "favorite"],
	flag: ["goal", "phase", "milestone", "flag"],
	compass: ["strategy", "explore", "direction"],
	map: ["plan", "route", "roadmap"],
	shield: ["protect", "safe", "security"],
	zap: ["speed", "energy", "automation", "fast"],
	coffee: ["cafe", "break"],
	music: ["sound", "audio", "music"],
	film: ["movie", "video", "film"],
	image: ["picture", "media", "image"],
	gamepad: ["gaming", "game", "gamepad"],
	gift: ["present", "reward", "gift"],
	"graduation-cap": ["education", "course", "school", "learning"],
	truck: ["shipping", "logistics", "delivery"],
	phone: ["call", "contact", "support", "phone"],
	mail: ["message", "newsletter", "email"],
	database: ["storage", "data", "database"],
	server: ["infrastructure", "hosting", "server"],
	cpu: ["chip", "technology", "hardware"],
	terminal: ["cli", "command", "developer", "terminal"],
	"git-branch": ["git", "branch", "version control", "repository"],
	calendar: ["date", "planning", "schedule"],
	book: ["documentation", "guide", "docs"],
	cart: ["shop", "ecommerce", "store", "commerce"],
	sparkles: ["magic", "ai", "new", "sparkles"],
	leaf: ["green", "eco", "sustainability", "nature"],
	crown: ["pro", "vip", "premium"],
	award: ["recognition", "badge", "award"],
	trophy: ["win", "achievement", "trophy"],
	puzzle: ["plugin", "extension", "integration"],
	plane: ["flight", "trip", "travel"],
	flame: ["hot", "popular", "trending"],
	snowflake: ["cold", "winter", "snowflake"],
	sun: ["summer", "light", "weather", "sun"],
	moon: ["night", "dark", "moon"],
	cloud: ["hosting", "weather", "cloud"],
	waves: ["water", "sea", "ocean", "waves"],
	mountain: ["outdoors", "peak", "mountain"],
	anchor: ["stability", "marine", "port", "anchor"],
	scissors: ["cut", "craft", "scissors"],
	feather: ["content", "blog", "writing", "feather"],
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

/**
 * Emoji size classes for each avatar size.
 *
 * An emoji carries more visual weight than a glyph, so it needs a larger ratio
 * to feel deliberate inside the tile instead of like a small sticker.
 */
export const EMOJI_SIZES = {
	sm: "text-base",
	default: "text-xl",
	lg: "text-2xl",
	xl: "text-5xl",
} as const;
