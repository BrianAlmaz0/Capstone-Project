import { useState } from 'react'
import type { Post } from '../../api/discussions'

// The composer's fields. `editing` holds the id of the post being edited, if any.
export function useComposerFields() {
  const [editing, setEditing] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [category, setCategory] = useState('general')
  const [duration, setDuration] = useState('')

  function reset() {
    setEditing(null)
    setText('')
    setCategory('general')
    setDuration('')
  }

  function startEditing(post: Post) {
    setEditing(post._id)
    setText(post.text)
    setCategory(post.category)
    setDuration('')
  }

  return {
    editing,
    text,
    setText,
    category,
    setCategory,
    duration,
    setDuration,
    reset,
    startEditing,
  }
}
