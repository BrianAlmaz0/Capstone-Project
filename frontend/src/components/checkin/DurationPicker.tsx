const PRESET_MINUTES = [30, 60, 90]
const MAX_CUSTOM_MINUTES = 180

type DurationPickerProps = {
  minutes: number
  maxMinutes: number
  minAllowed: number
  inputLabel: string
  onChange: (minutes: number) => void
}

export default function DurationPicker({
  minutes,
  maxMinutes,
  minAllowed,
  inputLabel,
  onChange,
}: DurationPickerProps) {
  return <>
    <div className="checkin-actions">
      {PRESET_MINUTES.map((value) => <button
        type="button"
        className={minutes === value ? 'is-selected' : ''}
        key={value}
        disabled={value > maxMinutes}
        onClick={() => onChange(value)}
      >{value} min</button>)}
    </div>
    <label>{inputLabel}<input
      type="number"
      min={minAllowed}
      max={maxMinutes || MAX_CUSTOM_MINUTES}
      required
      value={minutes}
      onChange={(event) => onChange(Number(event.target.value))}
    /></label>
  </>
}
