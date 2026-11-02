import { useState } from 'react'
import { deletePost, listReports, resolveReport, type Report } from '../../api/discussions'
import { ApiError } from '../../api/request'

// The moderator's report queue. `reports` stays null until the queue is opened.
export function useModeration(
  requireToken: () => string,
  onPostRemoved: (postId: string) => void,
) {
  const [reports, setReports] = useState<Report[] | null>(null)

  async function showReports() {
    setReports(await listReports(requireToken()))
  }

  async function dismissReport(report: Report) {
    await resolveReport(requireToken(), report._id)
    await showReports()
  }

  async function removeReportedPost(report: Report) {
    try {
      await deletePost(requireToken(), report.postId)
    } catch (e) {
      // Already deleted elsewhere: the report still needs to be resolved.
      if (!(e instanceof ApiError && e.status === 404)) throw e
    }
    await resolveReport(requireToken(), report._id)
    await showReports()
    onPostRemoved(report.postId)
  }

  return { reports, showReports, dismissReport, removeReportedPost }
}
