import { useState, type FormEvent, type RefObject } from 'react'
import { createPlan, cancelPlan, type PlannedSession } from '../../api/plans'
import { useAuth } from '../../state/auth'
import {
  MIN_PLAN_MINUTES,
  nextSevenDays,
} from '../../utils/sessionTime'
import { minutesFromTime } from '../../utils/newYorkTime'
import { DEFAULT_MINUTES, type CheckinsState, type WorkflowStep } from './types'
import { useCurrentWindow } from './useCurrentWindow'
import { useMyPlans } from './useMyPlans'
import { useSelectedWindow } from './useSelectedWindow'
import { usePlanDayTimeline } from './usePlanDayTimeline'

// Everything the check-in dialog, the later-time planner and the plan list share.
export function useCheckinWorkflow(
  roomId: string,
  checkins: CheckinsState,
  dialogRef: RefObject<HTMLDialogElement | null>,
) {
  const { token } = useAuth()
  const [days, setDays] = useState(nextSevenDays)
  const [step, setStep] = useState<WorkflowStep>('choice')
  const [minutes, setMinutes] = useState(DEFAULT_MINUTES)
  const [selectedDate, setSelectedDate] = useState(days[0].date)
  const [selectedTime, setSelectedTime] = useState<string | null>('now')
  const [selectedEndTime, setSelectedEndTime] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const currentWindow = useCurrentWindow(roomId)
  const { plans, reloadPlans } = useMyPlans(roomId, token)
  const { selectedWindow, plannedCount, selectedWindowLoading } = useSelectedWindow(
    roomId,
    selectedDate,
    selectedTime,
    currentWindow,
    setError,
  )
  const { timeline: dayTimeline, loading: timelineLoading } = usePlanDayTimeline(
    roomId,
    selectedDate,
    step === 'later',
    setError,
  )
  const maxMinutes = selectedWindow?.maxMinutes ?? 0

  // Windows shorter than the floor cannot be saved, so leave the duration alone.
  if (step !== 'later' && maxMinutes >= 1 && minutes > maxMinutes) {
    setMinutes(Math.min(DEFAULT_MINUTES, maxMinutes))
  }

  const own = checkins.mine?.roomId === roomId
  const hasOtherCheckin = Boolean(checkins.mine && !own)
  const rangeMinutes = selectedTime && selectedEndTime && selectedTime !== 'now'
    ? minutesFromTime(selectedEndTime) - minutesFromTime(selectedTime)
    : 0
  const windowIsTooShort = step === 'later' && rangeMinutes > 0 && rangeMinutes < MIN_PLAN_MINUTES
  const rangeIsValid = step === 'later'
    && rangeMinutes >= MIN_PLAN_MINUTES
    && rangeMinutes <= (dayTimeline?.maxDurationMinutes ?? 180)
    && Boolean(selectedWindow)
    && rangeMinutes <= maxMinutes
  const isClosed = Boolean(currentWindow?.isClosed)

  // Recomputed on use so a page left open past midnight never offers yesterday.
  function refreshDays() {
    const fresh = nextSevenDays()
    setDays(fresh)
    return fresh
  }

  function liveMinutes() {
    return Math.min(DEFAULT_MINUTES, currentWindow?.maxMinutes || DEFAULT_MINUTES)
  }

  function openDialog() {
    const fresh = refreshDays()
    setError('')
    setStep('choice')
    setSelectedDate(fresh[0].date)
    setSelectedTime('now')
    setSelectedEndTime(null)
    setMinutes(liveMinutes())
    dialogRef.current?.showModal()
  }

  function closeDialog() {
    dialogRef.current?.close()
  }

  function chooseNow() {
    setStep('now')
    setSelectedTime('now')
    setSelectedEndTime(null)
    setMinutes(liveMinutes())
    setError('')
  }

  function chooseLater() {
    const fresh = refreshDays()
    setStep('later')
    setError('')
    setSelectedDate(fresh[0].date)
    setSelectedTime(null)
    setSelectedEndTime(null)
    setMinutes(DEFAULT_MINUTES)
  }

  function backToChoice() {
    setStep('choice')
    setError('')
  }

  function selectDay(index: number) {
    setSelectedDate(days[index].date)
    setSelectedTime(null)
    setSelectedEndTime(null)
    setError('')
  }

  function selectRange(start: string, end: string) {
    setSelectedTime(start)
    setSelectedEndTime(end)
    setError('')
  }

  async function run(action: () => Promise<void>, fallbackMessage: string) {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (e) {
      setError(e instanceof Error ? e.message : fallbackMessage)
    } finally {
      setBusy(false)
    }
  }

  async function saveSelection() {
    if (step === 'now') {
      await checkins.save(roomId, minutes)
    } else if (step === 'later' && token && selectedTime && rangeIsValid) {
      const plan = {
        roomId,
        date: selectedDate,
        time: selectedTime,
        durationMinutes: rangeMinutes,
      }
      await createPlan(token, plan)
      await reloadPlans()
    }
    closeDialog()
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    void run(saveSelection, 'Your time could not be saved.')
  }

  async function arriveForPlan(plan: PlannedSession) {
    if (!token || !currentWindow?.maxMinutes) return
    const longestStay = currentWindow.maxMinutes
    await run(async () => {
      const remaining = Math.max(1, Math.ceil((Date.parse(plan.endsAt) - Date.now()) / 60_000))
      await checkins.save(roomId, Math.min(remaining, longestStay))
      await cancelPlan(token, plan.id)
      await reloadPlans()
    }, 'Could not check in.')
  }

  async function cancelPlanned(plan: PlannedSession) {
    if (!token) return
    await run(async () => {
      await cancelPlan(token, plan.id)
      await reloadPlans()
    }, 'Could not cancel the plan.')
  }

  return {
    days,
    step,
    minutes,
    setMinutes,
    selectedDate,
    selectedTime,
    selectedEndTime,
    error,
    busy,
    currentWindow,
    selectedWindow,
    selectedWindowLoading,
    dayTimeline,
    timelineLoading,
    plannedCount,
    plans,
    own,
    hasOtherCheckin,
    windowIsTooShort,
    rangeMinutes,
    rangeIsValid,
    isClosed,
    openDialog,
    closeDialog,
    chooseNow,
    chooseLater,
    backToChoice,
    selectDay,
    selectRange,
    handleSubmit,
    arriveForPlan,
    cancelPlanned,
  }
}

export type CheckinWorkflow = ReturnType<typeof useCheckinWorkflow>
