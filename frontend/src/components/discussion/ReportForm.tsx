import type { FormEvent } from 'react'

type ReportFormProps = {
  reason: string
  busy: boolean
  onReasonChange: (reason: string) => void
  onSubmit: (event: FormEvent) => void
  onCancel: () => void
}

export default function ReportForm({
  reason,
  busy,
  onReasonChange,
  onSubmit,
  onCancel,
}: ReportFormProps) {
  return <form onSubmit={onSubmit}>
    <label>Reason for reporting<textarea
      required
      maxLength={300}
      value={reason}
      onChange={(event) => onReasonChange(event.target.value)}
    /></label>
    <button disabled={busy || !reason.trim()}>Send report</button>
    <button type="button" onClick={onCancel}>Cancel</button>
  </form>
}
