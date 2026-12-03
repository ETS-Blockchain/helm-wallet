import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { SubmissionResultView } from '../../src/features/send/SubmissionResultView'
import type { SubmissionResult } from '../../src/lib/workflows/submission'

const RESULT: SubmissionResult = {
  outcome: 'submission_unknown',
  transactionHash: 'aa'.repeat(32),
  record: {
    id: 'activity-1',
    planFingerprint: 'bb'.repeat(32),
    transactionHash: 'aa'.repeat(32),
    accountId: 'account-1',
    nodeProfileId: 'node-1',
    recipient: 'cc'.repeat(32),
    amount: '100',
    fee: '0',
    status: 'submission_unknown',
    confirmations: '0',
    createdAt: '2026-12-03T12:00:00.000Z',
    updatedAt: '2026-12-03T12:00:00.000Z',
  },
  persistenceWarning: null,
}

function resultFor(
  outcome: SubmissionResult['outcome'],
): SubmissionResult {
  return {
    ...RESULT,
    outcome,
    record: { ...RESULT.record, status: outcome },
  }
}

afterEach(() => {
  cleanup()
})

describe('submission result view', () => {
  it('explains an unknown outcome without HTTP jargon or a retry action', () => {
    render(<SubmissionResultView result={RESULT} onReset={vi.fn()} />)

    expect(
      screen.getByText(/could not confirm whether the node accepted/i),
    ).toBeInTheDocument()
    expect(screen.getByText(/may have been accepted/i)).toBeInTheDocument()
    expect(
      screen.getByText(/Do not retry this signed payload/i),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/do not create an immediate duplicate/i),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'View sent payments' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Prepare another payment' }),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/Only prepare another payment if Sent payments/i),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /retry|rebroadcast/i }),
    ).not.toBeInTheDocument()
    expect(screen.queryByText(/HTTP\s*\d/)).not.toBeInTheDocument()
  })

  it('shows the persistence warning without claiming no 201 arrived', () => {
    render(
      <SubmissionResultView
        result={{
          ...RESULT,
          persistenceWarning:
            'The submission outcome could not be saved. Do not retry; check Sent payments after reload.',
        }}
        onReset={vi.fn()}
      />,
    )

    expect(
      screen.getByText(/submission outcome could not be saved/i),
    ).toBeInTheDocument()
    expect(screen.queryByText(/HTTP\s*\d/)).not.toBeInTheDocument()
  })

  it('describes a submitted payment as accepted but not confirmed', () => {
    render(
      <SubmissionResultView
        result={resultFor('submitted')}
        onReset={vi.fn()}
      />,
    )

    expect(
      screen.getByRole('heading', { name: 'Transaction submitted' }),
    ).toBeInTheDocument()
    expect(screen.getByText(/accepted this payment/i)).toBeInTheDocument()
    expect(screen.getByText(/not confirmed yet/i)).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'View sent payments' }),
    ).toBeInTheDocument()
    expect(screen.queryByText(/HTTP\s*\d/)).not.toBeInTheDocument()
  })

  it('describes a rejected payment as definitive without encouraging a retry', () => {
    render(
      <SubmissionResultView
        result={resultFor('rejected')}
        onReset={vi.fn()}
      />,
    )

    expect(
      screen.getByRole('heading', { name: 'Transaction rejected' }),
    ).toBeInTheDocument()
    expect(screen.getByText(/definitively rejected/i)).toBeInTheDocument()
    expect(screen.getByText(/Nothing was accepted/i)).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Prepare another payment' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'View sent payments' }),
    ).toBeInTheDocument()
    expect(screen.queryByText(/HTTP\s*\d/)).not.toBeInTheDocument()
  })
})
