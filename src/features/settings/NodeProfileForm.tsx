import { useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'

import type { NodeProfile } from '../../lib/helm/types'
import { Button, INPUT_CLASS, InlineNotice } from '../../app/ui'
import { validateNodeUrl } from './urlValidation'

interface FieldErrors {
  name?: string
  url?: string
  networkLabel?: string
  form?: string
}

export interface NodeProfileFormProps {
  initial?: NodeProfile
  submitLabel: string
  onSubmit: (input: {
    name: string
    baseUrl: string
    networkLabel: string
  }) => Promise<void>
  onCancel: () => void
}

export function NodeProfileForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: NodeProfileFormProps) {
  const baseId = useId()
  const nameRef = useRef<HTMLInputElement>(null)
  const urlRef = useRef<HTMLInputElement>(null)
  const networkRef = useRef<HTMLInputElement>(null)
  const [name, setName] = useState(initial?.name ?? '')
  const [baseUrl, setBaseUrl] = useState(initial?.baseUrl ?? '')
  const [networkLabel, setNetworkLabel] = useState(
    initial?.networkLabel ?? '',
  )
  const [errors, setErrors] = useState<FieldErrors>({})
  const [saving, setSaving] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next: FieldErrors = {}
    if (name.trim().length === 0) {
      next.name = 'Enter a profile name.'
    }
    if (networkLabel.trim().length === 0) {
      next.networkLabel = 'Enter a network label.'
    }
    const validated = validateNodeUrl(baseUrl)
    if (!validated.ok) {
      next.url = validated.message
    }
    setErrors(next)
    if (Object.keys(next).length > 0) {
      if (next.name !== undefined) {
        nameRef.current?.focus()
      } else if (next.url !== undefined) {
        urlRef.current?.focus()
      } else if (next.networkLabel !== undefined) {
        networkRef.current?.focus()
      }
      return
    }

    setSaving(true)
    try {
      await onSubmit({
        name: name.trim(),
        baseUrl: validated.ok ? validated.baseUrl : baseUrl,
        networkLabel: networkLabel.trim(),
      })
    } catch (error) {
      setErrors({
        form:
          error instanceof Error
            ? error.message
            : 'The node profile could not be saved.',
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="grid gap-4">
      <div>
        <label htmlFor={`${baseId}-name`} className="text-sm font-medium">
          Profile name
        </label>
        <input
          id={`${baseId}-name`}
          ref={nameRef}
          value={name}
          onChange={(event) => setName(event.target.value)}
          className={INPUT_CLASS}
          aria-invalid={errors.name !== undefined}
          aria-describedby={errors.name === undefined ? undefined : `${baseId}-name-error`}
          placeholder="My Helm node"
          autoComplete="off"
        />
        {errors.name === undefined ? null : (
          <p id={`${baseId}-name-error`} className="mt-1 text-sm text-danger">
            {errors.name}
          </p>
        )}
      </div>

      <div>
        <label htmlFor={`${baseId}-url`} className="text-sm font-medium">
          Node URL
        </label>
        <input
          id={`${baseId}-url`}
          ref={urlRef}
          type="url"
          value={baseUrl}
          onChange={(event) => setBaseUrl(event.target.value)}
          className={`${INPUT_CLASS} font-mono`}
          aria-invalid={errors.url !== undefined}
          aria-describedby={`${baseId}-url-help${errors.url === undefined ? '' : ` ${baseId}-url-error`}`}
          placeholder="http://127.0.0.1:3333"
          autoComplete="off"
          spellCheck={false}
        />
        <p id={`${baseId}-url-help`} className="mt-1 text-sm text-muted">
          Full http:// or https:// URL. A base path is allowed. The wallet sends
          requests only through its same-origin gateway.
        </p>
        {errors.url === undefined ? null : (
          <p id={`${baseId}-url-error`} className="mt-1 text-sm text-danger">
            {errors.url}
          </p>
        )}
      </div>

      <div>
        <label htmlFor={`${baseId}-network`} className="text-sm font-medium">
          Network label
        </label>
        <input
          id={`${baseId}-network`}
          ref={networkRef}
          value={networkLabel}
          onChange={(event) => setNetworkLabel(event.target.value)}
          className={INPUT_CLASS}
          aria-invalid={errors.networkLabel !== undefined}
          aria-describedby={`${baseId}-network-help${errors.networkLabel === undefined ? '' : ` ${baseId}-network-error`}`}
          placeholder="helm-testnet"
          autoComplete="off"
        />
        <p id={`${baseId}-network-help`} className="mt-1 text-sm text-muted">
          This label is user-assigned. The Helm API does not prove chain
          identity, so it is never treated as verified.
        </p>
        {errors.networkLabel === undefined ? null : (
          <p id={`${baseId}-network-error`} className="mt-1 text-sm text-danger">
            {errors.networkLabel}
          </p>
        )}
      </div>

      {errors.form === undefined ? null : (
        <InlineNotice tone="danger">{errors.form}</InlineNotice>
      )}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={saving}>
          {saving ? 'Saving…' : submitLabel}
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
