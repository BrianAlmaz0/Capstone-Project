type DiscussionFiltersProps = {
  sort: string
  period: string
  busy: boolean
  loading: boolean
  onSortChange: (sort: string) => void
  onPeriodChange: (period: string) => void
  onRefresh: () => void
}

export default function DiscussionFilters({
  sort,
  period,
  busy,
  loading,
  onSortChange,
  onPeriodChange,
  onRefresh,
}: DiscussionFiltersProps) {
  return <div className="room-discussion__filters">
    <label>Sort<select
      disabled={busy}
      value={sort}
      onChange={(event) => onSortChange(event.target.value)}
    >
      <option value="recent">Most recent</option>
      <option value="likes">Most liked</option>
    </select></label>
    <label>Show<select
      disabled={busy}
      value={period}
      onChange={(event) => onPeriodChange(event.target.value)}
    >
      <option value="today">Today</option>
      <option value="week">Past week</option>
      <option value="all">All time</option>
    </select></label>
    <button disabled={loading || busy} onClick={onRefresh}>Refresh</button>
  </div>
}
