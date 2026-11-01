import type { useCheckins } from '../../state/checkins'

export type CheckinsState = NonNullable<ReturnType<typeof useCheckins>>

export type WorkflowStep = 'choice' | 'now' | 'later'

export const DEFAULT_MINUTES = 30
