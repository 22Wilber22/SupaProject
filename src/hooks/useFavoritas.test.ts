import { describe, expect, it } from 'vitest'
import {
  addFavorita,
  FAVORITAS_STORAGE_KEY,
  incrementFavoritaUse,
  isFavorita,
  loadFavoritas,
  removeFavorita,
  saveFavoritas,
  sortFavoritasByUses,
} from './useFavoritas'
import type { FavoritaItem } from '../types/transit'

function createMemoryStorage(): Storage {
  const map = new Map<string, string>()
  return {
    get length() {
      return map.size
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    removeItem: (key: string) => {
      map.delete(key)
    },
    setItem: (key: string, value: string) => {
      map.set(key, value)
    },
  }
}

describe('useFavoritas helpers', () => {
  it('agrega sin duplicados, consulta isFavorita y elimina', () => {
    let list: FavoritaItem[] = []
    list = addFavorita(list, 2, 1, '2026-12-10T18:00:00Z')
    list = addFavorita(list, 2, 1, '2026-12-10T18:01:00Z')
    list = addFavorita(list, 4, 1, '2026-12-10T18:02:00Z')

    expect(list).toHaveLength(2)
    expect(isFavorita(list, 2, 1)).toBe(true)
    expect(isFavorita(list, 5, 1)).toBe(false)

    list = removeFavorita(list, 2, 1)
    expect(list).toHaveLength(1)
    expect(isFavorita(list, 2, 1)).toBe(false)
  })

  it('incrementa uses solo si está guardada y ordena por mayor uso', () => {
    let list: FavoritaItem[] = []
    list = addFavorita(list, 2, 1, '2026-12-10T18:00:00Z')
    list = addFavorita(list, 4, 1, '2026-12-10T18:01:00Z')

    list = incrementFavoritaUse(list, 4, 1)
    list = incrementFavoritaUse(list, 4, 1)
    list = incrementFavoritaUse(list, 6, 1) // no favorita, no agrega

    const sorted = sortFavoritasByUses(list)
    expect(sorted[0].stop_id).toBe(4)
    expect(sorted[0].uses).toBe(2)
    expect(sorted[1].stop_id).toBe(2)
  })

  it('persiste en cf_favoritas y tolera JSON corrupto', () => {
    const storage = createMemoryStorage()
    const items = addFavorita([], 3, 1, '2026-12-10T18:00:00Z')
    saveFavoritas(items, storage)

    expect(storage.getItem(FAVORITAS_STORAGE_KEY)).not.toBeNull()
    expect(loadFavoritas(storage)).toEqual(items)

    storage.setItem(FAVORITAS_STORAGE_KEY, '{no-json')
    expect(loadFavoritas(storage)).toEqual([])
  })
})
