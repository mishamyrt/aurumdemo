export type Screenshot = [file: string, caption: string]
export type Fact = [value: string, caption: string, unit?: string]
export type Product = {
  id: string
  name: string
  description: string
  facts: Fact[]
  slides: Screenshot[]
}

export const products: Product[] = [
  {
    id: 'geoportal',
    name: 'GeoPortal',
    facts: [
      ['1951', 'буровой журнал оцифровали'],
      ['1532', 'геологических разреза построили'],
    ],
    description:
      'Геолог намечает линии разрезов на карте. Команда загружает буровые журналы и данные о затратах. GeoPortal строит разрезы, а руководитель в той же модели сверяет объём бурения и расходы с планом.',
    slides: [
      ['cross-section.jpg', 'Разрез по выбранной буровой линии'],
      ['licenses-map.jpg', 'Карта лицензий предприятия'],
      ['company-card.jpg', 'Карточка кластера и его лицензии'],
    ],
  },
  {
    id: 'aurumvision',
    name: 'AurumVision',
    facts: [['40', 'промывочных приборов круглосуточно под контролем камер']],
    description:
      'AurumVision распознаёт технику на видео и считает подачи песков. Даже если разгрузку сняли две камеры, в отчёт она попадёт один раз. По числу подач и вместимости техники система оценивает объём за смену для каждого промприбора.',
    slides: [
      ['video-playback.webp', 'Запись с камеры и отметки событий на шкале времени'],
      ['devices.png', 'Сводка по промприборам за смену'],
      ['events-calendar.png', 'Календарь событий и выгрузок'],
    ],
  },
  {
    id: 'aurumgpt',
    name: 'AurumGPT',
    facts: [['339', 'сотрудников пользуются корпоративным ИИ']],
    description:
      'Задайте вопрос в чате. ИИ-агенты помогут руководителю сверить отчёты с планом, геологу — найти пробелы в журналах, юристу — сравнить версии договора.',
    slides: [
      ['workspace-home.jpeg', 'Рабочее пространство ИИ-ассистента'],
      ['model-selection.jpeg', 'Выбор языковой модели в диалоге'],
    ],
  },
]
