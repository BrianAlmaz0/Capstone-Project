import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import type { RoomAvailability } from '../types/availability'
import type { RoomResult } from '../types/room'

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
  roomsById: Readonly<Record<string, RoomResult>>
  latestRooms: readonly RoomResult[]
  availabilityByRoomId: Readonly<Record<string, RoomAvailability>>
  setSearchResults: (
    rooms: readonly RoomResult[],
    availability: Readonly<Record<string, RoomAvailability>>,
  ) => void
  favoriteIds: readonly string[]
  isFavorite: (roomId: string) => boolean
  toggleFavorite: (roomId: string) => void
}

const StudentWorkflowContext = createContext<StudentWorkflowContextValue | null>(null)

function currentLocalTime(): string {
  const now = new Date()
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
}

function initialSearch(): SearchState {
  return {
    building: '',
    day: '',
    time: currentLocalTime(),
    floor: '',
    submitted: null,
  }
}

export function StudentWorkflowProvider({ children }: { children: ReactNode }) {
  const [search, setSearch] = useState<SearchState>(initialSearch)
  const [favoriteIds, setFavoriteIds] = useState<string[]>([])
  const [roomsById, setRoomsById] = useState<Record<string, RoomResult>>({})
  const [latestRooms, setLatestRooms] = useState<RoomResult[]>([])
  const [availabilityByRoomId, setAvailabilityByRoomId] = useState<
    Record<string, RoomAvailability>
  >({})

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
      roomsById,
      latestRooms,
      availabilityByRoomId,
      setSearchResults: (rooms, availability) => {
        setLatestRooms([...rooms])
        setRoomsById((current) => ({
          ...current,
          ...Object.fromEntries(rooms.map((room) => [room.id, room])),
        }))
        setAvailabilityByRoomId((current) => ({ ...current, ...availability }))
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
    [availabilityByRoomId, favoriteIds, latestRooms, roomsById, search],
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
