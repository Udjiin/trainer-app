# Trainer

Личный тренер в iPhone (PWA): программа на 12 недель, журнал подходов, таймер отдыха, прогресс, синхронизация.

## Стек
React + TypeScript + Vite, Tailwind, Dexie (IndexedDB), Recharts, vite-plugin-pwa, Netlify Functions + Netlify Blobs.

## Деплой
Пуш в `main` → Netlify собирает и выкладывает сам (`netlify.toml`).

## Синхронизация
- Функция `netlify/functions/sync.mts` (`/api/sync`) хранит снимок базы в Blobs-хранилище `trainer-sync`.
- На Netlify нужна переменная окружения `SYNC_KEY` (Keys and secrets), видимая функциям. После добавления или смены ключа нужен новый деплой.
- В приложении: «Ещё» → «Облако» → тот же ключ.
- Видео техники хранятся только на телефоне и не синхронизируются.

## Разработка
```
npm install
npm run dev
npx vitest run
```

Фото упражнений: [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (Unlicense).
