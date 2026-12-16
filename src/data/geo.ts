// Example lines. Distances are in metres, expenses and budgets in thousands of roubles.
export const lines = [
  { id: 274, plan: 100, budget: 500, spent: 442, sand: [0.2, 0.6, 1.4, 2.8, 2.1, 0.8, 0.3] },
  { id: 275, plan: 110, budget: 550, spent: 482, sand: [0.6, 1.8, 3.4, 2.3, 0.9, 0.5, 0.2] },
  { id: 276, plan: 105, budget: 525, spent: 465, sand: [0.1, 0.3, 0.7, 1.2, 2.6, 1.9, 0.4] },
]
export const mapLayers = [
  {
    name: 'Снимок',
    symbol: 'road',
    feature: 'Подъездная дорога',
    caption: 'Сверяем границы участка и ищем подъезд к реке',
  },
  {
    name: 'Рельеф',
    symbol: 'valley',
    feature: 'Долина реки',
    caption: 'По перепадам высот выбираем места для бурения',
  },
  {
    name: 'Геология',
    symbol: 'placer',
    feature: 'Золотоносная россыпь',
    caption: 'Сопоставляем рельеф с результатами прошлых исследований',
  },
]
export const stages = [
  { label: 'Поиск', line: 400, well: 40, pitch: 40 },
  { label: 'Оценка', line: 200, well: 20, pitch: 20 },
  { label: 'Разведка', line: 100, well: 10, pitch: 20 },
]
export const initialStage = 2
export const deposits = [
  { id: 11, area: 10600, thickness: 1.5, grade: 0.58 },
  { id: 12, area: 12400, thickness: 1.8, grade: 0.74 },
  { id: 13, area: 9200, thickness: 1.2, grade: 0.65 },
].map((item) => ({
  ...item,
  volume: item.area * item.thickness,
  kg: (item.area * item.thickness * item.grade) / 1000,
}))
export const companies = [
  { name: 'Ручей Светлый', gold: 46, drill: 3200, cost: 16 },
  { name: 'Долинный', gold: 28, drill: 1000, cost: 11 },
  { name: 'Северный', gold: 40, drill: 2200, cost: 12 },
]
export const indicators = [
  { label: 'Добыча', unit: 'кг', key: 'gold', plans: [46, 32, 42] },
  { label: 'Бурение', unit: 'м', key: 'drill', plans: [3200, 2400, 2400] },
  { label: 'Бюджет', unit: 'млн ₽', key: 'cost', plans: [16, 13, 13] },
] as const
export const num = (n: number, precision = 0) =>
  n.toLocaleString('ru-RU', { useGrouping: 'always', maximumFractionDigits: precision })
export const depth = (line: number, i: number) => [11.5, 12, 13, 14, 13.5, 12, 11][i] + line * 0.5
export const missing = 4
export const wells = lines.flatMap((line, j) =>
  line.sand.map((thickness, i) => ({
    line: j,
    i,
    thickness,
    depth: depth(j, i),
    u: 0.14 + i * 0.12,
    v: 0.25 + j * 0.25,
    projectOnly: j === 1 && i === missing,
  })),
)
