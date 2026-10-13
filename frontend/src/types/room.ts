export type RoomResult = {
  id: string
  roomName: string
  building: string
  floor: number | null
  capacity?: number
  features?: readonly string[]
}
