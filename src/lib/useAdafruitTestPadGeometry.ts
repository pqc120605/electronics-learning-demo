import { useEffect, useState } from 'react'
import { loadAdafruitTestPadGeometry, type AdafruitTestPadGeometry } from './arduinoTestPadSurfacesR38'

type Status = { boardId: string; state: 'ready'; geometry: AdafruitTestPadGeometry }
  | { boardId: string; state: 'unavailable' }

export function useAdafruitTestPadGeometry(boardId: string | undefined) {
  const [resolved, setResolved] = useState<Status>()
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!boardId) return
    let active = true
    void loadAdafruitTestPadGeometry(boardId).then(geometry => {
      if (active && geometry) setResolved({ boardId, state: 'ready', geometry })
    }).catch(() => {
      if (active) setResolved({ boardId, state: 'unavailable' })
    })
    return () => { active = false }
  }, [boardId, attempt])

  const status = resolved?.boardId === boardId ? resolved : undefined
  return {
    state: boardId ? status?.state ?? 'loading' : 'inactive',
    geometry: status?.state === 'ready' ? status.geometry : undefined,
    retry: () => { setResolved(undefined); setAttempt(value => value + 1) },
  } as const
}
