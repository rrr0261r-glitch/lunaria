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

export function SceneSelect({ onEnter }: { onEnter: (scene: Scene) => void }) {
  const [chosen, setChosen] = useState<Scene | null>(null)
  const [chosenRect, setChosenRect] = useState<DOMRect | null>(null)
  const [expanded, setExpanded] = useState(false)
  const busy = useRef(false)
  const scenes = getScenesForTime()

  const pick = (scene: Scene, el: HTMLElement) => {
    if (busy.current) return
    busy.current = true
    const rect = el.getBoundingClientRect()
    setChosenRect(rect)
    setChosen(scene)

    // 2フレーム後に展開開始
    requestAnimationFrame(() =>
      requestAnimationFrame(() => setExpanded(true))
    )

    // 1.4s後に親に通知（書く画面へ）
    setTimeout(() => onEnter(scene), 1400)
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
        opacity: chosen ? 0 : 1,
        transition: 'opacity 0.3s ease',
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

      {/* 選んだ写真の拡大（書く画面への橋渡し） */}
      {chosen && chosenRect && (
        <div style={{
          position: 'fixed',
          zIndex: 20,
          backgroundImage: `url(${chosen.src})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          borderRadius: expanded ? '0px' : '12px',
          top: expanded ? 0 : chosenRect.top,
          left: expanded ? 0 : chosenRect.left,
          width: expanded ? '100vw' : `${chosenRect.width}px`,
          height: expanded ? '100svh' : `${chosenRect.height}px`,
          transition: `all 1.4s cubic-bezier(0.22, 1, 0.36, 1)`,
        }} />
      )}
    </div>
  )
}