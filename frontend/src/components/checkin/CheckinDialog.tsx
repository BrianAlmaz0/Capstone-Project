import type { RefObject } from 'react'
import ChoiceStep from './ChoiceStep'
import LaterStep from './LaterStep'
import NowStep from './NowStep'
import type { CheckinWorkflow } from './useCheckinWorkflow'

type CheckinDialogProps = {
  dialogRef: RefObject<HTMLDialogElement | null>
  workflow: CheckinWorkflow
}

export default function CheckinDialog({ dialogRef, workflow }: CheckinDialogProps) {
  const { step } = workflow

  return <dialog
    ref={dialogRef}
    className="checkin-dialog"
    aria-labelledby="checkin-title"
  >
    <form onSubmit={workflow.handleSubmit}>
      <p className="section-label">ROOM CHECK-IN</p>
      {step === 'choice' && <ChoiceStep
        currentWindow={workflow.currentWindow}
        isClosed={workflow.isClosed}
        hasOtherCheckin={workflow.hasOtherCheckin}
        onChooseNow={workflow.chooseNow}
        onChooseLater={workflow.chooseLater}
        onCancel={workflow.closeDialog}
      />}
      {step === 'now' && <NowStep
        selectedWindow={workflow.selectedWindow}
        minutes={workflow.minutes}
        busy={workflow.busy}
        error={workflow.error}
        own={workflow.own}
        hasOtherCheckin={workflow.hasOtherCheckin}
        onMinutesChange={workflow.setMinutes}
        onBack={workflow.backToChoice}
        onCancel={workflow.closeDialog}
      />}
      {step === 'later' && <LaterStep workflow={workflow} />}
    </form>
  </dialog>
}
