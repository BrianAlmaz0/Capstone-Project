import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import type { RoomAvailability } from '../types/availability'
import type { RoomResult } from '../types/room'
import { defaultSearchMoment } from '../utils/search'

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
  resetSearch: () => void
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

function initialSearch(): SearchState {
  const defaultMoment = defaultSearchMoment()
  return {
    building: '',
    day: defaultMoment.day,
    time: defaultMoment.time,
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
  const resetSearch = useCallback(() => {
    setSearch(initialSearch())
    setLatestRooms([])
    setAvailabilityByRoomId({})
  }, [])
  const setSubmittedSearch = useCallback((submitted: SearchCriteria | null) => {
    setSearch((current) => ({ ...current, submitted }))
  }, [])
  const setSearchResults = useCallback((rooms: readonly RoomResult[], availability: Readonly<Record<string, RoomAvailability>>) => {
    setLatestRooms([...rooms])
    setRoomsById((current) => ({
      ...current,
      ...Object.fromEntries(rooms.map((room) => [room.id, room])),
    }))
    // Replaced, not merged: every entry is labelled with the latest search's day and time,
    // so an entry left over from an earlier search would describe the wrong moment
    setAvailabilityByRoomId({ ...availability })
  }, [])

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
      setSubmittedSearch,
      resetSearch,
      roomsById,
      latestRooms,
      availabilityByRoomId,
      setSearchResults,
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
    [availabilityByRoomId, favoriteIds, latestRooms, resetSearch, roomsById, search, setSearchResults, setSubmittedSearch],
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
