import { tr } from '@/lib/tr'

// The last message shown because Coach couldn't answer, so the error line knows to offer Try again (CH-36).
let lastReplyFailure = ''
let lastFailedContent = ''

/** What the learner sees when Coach couldn't answer; their message is restored. */
export function advisorErrorMessage(error: any, content = '') {
  const message = error?.status === 422
    ? tr('coach.reply_failed_turn', 'I couldn’t send that turn. Please try again—your message is still here.')
    : error?.status >= 500 || !error?.message ? tr('coach.reply_failed', 'Coach couldn’t answer that just now.') : error.message
  lastReplyFailure = message
  lastFailedContent = content
  return message
}

/** Whether an error line is Coach failing to answer, rather than something else going wrong. */
export function isReplyFailure(message: string) {
  return Boolean(message) && message === lastReplyFailure
}

/** What the learner sent when Coach last couldn't answer, for Try again when it isn't back in the message box. */
export function failedReplyContent() {
  return lastFailedContent
}
