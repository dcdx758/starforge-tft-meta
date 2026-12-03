import type { AspectPreset, RoiBox } from './types.js'

export const APP_SLUG = 'starforge-tft'
export const APP_ID = 'com.starforge.tft.companion'
export const PRODUCT_NAME = 'Starforge TFT'
export const START_IN_TRAY = '--start-in-tray'

export const POLL_INTERVALS = {
  idleMs: 2000,
  activeWindowMs: 80,
  enumThrottleMs: 500,
  hitTestMs: 25,
  dragLeaseMs: 30000,
  visionMs: 850,
  metaStaleHours: 6,
} as const

export const DEFAULT_HOTKEYS = {
  toggleOverlay: 'Alt+X',
  toggleLock: 'Alt+L',
} as const

export const TFT_PROCESS_NAMES = [
  'LeagueClientUx.exe',
  'League of Legends.exe',
  'TFTTencentClient.exe',
] as const

export interface MatchWindowCandidate {
  readonly exeName: string
  readonly classNames: readonly string[]
  readonly titlePatterns: readonly string[]
}

export const TFT_MATCH_WINDOW_CANDIDATES: readonly MatchWindowCandidate[] = [
  {
    exeName: 'League of Legends.exe',
    classNames: ['RiotWindowClass'],
    titlePatterns: ['League of Legends (TM) Client', 'League of Legends', '英雄联盟'],
  },
  {
    exeName: 'TFTTencentClient.exe',
    classNames: ['RiotWindowClass', 'UnrealWindow'],
    titlePatterns: ['云顶之弈', 'Teamfight Tactics', 'TFT'],
  },
]

export const TFT_LOBBY_WINDOW_CANDIDATES: readonly MatchWindowCandidate[] = [
  {
    exeName: 'LeagueClientUx.exe',
    classNames: ['RCLIENT'],
    titlePatterns: ['League of Legends', '英雄联盟'],
  },
]

export const DEFAULT_ROI_PRESETS: Record<
  Exclude<AspectPreset, 'custom'>,
  {
    readonly shopSlots: readonly RoiBox[]
    readonly augmentSlots: readonly RoiBox[]
  }
> = {
  '16:10': {
    shopSlots: [
      { x: 0.251, y: 0.876, width: 0.095, height: 0.088 },
      { x: 0.355, y: 0.876, width: 0.095, height: 0.088 },
      { x: 0.459, y: 0.876, width: 0.095, height: 0.088 },
      { x: 0.563, y: 0.876, width: 0.095, height: 0.088 },
      { x: 0.667, y: 0.876, width: 0.095, height: 0.088 },
    ],
    augmentSlots: [
      { x: 0.275, y: 0.355, width: 0.090, height: 0.145 },
      { x: 0.455, y: 0.355, width: 0.090, height: 0.145 },
      { x: 0.635, y: 0.355, width: 0.090, height: 0.145 },
    ],
  },
  '16:9': {
    shopSlots: [
      { x: 0.251, y: 0.868, width: 0.095, height: 0.094 },
      { x: 0.355, y: 0.868, width: 0.095, height: 0.094 },
      { x: 0.459, y: 0.868, width: 0.095, height: 0.094 },
      { x: 0.563, y: 0.868, width: 0.095, height: 0.094 },
      { x: 0.667, y: 0.868, width: 0.095, height: 0.094 },
    ],
    augmentSlots: [
      { x: 0.275, y: 0.340, width: 0.090, height: 0.160 },
      { x: 0.455, y: 0.340, width: 0.090, height: 0.160 },
      { x: 0.635, y: 0.340, width: 0.090, height: 0.160 },
    ],
  },
}

export const SHOP_PREVIEW_BAND: RoiBox = { x: 0, y: 0.72, width: 1, height: 0.28 }
export const AUGMENT_PREVIEW_BAND: RoiBox = { x: 0, y: 0.24, width: 1, height: 0.46 }
export const HISTORY_PAGE_SIZE = 25
