import type { OverlayLayoutState, WidgetId, WidgetPlacement } from './types.js'

export const DEFAULT_WIDGET_PLACEMENTS: Record<WidgetId, WidgetPlacement> = {
  comp: {
    x: 0.015,
    y: 0.14,
    enabled: true,
    collapsed: false,
    scale: 1,
  },
  items: {
    x: 0.985,
    y: 0.20,
    enabled: true,
    collapsed: true,
    scale: 1,
  },
  shop: {
    x: 0.50,
    y: 0.84,
    enabled: true,
    collapsed: false,
    scale: 1,
  },
  augments: {
    x: 0.50,
    y: 0.28,
    enabled: true,
    collapsed: false,
    scale: 1,
  },
  matchup: {
    x: 0.985,
    y: 0.50,
    enabled: false,
    collapsed: false,
    scale: 1,
  },
}

export function createDefaultOverlayLayout(layoutEpoch = 1): OverlayLayoutState {
  const widgets = {} as Record<WidgetId, WidgetPlacement>
  (Object.keys(DEFAULT_WIDGET_PLACEMENTS) as WidgetId[]).forEach((id) => {
    widgets[id] = { ...DEFAULT_WIDGET_PLACEMENTS[id] }
  })
  return {
    layoutEpoch,
    locked: false,
    widgets,
  }
}
