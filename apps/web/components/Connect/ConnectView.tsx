'use client'

import React from 'react'
import useSWR from 'swr'
import toast from 'react-hot-toast'
import { Settings2 } from 'lucide-react'
import { Button } from '@components/ui/button'
import { Switch } from '@components/ui/switch'
import EditSheet from '@components/Goals/edit/EditSheet'
import { PersonAvatar } from '@components/Goals/share/PersonAvatar'
import ConnectHome from '@components/Connect/home/ConnectHome'
import { connectApi, connectKeys } from '@services/connect/connect'
import ChatPane from './ChatPane'
import { useConnectToken } from './useConnect'
import { tr } from '@/lib/tr'
import { chatTime } from './chatTime'

export const CONNECT_COLOR = '#7cc4ff'

/** "9:41", "Tue" or "Mar 3": how long ago a chat last moved. */
export { chatTime }

/**
 * Connect (TH-1): the home (your team, your organizations, recent threads, opportunities) and, on its own page,
 * one open thread with a way back. Every thread has a context (CN-02), so there is no list of bare chats.
 */
export default function ConnectView({ orgslug, chatUuid }: { orgslug: string; chatUuid?: string }) {
  const [settingsOpen, setSettingsOpen] = React.useState(false)
  if (chatUuid) {
    return <div className="flex h-[calc(100dvh-var(--candidate-experience-height,0px)-var(--demo-bar-height,0px)-var(--join-banner-h,0px)-4rem)] w-full flex-col overflow-hidden md:h-[calc(100dvh-var(--candidate-experience-height,0px)-var(--demo-bar-height,0px)-var(--join-banner-h,0px))] md:border-l md:border-border" data-connect>
      <section aria-label={tr('connect.connect_view.chat', 'Chat')} className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <ChatPane key={chatUuid} orgslug={orgslug} chatUuid={chatUuid} />
      </section>
    </div>
  }
  return <div className="w-full" data-connect>
    <ConnectHome orgslug={orgslug} settings={<button type="button" onClick={() => setSettingsOpen(true)} aria-label={tr('connect.connect_view.connect_settings', 'Connect settings')}
      className="grid h-10 w-10 place-items-center rounded-xl text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]"><Settings2 size={19} /></button>} />
    <ConnectSettings open={settingsOpen} onOpenChange={setSettingsOpen} />
  </div>
}

function ConnectSettings({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) { // eslint-disable-line no-unused-vars
  const token = useConnectToken()
  const { data: settings, mutate } = useSWR(open && token ? connectKeys.settings() : null, () => connectApi.settings(token))
  const { data: blocked = [], mutate: refreshBlocked } = useSWR(open && token ? connectKeys.blocked() : null, () => connectApi.blocked(token))
  const setFindable = async (discoverable: boolean) => {
    try {
      await mutate(connectApi.updateSettings(discoverable, token), { optimisticData: { discoverable }, rollbackOnError: true })
    } catch {
      toast.error(tr('connect.connect_view.that_setting_didn_t_save', 'That setting didn’t save'))
    }
  }
  const unblock = async (userUuid?: string) => {
    if (!userUuid) return
    await connectApi.unblock(userUuid, token)
    await refreshBlocked()
  }
  return <EditSheet open={open} onOpenChange={onOpenChange} color={CONNECT_COLOR} title={tr('connect.connect_view.connect_settings', 'Connect settings')}>
    <label className="flex items-start justify-between gap-4 rounded-2xl border border-border p-4">
      <span>
        <span className="block font-bold">{tr('connect.connect_view.let_people_find_me_by', 'Let people find me by @handle')}</span>
        <span className="mt-1 block text-sm leading-5 text-muted-foreground">Off means only people you share a goal with can find you. Messages from people you don&rsquo;t know always arrive as requests.</span>
      </span>
      <Switch checked={Boolean(settings?.discoverable)} disabled={!settings} onCheckedChange={setFindable} aria-label={tr('connect.connect_view.let_people_find_me_by', 'Let people find me by @handle')} />
    </label>
    <div>
      <h3 className="mb-2 text-sm font-bold">{tr('connect.connect_view.blocked', 'Blocked')}</h3>
      {blocked.length ? <ul className="flex flex-col gap-2">{blocked.map((person) => <li key={person.id} className="flex items-center gap-3">
        <PersonAvatar user={person as any} />
        <span className="min-w-0 flex-1 truncate text-sm font-semibold">{person.name} <span className="font-normal text-muted-foreground">@{person.username}</span></span>
        <Button size="sm" variant="outline" onClick={() => unblock(person.user_uuid)}>{tr('connect.connect_view.unblock', 'Unblock')}</Button>
      </li>)}</ul> : <p className="text-sm text-muted-foreground">You haven&rsquo;t blocked anyone.</p>}
    </div>
  </EditSheet>
}
