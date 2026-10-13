import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'

export type SearchCriteria = {
  building: string
  day: string
  time: string
  floor: string
}

type SearchState = {
  building: string
  day: string
  time: string
  floor: string
  submitted: SearchCriteria | null
}

type StudentWorkflowContextValue = {
  search: SearchState
  setBuilding: (building: string) => void
  setDay: (day: string) => void
  setTime: (time: string) => void
  setFloor: (floor: string) => void
  setSubmittedSearch: (criteria: SearchCriteria | null) => void
  favoriteIds: readonly string[]
  isFavorite: (roomId: string) => boolean
  toggleFavorite: (roomId: string) => void
}

const StudentWorkflowContext = createContext<StudentWorkflowContextValue | null>(null)

const INITIAL_SEARCH: SearchState = {
  building: '',
  day: '',
  time: '',
  floor: '',
  submitted: null,
}

export function StudentWorkflowProvider({ children }: { children: ReactNode }) {
  const [search, setSearch] = useState<SearchState>(INITIAL_SEARCH)
  const [favoriteIds, setFavoriteIds] = useState<string[]>([])

  const value = useMemo<StudentWorkflowContextValue>(
    () => ({
      search,
      setBuilding: (building) => {
        setSearch((current) => ({
          ...current,
          building,
          floor: '',
          submitted: null,
        }))
      },
      setDay: (day) => {
        setSearch((current) => ({ ...current, day, submitted: null }))
      },
      setTime: (time) => {
        setSearch((current) => ({ ...current, time, submitted: null }))
      },
      setFloor: (floor) => {
        setSearch((current) => ({ ...current, floor, submitted: null }))
      },
      setSubmittedSearch: (submitted) => {
        setSearch((current) => ({ ...current, submitted }))
      },
      favoriteIds,
      isFavorite: (roomId) => favoriteIds.includes(roomId),
      toggleFavorite: (roomId) => {
        setFavoriteIds((current) =>
          current.includes(roomId)
            ? current.filter((id) => id !== roomId)
            : [...current, roomId],
        )
      },
    }),
    [favoriteIds, search],
  )

  return (
    <StudentWorkflowContext.Provider value={value}>{children}</StudentWorkflowContext.Provider>
  )
}

export function useStudentWorkflow() {
  const value = useContext(StudentWorkflowContext)

  if (!value) {
    throw new Error('useStudentWorkflow must be used within StudentWorkflowProvider')
  }

  return value
}
