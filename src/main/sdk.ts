import type * as AgentSdk from '@anthropic-ai/claude-agent-sdk'

let promise: Promise<typeof AgentSdk> | null = null

/** Charge le SDK Claude Agent (ESM) une seule fois, à la demande. */
export function loadSdk(): Promise<typeof AgentSdk> {
  if (!promise) {
    promise = import('@anthropic-ai/claude-agent-sdk')
  }
  return promise
}
