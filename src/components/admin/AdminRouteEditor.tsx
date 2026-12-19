import { Suspense, lazy, useEffect, useMemo, useState } from 'react'
import {
  ADMIN_LIMITS,
  addPathPoint,
  addStop,
  isDraftDirty,
  movePathPoint,
  moveStopPoint,
  removeLastPathPoint,
  removePathPoint,
  removeStop,
  renameStop,
  shiftStop,
  sortStopsAlongPath,
  validateDraft,
  type RouteDraft,
} from '../../lib/adminRoutes'
import { deleteRoute, saveRoute } from '../../lib/adminApi'
import type { AdminMapMode } from './AdminMap'

const AdminMap = lazy(() => import('./AdminMap'))

interface AdminRouteEditorProps {
  /** Lo guardado en Supabase (null si la ruta es nueva). */
  saved: RouteDraft | null
  initial: RouteDraft
  otherPaths: [number, number][][]
  onSaved: (routeId: number) => void | Promise<void>
  onDeleted: () => void
  onDirtyChange: (dirty: boolean) => void
  onClose: () => void
}

export function AdminRouteEditor({
  saved,
  initial,
  otherPaths,
  onSaved,
  onDeleted,
  onDirtyChange,
  onClose,
}: AdminRouteEditorProps) {
  const [draft, setDraft] = useState<RouteDraft>(initial)
  const [mode, setMode] = useState<AdminMapMode>(initial.path.length < 2 ? 'trazado' : 'paradas')
  const [selectedStop, setSelectedStop] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [showErrors, setShowErrors] = useState(false)

  const check = useMemo(() => validateDraft(draft), [draft])
  const dirty = isDraftDirty(draft, saved)
  const isNew = draft.id === null

  useEffect(() => {
    onDirtyChange(dirty)
  }, [dirty, onDirtyChange])

  function update(next: RouteDraft) {
    setDraft(next)
    setError(null)
  }

  function handleMapClick(lat: number, lng: number) {
    if (mode === 'trazado') {
      update(addPathPoint(draft, lat, lng))
    } else {
      const next = addStop(draft, lat, lng)
      if (next !== draft) {
        update(next)
        const added = next.stops.findIndex((s) => !draft.stops.includes(s))
        setSelectedStop(added === -1 ? null : added)
      }
    }
  }

  async function handleSave() {
    setShowErrors(true)
    if (check.errors.length > 0) return
    setBusy(true)
    setError(null)
    const result = await saveRoute(draft)
    if ('error' in result) {
      setBusy(false)
      setError(result.error)
      return
    }
    await onSaved(result.id)
  }

  async function handleDelete() {
    if (draft.id === null) return
    if (!confirmDelete) {
      setConfirmDelete(true)
      return
    }
    setBusy(true)
    const result = await deleteRoute(draft.id)
    setBusy(false)
    setConfirmDelete(false)
    if (result) {
      setError(result.error)
      return
    }
    onDeleted()
  }

  return (
    <section className="admin-editor stack" aria-label="Editar ruta">
      <div className="row-between">
        <h2 className="page-title">{isNew ? 'Ruta nueva' : `Editar: ${saved?.name ?? draft.name}`}</h2>
        <button type="button" className="btn btn--secondary admin-btn-sm" onClick={onClose}>
          Cerrar
        </button>
      </div>

      <div className="admin-fields">
        <label className="field">
          Nombre de la ruta
          <input
            value={draft.name}
            maxLength={ADMIN_LIMITS.nameMax}
            placeholder="Ruta 102"
            onChange={(e) => update({ ...draft, name: e.target.value })}
          />
        </label>
        <label className="field">
          Sentido
          <input
            value={draft.direction}
            maxLength={ADMIN_LIMITS.nameMax}
            placeholder="Hacia el centro"
            onChange={(e) => update({ ...draft, direction: e.target.value })}
          />
        </label>
      </div>

      <div className="admin-modes" role="group" aria-label="Qué hace un clic en el mapa">
        <button
          type="button"
          className={`btn admin-mode ${mode === 'trazado' ? 'admin-mode--active' : ''}`}
          aria-pressed={mode === 'trazado'}
          onClick={() => setMode('trazado')}
        >
          Trazado ({draft.path.length} puntos)
        </button>
        <button
          type="button"
          className={`btn admin-mode ${mode === 'paradas' ? 'admin-mode--active' : ''}`}
          aria-pressed={mode === 'paradas'}
          onClick={() => setMode('paradas')}
        >
          Paradas ({draft.stops.length})
        </button>
      </div>

      <p className="muted small">
        {mode === 'trazado'
          ? 'Clic en el mapa agrega un punto al final del recorrido. Arrastrá un punto para moverlo; clic derecho (o mantener presionado) lo quita.'
          : 'Clic en el mapa agrega una parada pegada al trazado, en el orden del recorrido. Arrastrala para ajustarla.'}
      </p>

      {mode === 'trazado' && (
        <div className="admin-row">
          <button
            type="button"
            className="btn btn--secondary admin-btn-sm"
            disabled={draft.path.length === 0}
            onClick={() => update(removeLastPathPoint(draft))}
          >
            Deshacer último punto
          </button>
          <button
            type="button"
            className="btn btn--secondary admin-btn-sm"
            disabled={draft.path.length === 0}
            onClick={() => update({ ...draft, path: [] })}
          >
            Borrar trazado
          </button>
        </div>
      )}

      <Suspense
        fallback={
          <div className="map-shell map-loading admin-map-shell" role="status">
            Cargando mapa...
          </div>
        }
      >
        <AdminMap
          mode={mode}
          path={draft.path}
          stops={draft.stops}
          otherPaths={otherPaths}
          selectedStop={selectedStop}
          fitKey={String(initial.id ?? 'nueva')}
          onMapClick={handleMapClick}
          onPathPointMove={(i, lat, lng) => update(movePathPoint(draft, i, lat, lng))}
          onPathPointRemove={(i) => update(removePathPoint(draft, i))}
          onStopMove={(i, lat, lng) => update(moveStopPoint(draft, i, lat, lng))}
          onSelectStop={(i) => {
            setSelectedStop(i)
            document.getElementById(`admin-stop-${i}`)?.focus()
          }}
        />
      </Suspense>

      <div className="stack">
        <div className="row-between">
          <h3>Paradas en orden</h3>
          <button
            type="button"
            className="btn btn--secondary admin-btn-sm"
            disabled={draft.stops.length < 2 || draft.path.length < 2}
            onClick={() => update(sortStopsAlongPath(draft))}
          >
            Ordenar según el trazado
          </button>
        </div>
        {draft.stops.length === 0 ? (
          <p className="muted small">Todavía no hay paradas. Elegí «Paradas» y hacé clic en el mapa.</p>
        ) : (
          <ol className="admin-stops">
            {draft.stops.map((stop, i) => (
              <li
                key={stop.key}
                className={`admin-stop-row ${i === selectedStop ? 'admin-stop-row--selected' : ''}`}
              >
                <span className="admin-stop-num" aria-hidden="true">
                  {i + 1}
                </span>
                <label className="field admin-stop-name">
                  <span className="sr-only">Nombre de la parada {i + 1}</span>
                  <input
                    id={`admin-stop-${i}`}
                    value={stop.name}
                    maxLength={ADMIN_LIMITS.nameMax}
                    onFocus={() => setSelectedStop(i)}
                    onChange={(e) => update(renameStop(draft, i, e.target.value))}
                  />
                </label>
                <button
                  type="button"
                  className="btn btn--secondary admin-icon-btn"
                  aria-label={`Subir parada ${i + 1}`}
                  disabled={i === 0}
                  onClick={() => {
                    update(shiftStop(draft, i, -1))
                    setSelectedStop(i - 1)
                  }}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="btn btn--secondary admin-icon-btn"
                  aria-label={`Bajar parada ${i + 1}`}
                  disabled={i === draft.stops.length - 1}
                  onClick={() => {
                    update(shiftStop(draft, i, 1))
                    setSelectedStop(i + 1)
                  }}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="btn btn--secondary admin-icon-btn"
                  aria-label={`Quitar parada ${i + 1}`}
                  onClick={() => {
                    update(removeStop(draft, i))
                    setSelectedStop(null)
                  }}
                >
                  ✕
                </button>
              </li>
            ))}
          </ol>
        )}
      </div>

      {showErrors && check.errors.length > 0 && (
        <div className="alert alert--error" role="alert">
          <strong>Falta corregir:</strong>
          <ul className="admin-list">
            {check.errors.map((msg) => (
              <li key={msg}>{msg}</li>
            ))}
          </ul>
        </div>
      )}
      {check.warnings.length > 0 && (
        <div className="alert alert--warn">
          <ul className="admin-list">
            {check.warnings.map((msg) => (
              <li key={msg}>{msg}</li>
            ))}
          </ul>
        </div>
      )}
      {error && (
        <p className="alert alert--error" role="alert">
          {error}
        </p>
      )}

      <div className="admin-row">
        <button
          type="button"
          className="btn btn--primary"
          disabled={busy || !dirty}
          onClick={() => void handleSave()}
        >
          {busy ? 'Guardando...' : isNew ? 'Crear ruta' : 'Guardar cambios'}
        </button>
        {dirty && !isNew && saved && (
          <button
            type="button"
            className="btn btn--secondary"
            disabled={busy}
            onClick={() => {
              update(saved)
              setSelectedStop(null)
              setShowErrors(false)
            }}
          >
            Descartar cambios
          </button>
        )}
        {!isNew && (
          <button
            type="button"
            className="btn admin-btn-danger"
            disabled={busy}
            onClick={() => void handleDelete()}
            onBlur={() => setConfirmDelete(false)}
          >
            {confirmDelete ? '¿Seguro? Borrar ruta y paradas' : 'Borrar ruta'}
          </button>
        )}
      </div>
    </section>
  )
}
