import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect } from 'react'
import { BrowserRouter, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { db, requestPersist } from './db'
import { setOverrides } from './engine/calendar'
import type { SlotId } from './data/program'
import { startSync } from './sync'
import { More } from './routes/More'
import { Plan } from './routes/Plan'
import { Progress } from './routes/Progress'
import { Summary } from './routes/Summary'
import { Today } from './routes/Today'
import { WorkoutScreen } from './routes/Workout'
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
  if (pathname.startsWith('/workout') || pathname.startsWith('/summary')) return null
  return (
    <nav className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-line/60 bg-bg/85 backdrop-blur-xl">
      <div className="mx-auto flex max-w-lg">
        {TABS.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end={t.to === '/'}
            className={({ isActive }) => cx('press flex flex-1 flex-col items-center gap-0.5 pt-2 text-[11px] font-medium', isActive ? 'text-lime' : 'text-mute')}
          >
            <Icon name={t.icon} size={24} />
            {t.label}
          </NavLink>
        ))}
      </div>
    </nav>
  )
}

export default function App() {
  useEffect(() => {
    requestPersist().catch(() => {})
    startSync()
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
    </BrowserRouter>
  )
}
