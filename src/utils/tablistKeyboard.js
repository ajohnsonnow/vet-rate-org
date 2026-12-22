const TAB_KEYS = ["ArrowRight", "ArrowLeft", "Home", "End"];

export function handleTablistKeyDown(event) {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  if (!TAB_KEYS.includes(event.key)) return;
  const current = event.target.closest?.('[role="tab"]');
  if (!current) return;
  const tabs = [...event.currentTarget.querySelectorAll('[role="tab"]')];
  const index = tabs.indexOf(current);
  if (index === -1) return;
  const step =
    getComputedStyle(event.currentTarget).direction === "rtl" ? -1 : 1;
  let next;
  if (event.key === "Home") next = 0;
  else if (event.key === "End") next = tabs.length - 1;
  else {
    const delta = event.key === "ArrowRight" ? step : -step;
    next = (index + delta + tabs.length) % tabs.length;
  }
  event.preventDefault();
  tabs[next].focus();
  tabs[next].click();
}
