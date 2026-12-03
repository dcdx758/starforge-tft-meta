export const IPC = {
  overlaySetHitRegions: 'overlay:set-hit-regions',
  overlaySetInteractive: 'overlay:set-interactive',
  overlaySetFocusable: 'overlay:set-focusable',
  overlaySetDragCapture: 'overlay:set-drag-capture',
  overlayRequestHitRegions: 'overlay:request-hit-regions',
  overlayPointerLeft: 'overlay:pointer-left',
  overlaySaveLayout: 'overlay:save-layout',
  overlayUpdateLayout: 'overlay:update-layout',
  overlayResetLayout: 'overlay:reset-layout',
  overlayGetState: 'overlay:get-state',
  overlayLayoutChanged: 'overlay:layout-changed',

  healthGetSnapshot: 'health:get-snapshot',
  healthChanged: 'health:changed',

  sessionGetState: 'session:get-state',
  sessionChanged: 'session:changed',
  sessionAction: 'session:action',
  lcuGetInstall: 'lcu:get-install',
  lcuSetInstall: 'lcu:set-install',

  staticGetDataset: 'static:get-dataset',
  staticGetIcon: 'static:get-icon',

  metaSelectRank: 'meta:select-rank',
  metaGetSnapshot: 'meta:get-snapshot',
  metaImportBundle: 'meta:import-bundle',
  metaExportBundle: 'meta:export-bundle',
  metaLibraryChanged: 'meta:library-changed',
  librarySaveComp: 'library:save-comp',
  librarySelectComp: 'library:select-comp',
  libraryCopyCode: 'library:copy-code',
  libraryImportCode: 'library:import-code',

  compSelectActive: 'comp:select-active',
  compToggleOwnedUnit: 'comp:toggle-owned-unit',
  compSetStage: 'comp:set-stage',
  compExportTeamCode: 'comp:export-team-code',
  compImportTeamCode: 'comp:import-team-code',

  matchupRecordRound: 'matchup:record-round',
  matchupReset: 'matchup:reset',

  visionCaptureCalibration: 'vision:capture-calibration',
  visionGetRoi: 'vision:get-roi',
  visionRoiChanged: 'vision:roi-changed',
  visionTestCalibration: 'vision:test-calibration',
  visionSaveRoi: 'vision:save-roi',
  augmentTiers: 'augment:tiers',
  augmentManual: 'augment:manual',
  augmentKeyword: 'augment:keyword',
  augmentOpenSearch: 'augment:open-search',
  augmentShowSearch: 'augment:show-search',

  historyList: 'history:list',
  historyExport: 'history:export',
  historyChanged: 'history:changed',

  settingsGet: 'settings:get',
  settingsSave: 'settings:save',
  proxyTest: 'proxy:test',
  desktopGet: 'desktop:get',
  desktopSave: 'desktop:save',
  desktopChanged: 'desktop:changed',
} as const

export type IpcChannel = (typeof IPC)[keyof typeof IPC]
