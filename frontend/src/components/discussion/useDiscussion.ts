import { useEffect, useState, type FormEvent, type RefObject } from 'react'
import { useLocation } from 'react-router-dom'
import {
  createPost,
  deletePost,
  editPost,
  likePost,
  reportPost,
  unlikePost,
  type Post,
  type PostEdit,
  type Report,
} from '../../api/discussions'
import { useAuth } from '../../state/auth'
import { withLikeToggled, withoutPost, withPostEdited } from '../../utils/discussionPosts'
import { useComposerFields } from './useComposerFields'
import { useModeration } from './useModeration'
import { usePostList } from './usePostList'

// Everything the room's discussion panel shows and does.
export function useDiscussion(roomId: string, panel: RefObject<HTMLElement | null>) {
  const { user, token } = useAuth()
  const { hash } = useLocation()
  const list = usePostList(roomId, user, token)
  const { setResult, setError, load } = list
  const composer = useComposerFields()
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [reporting, setReporting] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const moderation = useModeration(requireToken, removeFromList)

  useEffect(() => {
    if (hash === '#room-updates') panel.current?.scrollIntoView?.({ block: 'start' })
  }, [hash, panel])

  async function act(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await action()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save. Please retry.')
    } finally {
      setBusy(false)
    }
  }

  // Only signed-in students can reach these actions; this keeps the types honest
  function requireToken(): string {
    if (!token) throw new Error('Please log in again to continue.')
    return token
  }

  function removeFromList(postId: string) {
    setResult((previous) => withoutPost(previous, postId))
  }

  async function savePost() {
    const { editing, text, category, duration } = composer
    const picked = duration ? new Date(Date.now() + Number(duration) * 60000).toISOString() : null
    if (!editing) {
      await createPost(requireToken(), roomId, { text, category, relevantUntil: picked })
      composer.reset()
      setNotice('Update saved. If it is not shown, try All time.')
      await load()
      return
    }
    // Leaving relevantUntil out tells the server to keep the existing end time.
    const edit: PostEdit = picked ? { text, category, relevantUntil: picked } : { text, category }
    await editPost(requireToken(), editing, edit)
    setResult((previous) => withPostEdited(previous, editing, edit))
    composer.reset()
    setNotice('Update saved.')
  }

  async function toggleLike(post: Post) {
    const change = post.liked ? unlikePost : likePost
    await change(requireToken(), post._id)
    setResult((previous) => withLikeToggled(previous, post._id))
  }

  async function removePost(postId: string) {
    await deletePost(requireToken(), postId)
    removeFromList(postId)
  }

  async function sendReport(postId: string) {
    await reportPost(requireToken(), postId, reason)
    setReporting(null)
    setNotice('Report sent for moderator review.')
  }

  async function deleteAfterConfirm(postId: string) {
    if (window.confirm('Delete this update?')) await act(() => removePost(postId))
  }

  async function removeReportedAfterConfirm(report: Report) {
    if (window.confirm('Remove this reported update?')) {
      await act(() => moderation.removeReportedPost(report))
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    void act(savePost)
  }

  function startEditing(post: Post) {
    composer.startEditing(post)
    panel.current?.scrollIntoView?.({ block: 'start' })
  }

  function startReport(postId: string) {
    setReporting(postId)
    setReason('')
  }

  function handleSendReport(event: FormEvent, postId: string) {
    event.preventDefault()
    void act(() => sendReport(postId))
  }

  return {
    user,
    list,
    composer,
    moderation,
    busy,
    notice,
    reporting,
    reason,
    setReason,
    handleSubmit,
    startEditing,
    startReport,
    cancelReport: () => setReporting(null),
    handleSendReport,
    like: (post: Post) => void act(() => toggleLike(post)),
    confirmAndDelete: (postId: string) => void deleteAfterConfirm(postId),
    openReports: () => void act(moderation.showReports),
    dismissReport: (report: Report) => void act(() => moderation.dismissReport(report)),
    removeReported: (report: Report) => void removeReportedAfterConfirm(report),
  }
}

export type Discussion = ReturnType<typeof useDiscussion>
