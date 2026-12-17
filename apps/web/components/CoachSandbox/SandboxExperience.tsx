'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import useSWR from 'swr'
import { FlaskConical, Settings, SlidersHorizontal, X } from 'lucide-react'
import { Button } from '@components/ui/button'
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@components/ui/dropdown-menu'
import { setSandboxCoachApi } from '@services/coach/apiBase'
import { sandboxApi, sandboxKeys, type SandboxView } from '@services/coach/sandbox'
import { demoStartPath, waitForDemo } from '@services/demo/demo'
import SandboxAgent from './SandboxAgent'
import SandboxDone from './SandboxDone'
import SandboxScenario from './SandboxScenario'
import SandboxSession from './SandboxSession'
import { setSandboxDetails, startSandboxState, stopSandboxState, useSandboxState } from './sandboxStore'
import './sandbox.css'

type Tab = 'scenario' | 'agent' | 'session'
const TABS: { id: Tab; label: string }[] = [{ id: 'scenario', label: 'Scenario' }, { id: 'agent', label: 'Agent' }, { id: 'session', label: 'Session' }]
const headerButton = 'h-9 gap-1.5 px-2 text-[13px] font-semibold'

/** The Coach sandbox (CO-10): the real app as a demo learner, beside a sidebar to change the agent and see what Coach saw. */
export default function SandboxExperience() {
  const pathname = usePathname()
  const { details, focus } = useSandboxState()
  const [chosen, setChosen] = useState<{ tab: Tab; at: number }>({ tab: 'scenario', at: 0 })
  const [sheetState, setSheetState] = useState({ open: false, at: 0 })
  const [done, setDone] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [error, setError] = useState('')
  const view = useSWR<SandboxView>(sandboxKeys.view, sandboxApi.view)

  // Coach's settings calls go through the sandbox while it is open (R6), and the page marks the layout (R2).
  useEffect(() => {
    setSandboxCoachApi(true)
    startSandboxState()
    document.documentElement.setAttribute('data-coach-sandbox', '')
    return () => { setSandboxCoachApi(false); stopSandboxState(); document.documentElement.removeAttribute('data-coach-sandbox') }
  }, [])
  // A tool chip in chat opens the Agent tab, and on phones the sheet (R8).
  const focused = Boolean(focus && focus.at > chosen.at)
  const tab: Tab = focused ? 'agent' : chosen.tab
  const sheet = sheetState.open || Boolean(focus && focus.at > sheetState.at && window.matchMedia('(max-width: 1023px)').matches)
  const setTab = (next: Tab) => setChosen({ tab: next, at: focus?.at ?? 0 })
  const setSheet = (open: boolean) => setSheetState({ open, at: focus?.at ?? 0 })
  // Pages visited, for the Session tab (R10).
  useEffect(() => { void sandboxApi.visit(pathname, document.title).catch(() => undefined) }, [pathname])

  async function reset() {
    setResetting(true); setError('')
    try {
      await sandboxApi.reset()
      const tokens = await waitForDemo(new AbortController().signal)
      window.location.assign(demoStartPath(tokens))
    } catch (failure) { setError((failure as Error).message); setResetting(false) }
  }

  const sidebar = <div className="flex min-h-0 flex-1 flex-col">
    <div role="tablist" aria-label="Sandbox" className="flex shrink-0 gap-1 border-b px-3">
      {TABS.map((item) => <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} onClick={() => setTab(item.id)}
        className={`-mb-px border-b-2 px-3 py-2.5 text-sm font-semibold ${tab === item.id ? 'border-indigo-600 text-foreground dark:border-indigo-400' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>{item.label}</button>)}
    </div>
    <div role="tabpanel" className="min-h-0 flex-1 overflow-y-auto p-4">
      {view.error ? <p role="alert" className="text-sm text-red-600">{(view.error as Error).message}</p>
        : !view.data ? <p role="status" className="text-sm text-muted-foreground">Loading the sandbox…</p>
          : tab === 'scenario' ? <SandboxScenario view={view.data} />
            : tab === 'agent' ? <SandboxAgent view={view.data} onChanged={() => view.mutate()} />
              : <SandboxSession />}
    </div>
  </div>

  return <>
    <div data-demo-bar="sandbox" className="demo-experience relative z-50 flex h-12 min-h-12 w-full shrink-0 items-center justify-between gap-2 border-b border-indigo-200 bg-indigo-50 px-2 text-indigo-950 print:hidden dark:border-indigo-500/30 dark:bg-indigo-950 dark:text-indigo-100 sm:px-4">
      <div className="flex min-w-0 items-center gap-2">
        <FlaskConical aria-hidden className="h-4 w-4 shrink-0" />
        <span className="truncate text-sm font-bold">Coach sandbox</span>
        {view.data ? <span className="hidden truncate text-xs opacity-75 sm:inline">{view.data.agent.name}</span> : null}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="sm" className={headerButton} aria-label="Sandbox settings"><Settings className="h-4 w-4" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuCheckboxItem checked={details} onCheckedChange={(on) => setSandboxDetails(Boolean(on))}>Show details in chat</DropdownMenuCheckboxItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem disabled={resetting} onSelect={() => void reset()}>Reset session</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button type="button" variant="ghost" size="sm" className={`${headerButton} lg:hidden`} aria-label="Open the sandbox sidebar" aria-expanded={sheet} onClick={() => setSheet(true)}><SlidersHorizontal className="h-4 w-4" /></Button>
        <Button type="button" size="sm" className="h-9" onClick={() => setDone(true)}>Done</Button>
      </div>
    </div>
    {error || resetting ? <p role={error ? 'alert' : 'status'} className="border-b bg-amber-50 px-4 py-2 text-sm text-amber-900">{error || 'Starting the learner over…'}</p> : null}
    <aside aria-label="Coach sandbox" className="fixed bottom-0 right-0 top-12 z-40 hidden w-[380px] flex-col border-l bg-background lg:flex">{sidebar}</aside>
    {sheet ? <div className="fixed inset-0 z-[60] flex flex-col bg-black/40 lg:hidden" onClick={() => setSheet(false)}>
      <div role="dialog" aria-modal="true" aria-label="Coach sandbox" className="mt-12 flex min-h-0 flex-1 flex-col rounded-t-2xl bg-background shadow-xl" onClick={(event) => event.stopPropagation()}>
        <div className="flex shrink-0 items-center justify-between px-4 pt-3"><span className="text-sm font-bold">Sandbox</span>
          <Button type="button" variant="ghost" size="sm" aria-label="Close the sandbox sidebar" onClick={() => setSheet(false)}><X className="h-4 w-4" /></Button></div>
        {sidebar}
      </div>
    </div> : null}
    {done && view.data ? <SandboxDone view={view.data} onClose={() => setDone(false)} /> : null}
  </>
}
