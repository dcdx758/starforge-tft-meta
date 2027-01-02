import type { MetaRank } from './meta-ranks.js'

export type ChannelId = 'window' | 'lcu' | 'vision' | 'meta'

export type ChannelState = 'ok' | 'degraded' | 'disconnected' | 'idle'

export interface ChannelHealth {
  channel: ChannelId
  state: ChannelState
  label: string
  detail?: string
  updatedAt: string
  stale?: boolean
}

export type FourChannelHealth = Record<ChannelId, ChannelHealth>

export interface HitRegion {
  x: number
  y: number
  width: number
  height: number
}

export interface OverlayHitRegions {
  width: number
  height: number
  regions: HitRegion[]
}

export type WidgetId = 'comp' | 'items' | 'shop' | 'augments' | 'matchup'

export interface WidgetPlacement {
  x: number
  y: number
  enabled: boolean
  collapsed: boolean
  scale?: number
}

export interface OverlayToolbarPosition {
  x: number
  y: number
}

export interface OverlayLayoutState {
  layoutEpoch: number
  presetVersion?: number
  locked: boolean
  widgets: Record<WidgetId, WidgetPlacement>
  toolbar?: OverlayToolbarPosition
}

export interface GameWindowSnapshot {
  hwnd: number
  pid: number
  exeName: string
  className: string
  title: string
  clientBounds: HitRegion
  dipBounds: HitRegion
  dpiScale: number
  isForeground: boolean
  clientRatio: number
  frameRatio: number | null
  clientInFrame: RoiBox | null
}

export interface TftChampion {
  id: string
  apiName: string
  name: string
  cost: number
  traits: string[]
  iconPath?: string
  artPath?: string
  shopArtPaths?: string[]
  role?: string
  skillName?: string
  skillIconPath?: string
  skillDescription?: string
  stats?: {
    life?: string
    mana?: string
    attack?: string
    attackSpeed?: string
    armor?: string
    magicResist?: string
    range?: string
  }
}

export interface TftTrait {
  id: string
  apiName: string
  name: string
  breakpoints: number[]
  iconPath?: string
  kind?: 'origin' | 'class'
  description?: string
  levelDescriptions?: Array<{ count: number; text: string }>
}

export interface TftItem {
  id: string
  apiName: string
  name: string
  isComponent: boolean
  composition?: [string, string]
  iconPath?: string
  category?: 'component' | 'completed' | 'emblem' | 'radiant' | 'artifact' | 'support'
  description?: string
}

export interface TftAugment {
  id: string
  apiName: string
  name: string
  tier?: 1 | 2 | 3
  iconPath?: string
  description?: string
}

export interface TeamPlannerChampionSlot {
  championId: string
  teamPlannerCode: number
}

export interface TeamPlannerChampionMap {
  setName: string
  entries: TeamPlannerChampionSlot[]
}

export interface TftStaticDataset {
  setNumber: number
  patch: string
  locale: 'zh_cn' | string
  champions: TftChampion[]
  traits: TftTrait[]
  items: TftItem[]
  augments: TftAugment[]
  teamPlannerMap: TeamPlannerChampionMap
}

export type TftCompStage = 'early' | 'mid' | 'late'

export interface TftBoardUnit {
  row: number
  col: number
  championId: string
  items: string[]
  stars?: 1 | 2 | 3
  extraTraitIds?: string[]
}

export interface TftCompGuide {
  id: string
  name: string
  tier: 'S' | 'A' | 'B' | 'C' | 'D'
  stages: Record<TftCompStage, TftBoardUnit[]>
  coreCarryIds: string[]
  recommendedAugmentIds: string[]
  teamPlannerCode?: string
  pinned?: boolean
  tags: string[]
  notes?: string
  playstyle?: '赌狗追三' | '速8' | '高费九五' | '常规运营'
  matchStats?: { sampleSize: number; avgPlacement: number; topFourRate: number; winRate: number; pickRate?: number }
  flexUnits?: Array<{ championId: string; rate: number; avgPlacement?: number }>
  official?: {
    grade?: string
    level?: number
    heat?: number
    rhythm?: '赌狗追三' | '速8' | '高费九五' | '常规运营'
    stageNotes?: Partial<Record<TftCompStage, string>>
    stageRounds?: Partial<Record<TftCompStage, string>>
    observedStages?: TftCompStage[]
    equipmentNotes?: string
    equipment?: { championId: string; primary: string[]; alternatives: string[] }[]
    augmentNotes?: string
    alternativeAugmentIds?: string[]
  }
}

export interface TftAugmentTierEntry {
  augmentId: string
  tier: 'S' | 'A' | 'B' | 'C' | 'D'
  avgPlacement?: number
  recommendations?: number
  stageHint?: '2-1' | '3-2' | '4-2' | 'all'
  synergyTags?: string[]
}

export interface TftPlacementMetrics {
  avgPlacement: number
  topFourRate: number
  winRate: number
  distribution: number[]
}

export interface TftOccurrence {
  count: number
  rate: number
  placement?: TftPlacementMetrics
}

export interface TftRankedOccurrence extends TftOccurrence {
  id: string
  tier?: TftAugmentTierEntry['tier']
}

export interface TftGearCombination extends TftOccurrence {
  itemIds: [string, string, string]
}

export interface TftChampionBuildStats extends TftOccurrence {
  topItems: TftRankedOccurrence[]
  itemCombinations: TftGearCombination[]
  partners: TftRankedOccurrence[]
}

export interface TftChampionStats extends TftChampionBuildStats {
  id: string
  tier?: TftAugmentTierEntry['tier']
  stars: Array<TftChampionBuildStats & { stars: 1 | 2 | 3 }>
}

export interface TftItemStats extends TftRankedOccurrence {
  delta?: number
  carriers: TftRankedOccurrence[]
}

export interface TftTraitStats extends TftRankedOccurrence {
  breakpoints: Array<TftOccurrence & { breakpoint: number }>
}

export type TftBoardStatsStage = 2 | 3 | 4 | 5 | 'early' | 'mid'

export interface TftEarlyBoardStats extends TftOccurrence {
  stage: TftBoardStatsStage
  championIds: string[]
  traitIds: string[]
}

export interface TftMetaStats {
  statsOrigin?: 'riot-matches' | 'lineup-derived'
  statsSample?: { boards: number; matches?: number }
  championStats?: TftChampionStats[]
  itemStats?: TftItemStats[]
  traitStats?: TftTraitStats[]
  earlyBoardStats?: TftEarlyBoardStats[]
}

export interface TftMetaPayload extends TftMetaStats {
  setNumber: number
  patch: string
  comps: TftCompGuide[]
  augmentTiers: TftAugmentTierEntry[]
}

export interface CommunityCompBundleV1 {
  schemaVersion: 1
  rank?: MetaRank
  setNumber: number
  patch: string
  source: string
  version: string
  updatedAt: string
  data: TftMetaPayload
}

export type MetaIssueKind =
  | 'proxy'
  | 'http'
  | 'timeout'
  | 'network'
  | 'too-large'
  | 'aborted'
  | 'invalid-data'
  | 'storage'

export interface MetaIssue {
  kind: MetaIssueKind
  message: string
  at: string
}

export type LcuGameflowPhase =
  | 'None'
  | 'Lobby'
  | 'Matchmaking'
  | 'ReadyCheck'
  | 'ChampSelect'
  | 'GameStart'
  | 'InProgress'
  | 'Reconnect'
  | 'FailedToLaunch'
  | 'Terminated'
  | 'WaitingForStats'
  | 'PreEndOfGame'
  | 'EndOfGame'

export type SessionLifecycle = 'idle' | 'lobby' | 'in_game' | 'end_of_game'

export type ShopSlotFlag = 'carry' | 'core' | 'upgrade3' | 'none'

export interface ShopSlotMatch {
  slotIndex: number
  championId: string | null
  confidence: number
}

export interface ShopAdvice {
  slotIndex: number
  championId: string | null
  flag: ShopSlotFlag
  reason?: string
}

export interface AugmentSlotMatch {
  slotIndex: number
  augmentId: string | null
  confidence: number
}

export interface AugmentAdvice {
  slotIndex: number
  augmentId: string | null
  tier: TftAugmentTierEntry['tier'] | null
  avgPlacement?: number
  score: number
  reason: string
}

export interface MatchupOpponent {
  id: string
  name: string
  eliminated: boolean
  lastFacedRound: number | null
}

export interface MatchupPrediction {
  round: number
  candidates: Array<{
    opponentId: string
    name: string
    probability: number
    roundsSinceLastFaced: number | null
  }>
}

export interface TftSessionState {
  lifecycle: SessionLifecycle
  lcuPhase: LcuGameflowPhase
  lcuConnected: boolean
  isTft: boolean | null
  queueId: number | null
  gameId: string | null
  activeCompId: string | null
  importedComp: { setName: string; guide: TftCompGuide } | null
  libraryComp: LibraryComp | null
  activeStage: TftCompStage
  ownedUnitCounts: Record<string, number>
  ownedComponentIds: string[]
  shopAdvice: ShopAdvice[]
  augmentAdvice: AugmentAdvice[]
  manualAugmentIds: Array<string | null>
  matchupRound: number
  opponents: MatchupOpponent[]
  lastUpdatedAt: string
}

export type HudAction =
  | { type: 'select_comp'; compId: string }
  | { type: 'set_stage'; stage: TftCompStage }
  | { type: 'toggle_unit'; championId: string }
  | { type: 'cycle_component'; componentId: string }
  | { type: 'record_opponent'; opponentId: string }
  | { type: 'toggle_eliminated'; opponentId: string }
  | { type: 'reset_opponents' }

export interface LayoutChange {
  epoch: number
  widget?: { id: WidgetId; placement: Partial<WidgetPlacement> }
  toolbar?: OverlayToolbarPosition
  locked?: boolean
}

export interface TftMatchRecord {
  id?: number
  mode: string
  setNumber: number
  patch: string
  startedAt: string
  endedAt: string | null
  placement: number | null
  result: string | null
  detailsJson: string
  fingerprint: string
}

export type MatchResult = 'win' | 'top4' | 'eliminated'
export interface MatchUnit { id: string; name?: string; stars: number | null; items: string[] }
export interface MatchTrait { id: string; name?: string; count: number | null; tier: number | null }
export interface MatchDetails {
  gameId: string
  units: MatchUnit[]
  traits: MatchTrait[]
  augments: string[]
  missing: Array<'units' | 'traits' | 'augments' | 'scope' | 'start'>
  names?: Record<string, string>
}
export interface ArchivedMatch extends Omit<TftMatchRecord, 'detailsJson' | 'placement' | 'result'> {
  placement: number
  result: MatchResult
  details: MatchDetails
}
export interface HistoryFilter { setNumber?: number; result?: MatchResult }
export interface HistoryPageData {
  rows: ArchivedMatch[]
  sets: number[]
  total: number
  averagePlacement: number | null
  topFourRate: number | null
  winRate: number | null
  commonUnits: Array<{ id: string; name?: string; count: number }>
  commonBoards: Array<{ units: string[]; count: number }>
}

export interface RoiBox {
  x: number
  y: number
  width: number
  height: number
}

export type AspectPreset = '16:10' | '16:9' | 'custom'

export interface RoiCalibrationConfig {
  preset: AspectPreset
  shopSlots: RoiBox[]
  augmentSlots: RoiBox[]
}

export type VisionKind = 'shop' | 'augments'
export interface VisionRegionConfig {
  enabled: boolean
  preset: AspectPreset
  customSlots: RoiBox[]
}
export interface ShopVisionConfig extends VisionRegionConfig {
  augments: VisionRegionConfig
}

export interface ShopTrialMatch extends ShopSlotMatch {
  name?: string
}

export interface ShopCalibrationFrame {
  dataUrl: string
  band: RoiBox
  width: number
  height: number
}

export type ShopCalibrationResult =
  | { ok: true; frame: ShopCalibrationFrame }
  | { ok: false; message: string }

export type ShopVisionSaveResult =
  | { ok: true; config: ShopVisionConfig }
  | { ok: false; message: string }

export interface ProxySettings {
  mode: 'system' | 'manual'
  url: string
}

export interface NetworkSettings {
  proxy: ProxySettings
  metaUrl: string
}

export interface LibraryScope {
  rank?: MetaRank
  setNumber: number
  patch: string
}

export interface LibraryComp extends LibraryScope {
  guide: TftCompGuide
}

export interface MetaStatus {
  stale: boolean
  checkedAt: string | null
  issue: MetaIssue | null
  source: string
}

export interface LibrarySnapshot {
  scopes: TftMetaPayload[]
  meta: MetaStatus
}

export type OperationResult<T = undefined> =
  | { ok: true; value: T }
  | { ok: false; issue: MetaIssue }

export type HotkeyStatus = 'registered' | 'disabled' | 'unavailable'

export interface AppSettings {
  lolInstallDir: string
  proxy: ProxySettings
  roi: RoiCalibrationConfig
  hotkeys: {
    toggleOverlay: string
    toggleLock: string
  }
  startInTray: boolean
  minimizeToTray: boolean
  overlayVisible: boolean
}
export interface DesktopSettings {
  minimizeToTray: boolean
  startOnLogin: boolean
  overlayEnabled: boolean
  shortcuts: Record<DesktopShortcut, string>
}

export type DesktopShortcut = 'toggleOverlay' | 'toggleLock'
export type ShortcutStatus = 'registered' | 'disabled' | 'unavailable'
export type LoginStatus = 'enabled' | 'disabled' | 'development' | 'unavailable'

export interface DesktopSnapshot {
  settings: DesktopSettings
  shortcuts: Record<DesktopShortcut, ShortcutStatus>
  login: LoginStatus
}

