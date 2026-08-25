"use client"

import { useRef, useState } from "react"

export type Scene = {
  id: string
  src: string
  label: string
}

export function getTimeOfDay(): 'morning' | 'midday' | 'evening' | 'night' {
  const hour = new Date().getHours()
  if (hour >= 5 && hour < 10) return 'morning'
  if (hour >= 10 && hour < 16) return 'midday'
  if (hour >= 16 && hour < 19) return 'evening'
  return 'night'
}

function getScenesForTime(): Scene[] {
  const time = getTimeOfDay()
  return [1, 2, 3, 4].map(n => ({
    id: `${time}-${n}`,
    src: `/scene-${time}-${n}.jpg`,
    label: `${time} ${n}`,
  }))
}

type Phase = 'idle' | 'expanding' | 'circle' | 'done'

export function SceneSelect({ onEnter }: { onEnter: (scene: Scene) => void }) {
  const [chosen, setChosen] = useState<Scene | null>(null)
  const [phase, setPhase] = useState<Phase>('idle')
  const [chosenRect, setChosenRect] = useState<DOMRect | null>(null)
  const [showCircle, setShowCircle] = useState(false)
  const [showDone, setShowDone] = useState(false)
  const busy = useRef(false)
  const scenes = getScenesForTime()

  const pick = (scene: Scene, el: HTMLElement) => {
    if (busy.current) return
    busy.current = true
    const rect = el.getBoundingClientRect()
    setChosenRect(rect)
    setChosen(scene)
    setPhase('expanding')

    // 0.5s → 暗転 + 円出現
    setTimeout(() => setShowCircle(true), 500)

    // 1.4s → 完了 → 親に通知
    setTimeout(() => {
      setShowDone(true)
      setTimeout(() => onEnter(scene), 600)
    }, 1400)
  }

  return (
    <div style={{
      position: 'relative',
      flex: 1,
      overflow: 'hidden',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
    }}>

      {/* グリッド */}
      <div style={{
        display: 'grid',
        width: '80vw',
        maxWidth: '340px',
        height: '72vh',
        maxHeight: '480px',
        gridTemplateColumns: '1fr 1fr',
        gridTemplateRows: '1fr 1fr',
        gap: '10px',
        opacity: phase === 'idle' ? 1 : 0,
        transition: 'opacity 0.4s ease',
        animation: 'lunaria-fade-in 2.4s ease-out both',
      }}>
        {scenes.map((scene, i) => (
          <button
            key={scene.id}
            type="button"
            aria-label={scene.label}
            onClick={(e) => pick(scene, e.currentTarget)}
            style={{
              position: 'relative',
              overflow: 'hidden',
              border: 'none',
              padding: 0,
              cursor: 'pointer',
              borderRadius: '12px',
              animation: `lunaria-fade-in 1.8s ease-out ${i * 260}ms both`,
            }}
          >
            <span style={{
              position: 'absolute',
              inset: 0,
              backgroundImage: `url(${scene.src})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
            }} />
            <span style={{
              position: 'absolute',
              inset: 0,
              boxShadow: 'inset 0 0 40px 10px rgba(60,58,52,0.18)',
              borderRadius: '12px',
            }} />
          </button>
        ))}
      </div>

      {/* 選んだ写真の拡大 */}
      {chosen && chosenRect && phase !== 'idle' && (
        <div style={{
          position: 'fixed',
          zIndex: 20,
          backgroundImage: `url(${chosen.src})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          borderRadius: phase === 'expanding' ? '12px' : '0px',
          top: phase === 'expanding' ? chosenRect.top : 0,
          left: phase === 'expanding' ? chosenRect.left : 0,
          width: phase === 'expanding' ? chosenRect.width : '100vw',
          height: phase === 'expanding' ? chosenRect.height : '100svh',
          transform: phase === 'expanding' ? 'scale(1)' : 'scale(1.04)',
          transition: `all 1.4s cubic-bezier(0.22, 1, 0.36, 1)`,
        }} />
      )}

      {/* 暗転オーバーレイ */}
      {showCircle && (
        <div style={{
          position: 'fixed',
          inset: 0,
          zIndex: 25,
          background: 'rgba(30,28,24,0.35)',
          animation: 'lunaria-fade-in 0.6s ease both',
        }} />
      )}

      {/* 半透明の円 */}
      {showCircle && (
        <div style={{
          position: 'fixed',
          zIndex: 30,
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
          width: 'min(78vw, 320px)',
          height: 'min(78vw, 320px)',
          borderRadius: '50%',
          border: '1px solid rgba(255,255,255,0.2)',
          background: 'radial-gradient(120% 120% at 50% 30%, rgba(255,250,242,0.15) 0%, rgba(181,196,177,0.08) 45%, rgba(168,191,192,0.1) 100%)',
          animation: 'lunaria-circle-expand 0.8s cubic-bezier(0.22,1,0.36,1) both',
        }} />
      )}

      {/* 残しました */}
      {showDone && (
        <p style={{
          position: 'fixed',
          zIndex: 35,
          bottom: '20%',
          left: '50%',
          transform: 'translateX(-50%)',
          fontFamily: "'Shippori Mincho', serif",
          fontSize: '14px',
          letterSpacing: '0.6em',
          color: 'rgba(255,252,245,0.85)',
          animation: 'lunaria-rise-in 0.8s ease both',
          whiteSpace: 'nowrap',
        }}>
          残しました
        </p>
      )}

    </div>
  )
}