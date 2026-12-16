import { companies, depth, indicators, lines, missing, num, stages } from '../../data/geo'
import { network, type Survey } from './terrain'

const get = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!
const all = <T extends HTMLElement = HTMLElement>(selector: string) => [
  ...document.querySelectorAll<T>(selector),
]
function group(name: string, selected: number) {
  all('[data-' + name + ']').forEach((button) =>
    button.setAttribute('aria-pressed', String(Number(button.dataset[name]) === selected)),
  )
}
function values(selector: string, content: string[]) {
  all(selector).forEach((el, i) => (el.textContent = content[i]))
}
function plural(count: number, forms: string[]) {
  const n = count % 10
  return (
    count +
    ' ' +
    forms[count % 100 >= 11 && count % 100 <= 14 ? 2 : n === 1 ? 0 : n > 1 && n < 5 ? 1 : 2]
  )
}

export function controls(s: Survey, refresh: (step: number) => void) {
  const [spacing, pitch] = all<HTMLInputElement>('#grid input')
  const sites = all('.site-map .site')
  const reset = get<HTMLButtonElement>('.reset-site')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const records = get('#journal .records')

  function updateGrid() {
    s.spacing = spacing.valueAsNumber
    s.pitch = pitch.valueAsNumber
    values('#grid output', [s.spacing + ' м', s.pitch + ' м'])
    const rows = network(s)
    const count = rows.reduce((n, r) => n + r.points.length, 0)
    get('#grid .result').textContent =
      plural(rows.length, ['линия', 'линии', 'линий']) +
      ' · ' +
      plural(count, ['скважина', 'скважины', 'скважин'])
    refresh(2)
  }
  function updateCut() {
    group('line', s.line)
    group('well', s.well)
    values('#cut dd', [num(depth(s.line, s.well), 1) + ' м', num(lines[s.line].sand[s.well], 1) + ' м'])
    refresh(4)
  }
  function updateJournal() {
    group('journal', s.journal)
    if (s.journal === 2) s.well = missing
    for (const [i, row] of all('#journal .record').entries()) {
      row.hidden = s.journal === 2 && i !== missing
      row.setAttribute('aria-pressed', String(s.well === i))
      row.classList.toggle('alert', s.journal > 0 && i === missing)
      row.children[1].textContent = s.journal === 0 ? '—' : num(depth(1, i), 1) + ' м'
      row.children[2].textContent = s.journal === 0 ? 'Проект' : i === missing ? 'Нет данных' : 'Есть'
    }
    refresh(3)
  }
  function updateBlock() {
    group('block', s.block)
    all('#reserves dl').forEach((table, i) => (table.hidden = s.block !== i))
    refresh(5)
  }
  function updateValue(element: Element, value: string) {
    if (element.textContent === value) return
    if (element.textContent && !reduced.matches) {
      element.getAnimations().forEach((a) => a.cancel())
      element.animate(
        [
          { opacity: 0, transform: 'translateY(0.25em)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 300, easing: 'ease-out' },
      )
    }
    element.textContent = value
  }
  function highlight(index = s.company) {
    sites.forEach((site, i) => {
      site.classList.toggle('muted', index !== -1 && index !== i)
      site.classList.toggle('lit', index === i)
    })
  }
  function updateManagement() {
    group('metric', s.metric)
    const selected = companies[s.company]
    reset.hidden = !selected
    updateValue(get('#site-name'), selected?.name ?? 'Все участки')
    highlight()
    const current = indicators[s.metric]
    sites.forEach((site, i) => {
      const company = companies[i]
      const pct = Math.round((100 * company[current.key]) / current.plans[i])
      const button = site.querySelector('button')!
      button.setAttribute('aria-pressed', String(s.company === i))
      button.setAttribute(
        'aria-label',
        `${company.name}, ${current.label.toLowerCase()} — ${pct}% от плана`,
      )
      updateValue(button.querySelector('span')!, pct + '%')
    })
    const total = (arr: number[]) => (s.company < 0 ? arr.reduce((a, b) => a + b, 0) : arr[s.company])
    all('#management .record').forEach((row, i) => {
      row.classList.toggle('active', i === s.metric)
      const metric = indicators[i]
      const plan = total([...metric.plans])
      const fact = total(companies.map((c) => c[metric.key]))
      updateValue(row.children[1], num(plan))
      updateValue(row.children[2], num(fact))
      if (s.metric === i) {
        const pct = Math.round((fact / plan) * 100)
        const left = num(plan - fact) + ' ' + metric.unit
        const summary =
          metric.key === 'cost'
            ? 'Потратили ' + pct + '% бюджета'
            : fact === plan
              ? 'План выполнен'
              : 'План выполнен на ' + pct + '% · осталось ' + left
        updateValue(get('#management .result'), summary)
      }
    })
  }
  function choose(step: number, id: number) {
    if (step === 3 || step === 4) {
      if (step === 3) {
        s.line = 1
      }
      if (s.journal === 2 && id !== missing) s.journal = 1
      s.well = id
      updateJournal()
      updateCut()
    } else if (step === 5) {
      s.block = id
      updateBlock()
    }
  }
  function buttons(name: string, onPress: (i: number) => void) {
    all<HTMLButtonElement>('[data-' + name + ']').forEach(
      (b) => (b.onclick = () => onPress(Number(b.dataset[name]))),
    )
  }
  buttons('layer', (i) => {
    if (s.layer === i) return
    s.layer = i
    all('#layers [data-feature]').forEach((item, index) => (item.hidden = index !== i))
    refresh(1)
  })
  buttons('grid', (i) => {
    if (s.stage === i) return
    s.stage = i
    group('grid', i)
    const stage = stages[i]
    for (const [input, min, value] of [
      [spacing, stage.line, stage.line],
      [pitch, stage.well, stage.pitch],
    ] as const) {
      input.min = String(min)
      input.max = String(2 * min)
      input.value = String(value)
    }
    updateGrid()
  })
  spacing.oninput = pitch.oninput = updateGrid
  lines[1].sand.forEach((_, i) => {
    const row = document.createElement('button')
    row.className = 'record'
    for (const text of ['№ ' + (i + 1), '', '']) {
      const span = document.createElement('span')
      span.textContent = text
      row.append(span)
    }
    row.onclick = () => choose(3, i)
    row.onpointerenter = (e) => {
      if (e.pointerType === 'mouse' && s.well !== i) choose(3, i)
    }
    records.append(row)
  })
  buttons('journal', (i) => {
    s.journal = i
    s.line = 1
    updateJournal()
    updateCut()
  })
  buttons('line', (i) => {
    s.line = i
    updateCut()
  })
  buttons('well', (i) => choose(4, i))
  buttons('block', (i) => choose(5, i))
  buttons('metric', (i) => {
    s.metric = i
    updateManagement()
    refresh(6)
  })
  sites.forEach((site, i) => {
    site.onpointerenter = (event) => {
      if (event.pointerType === 'mouse') highlight(i)
    }
    site.onpointerleave = () => highlight()
    const label = site.querySelector('button')!
    label.onfocus = () => {
      if (label.matches(':focus-visible')) highlight(i)
    }
    label.onblur = () => highlight()
    site.onclick = () => {
      s.company = s.company === i ? -1 : i
      updateManagement()
    }
  })
  reset.onclick = (event) => {
    const previous = sites[s.company]
    s.company = -1
    updateManagement()
    if (event.detail === 0) previous?.querySelector('button')?.focus({ preventScroll: true })
  }
  updateGrid()
  updateJournal()
  updateCut()
  updateBlock()
  updateManagement()
  return choose
}
