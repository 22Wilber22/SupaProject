import { Suspense, lazy, type ComponentProps } from 'react'
import type { TransitMap as TransitMapType } from './TransitMap'

const TransitMap = lazy(() => import('./TransitMap'))

type LazyTransitMapProps = ComponentProps<typeof TransitMapType>

export function LazyTransitMap(props: LazyTransitMapProps) {
  const isMini = props.variant === 'mini'
  return (
    <Suspense
      fallback={
        <div
          className={`map-shell map-loading ${isMini ? 'map-shell--mini' : ''}`}
          role="status"
        >
          Cargando mapa...
        </div>
      }
    >
      <TransitMap {...props} />
    </Suspense>
  )
}
