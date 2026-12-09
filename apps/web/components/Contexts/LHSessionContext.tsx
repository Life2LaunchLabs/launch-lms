'use client'
import PageLoading from '@components/Objects/Loaders/PageLoading';
import { useSession } from '@components/Contexts/AuthContext';
import React, { useContext, createContext } from 'react'
import { LanguageSync } from '@components/Utils/useLanguage'
import { LookSync } from '@components/Looks/LookSync'

export const SessionContext = createContext({}) as any

function LHSessionProvider({ children }: { children: React.ReactNode }) {
    const session = useSession();

    if (session && session.status == 'loading') {
        return <PageLoading />
    }

    return (
        <SessionContext.Provider value={session}>
            <LanguageSync />
            <LookSync />
            {children}
        </SessionContext.Provider>
    )
}

export function useLHSession() {
    return useContext(SessionContext)
}

export default LHSessionProvider