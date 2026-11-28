import { useState } from "react"
import { useAuth } from "../../app/AuthProvider"
import { useToast } from "../../app/ToastProvider"
import { Button } from "../../components/ui/Button"
import { Icon } from "../../components/ui/Icon"
import { normalizeError } from "../../lib/errors"

/** Mirrors Django's default `MinimumLengthValidator`, so the hint and the
 *  server agree instead of promising something the server will reject. */
const MIN_LENGTH = 8

interface FieldState {
  value: string
  visible: boolean
}

const emptyField = (): FieldState => ({ value: "", visible: false })

/** A password input with an independent show/hide toggle. */
function PasswordField({
  label,
  value,
  onChange,
  visible,
  onToggleVisible,
  autoComplete,
  error,
  hint,
  disabled,
}: {
  label: string
  value: string
  onChange: (next: string) => void
  visible: boolean
  onToggleVisible: () => void
  autoComplete: string
  error?: string
  hint?: string
  disabled?: boolean
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <div className="password-input">
        <input
          type={visible ? "text" : "password"}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete={autoComplete}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${label}-error` : undefined}
        />
        {/* Independent per field: typists usually need to check only the new
            password, not the one they already know. */}
        <button
          type="button"
          onClick={onToggleVisible}
          aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          aria-pressed={visible}
          disabled={disabled}
        >
          <Icon name={visible ? "eye-off" : "eye"} size={15} />
        </button>
      </div>
      {hint && !error && <small className="hint">{hint}</small>}
      {error && (
        <small className="error" id={`${label}-error`}>
          {error}
        </small>
      )}
    </label>
  )
}

/**
 * Password change, as its own settings section.
 *
 * Kept separate from the account-details form on purpose: this is a security
 * action with side effects the other fields do not have — it signs every other
 * session out and reissues this one's tokens. Sharing a "Save changes" button
 * with the name and email fields made it unclear what had actually happened.
 */
export function PasswordSettings() {
  const { changePassword } = useAuth()
  const toast = useToast()

  const [current, setCurrent] = useState<FieldState>(emptyField)
  const [next, setNext] = useState<FieldState>(emptyField)
  const [confirm, setConfirm] = useState<FieldState>(emptyField)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)

  const reset = () => {
    setCurrent(emptyField())
    setNext(emptyField())
    setConfirm(emptyField())
    setErrors({})
  }

  /**
   * Validate before sending. The confirmation field exists only for this: a
   * typo in a password you cannot see would lock you out, and the server has no
   * way to know the two entries were meant to match.
   */
  const validate = (): boolean => {
    const found: Record<string, string> = {}

    if (!current.value) found.current = "Enter your current password."
    if (!next.value) {
      found.next = "Enter a new password."
    } else if (next.value.length < MIN_LENGTH) {
      found.next = `Use at least ${MIN_LENGTH} characters.`
    } else if (next.value === current.value) {
      found.next = "Choose a password different from your current one."
    }
    if (!confirm.value) {
      found.confirm = "Repeat the new password."
    } else if (confirm.value !== next.value) {
      found.confirm = "The two passwords do not match."
    }

    setErrors(found)
    return Object.keys(found).length === 0
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!validate()) return

    setSaving(true)
    try {
      const { otherSessionsSignedOut } = await changePassword({
        currentPassword: current.value,
        newPassword: next.value,
      })
      reset()
      toast.success(
        otherSessionsSignedOut > 0
          ? `Password changed. ${otherSessionsSignedOut} other ${
              otherSessionsSignedOut === 1 ? "session was" : "sessions were"
            } signed out.`
          : "Password changed.",
      )
    } catch (caught) {
      const error = normalizeError(caught)
      // Field-level messages are more useful next to the input than in a toast.
      const serverFields = error.fieldErrors
      if (serverFields) {
        setErrors({
          current: serverFields.currentPassword?.[0] ?? "",
          next: serverFields.newPassword?.[0] ?? "",
        })
      }
      toast.error(error.displayMessage)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} noValidate>
      <div className="settings-head">
        <h2>Password</h2>
        <p>Change the password you use to sign in. Your email address does not change.</p>
      </div>

      <div className="password-section">
        <PasswordField
          label="Current password"
          value={current.value}
          onChange={(value) => setCurrent({ ...current, value })}
          visible={current.visible}
          onToggleVisible={() => setCurrent({ ...current, visible: !current.visible })}
          autoComplete="current-password"
          error={errors.current}
          disabled={saving}
        />

        <PasswordField
          label="New password"
          value={next.value}
          onChange={(value) => setNext({ ...next, value })}
          visible={next.visible}
          onToggleVisible={() => setNext({ ...next, visible: !next.visible })}
          autoComplete="new-password"
          error={errors.next}
          hint={`At least ${MIN_LENGTH} characters. Avoid a password you use elsewhere.`}
          disabled={saving}
        />

        <PasswordField
          label="Confirm new password"
          value={confirm.value}
          onChange={(value) => setConfirm({ ...confirm, value })}
          visible={confirm.visible}
          onToggleVisible={() => setConfirm({ ...confirm, visible: !confirm.visible })}
          autoComplete="new-password"
          error={errors.confirm}
          disabled={saving}
        />
      </div>

      <p className="hint password-note">
        Changing your password signs you out on every other device.
      </p>

      <div className="form-actions">
        <Button type="submit" disabled={saving}>
          {saving ? "Changing…" : "Change password"}
        </Button>
      </div>
    </form>
  )
}
