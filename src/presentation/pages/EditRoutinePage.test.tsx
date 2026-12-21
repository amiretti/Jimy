import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation, useParams } from 'react-router-dom'
import axe from 'axe-core'
import type { Routine } from '@domain/routine/routine'
import { draftForEdit, type RoutineEdit } from '@domain/routine/routine-edit'
import { createRoutineUseCases } from '@application/use-cases/routine-use-cases'
import type { RoutineRepository } from '@application/ports/ports'
import { ServicesProvider, type Services } from '../hooks/services'
import { EditRoutinePage } from './EditRoutinePage'

afterEach(cleanup)

/** Rutina activa con una nota del profe, un ejercicio por lado y datos que el editor no muestra. */
const routine: Routine = {
  id: 'r1',
  number: 1,
  name: 'Rutina noviembre',
  startedOn: '2026-11-23',
  active: true,
  trainer: 'Ana',
  goal: 'Fuerza',
  notes: 'Descanso 90 s',
  days: [
    {
      id: 'd1',
      label: 'A',
      position: 0,
      items: [
        { id: 'i1', position: 0, kind: 'note', name: 'Elongar', load: { type: 'none' }, perSide: false },
        {
          id: 'i2',
          position: 1,
          kind: 'exercise',
          exerciseId: 'e1',
          name: 'Estocadas',
          sets: { min: 3, max: 3 },
          reps: { min: 10, max: 10 },
          load: { type: 'kg', min: 10 },
          perSide: true,
          supersetGroup: 1,
          variants: 2,
        },
      ],
    },
    {
      id: 'd2',
      label: 'B',
      position: 1,
      items: [
        {
          id: 'i3',
          position: 0,
          kind: 'exercise',
          exerciseId: 'e2',
          name: 'Press de banco plano',
          sets: { min: 4, max: 4 },
          reps: { min: 8, max: 8 },
          load: { type: 'kg', min: 40 },
          perSide: false,
        },
      ],
    },
  ],
}
const planned: Routine = { ...routine, active: false, startedOn: undefined }
const ended: Routine = { ...routine, active: false, endedOn: '2026-12-10' }

interface Options {
  readonly source?: Routine | null
  readonly get?: (id: string) => Promise<Routine | null>
  readonly update?: () => Promise<void>
  readonly entry?: string
}

/** El detalle muestra el id que recibe (y la búsqueda, si hay), para ver adónde se navegó. */
function Detail() {
  const { routineId } = useParams()
  return <p>{`Detalle de ${routineId}${useLocation().search}`}</p>
}

/** Casos de uso reales (validan con el dominio) sobre un repositorio falso. */
function renderPage({ source = routine, get, update = async () => {}, entry = '/rutinas/r1/editar' }: Options = {}) {
  const saved: { id: string; edit: RoutineEdit }[] = []
  const repo = {
    get: get ?? (async (id: string) => (source?.id === id ? source : null)),
    update: async (id: string, edit: RoutineEdit) => {
      saved.push({ id, edit })
      await update()
    },
  } as unknown as RoutineRepository
  const routines = createRoutineUseCases({ routines: repo, catalog: { search: async () => [], create: () => Promise.reject(new Error('sin uso en este test')), listMine: async () => [], getMine: async () => null, update: async () => null, delete: async () => false, listToPublish: async () => [], publish: async () => false }, today: () => '2026-12-15' })
  const view = render(
    <ServicesProvider services={{ routines } as unknown as Services}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/rutinas/:routineId/editar" element={<EditRoutinePage />} />
          <Route path="/rutinas/:routineId" element={<Detail />} />
        </Routes>
      </MemoryRouter>
    </ServicesProvider>,
  )
  return { saved, container: view.container }
}

const save = () => fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const ready = () => screen.findByRole('heading', { level: 1, name: 'Modificar rutina' }).then(() => screen.findByLabelText('Nombre'))

async function violations(container: HTMLElement) {
  const result = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } }) // jsdom no calcula estilos
  return result.violations.map((v) => `${v.id}: ${v.help}`)
}

describe('EditRoutinePage', () => {
  it('muestra un skeleton mientras carga', () => {
    renderPage({ get: () => new Promise(() => {}) })
    expect(screen.getByRole('status').textContent).toBe('Cargando rutina…')
  })

  it('carga la rutina con sus datos, sus días y sus ejercicios', async () => {
    renderPage()
    expect(((await ready()) as HTMLInputElement).value).toBe('Rutina noviembre')
    expect((screen.getByLabelText('Profe') as HTMLInputElement).value).toBe('Ana')
    expect((screen.getByLabelText(/Objetivo/) as HTMLInputElement).value).toBe('Fuerza')
    expect((screen.getByLabelText(/^Notas/) as HTMLTextAreaElement).value).toBe('Descanso 90 s')
    expect((screen.getByLabelText('Día 1') as HTMLInputElement).value).toBe('A')
    expect((screen.getByLabelText('Día 2') as HTMLInputElement).value).toBe('B')
    expect(screen.getByText('Estocadas')).toBeDefined()
    expect(screen.getByText('Press de banco plano')).toBeDefined()
  })

  it('la prescripción de un ejercicio por lado lo dice', async () => {
    renderPage()
    await ready()
    expect(screen.getByRole('button', { name: /Estocadas/, expanded: false }).textContent).toContain('c/lado')
  })

  it('al guardar manda los cambios con los mismos ids y lo que no se editó, y abre la rutina', async () => {
    const { saved } = renderPage()
    await ready()
    type('Nombre', 'Rutina diciembre')
    save()
    expect(await screen.findByText('Detalle de r1')).toBeDefined()
    expect(saved).toEqual([{ id: 'r1', edit: { ...draftForEdit(routine), name: 'Rutina diciembre' } }])
  })

  it('vuelve al día de la rutina que se estaba mirando, al guardar y con "Volver a la rutina"', async () => {
    renderPage({ entry: '/rutinas/r1/editar?dia=B&otro=x' })
    await ready()
    expect(screen.getByRole('link', { name: 'Volver a la rutina' }).getAttribute('href')).toBe('/rutinas/r1?dia=B')
    save()
    expect(await screen.findByText('Detalle de r1?dia=B')).toBeDefined()
  })

  it('el id va escapado al volver a la rutina', async () => {
    renderPage({ source: { ...routine, id: 'r1&x#y' }, entry: '/rutinas/r1%26x%23y/editar' })
    await ready()
    save()
    expect(await screen.findByText('Detalle de r1&x#y')).toBeDefined()
  })

  describe('fechas según el estado', () => {
    it('una planificada no muestra fechas', async () => {
      renderPage({ source: planned })
      await ready()
      expect(screen.queryByLabelText('Fecha de inicio')).toBeNull()
      expect(screen.queryByLabelText('Fecha de fin')).toBeNull()
    })

    it('una activa muestra solo la fecha de inicio, y se guarda la que se elige', async () => {
      const { saved } = renderPage()
      await ready()
      expect((screen.getByLabelText('Fecha de inicio') as HTMLInputElement).value).toBe('2026-11-23')
      expect(screen.queryByLabelText('Fecha de fin')).toBeNull()
      type('Fecha de inicio', '2026-11-20')
      save()
      await screen.findByText('Detalle de r1')
      expect(saved[0]!.edit.startedOn).toBe('2026-11-20')
    })

    it('una finalizada muestra las dos fechas, y se guardan las que se eligen', async () => {
      const { saved } = renderPage({ source: ended })
      await ready()
      expect((screen.getByLabelText('Fecha de inicio') as HTMLInputElement).value).toBe('2026-11-23')
      expect((screen.getByLabelText('Fecha de fin') as HTMLInputElement).value).toBe('2026-12-10')
      type('Fecha de fin', '2026-12-12')
      save()
      await screen.findByText('Detalle de r1')
      expect(saved[0]!.edit).toMatchObject({ status: 'ended', startedOn: '2026-11-23', endedOn: '2026-12-12' })
    })

    it('una fecha de fin anterior a la de inicio muestra el error junto a la fecha, la enfoca y no guarda', async () => {
      const { saved } = renderPage({ source: ended })
      await ready()
      type('Fecha de fin', '2026-11-01')
      save()
      const message = await screen.findByText('La fecha de fin no puede ser anterior a la de inicio.')
      const date = screen.getByLabelText('Fecha de fin')
      expect(date.getAttribute('aria-invalid')).toBe('true')
      expect(date.getAttribute('aria-describedby')).toBe(message.id)
      expect(document.activeElement).toBe(date)
      expect(saved).toEqual([])
      // Se recalcula con cada cambio: corregida, el error se va sin volver a guardar.
      type('Fecha de fin', '2026-12-01')
      expect(screen.queryByText('La fecha de fin no puede ser anterior a la de inicio.')).toBeNull()
    })

    it('una finalizada sin fecha de fin pide ponerla', async () => {
      const { saved } = renderPage({ source: ended })
      await ready()
      type('Fecha de fin', '')
      save()
      const message = await screen.findByText('Poné la fecha de fin.')
      expect(screen.getByLabelText('Fecha de fin').getAttribute('aria-describedby')).toBe(message.id)
      expect(saved).toEqual([])
    })
  })

  describe('notas del profe', () => {
    const noteInput = () => screen.getByRole('textbox', { name: 'Nota del día A' }) as HTMLInputElement

    it('se muestran como texto editable, sin prescripción, y se guardan con su id', async () => {
      const { saved } = renderPage()
      await ready()
      expect(noteInput().value).toBe('Elongar')
      expect(screen.queryByRole('group', { name: 'Prescripción de Elongar' })).toBeNull()
      expect(screen.queryByRole('button', { name: /Elongar/, expanded: false })).toBeNull()
      fireEvent.change(noteInput(), { target: { value: 'Elongar 5 min' } })
      save()
      await screen.findByText('Detalle de r1')
      expect(saved[0]!.edit.days[0]!.items[0]).toEqual({ ...draftForEdit(routine).days[0]!.items[0], name: 'Elongar 5 min' })
    })

    it('una nota se mueve y se quita como un ejercicio', async () => {
      const { saved } = renderPage()
      await ready()
      fireEvent.click(screen.getByRole('button', { name: 'Bajar la nota Elongar del día A' }))
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Subir la nota Elongar del día A' }))
      save()
      await screen.findByText('Detalle de r1')
      expect(saved[0]!.edit.days[0]!.items.map((item) => item.name)).toEqual(['Estocadas', 'Elongar'])
    })

    it('se puede quitar una nota', async () => {
      const { saved } = renderPage()
      await ready()
      fireEvent.click(screen.getByRole('button', { name: 'Quitar la nota Elongar del día A' }))
      save()
      await screen.findByText('Detalle de r1')
      expect(saved[0]!.edit.days[0]!.items.map((item) => item.id)).toEqual(['i2'])
    })

    it('una nota en blanco muestra el error junto a la nota, la enfoca y no guarda', async () => {
      const { saved } = renderPage()
      await ready()
      fireEvent.change(noteInput(), { target: { value: '  ' } })
      save()
      const message = await screen.findByText('Escribí la nota o quitala.')
      expect(noteInput().getAttribute('aria-invalid')).toBe('true')
      expect(noteInput().getAttribute('aria-describedby')).toBe(message.id)
      expect(document.activeElement).toBe(noteInput())
      expect(saved).toEqual([])
    })

    it('se puede agregar una nota a un día: queda enfocada y se guarda sin id', async () => {
      const { saved } = renderPage()
      await ready()
      fireEvent.click(screen.getByRole('button', { name: 'Agregar nota al día B' }))
      const input = screen.getByRole('textbox', { name: 'Nota del día B' })
      expect(document.activeElement).toBe(input)
      fireEvent.change(input, { target: { value: 'Caminar 10 min' } })
      save()
      await screen.findByText('Detalle de r1')
      expect(saved[0]!.edit.days[1]!.items[1]).toEqual({ kind: 'note', name: 'Caminar 10 min', load: { type: 'none' } })
    })
  })

  it('si la rutina no existe lo dice y ofrece volver', async () => {
    renderPage({ source: null })
    expect(await screen.findByText('No encontramos esa rutina.')).toBeDefined()
    expect(screen.getByRole('link', { name: 'Volver a mis rutinas' }).getAttribute('href')).toBe('/rutinas')
    expect(screen.queryByRole('button', { name: 'Guardar cambios' })).toBeNull()
  })

  it('si falla la carga lo avisa', async () => {
    renderPage({ get: () => Promise.reject(new Error('sin conexión')) })
    expect((await screen.findByRole('alert')).textContent).toBe('No se pudo cargar la rutina.')
  })

  it('si falla al guardar lo avisa en el formulario', async () => {
    renderPage({ update: () => Promise.reject(new Error('sin conexión')) })
    await ready()
    save()
    expect((await screen.findByRole('alert')).textContent).toBe('No se pudo guardar. Probá de nuevo.')
  })

  it('no tiene problemas de accesibilidad (axe), tampoco con errores', async () => {
    const { container } = renderPage({ source: ended })
    expect(await violations(container)).toEqual([]) // en carga
    await ready()
    expect(await violations(container)).toEqual([])
    fireEvent.change(screen.getByRole('textbox', { name: 'Nota del día A' }), { target: { value: '' } })
    type('Fecha de fin', '2026-11-01')
    save()
    await screen.findByText('La fecha de fin no puede ser anterior a la de inicio.')
    await waitFor(() => expect(screen.getByText('Escribí la nota o quitala.')).toBeDefined())
    expect(await violations(container)).toEqual([])
  })
})
