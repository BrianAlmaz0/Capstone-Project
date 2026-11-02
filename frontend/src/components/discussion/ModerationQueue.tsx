import type { Report } from '../../api/discussions'

type ModerationQueueProps = {
  reports: Report[] | null
  busy: boolean
  onOpen: () => void
  onRemove: (report: Report) => void
  onDismiss: (report: Report) => void
}

export default function ModerationQueue({
  reports,
  busy,
  onOpen,
  onRemove,
  onDismiss,
}: ModerationQueueProps) {
  return <div className="room-discussion__moderation">
    <button disabled={busy} onClick={onOpen}>Review reports (all rooms)</button>
    {reports?.length === 0 && <p>No pending reports.</p>}
    {reports?.map((report) => <article key={report._id}>
      <strong>{report.post[0]?.roomId}</strong>
      <p>{report.post[0]?.text || 'Post unavailable'}</p>
      <p>Report: {report.reason}</p>
      {!report.post[0]?.deletedAt && report.post.length > 0 && (
        <button disabled={busy} onClick={() => onRemove(report)}>Remove post</button>
      )}
      <button disabled={busy} onClick={() => onDismiss(report)}>Dismiss report</button>
    </article>)}
  </div>
}
