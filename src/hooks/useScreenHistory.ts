import { useCallback, useEffect, useRef, useState } from 'react'
import {
  readScreen,
  sameScreen,
  withAppState,
  type ScreenState,
} from '../lib/screenHistory'

/**
 * Pantalla de la app sincronizada con el historial del navegador:
 * cada cambio de pantalla agrega una entrada y el botón atrás la deshace.
 */
export function useScreenHistory() {
  const [screen, setScreen] = useState<ScreenState>(() => readScreen(window.history.state))
  const screenRef = useRef(screen)

  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      const next = readScreen(event.state)
      screenRef.current = next
      setScreen(next)
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  // La entrada actual siempre refleja la pantalla, también la primera vez.
  useEffect(() => {
    window.history.replaceState(withAppState(window.history.state, screen), '')
  }, [screen])

  const goTo = useCallback((next: ScreenState) => {
    if (sameScreen(screenRef.current, next)) return
    window.history.pushState(withAppState(window.history.state, next), '')
    screenRef.current = next
    setScreen(next)
  }, [])

  return { screen, goTo }
}
