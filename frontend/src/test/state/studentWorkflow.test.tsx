import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { StudentWorkflowProvider, useStudentWorkflow } from '../../state/studentWorkflow'
import type { RoomResult } from '../../types/room'

const wrapper = ({ children }: { children: ReactNode }) => (
  <StudentWorkflowProvider>{children}</StudentWorkflowProvider>
)

const room = (id: string): RoomResult => ({ id, roomName: id, building: 'West Building', floor: '3' })

describe('search results', () => {
  it('drops availability from an earlier search', () => {
    const { result } = renderHook(useStudentWorkflow, { wrapper })

    // Search A: both rooms free. Search B: only w301 is free (w302 has a class then).
    act(() => {
      result.current.setSearchResults([room('w301'), room('w302')], {
        w301: { status: 'available', nextClassStart: null },
        w302: { status: 'available', nextClassStart: null },
      })
    })
    act(() => {
      result.current.setSearchResults([room('w301')], {
        w301: { status: 'available', availableDurationMinutes: 30, nextClassStart: '15:00' },
      })
    })

    expect(result.current.availabilityByRoomId.w302).toBeUndefined()
    expect(result.current.availabilityByRoomId.w301.availableDurationMinutes).toBe(30)
    // Rooms stay known, so saved rooms and room pages can still open them
    expect(result.current.roomsById.w302).toBeDefined()
  })
})
