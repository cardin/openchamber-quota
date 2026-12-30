/**
 * Wires provider header info disclosures: hover and keyboard focus are
 * handled by CSS, while tap/click pins a tooltip and Escape or an outside tap
 * dismisses it. Pinned and dismissed state lives here, keyed by provider
 * identity, so the section's full innerHTML poll renders keep it.
 * Self-contained so tests can bind it to rendered markup.
 */
export type ProviderInfoDisclosureController = {
  sync: () => void;
  destroy: () => void;
};

export const bindProviderInfoDisclosures = (
  root: HTMLElement,
  onChange?: () => void,
): ProviderInfoDisclosureController => {
  type DisclosureState = { open: boolean; dismissed: boolean };
  const states = new Map<string, DisclosureState>();
  let destroyed = false;
  const triggers = (): HTMLButtonElement[] =>
    Array.from(root.querySelectorAll<HTMLButtonElement>(".quota-info-trigger"));
  const triggerFor = (target: EventTarget | null): HTMLButtonElement | null =>
    target instanceof Element ? target.closest<HTMLButtonElement>(".quota-info-trigger") : null;
  const keyFor = (trigger: HTMLButtonElement): string =>
    trigger.dataset.provider || trigger.id;
  const apply = (trigger: HTMLButtonElement): boolean => {
    const state = states.get(keyFor(trigger));
    const open = state?.open === true;
    const dismissed = state?.dismissed === true;
    let changed = false;
    if (open) {
      if (trigger.getAttribute("data-open") !== "true") {
        trigger.setAttribute("data-open", "true");
        changed = true;
      }
      if (trigger.hasAttribute("data-dismissed")) {
        trigger.removeAttribute("data-dismissed");
        changed = true;
      }
    } else {
      if (trigger.hasAttribute("data-open")) {
        trigger.removeAttribute("data-open");
        changed = true;
      }
      if (dismissed) {
        if (trigger.getAttribute("data-dismissed") !== "true") {
          trigger.setAttribute("data-dismissed", "true");
          changed = true;
        }
      } else if (trigger.hasAttribute("data-dismissed")) {
        trigger.removeAttribute("data-dismissed");
        changed = true;
      }
    }
    return changed;
  };
  const sync = (): void => {
    if (destroyed) return;
    let changed = false;
    for (const trigger of triggers()) {
      if (apply(trigger)) changed = true;
    }
    if (changed) onChange?.();
  };
  const setState = (key: string, next: DisclosureState | null): void => {
    if (!next || (!next.open && !next.dismissed)) states.delete(key);
    else states.set(key, next);
  };
  const isVisible = (trigger: HTMLButtonElement): boolean => {
    const state = states.get(keyFor(trigger));
    if (state?.open) return true;
    if (state?.dismissed) return false;
    return trigger.matches(":hover") ||
      trigger.matches(":focus-visible") ||
      trigger.nextElementSibling?.matches(":hover") === true;
  };
  const closeVisible = (): boolean => {
    let changed = false;
    for (const trigger of triggers()) {
      if (!isVisible(trigger)) continue;
      setState(keyFor(trigger), { open: false, dismissed: true });
      if (apply(trigger)) changed = true;
    }
    return changed;
  };

  const clickHandler = (event: MouseEvent): void => {
    if (destroyed) return;
    const target = triggerFor(event.target);
    if (!target || !root.contains(target)) return;
    const key = keyFor(target);
    const wasPinned = states.get(key)?.open === true;
    let changed = false;
    for (const trigger of triggers()) {
      const otherKey = keyFor(trigger);
      if (otherKey === key) continue;
      if (states.get(otherKey)?.open) {
        states.delete(otherKey);
        if (apply(trigger)) changed = true;
      }
    }
    if (wasPinned) setState(key, { open: false, dismissed: true });
    else setState(key, { open: true, dismissed: false });
    if (apply(target)) changed = true;
    if (changed) onChange?.();
  };

  const pointerdownHandler = (event: PointerEvent): void => {
    if (destroyed) return;
    const target = event.target;
    if (target instanceof Element && target.closest(".quota-info-trigger, .quota-info-tooltip")) return;
    if (closeVisible()) onChange?.();
  };

  const keydownHandler = (event: KeyboardEvent): void => {
    if (destroyed || event.key !== "Escape") return;
    if (closeVisible()) onChange?.();
  };

  const observer = typeof MutationObserver === "function"
    ? new MutationObserver(() => sync())
    : null;
  root.addEventListener("click", clickHandler);
  document.addEventListener("pointerdown", pointerdownHandler, true);
  document.addEventListener("keydown", keydownHandler);
  observer?.observe(root, { childList: true, subtree: true });
  sync();

  return {
    sync,
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      observer?.disconnect();
      root.removeEventListener("click", clickHandler);
      document.removeEventListener("pointerdown", pointerdownHandler, true);
      document.removeEventListener("keydown", keydownHandler);
      for (const trigger of triggers()) {
        trigger.removeAttribute("data-open");
        trigger.removeAttribute("data-dismissed");
      }
      states.clear();
    },
  };
};
