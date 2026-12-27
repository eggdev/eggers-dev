export function guardExit(win: Window) {
  // A pending write and an unsaved editor can overlap, so each owns its listener.
  const warn = (event: BeforeUnloadEvent) => {
    if (event.currentTarget === win) {
      event.preventDefault();
    }
  };
  return (active: boolean) => {
    if (active) {
      win.addEventListener('beforeunload', warn);
    } else {
      win.removeEventListener('beforeunload', warn);
    }
  };
}
