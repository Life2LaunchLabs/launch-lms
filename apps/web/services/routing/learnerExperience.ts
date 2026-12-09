/** Focused learner routes, after tenant routing has added an optional org prefix. */
export function isFocusedActivityPath(pathname: string | null): boolean {
  const path = (pathname || '').replace(/^\/orgs\/[^/]+(?=\/|$)/, '')
  return /^\/plans\/[^/]+\/steps\/[^/]+\/activity\/?$/.test(path)
    || /^\/plans\/[^/]+\/(launch|story)\/?$/.test(path)
    || /^\/activity\/[^/]+(?:\/|$)/.test(path)
    // A built-in activity taken from the portfolio (C-7, C-8) plays like a plan's activity step.
    || /^\/portfolio\/(pathway|interests|picture-sort)\/take\/?$/.test(path)
}
