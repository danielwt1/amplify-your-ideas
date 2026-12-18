type RevealPane = 'a' | 'b' | 'result';

export function bindReveal(root: HTMLElement) {
  const buttons = root.querySelectorAll<HTMLButtonElement>('[data-reveal-tab]');
  function show(pane: RevealPane) {
    root.dataset.reveal = pane;
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.revealTab === pane));
  }
  for (const button of buttons) {
    button.onclick = () => {
      const target = button.dataset.revealTab;
      if (target === 'a' || target === 'b' || target === 'result') show(target);
    };
  }
  return show;
}
