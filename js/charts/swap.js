/* Several figures sharing one pinned place in a scrolly. Each child with data-show-on="step ..."
   is shown while one of its steps is active; the others fade out (css: .swap). Before the first
   card is reached, the first figure is shown. */

export function create(root) {
  const panes = [...root.querySelectorAll(":scope > [data-show-on]")];
  const steps = (el) => el.dataset.showOn.split(/\s+/);

  function show(name) {
    const target = name ?? steps(panes[0])[0];
    for (const pane of panes) {
      const on = steps(pane).includes(target);
      pane.classList.toggle("is-shown", on);
      pane.setAttribute("aria-hidden", String(!on));
    }
  }

  show(null);
  return { step: show };
}
