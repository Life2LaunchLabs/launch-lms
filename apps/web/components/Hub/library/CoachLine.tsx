import type { ReactNode } from 'react'

/** What Coach says in a coach activity (D-10): one line at a time, with a tail when Coach's face sits beside it. */
export function CoachLine({ children, tail = false, className = '' }: { children: ReactNode; tail?: boolean; className?: string }) {
  return <div className={`relative rounded-[20px] border-2 border-border bg-card px-[18px] py-[14px] text-[18px] font-bold leading-6 tracking-[-0.02em] text-foreground [word-break:break-word] ${className}`} data-coach-line>
    {children}
    {tail ? <svg aria-hidden="true" width="14" height="20" viewBox="0 0 14 20" className="absolute -left-[14px] top-[14px]" fill="none">
      <path d="M14 1L1.5 10L14 19V1Z" className="fill-card" />
      <path d="M14 1L1.5 10L14 19" strokeWidth="2" strokeLinejoin="round" className="stroke-border" />
    </svg> : null}
  </div>
}
