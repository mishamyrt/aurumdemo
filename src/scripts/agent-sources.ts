export function mountSources(flow: HTMLElement) {
  const values = flow.querySelectorAll<HTMLElement>('[data-field]')
  const refs = [...flow.querySelectorAll<HTMLButtonElement>('[data-keys]')]
  const formula = flow.querySelector<HTMLElement>('.formula')!
  const operands = [...formula.querySelectorAll<HTMLElement>('.operand')]
  const result = formula.lastElementChild!
  const operator = operands[0].nextElementSibling!
  const defaultRef = flow.querySelector<HTMLButtonElement>('[data-op="−"]')!
  const metres = new Map([...flow.querySelectorAll<HTMLElement>('[data-metres]')].map(cell =>
    [cell.dataset.field, Number(cell.dataset.metres)] as const,
  ))
  const format = (n: number) => n.toLocaleString('ru-RU', { useGrouping: 'always' }) + ' м'
  let pinned = defaultRef

  function highlight(ref: HTMLButtonElement) {
    const keys = ref.dataset.keys!.split(' ')
    for (const cell of values) cell.classList.toggle('selected', keys.includes(cell.dataset.field!))
    for (const item of refs) item.classList.toggle('highlighted', item === ref)
    const [left, right] = keys.map(key => metres.get(key)!)
    const sign = ref.dataset.op!
    operands[0].textContent = format(left)
    operator.textContent = sign
    operands[1].textContent = format(right)
    result.textContent = '= ' + format(sign === '+' ? left + right : left - right)
  }

  function select(ref: HTMLButtonElement) {
    pinned = ref
    for (const item of refs) item.setAttribute('aria-pressed', String(item === ref))
    highlight(ref)
  }

  for (const ref of refs) {
    ref.onclick = () => select(ref)
    ref.onpointerenter = (event) => {
      if (event.pointerType === 'mouse') highlight(ref)
    }
    ref.onfocus = () => highlight(ref)
    ref.onpointerleave = ref.onblur = () => highlight(pinned)
  }

  // Move the two highlighted values from the ledger into the equation.
  function assemble() {
    const cells = flow.querySelectorAll<HTMLElement>('.sheet .selected')
    operands.forEach((operand, i) => {
      const from = cells[i].getBoundingClientRect()
      const to = operand.getBoundingClientRect()
      const x = from.left + from.width / 2 - to.left - to.width / 2
      const y = from.top + from.height / 2 - to.top - to.height / 2
      operand.animate([
        { transform: `translate(${x}px, ${y}px) scale(.6)`, opacity: 0 },
        { opacity: 1, offset: 0.35 },
        { transform: 'none', opacity: 1 },
      ], { duration: 530, delay: 500 + i * 70, fill: 'backwards', easing: 'ease-in-out' })
    })
  }
  select(defaultRef)
  return (view: string) => {
    flow.dataset.view = view
    flow.inert = view === 'core'
    for (const operand of operands) operand.getAnimations().forEach(animation => animation.cancel())
    if (view !== 'answer') select(defaultRef)
    if (view === 'check' && !matchMedia('(prefers-reduced-motion: reduce)').matches) assemble()
  }
}
