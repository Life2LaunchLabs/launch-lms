'use client'

import { useEffect, useState } from 'react'
import { FlaskConical, Loader2 } from 'lucide-react'
import { Button } from '@components/ui/button'
import { demoStartPath, waitForDemo, type DemoTokens } from '@services/demo/demo'
import { sandboxApi } from '@services/coach/sandbox'
import { mainHost, trySandboxLink } from '@services/coach/sandboxPaths'

// Starting signs the admin's own login out on the demo host, and the page can mount again while the
// session reloads; one start per page load keeps a second start from running without that login.
let opening: Promise<DemoTokens> | null = null

function open(agent: string, learner: string | null): Promise<DemoTokens> {
  if (!agent) return Promise.reject(new Error('Open the sandbox from an agent in Platform › Coach.'))
  // Try in sandbox already started it from the main site (`started=1`); a direct link starts it here.
  const started = new URLSearchParams(window.location.search).get('started') === '1'
  opening ??= (started ? Promise.resolve(null) : sandboxApi.start(agent, learner || undefined)).then(() => waitForDemo(new AbortController().signal))
  opening.catch(() => { opening = null })
  return opening
}

/** Try in sandbox lands here (CO-10 R1): it opens a demo session on the agent and goes straight in, with no picker or setup. */
export default function SandboxEntry() {
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    // A start on the demo host's server (host-only cookies) that failed comes back with its reason.
    const failed = params.get('error')
    // Try again after such a failure starts over from the main site's sign-in.
    if (failed && attempt > 0) { window.location.assign(trySandboxLink(params.get('agent') || '', mainHost())); return }
    let alive = true
    const opened = failed ? Promise.reject(new Error(failed)) : open(params.get('agent') || '', params.get('learner'))
    opened
      .then((tokens) => { if (alive) window.location.assign(demoStartPath(tokens)) })
      .catch((failure) => { if (alive) setError((failure as Error).message) })
    return () => { alive = false }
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
