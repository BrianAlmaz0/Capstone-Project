import type { FormEvent } from 'react'

const MAX_LENGTH = 500
const CATEGORIES = ['general', 'locked', 'event', 'tutoring']
const DURATIONS = [
  { value: '30', label: 'Ends in 30 minutes' },
  { value: '60', label: 'Ends in 1 hour' },
  { value: '120', label: 'Ends in 2 hours' },
  { value: '240', label: 'Ends in 4 hours' },
]

type DiscussionComposerProps = {
  isEditing: boolean
  text: string
  category: string
  duration: string
  busy: boolean
  onTextChange: (text: string) => void
  onCategoryChange: (category: string) => void
  onDurationChange: (duration: string) => void
  onCancelEdit: () => void
  onSubmit: (event: FormEvent) => void
}

function categoryLabel(category: string): string {
  if (category === 'general') return 'General update'
  return category[0].toUpperCase() + category.slice(1)
}

export default function DiscussionComposer({
  isEditing,
  text,
  category,
  duration,
  busy,
  onTextChange,
  onCategoryChange,
  onDurationChange,
  onCancelEdit,
  onSubmit,
}: DiscussionComposerProps) {
  const submitLabel = isEditing ? 'Save changes' : 'Post update'

  return <form className="room-discussion__form" onSubmit={onSubmit}>
    {isEditing && <h3>Edit your update</h3>}
    <textarea
      aria-label="Message"
      required
      maxLength={MAX_LENGTH}
      rows={3}
      value={text}
      onChange={(event) => onTextChange(event.target.value)}
      placeholder="Share an update about this room…"
    />
    <div className="room-discussion__composer-options">
      <select
        aria-label="Category"
        value={category}
        onChange={(event) => onCategoryChange(event.target.value)}
      >
        {CATEGORIES.map((item) => <option key={item} value={item}>
          {categoryLabel(item)}
        </option>)}
      </select>
      <select
        aria-label="Relevant for (optional)"
        value={duration}
        onChange={(event) => onDurationChange(event.target.value)}
      >
        <option value="">Add end time</option>
        {DURATIONS.map((item) => <option key={item.value} value={item.value}>
          {item.label}
        </option>)}
      </select>
    </div>
    {isEditing && <small>The current end time is kept unless you choose a new duration.</small>}
    <div className="room-discussion__composer-footer">
      <small>{text.length}/{MAX_LENGTH}</small>
      <div className="room-discussion__actions">
        {isEditing && <button type="button" onClick={onCancelEdit}>Cancel edit</button>}
        <button className="room-discussion__submit" disabled={busy || !text.trim()}>
          {busy ? 'Saving…' : submitLabel}
        </button>
      </div>
    </div>
  </form>
}
