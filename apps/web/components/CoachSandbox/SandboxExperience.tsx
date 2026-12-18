'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import useSWR from 'swr'
import { Settings, SlidersHorizontal } from 'lucide-react'
import { Button } from '@components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@components/ui/dialog'
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@components/ui/dropdown-menu'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@components/ui/tabs'
import { setSandboxCoachApi } from '@services/coach/apiBase'
import { sandboxApi, sandboxKeys, type SandboxView } from '@services/coach/sandbox'
import { withCoachOpen } from '@services/coach/sandboxPaths'
import { demoStartPath, waitForDemo } from '@services/demo/demo'
import SandboxAgent from './SandboxAgent'
import SandboxDone from './SandboxDone'
import SandboxScenario from './SandboxScenario'
import SandboxSession from './SandboxSession'
import { Loading, Problem, learnerName } from './parts'
import { setSandboxDetails, startSandboxState, stopSandboxState, useSandboxState } from './sandboxStore'
import './sandbox.css'

type Tab = 'scenario' | 'agent' | 'session'
const TABS: { id: Tab; label: string }[] = [{ id: 'scenario', label: 'Scenario' }, { id: 'agent', label: 'Agent' }, { id: 'session', label: 'Session' }]
const iconButton = 'h-10 w-10 rounded-xl border-border bg-card p-0 text-foreground [&_svg]:size-5'
// The phone sheet is the library's bottom sheet (D-40's frame), from under the header to the bottom edge.
const SHEET = 'bottom-0 left-0 top-16 flex h-auto max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-t-[28px] border-b-0 p-0 pb-[env(safe-area-inset-bottom)] data-[state=closed]:zoom-out-100 data-[state=open]:zoom-in-100 data-[state=open]:slide-in-from-bottom-8 lg:hidden [&>button:last-child]:hidden'

/** The Coach sandbox (CO-10, DEV-381): the real app as a demo learner, beside a sidebar to change the agent and see what Coach saw. */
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
  const setTab = (next: string) => setChosen({ tab: next as Tab, at: focus?.at ?? 0 })
  const setSheet = (open: boolean) => setSheetState({ open, at: focus?.at ?? 0 })
  // The learner's tab bar never shows under the sheet.
  useEffect(() => {
    if (sheet) document.documentElement.setAttribute('data-coach-sandbox-sheet', '')
    else document.documentElement.removeAttribute('data-coach-sandbox-sheet')
  }, [sheet])
  // Pages visited, for the Session tab (R10).
  useEffect(() => { void sandboxApi.visit(pathname, document.title).catch(() => undefined) }, [pathname])

  async function reset() {
    setResetting(true); setError('')
    try {
      await sandboxApi.reset()
      const tokens = await waitForDemo(new AbortController().signal)
      window.location.assign(withCoachOpen(demoStartPath(tokens)))
    } catch (failure) { setError((failure as Error).message); setResetting(false) }
  }

  const sidebar = <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col">
    <TabsList aria-label="Sandbox" className="h-auto w-full shrink-0 justify-start gap-1 rounded-none border-b border-border bg-transparent p-0 px-4">
      {TABS.map((item) => <TabsTrigger key={item.id} value={item.id}
        className="-mb-px rounded-none border-b-2 border-transparent px-3 pb-2.5 pt-3 text-[15px] font-semibold text-muted-foreground shadow-none data-[state=active]:border-foreground data-[state=active]:bg-transparent data-[state=active]:font-bold data-[state=active]:text-foreground data-[state=active]:shadow-none">{item.label}</TabsTrigger>)}
    </TabsList>
    {TABS.map((item) => <TabsContent key={item.id} value={item.id} className="subtle-scrollbar mt-0 min-h-0 flex-1 overflow-y-auto px-5 pb-6 pt-4">
      {view.error ? <Problem>{(view.error as Error).message}</Problem>
        : !view.data ? <Loading>Loading the sandbox…</Loading>
          : item.id === 'scenario' ? <SandboxScenario view={view.data} />
            : item.id === 'agent' ? <SandboxAgent view={view.data} onChanged={() => view.mutate()} />
              : <SandboxSession learner={learnerName(view.data)} />}
    </TabsContent>)}
  </Tabs>

  return <>
    <header data-demo-bar="sandbox" className="relative z-50 flex h-14 min-h-14 w-full shrink-0 items-center justify-between gap-2 border-b border-border bg-background px-4 text-foreground print:hidden lg:px-5">
      <span className="truncate text-[17px] font-extrabold tracking-[-0.02em]">Coach sandbox</span>
      <div className="flex shrink-0 items-center gap-2">
        <Button type="button" variant="outline" className={`${iconButton} lg:hidden`} aria-label="Open the sandbox sidebar" aria-expanded={sheet} onClick={() => setSheet(true)}><SlidersHorizontal /></Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button type="button" variant="outline" className={iconButton} aria-label="Sandbox settings"><Settings /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60 rounded-2xl p-1.5">
            <DropdownMenuCheckboxItem checked={details} onCheckedChange={(on) => setSandboxDetails(Boolean(on))}>Show details in chat</DropdownMenuCheckboxItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem disabled={resetting} onSelect={() => void reset()}>Reset session</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button type="button" className="h-10 rounded-full bg-[var(--org-primary-color,hsl(var(--brand)))] px-5 text-[15px] font-semibold text-[var(--org-on-primary-color,#fff)] hover:brightness-105" onClick={() => setDone(true)}>Done</Button>
      </div>
    </header>
    {error || resetting ? <p role={error ? 'alert' : 'status'} className="border-b border-border bg-late-soft px-4 py-2 text-sm text-foreground">{error || 'Starting the learner over…'}</p> : null}
    <aside aria-label="Coach sandbox" className="fixed bottom-0 right-0 top-14 z-40 hidden w-[380px] flex-col border-l border-border bg-background lg:flex">{sidebar}</aside>
    <Dialog open={sheet} onOpenChange={setSheet}>
      <DialogContent className={SHEET} aria-describedby={undefined}>
        <DialogTitle className="sr-only">Coach sandbox</DialogTitle>
        <span aria-hidden className="mx-auto mt-2.5 block h-1 w-10 shrink-0 rounded-full bg-border" />
        {sidebar}
      </DialogContent>
    </Dialog>
    {done && view.data ? <SandboxDone view={view.data} onClose={() => setDone(false)} /> : null}
  </>
}
