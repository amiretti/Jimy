import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import axe from 'axe-core'
import type { Routine } from '@domain/routine/routine'
import { newRoutineDraft, type RoutineDraft } from '@domain/routine/routine-draft'
import type { Exercise, ExerciseDraft } from '@domain/catalog/exercise'
import { InvalidRoutineDraftError, createRoutineUseCases } from '@application/use-cases/routine-use-cases'
import type { RoutineRepository } from '@application/ports/ports'
import { ServicesProvider, type Services } from '../hooks/services'
import { NewRoutinePage } from './NewRoutinePage'

afterEach(cleanup)

const TODAY = '2026-12-14'
const never = () => new Promise<never>(() => {})

/** Borrador con un ejercicio ya prescripto en el día A, como el que llega al partir de otra rutina. */
const withExercise = (draft: RoutineDraft): RoutineDraft => ({
  ...draft,
  days: draft.days.map((day, i) =>
    i === 0
      ? {
          ...day,
          items: [
            { exerciseId: 'e1', name: 'Press de banco plano', sets: { min: 3, max: 3 }, reps: { min: 8, max: 8 }, load: { type: 'kg', min: 40 } },
          ],
        }
      : day,
  ),
})

const exercise = (id: string, name: string, defaultLoadType: Exercise['defaultLoadType']): Exercise => ({
  id,
  name,
  slug: id,
  aliases: [],
  muscleGroups: [],
  defaultLoadType,
})
const BENCH = exercise('e1', 'Press de banco plano', 'kg')
const INCLINE = exercise('e2', 'Press inclinado con mancuernas', 'kg')
const PLANK = exercise('e3', 'Plancha', 'time')
const CATALOG = [BENCH, INCLINE, PLANK]

/** Búsqueda falsa del catálogo: por nombre, sin distinguir mayúsculas. */
const searchCatalog = async (query: string) => CATALOG.filter((e) => e.name.toLowerCase().includes(query.toLowerCase()))

interface Options {
  readonly draft?: () => Promise<RoutineDraft>
  readonly create?: (draft: RoutineDraft) => Promise<string>
  readonly search?: (query: string) => Promise<Exercise[]>
  /** Alta de un ejercicio propio en el catálogo (recibe el borrador ya validado y limpio). */
  readonly createInCatalog?: (draft: ExerciseDraft) => Promise<Exercise>
  /** Ruta inicial, por ejemplo con `?desde=<id>`. */
  readonly entry?: string
  /** Rutina que devuelve el repositorio: con ella se usa el caso de uso real para armar el borrador. */
  readonly source?: Routine
}

/** Rutina existente de la que se puede partir con `?desde=r1`. */
const sourceRoutine: Routine = {
  id: 'r1',
  number: 1,
  name: 'Rutina noviembre',
  startedOn: '2026-11-23',
  active: true,
  trainer: 'Ana',
  days: [
    {
      id: 'd1',
      label: 'A',
      position: 0,
      items: [{ id: 'i1', position: 0, kind: 'exercise', exerciseId: 'e1', name: 'Press de banco plano', load: { type: 'kg' }, perSide: false }],
    },
    { id: 'd2', label: 'B', position: 1, items: [] },
  ],
}

/** Casos de uso reales (validan con el dominio) sobre un repositorio falso. */
function renderPage({
  draft = async () => withExercise(newRoutineDraft(4, TODAY)),
  create = async () => 'r9',
  search = searchCatalog,
  createInCatalog = () => Promise.reject(new Error('sin uso en este test')),
  entry = '/rutinas/nueva',
  source,
}: Options = {}) {
  const saved: RoutineDraft[] = []
  const repo = {
    nextNumber: async () => 4,
    get: async (id: string) => (source?.id === id ? source : null),
    create: async (d: RoutineDraft) => {
      saved.push(d)
      return create(d)
    },
  } as unknown as RoutineRepository
  const useCases = createRoutineUseCases({ routines: repo, catalog: { search, create: createInCatalog, listMine: async () => [], getMine: async () => null, update: async () => null, delete: async () => false, listToPublish: async () => [], publish: async () => false }, today: () => TODAY })
  const routines = source ? useCases : { ...useCases, newRoutineDraft: draft }
  render(
    <ServicesProvider services={{ routines } as unknown as Services}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/rutinas/nueva" element={<NewRoutinePage />} />
          <Route path="/rutinas/:routineId" element={<p>Detalle de la rutina</p>} />
        </Routes>
      </MemoryRouter>
    </ServicesProvider>,
  )
  return saved
}

const save = () => fireEvent.click(screen.getByRole('button', { name: 'Guardar rutina' }))
const blank = async () => newRoutineDraft(4, TODAY)
const searchIn = (day: string, text: string) =>
  fireEvent.change(screen.getByRole('searchbox', { name: `Buscar ejercicio para el día ${day}` }), { target: { value: text } })
/** Busca en el día y agrega el resultado con ese nombre. */
async function addExercise(day: string, text: string, name: string) {
  searchIn(day, text)
  fireEvent.click(await screen.findByRole('button', { name: `Agregar ${name} al día ${day}` }))
}
const prescriptionOf = (name: string) => screen.getByRole('group', { name: `Prescripción de ${name}` })
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const savedItems = async (saved: RoutineDraft[], day = 0) => {
  save()
  await screen.findByText('Detalle de la rutina')
  return saved[0]!.days[day]!.items
}
const dayLabels = () => screen.getAllByRole('textbox', { name: /^Día \d+$/ }).map((input) => (input as HTMLInputElement).value)

describe('NewRoutinePage', () => {
  it('muestra un skeleton mientras prepara la rutina', () => {
    renderPage({ draft: never })
    expect(screen.getByRole('status').textContent).toBe('Preparando la rutina…')
    expect(screen.queryByRole('button', { name: 'Guardar rutina' })).toBeNull()
  })

  it('si no puede preparar la rutina lo avisa', async () => {
    renderPage({ draft: () => Promise.reject(new Error('sin conexión')) })
    expect((await screen.findByRole('alert')).textContent).toBe('No se pudo preparar la rutina.')
  })

  it('el nombre viene con "Rutina #N" y se puede cambiar', async () => {
    const saved = renderPage()
    const name = (await screen.findByLabelText('Nombre')) as HTMLInputElement
    expect(name.value).toBe('Rutina #4')
    fireEvent.change(name, { target: { value: 'Rutina diciembre' } })
    save()
    await screen.findByText('Detalle de la rutina')
    expect(saved[0]!.name).toBe('Rutina diciembre')
  })

  it('arranca con los días A, B y C, y se pueden agregar y quitar', async () => {
    const saved = renderPage()
    await screen.findByLabelText('Nombre')
    expect(dayLabels()).toEqual(['A', 'B', 'C'])
    fireEvent.click(screen.getByRole('button', { name: 'Agregar día' }))
    expect(dayLabels()).toEqual(['A', 'B', 'C', 'D'])
    fireEvent.click(screen.getByRole('button', { name: 'Quitar el día B' }))
    expect(dayLabels()).toEqual(['A', 'C', 'D'])
    fireEvent.change(screen.getByRole('textbox', { name: 'Día 3' }), { target: { value: 'Piernas' } })
    save()
    await screen.findByText('Detalle de la rutina')
    expect(saved[0]!.days.map((day) => day.label)).toEqual(['A', 'C', 'Piernas'])
  })

  it('muestra los ejercicios de cada día', async () => {
    renderPage()
    const dayA = await screen.findByRole('list', { name: 'Ejercicios del día A' })
    expect(within(dayA).getByRole('listitem').textContent).toContain('Press de banco plano')
    expect(within(dayA).getByRole('listitem').textContent).toContain('3×8×40 kg')
    expect(screen.getAllByText('Todavía no tiene ejercicios.')).toHaveLength(2)
  })

  it('manda el profe, el objetivo y las notas', async () => {
    const saved = renderPage()
    fireEvent.change(await screen.findByLabelText('Profe'), { target: { value: 'Juan' } })
    fireEvent.change(screen.getByLabelText(/^Objetivo/), { target: { value: 'Fuerza' } })
    fireEvent.change(screen.getByLabelText(/^Notas/), { target: { value: 'Elongar al final' } })
    save()
    await screen.findByText('Detalle de la rutina')
    expect(saved[0]).toMatchObject({ trainer: 'Juan', goal: 'Fuerza', notes: 'Elongar al final' })
  })

  it('si queda activa, la fecha de inicio es hoy y se puede cambiar', async () => {
    const saved = renderPage()
    await screen.findByLabelText('Nombre')
    expect(screen.queryByLabelText('Fecha de inicio')).toBeNull()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Queda como la rutina activa' }))
    const date = screen.getByLabelText('Fecha de inicio') as HTMLInputElement
    expect(date.type).toBe('date')
    expect(date.value).toBe(TODAY)
    fireEvent.change(date, { target: { value: '2026-12-15' } })
    save()
    await screen.findByText('Detalle de la rutina')
    expect(saved[0]).toMatchObject({ active: true, startedOn: '2026-12-15' })
  })

  it('si no queda activa, queda planificada', async () => {
    const saved = renderPage()
    await screen.findByLabelText('Nombre')
    expect(screen.getByText('Queda como planificada.')).toBeDefined()
    save()
    await screen.findByText('Detalle de la rutina')
    expect(saved[0]!.active).toBe(false)
  })

  it('mientras guarda lo indica en el botón', async () => {
    renderPage({ create: never })
    await screen.findByLabelText('Nombre')
    save()
    expect((await screen.findByRole('button', { name: 'Guardando…' })).getAttribute('aria-disabled')).toBe('true')
  })

  it('al guardar abre la rutina creada', async () => {
    renderPage({ create: async () => 'r9' })
    await screen.findByLabelText('Nombre')
    save()
    expect(await screen.findByText('Detalle de la rutina')).toBeDefined()
  })

  it('sin nombre, el error aparece junto al nombre y lo enfoca', async () => {
    const saved = renderPage()
    const name = await screen.findByLabelText('Nombre')
    fireEvent.change(name, { target: { value: '  ' } })
    save()
    const message = await screen.findByText('Poné un nombre a la rutina.')
    expect(name.getAttribute('aria-invalid')).toBe('true')
    expect(name.getAttribute('aria-describedby')).toBe(message.id)
    expect(document.activeElement).toBe(name)
    expect(saved).toEqual([])
  })

  it('sin ejercicios, el error aparece junto a los días y los enfoca', async () => {
    renderPage({ draft: async () => newRoutineDraft(4, TODAY) })
    await screen.findByLabelText('Nombre')
    save()
    const message = await screen.findByText('Agregá al menos un ejercicio en algún día.')
    const days = screen.getByRole('group', { name: 'Días' })
    expect(days.getAttribute('aria-describedby')).toBe(message.id)
    expect(document.activeElement).toBe(days)
  })

  it('activa sin fecha de inicio, el error aparece junto a la fecha', async () => {
    renderPage()
    await screen.findByLabelText('Nombre')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Queda como la rutina activa' }))
    const date = screen.getByLabelText('Fecha de inicio')
    fireEvent.change(date, { target: { value: '' } })
    save()
    const message = await screen.findByText('Elegí la fecha de inicio.')
    expect(date.getAttribute('aria-invalid')).toBe('true')
    expect(date.getAttribute('aria-describedby')).toBe(message.id)
    expect(document.activeElement).toBe(date)
  })

  it('un día sin letra o con la letra repetida muestra el error junto a ese día y enfoca el primero', async () => {
    const saved = renderPage()
    await screen.findByLabelText('Nombre')
    const [, second, third] = screen.getAllByRole('textbox', { name: /^Día \d+$/ })
    fireEvent.change(second!, { target: { value: ' ' } })
    fireEvent.change(third!, { target: { value: 'a' } })
    save()
    const empty = await screen.findByText('Poné la letra del día.')
    const repeated = screen.getByText('Esa letra ya la usa otro día.')
    expect(second!.getAttribute('aria-invalid')).toBe('true')
    expect(second!.getAttribute('aria-describedby')).toBe(empty.id)
    expect(third!.getAttribute('aria-invalid')).toBe('true')
    expect(third!.getAttribute('aria-describedby')).toBe(repeated.id)
    expect(document.activeElement).toBe(second)
    expect(saved).toEqual([])
  })

  it('al quitar un día, sus errores de letra no pasan a otro día', async () => {
    renderPage()
    await screen.findByLabelText('Nombre')
    const [, second] = screen.getAllByRole('textbox', { name: /^Día \d+$/ })
    fireEvent.change(second!, { target: { value: '' } })
    save()
    await screen.findByText('Poné la letra del día.')
    fireEvent.click(screen.getByRole('button', { name: 'Quitar el día 2' }))
    expect(screen.queryByText('Poné la letra del día.')).toBeNull()
    for (const input of screen.getAllByRole('textbox', { name: /^Día \d+$/ })) {
      expect(input.getAttribute('aria-invalid')).toBeNull()
    }
  })

  it('después de un intento fallido, el error se va apenas se corrige, sin volver a guardar', async () => {
    renderPage()
    const name = await screen.findByLabelText('Nombre')
    fireEvent.change(name, { target: { value: ' ' } })
    save()
    await screen.findByText('Poné un nombre a la rutina.')
    fireEvent.change(name, { target: { value: 'Rutina de diciembre' } })
    expect(screen.queryByText('Poné un nombre a la rutina.')).toBeNull()
    expect(name.getAttribute('aria-invalid')).toBeNull()
  })

  it('volver a guardar con el mismo error vuelve a enfocarlo', async () => {
    renderPage()
    const name = await screen.findByLabelText('Nombre')
    fireEvent.change(name, { target: { value: ' ' } })
    save()
    await screen.findByText('Poné un nombre a la rutina.')
    const add = screen.getByRole('button', { name: 'Agregar día' })
    add.focus()
    save()
    await waitFor(() => expect(document.activeElement).toBe(name))
  })

  it('al quitar un día, los errores de letra de los demás siguen a su día', async () => {
    renderPage()
    await screen.findByLabelText('Nombre')
    const [, second, third] = screen.getAllByRole('textbox', { name: /^Día \d+$/ })
    fireEvent.change(second!, { target: { value: 'C' } })
    fireEvent.change(third!, { target: { value: 'C' } })
    save()
    await screen.findAllByText('Esa letra ya la usa otro día.')
    fireEvent.click(screen.getByRole('button', { name: 'Quitar el día A' }))
    // Quedan C y C: la segunda sigue repetida, ahora en el lugar 2.
    const [kept, repeated] = screen.getAllByRole('textbox', { name: /^Día \d+$/ })
    expect(kept!.getAttribute('aria-invalid')).toBeNull()
    expect(repeated!.getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByText('Esa letra ya la usa otro día.').id).toBe(repeated!.getAttribute('aria-describedby'))
  })

  it('al quitar un día, lo que se estaba escribiendo en los otros días se queda en su día', async () => {
    renderPage({ draft: blank })
    await screen.findByLabelText('Nombre')
    searchIn('B', 'press')
    fireEvent.click(screen.getByRole('button', { name: 'Quitar el día A' }))
    expect((screen.getByRole('searchbox', { name: 'Buscar ejercicio para el día B' }) as HTMLInputElement).value).toBe('press')
    expect((screen.getByRole('searchbox', { name: 'Buscar ejercicio para el día C' }) as HTMLInputElement).value).toBe('')
  })

  it('quitar un día no mueve el foco a un campo con error', async () => {
    renderPage()
    const name = await screen.findByLabelText('Nombre')
    fireEvent.change(name, { target: { value: ' ' } })
    save()
    await screen.findByText('Poné un nombre a la rutina.')
    const add = screen.getByRole('button', { name: 'Agregar día' })
    add.focus()
    fireEvent.click(screen.getByRole('button', { name: 'Quitar el día C' }))
    expect(document.activeElement).toBe(add)
  })

  it('si el guardado rechaza por una regla que el formulario no ve, avisa que no se pudo guardar', async () => {
    renderPage({ create: () => Promise.reject(new InvalidRoutineDraftError({ name: 'required' })) })
    await screen.findByLabelText('Nombre')
    save()
    expect((await screen.findByRole('alert')).textContent).toBe('No se pudo guardar. Probá de nuevo.')
  })

  it('con ?desde=<id> parte de esa rutina: copia los datos, los días y los ejercicios con un nombre nuevo', async () => {
    const saved = renderPage({ entry: '/rutinas/nueva?desde=r1', source: sourceRoutine })
    expect(((await screen.findByLabelText('Nombre')) as HTMLInputElement).value).toBe('Rutina #4')
    expect((screen.getByLabelText('Profe') as HTMLInputElement).value).toBe('Ana')
    expect(dayLabels()).toEqual(['A', 'B'])
    save()
    await screen.findByText('Detalle de la rutina')
    expect(saved[0]?.days[0]?.items.map((item) => item.exerciseId)).toEqual(['e1'])
  })

  it.each([
    ['vacío', '/rutinas/nueva?desde='],
    ['de una rutina que no existe', '/rutinas/nueva?desde=no-existe'],
  ])('con ?desde= %s arranca en blanco', async (_, entry) => {
    renderPage({ entry, source: sourceRoutine })
    expect(((await screen.findByLabelText('Nombre')) as HTMLInputElement).value).toBe('Rutina #4')
    expect((screen.getByLabelText('Profe') as HTMLInputElement).value).toBe('')
    expect(dayLabels()).toEqual(['A', 'B', 'C'])
  })

  it('con ?desde= vacío pide el borrador sin rutina de base', async () => {
    const draft = vi.fn(blank)
    renderPage({ entry: '/rutinas/nueva?desde=', draft })
    await screen.findByLabelText('Nombre')
    expect(draft).toHaveBeenCalledWith(undefined)
  })

  it('si falla al guardar lo avisa en el formulario', async () => {
    renderPage({ create: () => Promise.reject(new Error('sin conexión')) })
    await screen.findByLabelText('Nombre')
    save()
    expect((await screen.findByRole('alert')).textContent).toBe('No se pudo guardar. Probá de nuevo.')
    expect(screen.getByRole('button', { name: 'Guardar rutina' })).toBeDefined()
  })

  describe('ejercicios del catálogo', () => {
    it('busca en el catálogo y agrega el ejercicio a ese día con su carga por defecto', async () => {
      const search = vi.fn(searchCatalog)
      const saved = renderPage({ draft: blank, search })
      await screen.findByLabelText('Nombre')
      searchIn('B', 'press')
      expect(await screen.findByText('2 ejercicios encontrados.')).toBeDefined()
      expect(search).toHaveBeenCalledWith('press')
      fireEvent.click(screen.getByRole('button', { name: 'Agregar Press de banco plano al día B' }))
      const dayB = screen.getByRole('list', { name: 'Ejercicios del día B' })
      expect(within(dayB).getByRole('listitem').textContent).toContain('Press de banco plano')
      expect((screen.getByRole('searchbox', { name: 'Buscar ejercicio para el día B' }) as HTMLInputElement).value).toBe('')
      expect(screen.queryByRole('button', { name: /^Agregar Press inclinado/ })).toBeNull()
      expect(await savedItems(saved, 1)).toEqual([{ exerciseId: 'e1', name: 'Press de banco plano', load: { type: 'kg' } }])
    })

    it('Enter en el buscador no envía el formulario', async () => {
      renderPage({ draft: blank })
      await screen.findByLabelText('Nombre')
      searchIn('A', 'banco')
      const search = screen.getByRole('searchbox', { name: 'Buscar ejercicio para el día A' })
      // El navegador envía el formulario con Enter salvo que el evento se cancele.
      const enter = createEvent.keyDown(search, { key: 'Enter' })
      fireEvent(search, enter)
      expect(enter.defaultPrevented).toBe(true)
      // Otras teclas siguen escribiendo normalmente.
      const letter = createEvent.keyDown(search, { key: 'a' })
      fireEvent(search, letter)
      expect(letter.defaultPrevented).toBe(false)
      // Algunos teclados de Android mandan keyCode 229 también en Enter: tampoco tiene que guardar.
      const android = createEvent.keyDown(search, { key: 'Enter', keyCode: 229 })
      fireEvent(search, android)
      expect(android.defaultPrevented).toBe(true)
    })

    it('una búsqueda en blanco no consulta el catálogo', async () => {
      const search = vi.fn(searchCatalog)
      renderPage({ search })
      await screen.findByLabelText('Nombre')
      searchIn('A', '   ')
      await new Promise((resolve) => setTimeout(resolve, 400))
      expect(search).not.toHaveBeenCalled()
      expect(screen.queryByText(/encontr/)).toBeNull()
    })

    it('sin resultados lo dice', async () => {
      renderPage()
      await screen.findByLabelText('Nombre')
      searchIn('A', ' zzz ')
      expect(await screen.findByText('No encontramos ejercicios con «zzz».')).toBeDefined()
    })

    it('si falla la búsqueda lo avisa', async () => {
      renderPage({ search: () => Promise.reject(new Error('sin conexión')) })
      await screen.findByLabelText('Nombre')
      searchIn('A', 'press')
      expect((await screen.findByRole('alert')).textContent).toBe('No se pudo buscar. Probá de nuevo.')
    })

    it('guarda series, reps, carga en kilos, aproximación y notas tal como se cargan', async () => {
      const saved = renderPage({ draft: blank })
      await screen.findByLabelText('Nombre')
      await addExercise('A', 'banco', 'Press de banco plano')
      type('Series mín de Press de banco plano', '3')
      type('Series máx de Press de banco plano', '4')
      type('Reps mín de Press de banco plano', '8')
      type('Reps máx de Press de banco plano', '12')
      type('Kilos mín de Press de banco plano', '40')
      type('Kilos máx de Press de banco plano', '62.5')
      type('Series de aproximación de Press de banco plano', '1')
      type('Reps de aproximación de Press de banco plano', '10')
      type(/^Notas de Press de banco plano/, 'Bajar lento')
      expect(screen.getByRole('button', { name: /^Press de banco plano/ }).textContent).toContain('1×10 / 3-4×8-12×40-62.5 kg')
      expect(await savedItems(saved)).toEqual([
        {
          exerciseId: 'e1',
          name: 'Press de banco plano',
          sets: { min: 3, max: 4 },
          reps: { min: 8, max: 12 },
          load: { type: 'kg', min: 40, max: 62.5 },
          warmup: { sets: 1, reps: 10 },
          notes: 'Bajar lento',
        },
      ])
    })

    it('un solo valor del rango vale como mínimo y máximo, y un campo vacío queda sin dato', async () => {
      const saved = renderPage({ draft: blank })
      await screen.findByLabelText('Nombre')
      await addExercise('A', 'banco', 'Press de banco plano')
      type('Series máx de Press de banco plano', '3')
      type('Reps mín de Press de banco plano', '10')
      type('Reps mín de Press de banco plano', '')
      type('Kilos mín de Press de banco plano', '40')
      type('Kilos mín de Press de banco plano', '')
      type('Series de aproximación de Press de banco plano', '1')
      type('Series de aproximación de Press de banco plano', '')
      type(/^Notas de Press de banco plano/, 'x')
      type(/^Notas de Press de banco plano/, '')
      const [item] = await savedItems(saved)
      expect(item).toEqual({ exerciseId: 'e1', name: 'Press de banco plano', sets: { min: 3, max: 3 }, load: { type: 'kg' } })
      expect(Object.values(item!.load).some((v) => typeof v === 'number')).toBe(false)
    })

    it('elegir tiempo borra las reps', async () => {
      const saved = renderPage({ draft: blank })
      await screen.findByLabelText('Nombre')
      await addExercise('A', 'banco', 'Press de banco plano')
      type('Reps mín de Press de banco plano', '10')
      fireEvent.click(within(prescriptionOf('Press de banco plano')).getByRole('radio', { name: 'Tiempo' }))
      expect(screen.queryByLabelText('Reps mín de Press de banco plano')).toBeNull()
      type('Segundos mín de Press de banco plano', '30')
      type('Segundos máx de Press de banco plano', '45')
      const [item] = await savedItems(saved)
      expect(item).toEqual({ exerciseId: 'e1', name: 'Press de banco plano', durationS: { min: 30, max: 45 }, load: { type: 'kg' } })
    })

    it('elegir reps borra el tiempo', async () => {
      const saved = renderPage({ draft: blank })
      await screen.findByLabelText('Nombre')
      await addExercise('A', 'plancha', 'Plancha')
      fireEvent.click(within(prescriptionOf('Plancha')).getByRole('radio', { name: 'Tiempo' }))
      type('Segundos mín de Plancha', '30')
      fireEvent.click(within(prescriptionOf('Plancha')).getByRole('radio', { name: 'Reps' }))
      expect((screen.getByLabelText('Reps mín de Plancha') as HTMLInputElement).value).toBe('')
      type('Reps mín de Plancha', '12')
      const [item] = await savedItems(saved)
      expect(item).toEqual({ exerciseId: 'e3', name: 'Plancha', reps: { min: 12, max: 12 }, load: { type: 'time' } })
    })

    it('la carga con banda guarda su color y cambiar el tipo descarta los kilos', async () => {
      const saved = renderPage({ draft: blank })
      await screen.findByLabelText('Nombre')
      await addExercise('A', 'banco', 'Press de banco plano')
      type('Kilos mín de Press de banco plano', '40')
      type('Carga de Press de banco plano', 'band')
      expect(screen.queryByLabelText('Kilos mín de Press de banco plano')).toBeNull()
      type('Color de la banda de Press de banco plano', 'violeta')
      const [item] = await savedItems(saved)
      expect(item).toEqual({ exerciseId: 'e1', name: 'Press de banco plano', load: { type: 'band', label: 'violeta' } })
    })

    it('se puede elegir cualquier tipo de carga', async () => {
      renderPage({ draft: blank })
      await screen.findByLabelText('Nombre')
      await addExercise('A', 'banco', 'Press de banco plano')
      const options = within(screen.getByLabelText('Carga de Press de banco plano')).getAllByRole('option')
      expect(options.map((o) => [(o as HTMLOptionElement).value, o.textContent])).toEqual([
        ['kg', 'Kilos'],
        ['band', 'Banda'],
        ['bodyweight', 'Peso corporal'],
        ['time', 'Tiempo'],
        ['none', 'Sin carga'],
      ])
    })

    it('un ejercicio que trae reps y segundos (copiado de otra rutina) muestra los dos, sin esconder ninguno', async () => {
      const both = async () => {
        const draft = withExercise(newRoutineDraft(4, TODAY))
        const [day, ...rest] = draft.days
        const [item] = day!.items
        return { ...draft, days: [{ ...day!, items: [{ ...item!, durationS: { min: 30, max: 30 } }] }, ...rest] }
      }
      renderPage({ draft: both })
      fireEvent.click(await screen.findByRole('button', { name: /^Press de banco plano/ }))
      expect((screen.getByLabelText('Reps mín de Press de banco plano') as HTMLInputElement).value).toBe('8')
      expect((screen.getByLabelText('Segundos mín de Press de banco plano') as HTMLInputElement).value).toBe('30')
      // Borrar uno no lo hace desaparecer mientras se escribe; elegir cómo se mide deja uno solo.
      fireEvent.change(screen.getByLabelText('Reps mín de Press de banco plano'), { target: { value: '' } })
      fireEvent.change(screen.getByLabelText('Reps máx de Press de banco plano'), { target: { value: '' } })
      expect(screen.getByLabelText('Reps mín de Press de banco plano')).toBeTruthy()
      fireEvent.click(screen.getByRole('radio', { name: 'Reps' }))
      expect(screen.getByLabelText('Reps mín de Press de banco plano')).toBeTruthy()
      expect(screen.queryByLabelText('Segundos mín de Press de banco plano')).toBeNull()
    })

    it('con reps y segundos a la vez, elegir cómo se mide se queda con ese valor y descarta el otro', async () => {
      const both = async () => {
        const draft = withExercise(newRoutineDraft(4, TODAY))
        const [day, ...rest] = draft.days
        const [item] = day!.items
        return { ...draft, days: [{ ...day!, items: [{ ...item!, durationS: { min: 30, max: 30 } }] }, ...rest] }
      }
      const saved = renderPage({ draft: both })
      fireEvent.click(await screen.findByRole('button', { name: /^Press de banco plano/ }))
      // Mientras están las dos, ninguna opción aparece elegida.
      expect((screen.getByRole('radio', { name: 'Reps' }) as HTMLInputElement).checked).toBe(false)
      expect((screen.getByRole('radio', { name: 'Tiempo' }) as HTMLInputElement).checked).toBe(false)
      fireEvent.click(screen.getByRole('radio', { name: 'Tiempo' }))
      expect(screen.queryByLabelText('Reps mín de Press de banco plano')).toBeNull()
      expect((screen.getByLabelText('Segundos mín de Press de banco plano') as HTMLInputElement).value).toBe('30')
      const [savedItem] = await savedItems(saved)
      expect(savedItem).toMatchObject({ durationS: { min: 30, max: 30 } })
      expect(savedItem?.reps).toBeUndefined()
    })

    it('un ejercicio ya prescripto aparece cerrado y se abre para editarlo', async () => {
      renderPage()
      const toggle = await screen.findByRole('button', { name: /^Press de banco plano/ })
      expect(toggle.getAttribute('aria-expanded')).toBe('false')
      expect(screen.queryByLabelText('Series mín de Press de banco plano')).toBeNull()
      fireEvent.click(toggle)
      expect(toggle.getAttribute('aria-expanded')).toBe('true')
      expect((screen.getByLabelText('Series mín de Press de banco plano') as HTMLInputElement).value).toBe('3')
    })

    it('se puede quitar un ejercicio del día', async () => {
      const saved = renderPage()
      await screen.findByLabelText('Nombre')
      await addExercise('A', 'plancha', 'Plancha')
      fireEvent.click(screen.getByRole('button', { name: 'Quitar Press de banco plano del día A' }))
      const dayA = screen.getByRole('list', { name: 'Ejercicios del día A' })
      expect(within(dayA).getAllByRole('listitem').map((li) => li.textContent)).toEqual([expect.stringContaining('Plancha')])
      expect((await savedItems(saved)).map((item) => item.name)).toEqual(['Plancha'])
    })

    it('al quitar un ejercicio, el que ocupa su lugar muestra sus propios datos', async () => {
      renderPage({ draft: blank })
      await screen.findByLabelText('Nombre')
      const seriesMin = () => screen.getAllByLabelText('Series mín de Press de banco plano') as HTMLInputElement[]
      await addExercise('A', 'banco', 'Press de banco plano')
      fireEvent.change(seriesMin()[0]!, { target: { value: '5' } })
      await addExercise('A', 'banco', 'Press de banco plano')
      fireEvent.change(seriesMin()[1]!, { target: { value: '2' } })
      fireEvent.click(screen.getAllByRole('button', { name: 'Quitar Press de banco plano del día A' })[0]!)
      expect(seriesMin().map((input) => input.value)).toEqual(['2'])
    })

    it('un rango con el mínimo mayor que el máximo muestra el error junto a ese rango, lo enfoca y no guarda', async () => {
      const saved = renderPage({ draft: blank })
      await screen.findByLabelText('Nombre')
      await addExercise('A', 'banco', 'Press de banco plano')
      type('Series mín de Press de banco plano', '12')
      type('Series máx de Press de banco plano', '8')
      save()
      const message = await screen.findByText('El mínimo no puede ser mayor que el máximo.')
      const series = within(prescriptionOf('Press de banco plano')).getByRole('group', { name: 'Series' })
      expect(series.contains(message)).toBe(true)
      const min = screen.getByLabelText('Series mín de Press de banco plano')
      expect(min.getAttribute('aria-invalid')).toBe('true')
      expect(min.getAttribute('aria-describedby')).toBe(message.id)
      expect(document.activeElement).toBe(min)
      expect(saved).toEqual([])
    })

    it('una carga negativa muestra "No puede ser negativo." junto a los kilos y no guarda', async () => {
      const saved = renderPage({ draft: blank })
      await screen.findByLabelText('Nombre')
      await addExercise('A', 'banco', 'Press de banco plano')
      type('Kilos mín de Press de banco plano', '-5')
      save()
      const message = await screen.findByText('No puede ser negativo.')
      const kilos = within(prescriptionOf('Press de banco plano')).getByRole('group', { name: 'Kilos' })
      expect(kilos.contains(message)).toBe(true)
      const min = screen.getByLabelText('Kilos mín de Press de banco plano')
      expect(min.getAttribute('aria-invalid')).toBe('true')
      expect(min.getAttribute('aria-describedby')).toBe(message.id)
      expect(saved).toEqual([])
    })

    it('series con decimales muestran "Tiene que ser un número entero." junto a las series y no guarda', async () => {
      const saved = renderPage({ draft: blank })
      await screen.findByLabelText('Nombre')
      await addExercise('A', 'banco', 'Press de banco plano')
      type('Series mín de Press de banco plano', '4.5')
      save()
      const message = await screen.findByText('Tiene que ser un número entero.')
      const series = within(prescriptionOf('Press de banco plano')).getByRole('group', { name: 'Series' })
      expect(series.contains(message)).toBe(true)
      const min = screen.getByLabelText('Series mín de Press de banco plano')
      expect(min.getAttribute('aria-invalid')).toBe('true')
      expect(min.getAttribute('aria-describedby')).toBe(message.id)
      expect(document.activeElement).toBe(min)
      expect(saved).toEqual([])
    })

    it('una aproximación con series y sin reps muestra el error junto a la aproximación y no guarda', async () => {
      const saved = renderPage({ draft: blank })
      await screen.findByLabelText('Nombre')
      await addExercise('A', 'banco', 'Press de banco plano')
      type('Series de aproximación de Press de banco plano', '1')
      save()
      const message = await screen.findByText('Completá las series y las reps de la aproximación.')
      const warmup = within(prescriptionOf('Press de banco plano')).getByRole('group', { name: /^Aproximación/ })
      expect(warmup.contains(message)).toBe(true)
      for (const label of ['Series de aproximación de Press de banco plano', 'Reps de aproximación de Press de banco plano']) {
        const input = screen.getByLabelText(label)
        expect(input.getAttribute('aria-invalid')).toBe('true')
        expect(input.getAttribute('aria-describedby')).toBe(message.id)
      }
      expect(saved).toEqual([])
    })

    it('un rango de segundos invertido se marca junto a sus campos y no se guarda', async () => {
      const saved = renderPage({ draft: blank })
      await screen.findByLabelText('Nombre')
      await addExercise('A', 'banco', 'Press de banco plano')
      fireEvent.click(within(prescriptionOf('Press de banco plano')).getByRole('radio', { name: 'Tiempo' }))
      type('Segundos mín de Press de banco plano', '45')
      type('Segundos máx de Press de banco plano', '30')
      save()
      const message = await screen.findByText('El mínimo no puede ser mayor que el máximo.')
      const min = screen.getByLabelText('Segundos mín de Press de banco plano')
      expect(min.getAttribute('aria-invalid')).toBe('true')
      expect(min.getAttribute('aria-describedby')).toBe(message.id)
      expect(document.activeElement).toBe(min)
      expect(saved).toEqual([])
    })

    it('si la carga no es en kilos, su error va junto al tipo de carga', async () => {
      const saved = renderPage({
        draft: async () => {
          const draft = withExercise(newRoutineDraft(4, TODAY))
          const [day, ...rest] = draft.days
          const [item] = day!.items
          return { ...draft, days: [{ ...day!, items: [{ ...item!, load: { type: 'time', min: 40, max: 30 } }] }, ...rest] }
        },
      })
      await screen.findByRole('button', { name: /^Press de banco plano/ })
      save()
      const message = await screen.findByText('El mínimo no puede ser mayor que el máximo.')
      const select = screen.getByLabelText('Carga de Press de banco plano')
      expect(select.getAttribute('aria-invalid')).toBe('true')
      expect(select.getAttribute('aria-describedby')).toBe(message.id)
      expect(document.activeElement).toBe(select)
      expect(saved).toEqual([])
    })

    it('al cambiar el tipo de carga, el error de los kilos no pasa al nuevo tipo', async () => {
      renderPage({ draft: blank })
      await screen.findByLabelText('Nombre')
      await addExercise('A', 'banco', 'Press de banco plano')
      type('Kilos mín de Press de banco plano', '-5')
      save()
      await screen.findByText('No puede ser negativo.')
      const select = screen.getByLabelText('Carga de Press de banco plano')
      fireEvent.change(select, { target: { value: 'band' } })
      expect(screen.queryByText('No puede ser negativo.')).toBeNull()
      expect(select.getAttribute('aria-invalid')).toBeNull()
      // Volver a kilos no trae de vuelta el error: la carga empezó de cero.
      fireEvent.change(select, { target: { value: 'kg' } })
      expect(screen.queryByText('No puede ser negativo.')).toBeNull()
    })

    it('al cambiar cómo se mide, el error de las reps no queda en los campos vacíos', async () => {
      renderPage({ draft: blank })
      await screen.findByLabelText('Nombre')
      await addExercise('A', 'banco', 'Press de banco plano')
      type('Reps mín de Press de banco plano', '12')
      type('Reps máx de Press de banco plano', '8')
      save()
      await screen.findByText('El mínimo no puede ser mayor que el máximo.')
      const fields = within(prescriptionOf('Press de banco plano'))
      fireEvent.click(fields.getByRole('radio', { name: 'Tiempo' }))
      fireEvent.click(fields.getByRole('radio', { name: 'Reps' }))
      expect(screen.queryByText('El mínimo no puede ser mayor que el máximo.')).toBeNull()
      expect(screen.getByLabelText('Reps mín de Press de banco plano').getAttribute('aria-invalid')).toBeNull()
    })

    it('después de corregir los valores, la rutina se guarda', async () => {
      const saved = renderPage({ draft: blank })
      await screen.findByLabelText('Nombre')
      await addExercise('A', 'banco', 'Press de banco plano')
      type('Series mín de Press de banco plano', '12')
      type('Series máx de Press de banco plano', '8')
      type('Kilos mín de Press de banco plano', '-5')
      save()
      await screen.findByText('El mínimo no puede ser mayor que el máximo.')
      type('Series máx de Press de banco plano', '15')
      type('Kilos mín de Press de banco plano', '40')
      const [item] = await savedItems(saved)
      expect(item).toMatchObject({ sets: { min: 12, max: 15 }, load: { type: 'kg', min: 40 } })
    })

    it('un ejercicio cerrado con un error se abre para mostrarlo', async () => {
      renderPage({
        draft: async () => {
          const draft = withExercise(newRoutineDraft(4, TODAY))
          return { ...draft, days: draft.days.map((day, i) => (i === 0 ? { ...day, items: [{ ...day.items[0]!, sets: { min: 4, max: 3 } }] } : day)) }
        },
      })
      const toggle = await screen.findByRole('button', { name: /^Press de banco plano/ })
      expect(toggle.getAttribute('aria-expanded')).toBe('false')
      save()
      await screen.findByText('El mínimo no puede ser mayor que el máximo.')
      expect(toggle.getAttribute('aria-expanded')).toBe('true')
      expect(document.activeElement).toBe(screen.getByLabelText('Series mín de Press de banco plano'))
    })

    it('al quitar un ejercicio, su error no pasa al que ocupa su lugar', async () => {
      renderPage({ draft: blank })
      await screen.findByLabelText('Nombre')
      await addExercise('A', 'banco', 'Press de banco plano')
      await addExercise('A', 'plancha', 'Plancha')
      type('Series mín de Press de banco plano', '-1')
      save()
      await screen.findByText('No puede ser negativo.')
      fireEvent.click(screen.getByRole('button', { name: 'Quitar Press de banco plano del día A' }))
      expect(screen.queryByText('No puede ser negativo.')).toBeNull()
      expect(screen.getByLabelText('Series mín de Plancha').getAttribute('aria-invalid')).toBeNull()
    })

    it('al quitar un ejercicio, el de abajo con error lo sigue mostrando aunque estuviera cerrado', async () => {
      renderPage({
        draft: async () => {
          const draft = withExercise(newRoutineDraft(4, TODAY))
          const [day, ...rest] = draft.days
          const [first] = day!.items
          const second = { ...first!, exerciseId: 'e2', name: 'Press inclinado con mancuernas', sets: { min: 4, max: 3 } }
          return { ...draft, days: [{ ...day!, items: [first!, second] }, ...rest] }
        },
      })
      await screen.findByRole('button', { name: /^Press inclinado con mancuernas/ })
      save()
      await screen.findByText('El mínimo no puede ser mayor que el máximo.')
      fireEvent.click(screen.getByRole('button', { name: 'Quitar Press de banco plano del día A' }))
      expect(screen.getByText('El mínimo no puede ser mayor que el máximo.')).toBeTruthy()
      expect(screen.getByLabelText('Series mín de Press inclinado con mancuernas').getAttribute('aria-invalid')).toBe('true')
    })

    it('al quitar un día, el error de un ejercicio queda en el suyo', async () => {
      renderPage({ draft: blank })
      await screen.findByLabelText('Nombre')
      await addExercise('A', 'banco', 'Press de banco plano')
      await addExercise('B', 'plancha', 'Plancha')
      type('Series mín de Plancha', '-1')
      save()
      await screen.findByText('No puede ser negativo.')
      fireEvent.click(screen.getByRole('button', { name: 'Quitar el día A' }))
      const min = screen.getByLabelText('Series mín de Plancha')
      expect(min.getAttribute('aria-invalid')).toBe('true')
      expect(min.getAttribute('aria-describedby')).toBe(screen.getByText('No puede ser negativo.').id)
    })

    it('con un ejercicio buscado, la rutina se guarda y abre su detalle', async () => {
      const saved = renderPage({ draft: blank })
      await screen.findByLabelText('Nombre')
      await addExercise('C', 'plancha', 'Plancha')
      save()
      expect(await screen.findByText('Detalle de la rutina')).toBeDefined()
      expect(saved[0]!.days.map((day) => day.items.length)).toEqual([0, 0, 1])
    })
  })

  describe('crear un ejercicio desde el buscador', () => {
    const search = (day: string) => screen.getByRole('searchbox', { name: `Buscar ejercicio para el día ${day}` }) as HTMLInputElement
    const createOption = (text: string) => screen.queryByRole('button', { name: `Crear «${text}» como ejercicio nuevo para el día A` })
    const nameField = () => screen.getByRole('textbox', { name: 'Nombre del ejercicio nuevo' }) as HTMLInputElement
    const GIRONDA: Exercise = { ...exercise('u1', 'Remo Gironda', 'kg'), muscleGroups: ['espalda'] }

    async function openForm(text = 'remo gironda') {
      searchIn('A', text)
      fireEvent.click(await screen.findByRole('button', { name: `Crear «${text.trim()}» como ejercicio nuevo para el día A` }))
    }

    it('ofrece crear el ejercicio con el texto buscado, después de los resultados o solo si no hay', async () => {
      renderPage({ draft: blank })
      await screen.findByLabelText('Nombre')
      searchIn('A', ' press ')
      await screen.findByText('2 ejercicios encontrados.')
      const results = within(screen.getByRole('list', { name: 'Resultados para el día A' })).getAllByRole('button')
      expect(results.map((button) => button.textContent)).toEqual([
        'Agregar Press de banco plano al día A',
        'Agregar Press inclinado con mancuernas al día A',
        'Crear «press» como ejercicio nuevo para el día A',
      ])
      searchIn('A', 'remo gironda')
      await screen.findByText('No encontramos ejercicios con «remo gironda».')
      expect(createOption('remo gironda')).not.toBeNull()
    })

    it('lo ofrece aunque un resultado se llame igual, para crear una variante propia', async () => {
      renderPage({ draft: blank })
      await screen.findByLabelText('Nombre')
      searchIn('A', 'PLANCHA')
      await screen.findByText('1 ejercicio encontrado.')
      expect(createOption('PLANCHA')).not.toBeNull()
    })

    it('no lo ofrece mientras busca ni con el buscador vacío', async () => {
      renderPage({ draft: blank, search: never })
      await screen.findByLabelText('Nombre')
      searchIn('A', 'remo')
      await new Promise((resolve) => setTimeout(resolve, 400))
      expect(screen.getByText('Buscando…')).toBeDefined()
      expect(screen.queryByRole('button', { name: /^Crear «/ })).toBeNull()
      searchIn('A', '   ')
      expect(screen.queryByRole('button', { name: /^Crear «/ })).toBeNull()
    })

    it('abre el formulario en el lugar, con el texto buscado como nombre y el foco en el nombre', async () => {
      renderPage({ draft: blank })
      await screen.findByLabelText('Nombre')
      await openForm()
      expect(screen.getByRole('group', { name: 'Nuevo ejercicio para el día A' })).toBeDefined()
      expect(nameField().value).toBe('remo gironda')
      expect(document.activeElement).toBe(nameField())
      // Mientras se crea, los resultados no compiten con el formulario.
      expect(screen.queryByRole('list', { name: 'Resultados para el día A' })).toBeNull()
    })

    it('con el formulario abierto el buscador queda de solo lectura, para que no muestre otro texto que el del nombre', async () => {
      renderPage({ draft: blank })
      await screen.findByLabelText('Nombre')
      await openForm()
      expect(search('A').readOnly).toBe(true)
      fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
      expect(search('A').readOnly).toBe(false)
    })

    it('"Cancelar" y Escape cierran el formulario y devuelven el foco al buscador con el texto', async () => {
      renderPage({ draft: blank })
      await screen.findByLabelText('Nombre')
      await openForm()
      fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
      expect(screen.queryByRole('group', { name: /^Nuevo ejercicio/ })).toBeNull()
      expect(document.activeElement).toBe(search('A'))
      expect(search('A').value).toBe('remo gironda')

      fireEvent.click(screen.getByRole('button', { name: /^Crear «remo gironda»/ }))
      fireEvent.keyDown(nameField(), { key: 'Escape' })
      expect(screen.queryByRole('group', { name: /^Nuevo ejercicio/ })).toBeNull()
      expect(document.activeElement).toBe(search('A'))
    })

    it('"Crear y agregar" crea el ejercicio, lo agrega al día con su carga por defecto, limpia el buscador y lo anuncia', async () => {
      const createInCatalog = vi.fn(async (): Promise<Exercise> => GIRONDA)
      const saved = renderPage({ draft: blank, createInCatalog })
      await screen.findByLabelText('Nombre')
      await openForm('remo gironda')
      fireEvent.change(nameField(), { target: { value: ' Remo Gironda ' } })
      fireEvent.change(screen.getByRole('textbox', { name: /^Grupos musculares/ }), { target: { value: 'espalda, , Espalda' } })
      fireEvent.click(screen.getByRole('button', { name: 'Crear y agregar' }))

      const dayA = await screen.findByRole('list', { name: 'Ejercicios del día A' })
      expect(within(dayA).getByRole('listitem').textContent).toContain('Remo Gironda')
      expect(createInCatalog).toHaveBeenCalledWith({ name: 'Remo Gironda', muscleGroups: ['espalda'], equipment: '', defaultLoadType: 'kg' })
      expect(screen.queryByRole('group', { name: /^Nuevo ejercicio/ })).toBeNull()
      expect(search('A').value).toBe('')
      expect(document.activeElement).toBe(search('A'))
      expect(screen.getByText('Ejercicio creado y agregado.').getAttribute('role')).toBe('status')
      expect(await savedItems(saved)).toEqual([{ exerciseId: 'u1', name: 'Remo Gironda', load: { type: 'kg' } }])
    })

    it('sin nombre, el error aparece junto al nombre, lo enfoca y no crea nada', async () => {
      const createInCatalog = vi.fn(async () => GIRONDA)
      renderPage({ draft: blank, createInCatalog })
      await screen.findByLabelText('Nombre')
      await openForm()
      fireEvent.change(nameField(), { target: { value: '   ' } })
      fireEvent.click(screen.getByRole('button', { name: 'Crear y agregar' }))
      const error = await screen.findByText('Poné un nombre.')
      expect(nameField().getAttribute('aria-describedby')).toBe(error.id)
      expect(document.activeElement).toBe(nameField())
      expect(createInCatalog).not.toHaveBeenCalled()
    })

    it('si falla al crear lo avisa y deja el formulario abierto', async () => {
      renderPage({ draft: blank, createInCatalog: () => Promise.reject(new Error('sin conexión')) })
      await screen.findByLabelText('Nombre')
      await openForm()
      fireEvent.click(screen.getByRole('button', { name: 'Crear y agregar' }))
      expect((await screen.findByRole('alert')).textContent).toBe('No se pudo crear el ejercicio. Probá de nuevo.')
      expect(nameField().value).toBe('remo gironda')
    })

    it('Enter en los campos del ejercicio nuevo no guarda la rutina', async () => {
      const saved = renderPage({ draft: blank })
      await screen.findByLabelText('Nombre')
      await openForm()
      for (const field of [nameField(), screen.getByRole('textbox', { name: /^Grupos musculares/ }), screen.getByRole('textbox', { name: /^Equipamiento/ })]) {
        const enter = createEvent.keyDown(field, { key: 'Enter' })
        fireEvent(field, enter)
        expect(enter.defaultPrevented).toBe(true)
      }
      expect(saved).toEqual([])
    })

    it('pasa axe con el formulario abierto', async () => {
      renderPage({ draft: blank })
      await screen.findByLabelText('Nombre')
      await openForm()
      const result = await axe.run(document.body, { rules: { 'color-contrast': { enabled: false } } }) // jsdom no calcula estilos
      expect(result.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([])
    })
  })

  describe('reordenar', () => {
    const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement
    const itemNames = (day: string) =>
      within(screen.getByRole('list', { name: `Ejercicios del día ${day}` }))
        .getAllByRole('listitem')
        .map((li) => li.querySelector('.day__item-name')?.textContent)
    /** Día A con el press de banco y el inclinado, en ese orden. */
    async function twoExercises() {
      const saved = renderPage({ draft: blank })
      await screen.findByLabelText('Nombre')
      await addExercise('A', 'banco', 'Press de banco plano')
      await addExercise('A', 'inclinado', 'Press inclinado con mancuernas')
      return saved
    }

    it('un día sube o baja con sus ejercicios y se guarda en ese orden', async () => {
      const saved = renderPage()
      await screen.findByLabelText('Nombre')
      fireEvent.click(button('Bajar el día A'))
      expect(dayLabels()).toEqual(['B', 'A', 'C'])
      fireEvent.click(button('Subir el día C'))
      expect(dayLabels()).toEqual(['B', 'C', 'A'])
      expect(within(screen.getByRole('list', { name: 'Ejercicios del día A' })).getByRole('listitem').textContent).toContain(
        'Press de banco plano',
      )
      save()
      await screen.findByText('Detalle de la rutina')
      expect(saved[0]!.days.map((day) => [day.label, day.items.length])).toEqual([
        ['B', 0],
        ['C', 0],
        ['A', 1],
      ])
    })

    it('un ejercicio sube o baja dentro de su día y se guarda en ese orden', async () => {
      const saved = await twoExercises()
      fireEvent.click(button('Subir Press inclinado con mancuernas del día A'))
      expect(itemNames('A')).toEqual(['Press inclinado con mancuernas', 'Press de banco plano'])
      fireEvent.click(button('Subir Press de banco plano del día A'))
      expect(itemNames('A')).toEqual(['Press de banco plano', 'Press inclinado con mancuernas'])
      fireEvent.click(button('Bajar Press de banco plano del día A'))
      expect((await savedItems(saved)).map((item) => item.name)).toEqual(['Press inclinado con mancuernas', 'Press de banco plano'])
    })

    it('en los bordes, el botón que no movería nada está deshabilitado', async () => {
      await twoExercises()
      expect(button('Subir el día A').disabled).toBe(true)
      expect(button('Bajar el día A').disabled).toBe(false)
      expect(button('Subir el día B').disabled).toBe(false)
      expect(button('Bajar el día C').disabled).toBe(true)
      expect(button('Subir Press de banco plano del día A').disabled).toBe(true)
      expect(button('Bajar Press de banco plano del día A').disabled).toBe(false)
      expect(button('Subir Press inclinado con mancuernas del día A').disabled).toBe(false)
      expect(button('Bajar Press inclinado con mancuernas del día A').disabled).toBe(true)
    })

    it('los botones tienen el tamaño táctil de una acción de registro', async () => {
      await twoExercises()
      for (const name of ['Subir el día B', 'Bajar Press de banco plano del día A']) {
        expect(button(name).className).toContain('btn--icon')
      }
    })

    it('anuncia cada movimiento a lectores de pantalla', async () => {
      await twoExercises()
      fireEvent.click(button('Bajar el día A'))
      const live = screen.getByText('Día A movido a la posición 2')
      expect(live.getAttribute('aria-live')).toBe('polite')
      fireEvent.click(button('Bajar Press de banco plano del día A'))
      expect(live.textContent).toBe('Press de banco plano movido a la posición 2 del día A')
    })

    it('después de mover, el foco queda en el mismo botón o pasa al otro si llegó al borde', async () => {
      await twoExercises()
      const down = button('Bajar el día A')
      down.focus()
      fireEvent.click(down)
      expect(document.activeElement).toBe(button('Bajar el día A'))
      fireEvent.click(button('Bajar el día A'))
      expect(document.activeElement).toBe(button('Subir el día A'))

      const up = button('Subir Press inclinado con mancuernas del día A')
      up.focus()
      fireEvent.click(up)
      expect(document.activeElement).toBe(button('Bajar Press inclinado con mancuernas del día A'))
    })

    it('al mover, cada ejercicio y cada día conservan lo que tenían abierto o escrito', async () => {
      await twoExercises()
      // Los dos arrancan abiertos (sin prescripción): se cierra el primero.
      fireEvent.click(screen.getByRole('button', { name: /^Press de banco plano/, expanded: true }))
      searchIn('A', 'plancha')
      fireEvent.click(button('Subir Press inclinado con mancuernas del día A'))
      expect(screen.getByRole('button', { name: /^Press de banco plano/, expanded: false })).toBeDefined()
      expect(screen.getByRole('button', { name: /^Press inclinado con mancuernas/, expanded: true })).toBeDefined()
      fireEvent.click(button('Bajar el día A'))
      expect((screen.getByRole('searchbox', { name: 'Buscar ejercicio para el día A' }) as HTMLInputElement).value).toBe('plancha')
      expect((screen.getByRole('searchbox', { name: 'Buscar ejercicio para el día B' }) as HTMLInputElement).value).toBe('')
      expect(screen.getByRole('button', { name: /^Press de banco plano/, expanded: false })).toBeDefined()
    })
  })
})
