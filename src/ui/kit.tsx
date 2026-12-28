import { createPortal } from 'react-dom'
import { useEffect, useRef, useState, type ReactNode, type TouchEvent } from 'react'
import { fmtKg } from '../engine/coach'
import { useBarsHidden } from './hooks'

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ')
}

export function Card({ children, className, onClick }: { children: ReactNode; className?: string; onClick?: () => void }) {
  return (
    <div onClick={onClick} className={cx('rounded-[22px] bg-card p-4', onClick && 'press cursor-pointer', className)}>
      {children}
    </div>
  )
}

type BtnKind = 'primary' | 'ghost' | 'soft' | 'danger'
export function Button({
  children,
  onClick,
  kind = 'primary',
  className,
  disabled,
  type = 'button',
}: {
  children: ReactNode
  onClick?: () => void
  kind?: BtnKind
  className?: string
  disabled?: boolean
  type?: 'button' | 'submit'
}) {
  const k: Record<BtnKind, string> = {
    primary: 'bg-lime text-onlime font-semibold',
    soft: 'bg-white/[0.08] text-ink font-medium',
    ghost: 'bg-transparent text-mute font-medium',
    danger: 'bg-rose/15 text-rose font-semibold',
  }
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={cx('press flex h-14 items-center justify-center gap-2 rounded-full px-6 text-[17px] disabled:opacity-40', k[kind], className)}
    >
      {children}
    </button>
  )
}

export function Header({ title, sub, right, back }: { title: string; sub?: string; right?: ReactNode; back?: () => void }) {
  const hidden = useBarsHidden()
  return (
    <div className={cx('safe-top sticky top-0 z-20 bg-bg/80 px-5 pb-3 backdrop-blur-2xl transition-transform duration-300 ease-out', hidden && 'pointer-events-none -translate-y-full')}>
      <div className="flex items-end justify-between gap-3 pt-2">
        <div className="min-w-0">
          {back && (
            <button onClick={back} className="press -ml-1 mb-1 flex items-center gap-1 text-[15px] text-accent">
              <Icon name="back" size={18} /> Назад
            </button>
          )}
          {sub && <div className="eyebrow text-mute">{sub}</div>}
          <h1 className="truncate text-[34px] font-bold leading-[1.12] tracking-tight">{title}</h1>
        </div>
        {right}
      </div>
    </div>
  )
}

export function Stepper({
  value,
  onChange,
  step,
  min = 0,
  label,
  unit,
  big,
  info,
}: {
  value: number
  onChange: (v: number) => void
  step: number
  min?: number
  label: string
  unit?: string
  big?: boolean
  /** иконка «i» у подписи: касание показывает или прячет пояснение */
  info?: { open: boolean; toggle: () => void }
}) {
  // пока поле в фокусе — показываем то, что набрано (чтобы можно было ввести «62,5»)
  const [draft, setDraft] = useState<string | null>(null)
  const dec = () => onChange(Math.max(min, Math.round((value - step) * 100) / 100))
  const inc = () => onChange(Math.round((value + step) * 100) / 100)
  return (
    <div className="min-w-0 flex-1 rounded-[20px] bg-white/[0.06] p-2">
      {info ? (
        <button onClick={info.toggle} aria-expanded={info.open} aria-label={`${label}: пояснение`} className="eyebrow relative flex w-full items-center justify-center gap-1 text-mute after:absolute after:-inset-x-2 after:-top-4 after:h-[38px] after:content-['']">
          {label}
          <Icon name="info" size={15} className={cx('shrink-0', info.open && 'text-ink')} />
        </button>
      ) : (
        <div className="text-center eyebrow text-mute">{label}</div>
      )}
      <div className="mt-1 flex items-center justify-between">
        <button onClick={dec} className="press flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/[0.08] text-[22px] font-light text-ink" aria-label="меньше">
          −
        </button>
        <div className="tabular min-w-0 flex-1 text-center">
          <input
            inputMode="decimal"
            enterKeyHint="done"
            value={draft ?? fmtKg(value)}
            onFocus={(e) => {
              setDraft(fmtKg(value))
              const el = e.currentTarget
              setTimeout(() => el.select(), 0)
            }}
            onChange={(e) => {
              const t = e.target.value.replace(/[^\d.,]/g, '')
              setDraft(t)
              const n = Number(t.replace(',', '.'))
              if (t !== '' && !Number.isNaN(n)) onChange(n)
            }}
            onBlur={() => setDraft(null)}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            className={cx('w-full min-w-0 bg-transparent text-center font-bold outline-none', fmtKg(value).length >= 5 ? 'text-[20px]' : fmtKg(value).length === 4 ? 'text-[24px]' : big ? 'text-[34px]' : 'text-[28px]')}
          />
          {unit && <div className="-mt-1 text-[12px] text-mute">{unit}</div>}
        </div>
        <button onClick={inc} className="press flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/[0.08] text-[22px] font-light text-ink" aria-label="больше">
          +
        </button>
      </div>
    </div>
  )
}

/** Переключатель из двух-трёх вариантов: выбранный — светлая плашка, без цвета. */
export function Segments<T extends string | number | boolean>({ options, value, onChange, render, className }: { options: T[]; value: T; onChange: (v: T) => void; render: (v: T) => ReactNode; className?: string }) {
  return (
    <div className={cx('flex rounded-full bg-white/[0.06] p-1', className)}>
      {options.map((o) => (
        <button key={String(o)} onClick={() => onChange(o)} aria-pressed={value === o} className={cx('press h-11 flex-1 rounded-full text-[15px] font-semibold transition-colors', value === o ? 'bg-white/[0.14] text-white' : 'text-ink/60')}>
          {render(o)}
        </button>
      ))}
    </div>
  )
}

export function Chips<T extends string | number>({
  options,
  value,
  onChange,
  render,
}: {
  options: T[]
  value: T | null
  onChange: (v: T) => void
  render?: (v: T) => ReactNode
}) {
  return (
    <div className="flex gap-2">
      {options.map((o) => (
        <button
          key={String(o)}
          onClick={() => onChange(o)}
          className={cx(
            'press h-12 flex-1 rounded-full text-[17px] font-semibold tabular',
            value === o ? 'bg-white text-black' : 'bg-white/[0.08] text-ink',
          )}
        >
          {render ? render(o) : String(o)}
        </button>
      ))}
    </div>
  )
}

// Счётчик открытых попапов: прокрутка страницы блокируется, пока открыт хоть один, и всегда возвращается после закрытия последнего
let locks = 0
function lockScroll() {
  locks++
  document.documentElement.style.overflow = 'hidden'
}
function unlockScroll() {
  locks = Math.max(0, locks - 1)
  if (locks === 0) document.documentElement.style.overflow = ''
}

export function Sheet({ open, onClose, children, title }: { open: boolean; onClose: () => void; children: ReactNode; title?: string }) {
  const [drag, setDrag] = useState(0)
  const [scrolled, setScrolled] = useState(false)
  const startY = useRef<number | null>(null)
  const panel = useRef<HTMLDivElement>(null)

  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    if (!open) return
    lockScroll()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current()
    window.addEventListener('keydown', onKey)
    return () => {
      unlockScroll()
      window.removeEventListener('keydown', onKey)
    }
  }, [open])
  useEffect(() => {
    setDrag(0)
    setScrolled(false)
  }, [open])
  if (!open) return null

  // свайп вниз закрывает: тянем за шапку, или за любое место, когда контент прокручен в начало
  const onStart = (e: TouchEvent) => {
    if ((panel.current?.scrollTop ?? 0) > 0) return
    startY.current = e.touches[0].clientY
  }
  const onMove = (e: TouchEvent) => {
    if (startY.current === null) return
    const dy = e.touches[0].clientY - startY.current
    setDrag(Math.max(0, dy))
  }
  const onEnd = () => {
    if (startY.current === null) return
    startY.current = null
    if (drag > 90) onClose()
    else setDrag(0)
  }

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <div className="fade absolute inset-0 bg-black/55" onClick={onClose} />
      <div className="sheet relative w-full max-w-lg">
      <div
        ref={panel}
        onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 4)}
        onTouchStart={onStart}
        onTouchMove={onMove}
        onTouchEnd={onEnd}
        style={{ transform: drag ? `translateY(${drag}px)` : undefined, transition: startY.current === null ? 'transform 0.2s ease' : 'none' }}
        className="safe-bottom bg-[#161619] max-h-[88vh] w-full overflow-y-auto overscroll-contain rounded-t-[32px] px-5"
      >
        {/* при прокрутке шапка непрозрачная, чтобы текст не просвечивал под заголовком */}
        <div className={cx('sticky top-0 z-10 -mx-5 mb-3 px-5 pb-2 pt-2.5 transition-colors', scrolled && 'bg-[#161619] shadow-[0_1px_0_rgb(255_255_255/0.08)]')}>
          <div className="mx-auto h-[5px] w-9 rounded-full bg-white/25" />
          <div className="mt-2 flex items-start justify-between gap-3">
            <h2 className="min-w-0 text-[22px] font-bold leading-tight">{title}</h2>
            <button onClick={onClose} className="press -mr-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/[0.08] text-ink/70" aria-label="закрыть">
              <Icon name="close" size={18} />
            </button>
          </div>
        </div>
        {children}
        <div className="h-5" />
      </div>
      </div>
    </div>,
    document.body,
  )
}

export function Ring({ progress, size = 220, stroke = 12, children, color = 'var(--color-accent)' }: { progress: number; size?: number; stroke?: number; children?: ReactNode; color?: string }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const p = Math.max(0, Math.min(1, progress))
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="rgb(255 255 255 / 0.1)" strokeWidth={stroke} fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - p)}
          style={{ transition: 'stroke-dashoffset 0.25s linear' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  )
}

export function Pill({ children, tone = 'mute' }: { children: ReactNode; tone?: 'mute' | 'lime' | 'ember' | 'sky' | 'rose' }) {
  const t = {
    mute: 'bg-white/[0.08] text-mute',
    lime: 'bg-accent/15 text-accent',
    ember: 'bg-ember/15 text-ember',
    sky: 'bg-sky/15 text-sky',
    rose: 'bg-rose/15 text-rose',
  }[tone]
  return <span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[13px] font-semibold', t)}>{children}</span>
}

export function TrainerSays({ lines, compact }: { lines: string[]; compact?: boolean }) {
  // заметка тренера: без «чата» — тонкая линия слева и спокойный текст
  return (
    <div className={cx('rounded-[22px] bg-card py-3.5 pl-4 pr-4', compact ? 'text-[15px]' : 'text-[17px]')}>
      <div className="flex gap-3">
        <div className="w-[3px] shrink-0 rounded-full bg-white/20" />
        <div className="min-w-0 flex-1">
          <div className="mb-1 eyebrow text-mute">Тренер</div>
          {lines.map((l, i) => (
            <p key={i} className="leading-snug text-ink/90 [&+p]:mt-1.5">
              {l}
            </p>
          ))}
        </div>
      </div>
    </div>
  )
}

const ICONS: Record<string, string> = {
  today: 'M12 3v2m0 14v2m9-9h-2M5 12H3m15.4-6.4-1.4 1.4M7 17l-1.4 1.4m12.8 0L17 17M7 7 5.6 5.6M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  plan: 'M8 3v3m8-3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm3 8h2m4 0h2m-8 4h2m4 0h2',
  progress: 'M4 19V5m0 14h16M8 15l3-4 3 2 5-7',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  back: 'm15 18-6-6 6-6',
  check: 'm5 12 5 5 9-11',
  play: 'M7 5v14l11-7L7 5Z',
  swap: 'M7 7h11l-3-3m3 13H6l3 3',
  skip: 'm6 5 7 7-7 7M17 5v14',
  timer: 'M12 8v5l3 2M9 2h6M12 22a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z',
  flame: 'M12 22c4 0 7-3 7-7 0-4-3-6-4-9-1 2-2 3-4 3 0-2 0-4-2-6-1 4-4 7-4 12 0 4 3 7 7 7Z',
  scale: 'M5 20h14a1 1 0 0 0 1-1V7a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v12a1 1 0 0 0 1 1Zm7-13v3m-3 0h6',
  close: 'M6 6l12 12M18 6 6 18',
  download: 'M12 4v11m0 0-4-4m4 4 4-4M5 20h14',
  upload: 'M12 20V9m0 0-4 4m4-4 4 4M5 4h14',
  info: 'M12 16v-5m0-3h.01M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z',
  shield: 'M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6l-8-3Z',
  leaf: 'M5 21c0-9 5-15 15-16-1 10-7 15-15 16Zm0 0 7-7',
  dumbbell: 'M3 10v4m3-6v8m3-4h6m3-4v8m3-6v4',
  plus: 'M12 5v14M5 12h14',
  bolt: 'M13 2 4 14h7l-1 8 9-12h-7l1-8Z',
  list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  minus: 'M5 12h14',
  later: 'M12 7v5l3 2M21 12a9 9 0 1 1-3-6.7M21 4v4h-4',
  dots: 'M6 12h.01M12 12h.01M18 12h.01',
}

export function Icon({ name, size = 22, className }: { name: keyof typeof ICONS | string; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d={ICONS[name] ?? ''} />
    </svg>
  )
}
