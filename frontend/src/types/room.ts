export type RoomScheduleEntry = {
  classNumber: string
  subjectCode: string
  subjectName: string
  courseTopic: string
  section: string
  instructors: readonly string[]
  startTime: string
  endTime: string
  state: 'past' | 'current' | 'upcoming'
}

export type RoomResult = {
  id: string
  roomName: string
  building: string
  floor: string | number | null
  capacity?: number
  features?: readonly string[]
  schedule?: readonly RoomScheduleEntry[]
}
