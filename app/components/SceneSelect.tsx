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

const CAPTIONS: Record<string, string> = {
  'morning-1': '光がはじまる前',
  'morning-2': '霧のなかで',
  'morning-3': '静かな水辺',
  'morning-4': '朝の道',
  'midday-1': '光の中心で',
  'midday-2': '揺れる葉かげ',
  'midday-3': '凪いだ水面',
  'midday-4': '影のない道',
  'evening-1': '光が沈むころ',
  'evening-2': '薄れゆく空',
  'evening-3': '波打ち際',
  'evening-4': '帰り道',
  'night-1': '光の消えた場所',
  'night-2': '星霧の中',
  'night-3': '眠る水面',
  'night-4': '夜のとばり',
}

type Phase = 'idle' | 'expanding'

const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)'
const TAP_THRESHOLD = 8

export function SceneSelect({ onEnter }: { onEnter: (scene: Scene) => void }) {
  const [scenes] = useState<Scene[]>(getScenesForTime)
  const [activeIndex, setActiveIndex] = useState(0)
  const [chosen, setChosen] = useState<Scene | null>(null)
  const [phase, setPhase] = useState<Phase>('idle')
  const [dragOffset, setDragOffset] = useState(0)
  const [isDragging, setIsDragging] = useState(false)
  const dragStartY = useRef<number | null>(null)
  const busy = useRef(false)

  const handleTap = (scene: Scene) => {
    if (busy.current) return
    busy.current = true
    setChosen(scene)
    setPhase('expanding')
    setTimeout(() => onEnter(scene), 1400)
  }

  const onPointerDown = (e: React.PointerEvent) => {
    if (phase !== 'idle') return
    dragStartY.current = e.clientY
    setIsDragging(true)
  }

  const onPointerMove = (e: React.PointerEvent) => {
    if (dragStartY.current === null) return
    setDragOffset(e.clientY - dragStartY.current)
  }

  const onPointerUp = (e: React.PointerEvent) => {
    if (dragStartY.current === null) return
    const delta = e.clientY - dragStartY.current
    const distance = Math.abs(delta)
    dragStartY.current = null
    setIsDragging(false)
    setDragOffset(0)

    if (distance < TAP_THRESHOLD) {
      handleTap(scenes[activeIndex])
      return
    }

    const threshold = window.innerHeight * 0.16
    if (delta < -threshold && activeIndex < scenes.length - 1) {
      setActiveIndex(i => i + 1)
    } else if (delta > threshold && activeIndex > 0) {
      setActiveIndex(i => i - 1)
    }
  }

  return (
    <div
      style={{
        position: 'relative',
        flex: 1,
        overflow: 'hidden',
      }}
    >
      {/* スワイプトラック */}
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        style={{
          position: 'absolute',
          inset: 0,
          touchAction: 'none',
          cursor: phase === 'idle' ? 'grab' : 'default',
        }}
      >
        <div
          style={{
            position: 'absolute',
            inset: 0,
            transform: `translateY(calc(${-activeIndex * 100}svh + ${dragOffset}px))`,
            transition: isDragging ? 'none' : `transform 0.5s ${EASE}`,
          }}
        >
          {scenes.map((scene) => {
            const isChosen = chosen?.id === scene.id
            const visible = phase === 'idle' || isChosen
            return (
              <div
                key={scene.id}
                style={{
                  position: 'relative',
                  width: '100vw',
                  height: '100svh',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    inset: '-3%',
                    backgroundImage: `url(${scene.src})`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                    opacity: visible ? 1 : 0,
                    transform: phase === 'expanding' && isChosen ? 'scale(1.06)' : 'scale(1)',
                    transition: `opacity 0.3s ease, transform 1.4s ${EASE}`,
                    zIndex: isChosen ? 2 : 1,
                  }}
                />
              </div>
            )
          })}
        </div>
      </div>

      {/* ビネット */}
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 10,
          pointerEvents: 'none',
          background: 'radial-gradient(120% 85% at 50% 45%, transparent 55%, rgba(46,52,42,0.38) 100%)',
          opacity: phase === 'idle' ? 1 : 0,
          transition: 'opacity 0.3s ease',
        }}
      />

      {/* キャプション */}
      <p
        key={scenes[activeIndex].id}
        style={{
          position: 'fixed',
          left: '24px',
          bottom: '64px',
          zIndex: 15,
          margin: 0,
          fontFamily: "'Shippori Mincho', serif",
          fontSize: '13px',
          letterSpacing: '0.35em',
          color: 'rgba(250,247,240,0.88)',
          opacity: phase === 'idle' ? 1 : 0,
          transition: 'opacity 0.3s ease',
          animation: 'lunaria-fade-in 0.6s ease both',
          pointerEvents: 'none',
        }}
      >
        {CAPTIONS[scenes[activeIndex].id]}
      </p>

      {/* スワイプインジケーター */}
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          left: '50%',
          bottom: '28px',
          transform: 'translateX(-50%)',
          zIndex: 15,
          display: 'flex',
          gap: '8px',
          opacity: phase === 'idle' ? 1 : 0,
          transition: 'opacity 0.3s ease',
          pointerEvents: 'none',
        }}
      >
        {scenes.map((scene, i) => (
          <span
            key={scene.id}
            style={{
              width: '5px',
              height: '5px',
              borderRadius: '50%',
              background: i === activeIndex ? 'rgba(250,247,240,0.9)' : 'rgba(250,247,240,0.32)',
              transition: 'background 0.4s ease',
            }}
          />
        ))}
      </div>

      {/* キーボード / スクリーンリーダー用の選択肢 */}
      <div style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
        {scenes.map((scene) => (
          <button
            key={scene.id}
            type="button"
            aria-label={scene.label}
            onClick={() => {
              setActiveIndex(scenes.indexOf(scene))
              handleTap(scene)
            }}
          >
            {scene.label}
          </button>
        ))}
      </div>
    </div>
  )
}
