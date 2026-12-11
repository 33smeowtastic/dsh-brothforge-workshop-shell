export type WorkshopModuleId = 'intro' | 'dial' | 'particles' | 'members'
  | 'reminders' | 'tasks' | 'ledger' | 'qa' | 'lazy-tools';
export type Label = Readonly<{ zh: string; en: string; ja?: string }>;
export type PluginSource =
  | { archivePath: string; version?: string; sha256?: string }
  | { manifestUrl: string };
export interface PluginCatalogEntry {
  readonly id: WorkshopModuleId;
  readonly packageName: string;
  readonly title?: Label;
  readonly latestVersion: string | null;
  readonly visible: boolean;
}
export interface ModuleStatus {
  id: WorkshopModuleId;
  packageName: string;
  installed: boolean;
  enabled: boolean;
  running: boolean;
  phase: string | null;
  installedVersion: string | null;
  latestVersion: string | null;
  updateAvailable: boolean;
  sourceUnavailable: boolean;
}
export type Appearance = Readonly<{
  mode: 'dark' | 'light'; primary: string; secondary: string;
  modePreference: 'system' | 'dark' | 'light';
  effects: boolean; language: 'zh' | 'en' | 'ja'; languagePreference: 'system' | 'zh' | 'en' | 'ja';
  fontScale: number; global: boolean;
  paletteSlots: Readonly<Record<'primary' | 'secondary', readonly string[]>>;
  paletteIndex: Readonly<Record<'primary' | 'secondary', number>>;
}>;
/** Bearing is degrees from the ring top. Other dimensions are ratios to its box size. */
export type DialCardLayout = Readonly<{
  id: string; bearing: number; radius: number; width: number; height: number; detailVisible: boolean;
}>;
/** Coordinates are CSS pixels relative to the viewport, not the plugin's slot. */
export type DialLayout = Readonly<{
  cx: number; cy: number; size: number; compact: boolean; showTagline: boolean;
  tagline?: Readonly<{ x:number; y:number; width:number; height:number }> | null;
  coreUrl?: string | null;
  cards?: readonly DialCardLayout[] | null;
}>;
export interface SettingsSlot {
  title: Label;
  mount(node: HTMLElement, bus: BrothforgeShellBus): (() => void) | void;
  reset?: () => void;
  replay?: () => void;
}
export interface DialCard {
  title: Label;
  description?: Label;
  action?: () => void;
}
export type ArtworkId = 'intro' | 'dial';
export type ArtworkRecord = Readonly<{image?: string | null; separateCore?: boolean}>;
export interface WorkshopArtwork {
  snapshot(): Readonly<{mode: 'local' | 'desktop' | 'pocket'; ready:boolean; follow:boolean; preview:boolean}>;
  subscribe(listener: () => void): () => void;
  base(id: ArtworkId): ArtworkRecord | undefined;
  effective(id: ArtworkId): ArtworkRecord | undefined;
  hasOverride(id: ArtworkId): boolean;
  setFollow(follow: boolean): Promise<void>;
  update(id: ArtworkId, image: ArtworkRecord, options?: {clear?:boolean; migrate?:boolean}): Promise<void>;
}
export interface BrothforgeShellBus {
  readonly protocolVersion: 1;
  readonly artwork?: WorkshopArtwork;
  getSnapshot(): Readonly<{
    appearance: Appearance;
    dialLayout: DialLayout | null;
    introProgress: number | null;
    settings: readonly (SettingsSlot & { id: WorkshopModuleId })[];
    cards: readonly (DialCard & { id: string })[];
  }>;
  subscribe(listener: () => void): () => void;
  setAppearance(patch: Partial<Appearance>): Appearance;
  registerSettings(id: WorkshopModuleId, slot: SettingsSlot): () => void;
  registerCard(id: string, card: DialCard): () => void;
  publishDialLayout(layout: DialLayout | null): void;
  setIntroProgress(progress: number | null): void;
  openSettings(): boolean;
  openStage(): boolean;
}
declare global {
  interface Window { __BROTHFORGE_WORKSHOP_SHELL__?: BrothforgeShellBus }
}
