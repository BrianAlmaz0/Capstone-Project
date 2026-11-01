import { useState, type FormEvent, type RefObject } from 'react'
import { createPlan, cancelPlan, type PlannedSession } from '../../api/plans'
import { useAuth } from '../../state/auth'
import {
  firstBookableSlotToday,
  MIN_PLAN_MINUTES,
  nextSevenDays,
  timeSlots,
} from '../../utils/sessionTime'
import { DEFAULT_MINUTES, type CheckinsState, type WorkflowStep } from './types'
import { useCurrentWindow } from './useCurrentWindow'
import { useMyPlans } from './useMyPlans'
import { useSelectedWindow } from './useSelectedWindow'

const FIRST_SLOT = timeSlots[0]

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
  const [selectedTime, setSelectedTime] = useState('now')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const currentWindow = useCurrentWindow(roomId)
  const { plans, reloadPlans } = useMyPlans(roomId, token)
  const { selectedWindow, plannedCount } = useSelectedWindow(
    roomId,
    selectedDate,
    selectedTime,
    currentWindow,
    setError,
  )
  const maxMinutes = selectedWindow?.maxMinutes ?? 0

  // Windows shorter than the floor cannot be saved, so leave the duration alone.
  const minutesFloor = step === 'later' ? MIN_PLAN_MINUTES : 1
  if (maxMinutes >= minutesFloor && minutes > maxMinutes) {
    setMinutes(Math.min(DEFAULT_MINUTES, maxMinutes))
  }

  const own = checkins.mine?.roomId === roomId
  const hasOtherCheckin = Boolean(checkins.mine && !own)
  const firstTodayTime = firstBookableSlotToday()
  const windowIsTooShort = step === 'later' && maxMinutes > 0 && maxMinutes < MIN_PLAN_MINUTES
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
    setMinutes(liveMinutes())
    dialogRef.current?.showModal()
  }

  function closeDialog() {
    dialogRef.current?.close()
  }

  function chooseNow() {
    setStep('now')
    setSelectedTime('now')
    setMinutes(liveMinutes())
    setError('')
  }

  function chooseLater() {
    const fresh = refreshDays()
    setStep('later')
    setError('')
    if (firstTodayTime) {
      setSelectedDate(fresh[0].date)
      setSelectedTime(firstTodayTime)
    } else {
      setSelectedDate(fresh[1].date)
      setSelectedTime(FIRST_SLOT)
    }
    setMinutes(DEFAULT_MINUTES)
  }

  function backToChoice() {
    setStep('choice')
    setError('')
  }

  function selectDay(index: number) {
    const startTime = index === 0 ? firstTodayTime : FIRST_SLOT
    setSelectedDate(days[index].date)
    setSelectedTime(startTime ?? FIRST_SLOT)
    setError('')
  }

  function selectTime(time: string) {
    setSelectedTime(time)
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
    } else if (step === 'later' && token) {
      const plan = { roomId, date: selectedDate, time: selectedTime, durationMinutes: minutes }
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
    error,
    busy,
    currentWindow,
    selectedWindow,
    plannedCount,
    plans,
    own,
    hasOtherCheckin,
    firstTodayTime,
    windowIsTooShort,
    isClosed,
    openDialog,
    closeDialog,
    chooseNow,
    chooseLater,
    backToChoice,
    selectDay,
    selectTime,
    handleSubmit,
    arriveForPlan,
    cancelPlanned,
  }
}

export type CheckinWorkflow = ReturnType<typeof useCheckinWorkflow>
