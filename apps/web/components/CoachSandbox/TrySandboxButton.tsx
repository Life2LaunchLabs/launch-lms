'use client'

import { useState } from 'react'
import toast from 'react-hot-toast'
import { FlaskConical, Loader2 } from 'lucide-react'
import { Button } from '@components/ui/button'
import { sandboxApi } from '@services/coach/sandbox'
import { hostOnlyCookies, sandboxLink, trySandboxLink } from '@services/coach/sandboxPaths'

/**
 * Try in sandbox (CO-10 R1). The sandbox starts here, while the admin is still signed in, then opens on
 * the demo host, which only waits for the learner's copy. Starting signs the admin out until Done.
 * With host-only cookies the ticket can't reach the demo host from here, so the demo host takes the
 * admin's sign-in through the session handoff and starts the sandbox itself (UT-87).
 */
export default function TrySandboxButton({ agent, size }: { agent: string; size?: 'sm' }) {
  const [busy, setBusy] = useState(false)
  async function open() {
    setBusy(true)
    if (hostOnlyCookies()) {
      window.location.assign(trySandboxLink(agent, window.location.host))
      return
    }
    try {
      await sandboxApi.start(agent)
      window.location.assign(`${sandboxLink(agent)}&started=1`)
    } catch (failure) {
      toast.error((failure as Error).message)
      setBusy(false)
    }
  }
  return <Button type="button" size={size} variant="outline" disabled={busy} onClick={() => void open()}>
    {busy ? <Loader2 size={size ? 14 : 15} className="animate-spin" /> : <FlaskConical size={size ? 14 : 15} />}Try in sandbox
  </Button>
}
