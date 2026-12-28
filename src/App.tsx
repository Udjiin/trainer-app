import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect } from 'react'
import { BrowserRouter, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { db, requestPersist } from './db'
import { setOverrides } from './engine/calendar'
import type { SlotId } from './data/program'
import { applyCoachRules } from './actions'
import { startSync } from './sync'
import { More } from './routes/More'
import { Plan } from './routes/Plan'
import { Progress } from './routes/Progress'
import { Summary } from './routes/Summary'
import { Today } from './routes/Today'
import { WorkoutScreen } from './routes/Workout'
import { useBarsHidden } from './ui/hooks'
import { Icon, cx } from './ui/kit'

const TABS = [
  { to: '/', label: 'Сегодня', icon: 'today' },
  { to: '/plan', label: 'План', icon: 'plan' },
  { to: '/progress', label: 'Прогресс', icon: 'progress' },
  { to: '/more', label: 'Ещё', icon: 'more' },
]

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

function TabBar() {
  const { pathname } = useLocation()
  const hidden = useBarsHidden(pathname)
  if (pathname.startsWith('/workout') || pathname.startsWith('/summary')) return null
  return (
    // плавающая стеклянная панель вкладок, как в iOS
    <nav
      className={cx('fixed inset-x-0 bottom-0 z-30 px-4 transition-transform duration-300 ease-out has-[:focus-visible]:translate-y-0', hidden && 'pointer-events-none translate-y-[130%]')}
      style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 12px)' }}
    >
      <div className="glass mx-auto flex h-[62px] max-w-md items-center rounded-full px-2">
        {TABS.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end={t.to === '/'}
            className={({ isActive }) => cx('press flex h-[50px] flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[12px] font-semibold', isActive ? 'bg-white/[0.12] text-white' : 'text-ink/60')}
          >
            <Icon name={t.icon} size={22} />
            {t.label}
          </NavLink>
        ))}
      </div>
    </nav>
  )
}

/** Подложка под часами и батареей: когда заголовок уехал, текст страницы под ними не просвечивает. */
function StatusBarShade() {
  const { pathname } = useLocation()
  if (pathname.startsWith('/workout') || pathname.startsWith('/summary')) return null
  return <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-10 bg-bg/85 backdrop-blur-xl" style={{ height: 'env(safe-area-inset-top)' }} />
}

export default function App() {
  useEffect(() => {
    requestPersist().catch(() => {})
    // веса пересчитываем до синка, чтобы в облако ушли уже правильные
    void applyCoachRules()
      .catch(() => {})
      .finally(startSync)
  }, [])
  // перенос дней недели (хранится в meta и синхронизируется вместе с базой)
  const schedule = useLiveQuery(async () => ((await db.meta.get('schedule'))?.value as Record<string, SlotId> | undefined) ?? {}, [])
  if (schedule === undefined) return null
  setOverrides(schedule)
  return (
    <BrowserRouter>
      <ScrollToTop />
      <div className="mx-auto min-h-dvh max-w-lg pb-28">
        <Routes>
          <Route path="/" element={<Today />} />
          <Route path="/plan" element={<Plan />} />
          <Route path="/progress" element={<Progress />} />
          <Route path="/more" element={<More />} />
          <Route path="/workout/:id" element={<WorkoutScreen />} />
          <Route path="/summary/:id" element={<Summary />} />
        </Routes>
      </div>
      <TabBar />
      <StatusBarShade />
    </BrowserRouter>
  )
}
