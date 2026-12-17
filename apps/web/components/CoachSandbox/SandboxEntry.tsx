'use client'

import { useEffect, useRef, useState } from 'react'
import { FlaskConical, Loader2 } from 'lucide-react'
import { Button } from '@components/ui/button'
import { demoStartPath, waitForDemo } from '@services/demo/demo'
import { sandboxApi } from '@services/coach/sandbox'

/** Try in sandbox lands here (CO-10 R1): it opens a demo session on the agent and goes straight in, with no picker or setup. */
export default function SandboxEntry() {
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const started = useRef(-1)

  useEffect(() => {
    if (started.current === attempt) return
    started.current = attempt
    const params = new URLSearchParams(window.location.search)
    const agent = params.get('agent') || ''
    const controller = new AbortController()
    Promise.resolve()
      .then(() => { if (!agent) throw new Error('Open the sandbox from an agent in Platform › Coach.'); return sandboxApi.start(agent, params.get('learner') || undefined) })
      .then(() => waitForDemo(controller.signal))
      .then((tokens) => { if (!controller.signal.aborted) window.location.assign(demoStartPath(tokens)) })
      .catch((failure) => { if (!controller.signal.aborted) setError((failure as Error).message) })
    return () => controller.abort()
  }, [attempt])

  return <div className="flex min-h-dvh items-center justify-center bg-background px-4">
    <div className="w-full max-w-sm space-y-4 text-center">
      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-100 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"><FlaskConical aria-hidden className="h-6 w-6" /></span>
      <h1 className="text-xl font-bold">Coach sandbox</h1>
      {error ? <>
        <p role="alert" className="text-sm text-muted-foreground">{error}</p>
        <Button type="button" onClick={() => { setError(''); setAttempt((value) => value + 1) }}>Try again</Button>
      </> : <p role="status" className="flex items-center justify-center gap-2 text-sm text-muted-foreground"><Loader2 aria-hidden className="h-4 w-4 animate-spin" />Getting a demo learner ready…</p>}
    </div>
  </div>
}
