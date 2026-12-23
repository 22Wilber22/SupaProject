import { describe, expect, it, vi } from 'vitest'
import {
  createTrailRecorder,
  makeTrailPoint,
  TRAIL_BATCH_MAX,
  TRAIL_FLUSH_AT,
  TRAIL_QUEUE_MAX,
  type TrailPoint,
} from './trail'

const T0 = Date.parse('2026-12-23T14:00:00Z')

function point(i: number): TrailPoint {
  return makeTrailPoint(2, { latitude: 13.69 + i / 1e5, longitude: -89.21 }, T0 + i * 3000)!
}

describe('makeTrailPoint', () => {
  it('arma el punto con precisión, velocidad y hora del GPS', () => {
    expect(
      makeTrailPoint(2, { latitude: 13.6912345678, longitude: -89.2109876543, accuracy: 8.26, speed: 4.04 }, T0)
    ).toEqual({
      vehicle_id: 2,
      lat: 13.691235,
      lng: -89.210988,
      accuracy_m: 8.3,
      speed_mps: 4,
      recorded_at: '2026-12-23T14:00:00.000Z',
    })
  })

  it('deja en null la precisión o velocidad que falta o no tiene sentido', () => {
    const p = makeTrailPoint(2, { latitude: 13.69, longitude: -89.21, accuracy: null, speed: NaN }, T0)
    expect(p?.accuracy_m).toBeNull()
    expect(p?.speed_mps).toBeNull()
    expect(makeTrailPoint(2, { latitude: 13.69, longitude: -89.21, speed: 500 }, T0)?.speed_mps).toBeNull()
  })

  it.each([
    [{ latitude: 40, longitude: -89.21 }],
    [{ latitude: 13.69, longitude: 10 }],
    [{ latitude: NaN, longitude: -89.21 }],
  ])('descarta posiciones fuera de El Salvador %j', (coords) => {
    expect(makeTrailPoint(2, coords, T0)).toBeNull()
  })

  it('descarta un vehículo inválido', () => {
    expect(makeTrailPoint(0, { latitude: 13.69, longitude: -89.21 }, T0)).toBeNull()
  })
})

describe('createTrailRecorder', () => {
  it('manda por lotes al juntar suficientes puntos', async () => {
    const send = vi.fn().mockResolvedValue(true)
    const rec = createTrailRecorder(send)
    for (let i = 0; i < TRAIL_FLUSH_AT - 1; i++) rec.add(point(i))
    expect(send).not.toHaveBeenCalled()
    rec.add(point(TRAIL_FLUSH_AT))
    await rec.flush()
    expect(send).toHaveBeenCalledTimes(1)
    expect(send.mock.calls[0][0]).toHaveLength(TRAIL_FLUSH_AT)
    expect(rec.stats()).toEqual({ sent: TRAIL_FLUSH_AT, pending: 0, dropped: 0 })
  })

  it('si falla la red, los puntos quedan en la cola y salen en el siguiente envío', async () => {
    const send = vi.fn().mockResolvedValueOnce(false).mockRejectedValueOnce(new Error('x')).mockResolvedValue(true)
    const rec = createTrailRecorder(send)
    rec.add(point(1))
    rec.add(point(2))
    expect(await rec.flush()).toBe(false)
    expect(await rec.flush()).toBe(false)
    expect(rec.stats().pending).toBe(2)
    rec.add(point(3))
    expect(await rec.flush()).toBe(true)
    expect(send.mock.calls[2][0].map((p: TrailPoint) => p.recorded_at)).toEqual(
      [1, 2, 3].map((i) => point(i).recorded_at)
    )
    expect(rec.stats()).toEqual({ sent: 3, pending: 0, dropped: 0 })
  })

  it('no manda el mismo punto dos veces si entran puntos mientras se envía', async () => {
    let release: (v: boolean) => void = () => {}
    const send = vi.fn().mockImplementationOnce(() => new Promise<boolean>((r) => (release = r))).mockResolvedValue(true)
    const rec = createTrailRecorder(send)
    rec.add(point(1))
    const first = rec.flush()
    const second = rec.flush()
    rec.add(point(2))
    release(true)
    expect(await first).toBe(true)
    expect(await second).toBe(true)
    const all = send.mock.calls.flatMap((c) => c[0] as TrailPoint[]).map((p) => p.recorded_at)
    expect(all).toEqual([point(1).recorded_at, point(2).recorded_at])
  })

  it('parte la cola en lotes del tamaño máximo', async () => {
    const send = vi.fn().mockResolvedValue(false)
    const rec = createTrailRecorder(send)
    for (let i = 0; i < TRAIL_BATCH_MAX + 5; i++) rec.add(point(i))
    await rec.flush()
    send.mockResolvedValue(true)
    await rec.flush()
    const sizes = send.mock.calls.slice(-2).map((c) => (c[0] as TrailPoint[]).length)
    expect(sizes).toEqual([TRAIL_BATCH_MAX, 5])
  })

  it('con la cola llena descarta lo más viejo y lo cuenta', () => {
    const send = vi.fn().mockResolvedValue(false)
    const rec = createTrailRecorder(send)
    for (let i = 0; i < TRAIL_QUEUE_MAX + 3; i++) rec.add(point(i % 1000))
    expect(rec.stats()).toEqual({ sent: 0, pending: TRAIL_QUEUE_MAX, dropped: 3 })
  })

  it('avisa los cambios de conteo', async () => {
    const onChange = vi.fn()
    const rec = createTrailRecorder(vi.fn().mockResolvedValue(true), onChange)
    rec.add(point(1))
    await rec.flush()
    expect(onChange).toHaveBeenLastCalledWith({ sent: 1, pending: 0, dropped: 0 })
  })
})
