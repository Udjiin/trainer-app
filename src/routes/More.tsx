import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { hardRefresh } from '../pwa'
import { getSyncKey, getSyncStatus, onSyncStatus, setSyncKey, syncNow } from '../sync'
import { CYCLE_WEEKS, DAYS, MOBILITY, NUTRITION, TECHNIQUE, WEEK_SLOTS, type DayId } from '../data/program'
import { markBackup } from '../actions'
import { db, exportAll, importAll, wipeAll } from '../db'
import { addDays, humanDate, isoDate, weekDates } from '../engine/calendar'
import { Button, Card, Header, Icon, Sheet, cx } from '../ui/kit'

type Panel = null | 'technique' | 'nutrition' | 'mobility' | 'rules' | 'calendar' | 'install'

async function shareOrDownload(name: string, text: string, mime: string) {
  const file = new File([text], name, { type: mime })
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
  if (nav.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name })
      return true
    } catch (e) {
      if ((e as Error).name === 'AbortError') return false
    }
  }
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
  return true
}

function buildIcs(time: string) {
  const [hh, mm] = time.split(':')
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z'
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Trainer//RU', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Trainer']
  for (let w = 1; w <= CYCLE_WEEKS; w++) {
    weekDates(w).forEach((date, i) => {
      const slot = WEEK_SLOTS[i]
      if (slot === 'rest' || slot === 'restPadel') return
      const day = DAYS[slot as DayId]
      const d = date.replace(/-/g, '')
      const end = new Date(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10), +hh, +mm + 75)
      const endS = `${isoDate(end).replace(/-/g, '')}T${String(end.getHours()).padStart(2, '0')}${String(end.getMinutes()).padStart(2, '0')}00`
      lines.push(
        'BEGIN:VEVENT',
        `UID:trainer-${date}@trainer`,
        `DTSTAMP:${stamp}`,
        `DTSTART:${d}T${hh}${mm}00`,
        `DTEND:${endS}`,
        `SUMMARY:🏋️ ${day.title}${[4, 8, 12].includes(w) ? ' (разгрузка)' : ''}`,
        `DESCRIPTION:Неделя ${w}. Открой Trainer и отметь самочувствие.`,
        'BEGIN:VALARM',
        'TRIGGER:-PT60M',
        'ACTION:DISPLAY',
        'DESCRIPTION:Через час тренировка',
        'END:VALARM',
        'END:VEVENT',
      )
    })
  }
  lines.push('END:VCALENDAR')
  return lines.join('\r\n')
}

function Row({ icon, title, sub, onClick, tone = 'text-ink' }: { icon: string; title: string; sub?: ReactNode; onClick: () => void; tone?: string }) {
  return (
    <button onClick={onClick} className="press flex w-full items-center gap-3.5 px-4 py-3.5 text-left">
      <span className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-card2', tone)}>
        <Icon name={icon} size={20} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{title}</span>
        {sub && <span className="block truncate text-[13px] text-mute">{sub}</span>}
      </span>
      <span className="text-mute">›</span>
    </button>
  )
}

export function More() {
  const [panel, setPanel] = useState<Panel>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [time, setTime] = useState(() => localStorage.getItem('ics-time') ?? '18:00')
  const [confirmWipe, setConfirmWipe] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const lastBackup = useLiveQuery(() => db.meta.get('lastBackup'))?.value as string | undefined
  const counts = useLiveQuery(async () => ({ w: await db.workouts.count(), s: await db.sets.count() }))
  const standalone = typeof window !== 'undefined' && (window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone)

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null))
  }, [])

  const backupAge = lastBackup ? Math.floor((Date.now() - new Date(lastBackup).getTime()) / 86_400_000) : null

  const doExport = async () => {
    const data = await exportAll()
    const ok = await shareOrDownload(`trainer-backup-${isoDate()}.json`, JSON.stringify(data), 'application/json')
    if (ok) {
      await markBackup()
      setMsg('Бэкап сохранён. Держи его в «Файлах» или iCloud.')
    }
  }

  const doImport = async (f: File) => {
    try {
      await importAll(JSON.parse(await f.text()))
      setMsg('Данные восстановлены.')
    } catch (e) {
      setMsg((e as Error).message || 'Не получилось прочитать файл')
    }
  }

  return (
    <div className="rise">
      <Header sub="Данные и справка" title="Ещё" />
      <div className="space-y-4 px-5">
        {!standalone && (
          <Card onClick={() => setPanel('install')} className="press border border-lime/30 bg-lime/10">
            <div className="flex items-center gap-3">
              <Icon name="download" className="text-lime" />
              <div>
                <div className="font-semibold">Установи на экран «Домой»</div>
                <div className="text-[13px] text-mute">Так данные надёжнее и приложение во весь экран</div>
              </div>
            </div>
          </Card>
        )}

        <SyncCard />

        <Card className="!p-0 overflow-hidden">
          <div className="p-4 pb-3">
            <div className="flex items-center justify-between">
              <div className="text-[13px] font-semibold uppercase tracking-wider text-mute">Бэкап в файл</div>
              <span className={cx('text-[13px] font-semibold', backupAge === null || backupAge > 7 ? 'text-ember' : 'text-lime')}>
                {backupAge === null ? 'ещё не было' : backupAge === 0 ? 'сегодня' : `${backupAge} дн. назад`}
              </span>
            </div>
            <div className="mt-1 text-[13px] text-mute">
              На телефоне: {counts?.w ?? 0} трен., {counts?.s ?? 0} подх. Файл — запасной вариант к облаку.
              {persisted === true && ' Хранилище закреплено.'}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button onClick={doExport}>
                <Icon name="upload" size={18} /> Сохранить
              </Button>
              <Button kind="soft" onClick={() => fileRef.current?.click()}>
                <Icon name="download" size={18} /> Восстановить
              </Button>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) doImport(f)
                e.target.value = ''
              }}
            />
            {msg && <div className="mt-3 rounded-xl bg-card2 px-3 py-2 text-[14px]">{msg}</div>}
          </div>
        </Card>

        <Card className="!p-0 divide-y divide-line overflow-hidden">
          <Row icon="timer" title="Напоминания в календарь" sub="Все тренировки цикла в Календарь iPhone" onClick={() => setPanel('calendar')} tone="text-sky" />
          <Row icon="shield" title="Техника" sub="Чек-листы: присед, румынская тяга" onClick={() => setPanel('technique')} tone="text-lime" />
          <Row icon="leaf" title="Питание" sub={`${NUTRITION.kcal} · белок ${NUTRITION.protein}`} onClick={() => setPanel('nutrition')} tone="text-ember" />
          <Row icon="flame" title="Мобильность" sub="Комплекс на дни отдыха" onClick={() => setPanel('mobility')} tone="text-rose" />
          <Row icon="info" title="Правила тренера" sub="Как Trainer меняет веса" onClick={() => setPanel('rules')} />
        </Card>

        <Card>
          {!confirmWipe ? (
            <button onClick={() => setConfirmWipe(true)} className="press w-full text-center text-[15px] font-semibold text-rose">
              Стереть все данные
            </button>
          ) : (
            <div className="space-y-2 text-center">
              <div className="text-[14px]">Удалить всё без возврата? Сначала сохрани бэкап.</div>
              <div className="grid grid-cols-2 gap-2">
                <Button kind="soft" onClick={() => setConfirmWipe(false)}>
                  Отмена
                </Button>
                <Button
                  kind="danger"
                  onClick={async () => {
                    await wipeAll()
                    setConfirmWipe(false)
                    setMsg('Данные стёрты.')
                  }}
                >
                  Стереть
                </Button>
              </div>
            </div>
          )}
        </Card>
        <button onClick={() => void hardRefresh()} className="press w-full py-2 text-center text-[14px] font-semibold text-sky">
          Обновить приложение до последней версии
        </button>
        <div className="pb-2 text-center text-[12px] text-mute">Trainer · версия 3 · сборка {__BUILD__}</div>
      </div>

      <Sheet open={panel === 'install'} onClose={() => setPanel(null)} title="Установка на iPhone">
        <ol className="space-y-3 text-[15px]">
          {['Открой этот сайт в Safari', 'Нажми «Поделиться» (квадрат со стрелкой)', 'Выбери «На экран «Домой»»', 'Запускай Trainer с иконки'].map((s, i) => (
            <li key={s} className="flex gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-lime text-[14px] font-bold text-black">{i + 1}</span>
              <span className="pt-0.5">{s}</span>
            </li>
          ))}
        </ol>
      </Sheet>

      <Sheet open={panel === 'calendar'} onClose={() => setPanel(null)} title="Напоминания">
        <p className="text-[15px] text-mute">Добавлю все {CYCLE_WEEKS * 5} тренировок цикла в Календарь с напоминанием за час. Во сколько обычно ходишь?</p>
        <input
          type="time"
          value={time}
          onChange={(e) => {
            setTime(e.target.value)
            localStorage.setItem('ics-time', e.target.value)
          }}
          className="mt-4 h-14 w-full rounded-2xl bg-card2 px-4 text-center text-[22px] font-bold tabular text-ink"
        />
        <div className="mt-4">
          <Button onClick={() => shareOrDownload('trainer.ics', buildIcs(time || '18:00'), 'text/calendar')}>
            <Icon name="timer" size={18} /> Добавить в календарь
          </Button>
        </div>
        <p className="mt-3 text-[13px] text-mute">
          Первая — {humanDate(weekDates(1)[0])}, последняя — {humanDate(addDays(weekDates(CYCLE_WEEKS)[0], 5))}.
        </p>
      </Sheet>

      <Sheet open={panel === 'technique'} onClose={() => setPanel(null)} title="Техника">
        <div className="space-y-4">
          {TECHNIQUE.map((t) => (
            <div key={t.id}>
              <div className="mb-1.5 font-semibold text-lime">{t.title}</div>
              <ul className="space-y-1.5 text-[15px]">
                {t.points.map((p) => (
                  <li key={p} className="flex gap-2">
                    <Icon name="check" size={18} className="mt-0.5 shrink-0 text-mute" />
                    {p}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Sheet>

      <Sheet open={panel === 'nutrition'} onClose={() => setPanel(null)} title="Питание">
        <div className="grid grid-cols-2 gap-2">
          {[
            ['Калории', NUTRITION.kcal],
            ['Белок', NUTRITION.protein],
            ['Жиры', NUTRITION.fat],
            ['Углеводы', NUTRITION.carbs],
          ].map(([k, v]) => (
            <div key={k} className="rounded-2xl bg-card2 p-3">
              <div className="text-[12px] text-mute">{k}</div>
              <div className="mt-0.5 font-bold">{v}</div>
            </div>
          ))}
        </div>
        <ul className="mt-4 space-y-2 text-[15px]">
          <li>Темп набора: {NUTRITION.gainPerWeek}. Быстрее — урежь углеводы на 200 ккал, медленнее — добавь.</li>
          <li>Белок 4 приёма по 35–45 г.</li>
          <li>Креатин моногидрат 3–5 г каждый день.</li>
          <li>Перед тренировкой — углеводы за 1,5–2 часа.</li>
        </ul>
      </Sheet>

      <Sheet open={panel === 'mobility'} onClose={() => setPanel(null)} title="Мобильность">
        <ul className="space-y-2 text-[15px]">
          {MOBILITY.map((m) => (
            <li key={m} className="rounded-xl bg-card2 px-3 py-2.5">
              {m}
            </li>
          ))}
        </ul>
      </Sheet>

      <Sheet open={panel === 'rules'} onClose={() => setPanel(null)} title="Правила тренера">
        <ul className="space-y-3 text-[15px]">
          <li><b>Жим тяжёлый:</b> по таблице недели. Два срыва подряд — минус 5%.</li>
          <li><b>Штанга:</b> все повторы выполнены — +2,5 кг (присед и трэп-гриф +5 кг до 6-й недели). Два срыва — минус 10%.</li>
          <li><b>Вспомогательные:</b> двойная прогрессия. Верх диапазона во всех подходах — добавляем вес.</li>
          <li><b>Подтягивания:</b> до 10 повторов, потом +2,5 кг.</li>
          <li><b>Оценка подхода:</b> «легко» — следующий подход тяжелее, «на пределе» — легче на 5%.</li>
          <li><b>Боль:</b> 4–6 — замена упражнения и −20%. 7+ — стоп.</li>
          <li><b>Разгрузка</b> (нед. 4, 8, 12): вдвое меньше подходов, вес −12%, всё легко.</li>
          <li><b>Новый цикл:</b> после теста жима веса следующих 12 недель пересчитываются от нового максимума, цель +7%.</li>
        </ul>
      </Sheet>
    </div>
  )
}

function ago(at?: number) {
  if (!at) return ''
  const m = Math.round((Date.now() - at) / 60000)
  return m < 1 ? 'только что' : m < 60 ? `${m} мин назад` : `${Math.round(m / 60)} ч назад`
}

function SyncCard() {
  const st = useSyncExternalStore(onSyncStatus, getSyncStatus)
  const [key, setKey] = useState(getSyncKey())
  const [editing, setEditing] = useState(!getSyncKey())
  const tone = st.state === 'ok' ? 'text-lime' : st.state === 'error' ? 'text-rose' : 'text-mute'
  const label =
    st.state === 'off' ? 'выключена' : st.state === 'busy' ? 'синхронизирую…' : st.state === 'error' ? 'ошибка' : st.state === 'ok' ? ago(st.at) : 'ожидает'
  return (
    <Card>
      <div className="flex items-center justify-between">
        <div className="text-[13px] font-semibold uppercase tracking-wider text-mute">Облако</div>
        <span className={cx('text-[13px] font-semibold', tone)}>{label}</span>
      </div>
      {st.state === 'error' && <div className="mt-1 text-[13px] text-rose">{st.error}</div>}
      {editing ? (
        <div className="mt-3 space-y-2">
          <p className="text-[13px] text-mute">Введи ключ синхронизации (тот же, что в настройках Netlify как SYNC_KEY). Один раз на каждом устройстве.</p>
          <input
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder="Ключ синхронизации"
            autoCapitalize="off"
            autoCorrect="off"
            className="h-12 w-full rounded-2xl bg-card2 px-4 text-[16px] outline-none placeholder:text-mute"
          />
          <Button
            className="w-full"
            disabled={!key.trim()}
            onClick={() => {
              setSyncKey(key)
              setEditing(false)
              void syncNow()
            }}
          >
            Включить
          </Button>
        </div>
      ) : (
        <div className="mt-2">
          <p className="text-[13px] text-mute">Тренировки сохраняются в облако автоматически. Новый телефон — введи ключ, и всё подтянется.</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button kind="soft" onClick={() => void syncNow()}>
              Сейчас
            </Button>
            <Button kind="ghost" onClick={() => setEditing(true)}>
              Сменить ключ
            </Button>
          </div>
        </div>
      )}
    </Card>
  )
}
