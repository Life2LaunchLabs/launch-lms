'use client'

import CoachShell from '@components/Admin/Platform/Coach/CoachShell'
import CoachFaceSets from '@components/Admin/Platform/Coach/CoachFaceSets'

/** Coach's face: the default art pack and uploaded avatar sets (CH-50, CH-51). */
export default function CoachFacePage() {
  return <CoachShell active="face">{() => <CoachFaceSets />}</CoachShell>
}
