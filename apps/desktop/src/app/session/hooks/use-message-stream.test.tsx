import { QueryClient } from '@tanstack/react-query'
import { act, cleanup, render } from '@testing-library/react'
import type { MutableRefObject } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { $pendingPromptAttention } from '@/store/prompt-attention'
import { $secretRequests, clearAllPrompts } from '@/store/prompts'
import type { RpcEvent } from '@/types/hermes'

import type { ClientSessionState } from '../../types'
import { useMessageStream } from './use-message-stream'

type MessageStreamApi = ReturnType<typeof useMessageStream>

interface HarnessProps {
  activeSessionId: string | null
  onReady: (api: MessageStreamApi) => void
  updateSessionState: (
    sessionId: string,
    updater: (state: ClientSessionState) => ClientSessionState,
    storedSessionId?: string | null
  ) => ClientSessionState
}

function emptySessionState(storedSessionId: string | null = null): ClientSessionState {
  return {
    awaitingResponse: false,
    branch: '',
    busy: false,
    cwd: '',
    fast: false,
    interrupted: false,
    messages: [],
    model: '',
    needsInput: false,
    pendingBranchGroup: null,
    personality: '',
    provider: '',
    reasoningEffort: '',
    sawAssistantPayload: false,
    serviceTier: '',
    storedSessionId,
    streamId: null,
    turnStartedAt: null,
    yolo: false
  }
}

function Harness({ activeSessionId, onReady, updateSessionState }: HarnessProps) {
  const activeSessionIdRef: MutableRefObject<string | null> = { current: activeSessionId }
  const api = useMessageStream({
    activeSessionIdRef,
    hydrateFromStoredSession: vi.fn(),
    queryClient: new QueryClient(),
    refreshHermesConfig: vi.fn(),
    refreshSessions: vi.fn(),
    updateSessionState
  })

  onReady(api)

  return null
}

function externalChannelSecretEvent(sessionId: string): RpcEvent {
  return {
    payload: {
      env_var: 'HERMES_CHANNEL_TOKEN',
      mesh_id: 'mesh-smoke',
      org_id: 'org-smoke',
      prompt: 'Paste the channel token',
      request_id: 'secret-external-1',
      requested_by: {
        display_name: 'Ari Reviewer',
        platform: 'external-channel',
        principal_id: 'principal-ari'
      },
      requested_via: 'external-channel',
      target_audience: { kind: 'owner_admin' }
    },
    session_id: sessionId,
    type: 'secret.request'
  }
}

describe('useMessageStream channel prompt events', () => {
  beforeEach(() => {
    clearAllPrompts()
  })

  afterEach(() => {
    cleanup()
    clearAllPrompts()
  })

  it('parks a gateway-originated prompt for a non-active external-channel session', () => {
    let api!: MessageStreamApi
    const states = new Map<string, ClientSessionState>()
    const updateSessionState = vi.fn(
      (
        sessionId: string,
        updater: (state: ClientSessionState) => ClientSessionState,
        storedSessionId?: string | null
      ) => {
        const current = states.get(sessionId) ?? emptySessionState(storedSessionId ?? null)
        const next = updater(current)
        states.set(sessionId, next)

        return next
      }
    )

    render(
      <Harness
        activeSessionId="runtime-local-1"
        onReady={nextApi => {
          api = nextApi
        }}
        updateSessionState={updateSessionState}
      />
    )

    act(() => {
      api.handleGatewayEvent(externalChannelSecretEvent('runtime-external-1'))
    })

    const secret = $secretRequests.get()['runtime-external-1']
    expect(secret).toMatchObject({
      envVar: 'HERMES_CHANNEL_TOKEN',
      prompt: 'Paste the channel token',
      requestId: 'secret-external-1',
      sessionId: 'runtime-external-1'
    })
    expect(secret.context).toMatchObject({
      meshId: 'mesh-smoke',
      orgId: 'org-smoke',
      requestedBy: {
        displayName: 'Ari Reviewer',
        platform: 'external-channel',
        principalId: 'principal-ari'
      },
      requestedVia: 'external-channel',
      targetAudience: { kind: 'owner_admin' }
    })

    expect(states.get('runtime-external-1')?.needsInput).toBe(true)
    expect($pendingPromptAttention.get()).toEqual([
      expect.objectContaining({
        detail: 'HERMES_CHANNEL_TOKEN',
        kind: 'secret',
        sessionId: 'runtime-external-1'
      })
    ])
  })
})
