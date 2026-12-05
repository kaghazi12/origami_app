/**
 * Move focus to the page's main content, so keyboard and screen-reader users start there: after a
 * page change (App.tsx) and from the top bar's "Skip to content".
 */
export function focusMain(root: ParentNode = document) {
  const main = root.querySelector('main');
  if (!main) return;
  if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
  main.focus({ preventScroll: true });
}
