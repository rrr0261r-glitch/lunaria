"use client"

import { authHeader } from '@/lib/mvp/client'
import { scopedStorage } from '@/lib/account/scope'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { EmotionCircle2, type EmotionPoint } from "./EmotionCircle2"
import { SceneSelect, type Scene, getTimeOfDay } from "./SceneSelect"
import { writeNote } from "@/lib/journal/store"


function pad(n: number) { return String(n).padStart(2, '0') }
function keyFor(d: Date) {
  return `lunaria_note_${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function readEmotion(text: string, index: number): EmotionPoint {
  let h = 0
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0
  const a = ((h % 997) / 997) * Math.PI * 2
  const r = 0.25 + ((h >> 7) % 1000) / 1000 * 0.6
  const x = Math.cos(a) * r
  const y = Math.sin(a) * r
  const hue = h % 360
  const sat = 20 + ((h >> 3) % 26)
  const light = 48 + ((h >> 5) % 22)
  return {
    id: `${Date.now()}-${index}`,
    x,
    y,
    color: `hsl(${hue} ${sat}% ${light}%)`,
  }
}

type Phase = "scene" | "writing" | "placed"

export function LunariaToday() {
  const router = useRouter()
  const [phase, setPhase] = useState<Phase>("scene")
  const [scene, setScene] = useState<Scene | null>(null)
  const [text, setText] = useState("")
  const [past, setPast] = useState<EmotionPoint[]>([])
  const [latest, setLatest] = useState<EmotionPoint | null>(null)
  const countRef = useRef(0)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useLayoutEffect(() => {
    const el = textareaRef.current
    if (el) el.setSelectionRange(el.value.length, el.value.length)
  }, [text])

  useEffect(() => {
  try {
    if (!localStorage.getItem('lunaria_intro_seen')) {
      router.push('/intro')
      return
    }

    // 今月の過去の点を読み込む
    const now = new Date()
    const prefix = `lunaria_note_${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-`
    const todayKey = `${prefix}${String(now.getDate()).padStart(2, '0')}`
    const stars: EmotionPoint[] = []

    for (let i = 0; i < scopedStorage().length; i++) {
      const k = scopedStorage().key(i)
      if (!k || !k.startsWith(prefix)) continue
      try {
        const obj = JSON.parse(scopedStorage().getItem(k) || '{}')
        if (typeof obj.moodX !== 'number') continue
        if (k === todayKey) {
          // 今日の点
          setLatest({
            id: todayKey,
            x: obj.moodX,
            y: obj.moodY,
            color: obj.moodColor ?? 'hsl(200, 25%, 58%)',
          })
          setPhase('placed')
          setText(obj.moodText ?? '')
        } else {
          // 過去の点
          stars.push({
            id: k,
            x: obj.moodX,
            y: obj.moodY,
            color: obj.moodColor ?? 'hsl(200, 25%, 58%)',
          })
        }
      } catch {}
    }
    setPast(stars)
  } catch {}
}, [router])
  

  const hasText = text.trim().length > 0
 
  const keep = async () => {
  if (!hasText) return
  setPhase('placed')
  const body = text.trim()
  // 既存の記録(暦の気づき・感謝など)は残したまま、今日の点と言葉だけ更新する
  const persist = (p: EmotionPoint) => {
    writeNote(keyFor(new Date()).replace('lunaria_note_', ''), {
      moodX: p.x, moodY: p.y, moodColor: p.color, moodText: body,
    }, 'today')
  }

  try {
    const res = await fetch('/api/analyze-mood', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await authHeader()) },
      body: JSON.stringify({ text: body }),
    })
    const data = await res.json()
    const nx = Math.max(-0.95, Math.min(0.95, data.x ?? 0))
    const ny = Math.max(-0.95, Math.min(0.95, data.y ?? 0))
    const color = data.color ?? 'hsl(200, 25%, 58%)'
    
    const point: EmotionPoint = {
      id: `${Date.now()}-${countRef.current++}`,
      x: nx,
      y: ny,
      color,
    }
    setLatest(point)
    persist(point)
  } catch {
    // フォールバック(通信に失敗しても、書いた言葉は端末に保存する)
    const point = readEmotion(body, countRef.current++)
    setLatest(point)
    persist(point)
  }
}
 

  const returnToWriting = () => {
    if (latest) setPast((p) => [...p, latest])
    setLatest(null)
    setText("")
    setPhase("writing")
  }

  const timeOfDay = getTimeOfDay()

const bgGradient: Record<string, string> = {
  morning: 'linear-gradient(180deg, #C8D5C0 0%, #E8E4D8 40%, #F5F0E8 100%)',
  midday:  'linear-gradient(180deg, #D8DDD0 0%, #ECEAE2 40%, #F8F5EE 100%)',
  evening: 'linear-gradient(180deg, #C4A882 0%, #D4B896 40%, #E8D8C0 100%)',
  night:   'linear-gradient(180deg, #1C2440 0%, #2A3060 40%, #3A3858 100%)',
}

const textColor: Record<string, string> = {
  morning: 'rgba(58,58,50,0.85)',
  midday:  'rgba(58,58,50,0.85)',
  evening: 'rgba(58,42,28,0.85)',
  night:   'rgba(237,232,220,0.85)',
}

const placeholderColor: Record<string, string> = {
  morning: 'rgba(58,58,50,0.3)',
  midday:  'rgba(58,58,50,0.3)',
  evening: 'rgba(58,42,28,0.3)',
  night:   'rgba(237,232,220,0.3)',
}

  const background = useMemo(() => (
  <>
    <div
      aria-hidden="true"
      style={{
        position: 'absolute',
        inset: 0,
        background: scene ? undefined : bgGradient[timeOfDay],
        backgroundImage: scene ? `url(${scene.src})` : undefined,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        animation: 'lunaria-drift 40s ease-in-out infinite',
        pointerEvents: 'none',
        transition: 'background 2s ease',
      }}
    />
    <div
      aria-hidden="true"
      style={{
        position: 'absolute',
        inset: 0,
        mixBlendMode: 'soft-light',
        background: 'radial-gradient(38% 30% at 32% 24%, rgba(255,248,238,0.9) 0%, transparent 60%), radial-gradient(30% 26% at 72% 40%, rgba(255,250,240,0.7) 0%, transparent 62%)',
        animation: 'lunaria-caustic 26s ease-in-out infinite',
        pointerEvents: 'none',
      }}
    />
    <div
      aria-hidden="true"
      style={{
        position: 'absolute',
        inset: 0,
        background: 'radial-gradient(120% 90% at 50% 40%, rgba(238,233,224,0.08) 0%, rgba(238,233,224,0.44) 55%, rgba(224,222,210,0.76) 100%)',
        pointerEvents: 'none',
      }}
    />
  </>
), [scene, timeOfDay])

  
  return (
    <main style={{
      position: 'relative',
      display: 'flex',
      minHeight: '100svh',
      flexDirection: 'column',
      overflow: 'hidden',
      background: '#eee9e0',
    }}>
      {background}

      {phase !== "scene" && (
        <header style={{
          position: 'relative',
          zIndex: 20,
          padding: '32px 28px 0',
        }}>
          <h1 style={{
            fontFamily: "'IM Fell English', serif",
            fontStyle: 'italic',
            fontSize: '20px',
            letterSpacing: '0.4em',
            color: phase === "writing"
              ? 'rgba(74,84,76,0.4)'
              : 'rgba(74,84,76,0.2)',
            transition: 'color 1s',
          }}>
            Lunaria
          </h1>
        </header>
      )}

      {phase === "scene" ? (
        <SceneSelect
          onEnter={(s) => {
            setScene(s)
            setPhase("writing")
          }}
        />
      ) : phase === "writing" ? (
        <section style={{
          position: 'relative',
          zIndex: 10,
          display: 'flex',
          flex: 1,
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '0 32px 96px',
          animation: 'lunaria-fade-in 2s ease-out both',
        }}>
          <textarea
            ref={textareaRef}
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="今日のことを、そのまま。"
            rows={5}
            style={{
            width: '100%',
            maxWidth: '320px',
            resize: 'none',
            border: 'none',
            borderBottom: `1px solid ${textColor[timeOfDay].replace('0.85', '0.2')}`,
            background: 'transparent',
            textAlign: 'center',
            fontFamily: "'Shippori Mincho', serif",
            fontSize: '18px',
            fontWeight: 'normal',
            lineHeight: 2,
            letterSpacing: '0.12em',
            color: textColor[timeOfDay],
            outline: 'none',
            caretColor: textColor[timeOfDay],
          }}
           
          />

          <button
            type="button"
            onClick={keep}
            style={{
              marginTop: '48px',
              fontFamily: "'Shippori Mincho', serif",
              fontSize: '16px',
              letterSpacing: '0.5em',
              color: 'rgba(74,84,76,0.6)',
              background: 'transparent',
              border: 'none',
              cursor: 'pointer',
              opacity: hasText ? 1 : 0,
              pointerEvents: hasText ? 'auto' : 'none',
              transition: 'opacity 0.7s, color 0.3s',
            }}
          >
            place
          </button>
        </section>
      ) : (
        <button
          type="button"
          onClick={returnToWriting}
          style={{
            position: 'relative',
            zIndex: 10,
            display: 'flex',
            flex: 1,
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '0 32px 96px',
            background: 'transparent',
            border: 'none',
            cursor: 'default',
            outline: 'none',
          }}
        >
          <EmotionCircle2 past={past} latest={latest} />
          <span style={{
            marginTop: '56px',
            fontFamily: "'Shippori Mincho', serif",
            fontSize: '14px',
            letterSpacing: '0.6em',
            color: 'rgba(74,84,76,0.7)',
            animation: 'lunaria-whisper 6s ease-in-out both',
          }}>
            残しました
          </span>
        </button>
      )}
    </main>
  )
}
