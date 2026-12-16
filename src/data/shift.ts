// Illustrative full loads. Capacities here are in loose cubic metres.
export const estimate = (loads: number, capacity: number) => (loads * capacity) / 1.3
export const equipment = [
  { id: 'truck', label: 'Самосвал', count: 32, capacity: 39 },
  { id: 'loader', label: 'Погрузчик', count: 84, capacity: 4.49 },
  { id: 'excavator', label: 'Экскаватор', count: 126, capacity: 3.755 },
].map((row) => ({ ...row, volume: Math.round(estimate(row.count, row.capacity)) }))

export const cut = 2.8
export const duration = 6.8
