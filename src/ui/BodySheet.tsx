import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { saveBody } from '../actions'
import { BODY_START } from '../data/program'
import { db } from '../db'
import { isoDate } from '../engine/calendar'
import { Button, Sheet, Stepper } from './kit'

export function BodySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const last = useLiveQuery(() => db.body.orderBy('date').reverse().first())
  const [w, setW] = useState(BODY_START)
  const [waist, setWaist] = useState<number | null>(null)

  useEffect(() => {
    if (open && last?.weightKg) setW(last.weightKg)
    if (open && last?.waistCm) setWaist(last.waistCm)
  }, [open, last])

  return (
    <Sheet open={open} onClose={onClose} title="Замер утром">
      <div className="space-y-3 pb-4">
        <Stepper label="Вес тела" unit="кг" value={w} step={0.1} onChange={setW} big />
        {waist === null ? (
          <button className="h-11 w-full text-[15px] text-accent" onClick={() => setWaist(85)}>
            + талия (раз в 2 недели)
          </button>
        ) : (
          <Stepper label="Талия" unit="см" value={waist} step={0.5} onChange={setWaist} />
        )}
        <p className="text-center text-[14px] text-mute">Натощак, после туалета, 3–4 раза в неделю. Смотрим среднее за неделю.</p>
        <Button
          className="w-full"
          onClick={async () => {
            await saveBody(isoDate(), Math.round(w * 10) / 10, waist ?? undefined)
            onClose()
          }}
        >
          Сохранить
        </Button>
      </div>
    </Sheet>
  )
}
