import { useCallback, useEffect, useState } from 'react'
import type { FavoritaItem } from '../types/transit'

export const FAVORITAS_STORAGE_KEY = 'cf_favoritas'

function isValidFavorita(item: unknown): item is FavoritaItem {
  if (!item || typeof item !== 'object') return false
  const rec = item as Record<string, unknown>
  return (
    typeof rec.stop_id === 'number' &&
    Number.isFinite(rec.stop_id) &&
    typeof rec.route_id === 'number' &&
    Number.isFinite(rec.route_id) &&
    typeof rec.added_at === 'string' &&
    rec.added_at.length > 0 &&
    typeof rec.uses === 'number' &&
    Number.isFinite(rec.uses) &&
    rec.uses >= 0
  )
}

export function loadFavoritas(storage?: Storage): FavoritaItem[] {
  const target =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined)
  if (!target) return []
  try {
    const raw = target.getItem(FAVORITAS_STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isValidFavorita)
  } catch {
    return []
  }
}

export function saveFavoritas(items: FavoritaItem[], storage?: Storage): void {
  const target =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined)
  if (!target) return
  try {
    target.setItem(FAVORITAS_STORAGE_KEY, JSON.stringify(items))
  } catch {
    // Ignorar fallo de cuota/modo privado sin romper la UI
  }
}

export function isFavorita(
  items: FavoritaItem[],
  stopId: number,
  routeId: number
): boolean {
  return items.some((f) => f.stop_id === stopId && f.route_id === routeId)
}

export function addFavorita(
  items: FavoritaItem[],
  stopId: number,
  routeId: number,
  nowIso: string = new Date().toISOString()
): FavoritaItem[] {
  if (isFavorita(items, stopId, routeId)) return items
  return [...items, { stop_id: stopId, route_id: routeId, added_at: nowIso, uses: 0 }]
}

export function removeFavorita(
  items: FavoritaItem[],
  stopId: number,
  routeId: number
): FavoritaItem[] {
  return items.filter((f) => !(f.stop_id === stopId && f.route_id === routeId))
}

export function incrementFavoritaUse(
  items: FavoritaItem[],
  stopId: number,
  routeId: number
): FavoritaItem[] {
  let changed = false
  const next = items.map((f) => {
    if (f.stop_id === stopId && f.route_id === routeId) {
      changed = true
      return { ...f, uses: f.uses + 1 }
    }
    return f
  })
  return changed ? next : items
}

export function sortFavoritasByUses(items: FavoritaItem[]): FavoritaItem[] {
  return [...items].sort((a, b) => {
    if (b.uses !== a.uses) return b.uses - a.uses
    return b.added_at.localeCompare(a.added_at)
  })
}

export function useFavoritas() {
  const [favoritas, setFavoritas] = useState<FavoritaItem[]>(() => loadFavoritas())

  useEffect(() => {
    if (typeof window === 'undefined') return
    const onStorage = (event: StorageEvent) => {
      if (event.key === FAVORITAS_STORAGE_KEY || event.key === null) {
        setFavoritas(loadFavoritas())
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const updateAndPersist = useCallback(
    (updater: (prev: FavoritaItem[]) => FavoritaItem[]) => {
      setFavoritas((prev) => {
        const next = updater(prev)
        if (next !== prev) {
          saveFavoritas(next)
        }
        return next
      })
    },
    []
  )

  const add = useCallback(
    (stopId: number, routeId: number) => {
      updateAndPersist((prev) => addFavorita(prev, stopId, routeId))
    },
    [updateAndPersist]
  )

  const remove = useCallback(
    (stopId: number, routeId: number) => {
      updateAndPersist((prev) => removeFavorita(prev, stopId, routeId))
    },
    [updateAndPersist]
  )

  const isFav = useCallback(
    (stopId: number, routeId: number) => isFavorita(favoritas, stopId, routeId),
    [favoritas]
  )

  const registrarUso = useCallback(
    (stopId: number, routeId: number) => {
      updateAndPersist((prev) => incrementFavoritaUse(prev, stopId, routeId))
    },
    [updateAndPersist]
  )

  const clear = useCallback(() => {
    setFavoritas([])
    saveFavoritas([])
  }, [])

  return {
    favoritas,
    add,
    remove,
    isFav,
    registrarUso,
    clear,
  }
}
