import { tr } from '@/lib/tr'

/** What the learner sees when Coach couldn't answer; their message is restored. */
export function advisorErrorMessage(error: any) {
  if (error?.status === 422) return 'I couldn’t send that turn. Please try again—your message is still here.'
  return error?.message || tr('lit.hub_conversation.the_advisor_is_temporarily_unavailable', 'The advisor is temporarily unavailable. Your message has been restored.')
}
