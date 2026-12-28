import { MEALS, NUTRITION, NUTRITION_RULES } from '../data/program'
import { Sheet } from './kit'

export function NutritionSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
      <Sheet open={open} onClose={onClose} title="Питание">
        <div className="grid grid-cols-3 gap-2">
          {[
            ['Калории', NUTRITION.kcal],
            ['Белок', NUTRITION.protein],
            ['Прибавка', NUTRITION.gainPerWeek],
          ].map(([k, v]) => (
            <div key={k} className="rounded-2xl bg-card2 p-3">
              <div className="text-[13px] text-mute">{k}</div>
              <div className="mt-0.5 text-[15px] font-bold leading-snug">{v}</div>
            </div>
          ))}
        </div>
        <div className="mt-4 space-y-2.5">
          {MEALS.map((meal) => (
            <div key={meal.title} className="rounded-2xl bg-card2 p-3.5">
              <div className="flex items-baseline justify-between gap-2">
                <div className="font-semibold">
                  {meal.title}
                  {meal.when && <span className="ml-1.5 text-[14px] font-normal text-mute">{meal.when}</span>}
                </div>
                <div className="shrink-0 text-[13px] text-mute tabular">
                  {meal.main.kcal} ккал · {meal.main.protein} г белка
                </div>
              </div>
              <div className="mt-1 text-[15px] leading-snug">{meal.main.text}</div>
              <details className="-mb-2 mt-1">
                <summary className="cursor-pointer list-none py-2.5 text-[15px] font-medium text-ink/70">Чем заменить ▾</summary>
                <ul className="mt-2 space-y-2">
                  {meal.alts.map((a) => (
                    <li key={a.text} className="text-[15px] leading-snug">
                      {a.text}
                      <span className="ml-1 text-[13px] text-mute tabular">
                        · {a.kcal} ккал · {a.protein} г
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            </div>
          ))}
        </div>
        <ul className="mt-4 space-y-2 text-[15px]">
          {NUTRITION_RULES.map((r) => (
            <li key={r}>• {r}</li>
          ))}
        </ul>
      </Sheet>
  )
}
