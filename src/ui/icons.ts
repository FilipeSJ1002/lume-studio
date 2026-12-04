const I = (d: string) => `<svg class="i" viewBox="0 0 24 24">${d}</svg>`;
export const icons = {
  undo: I('<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>'),
  redo: I('<path d="m15 14 5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/>'),
  grid: I('<path d="M3 3h18v18H3zM3 9h18M3 15h18M9 3v18M15 3v18"/>'),
  magnet: I('<path d="M6 3v6a6 6 0 0 0 12 0V3M6 3h4M14 3h4M6 7h4M14 7h4"/>'),
  smart: I('<path d="M3 21 21 3M14 3h7v7"/>'),
  ai: I('<rect x="4" y="7" width="16" height="12" rx="3"/><path d="M12 3v4M9 12h.01M15 12h.01M9 16h6"/>'),
  select: I('<path d="m4 3 7 18 2.5-7.5L21 11z"/>'),
  pencil: I('<path d="M15 4l5 5L9 20H4v-5z"/>'),
  rect: I('<rect x="4" y="6" width="16" height="12" rx="1"/>'),
  circle: I('<circle cx="12" cy="12" r="8"/>'),
  wall: I('<path d="M3 20V8l6-4 6 4 6-4v16"/><path d="M3 14h18"/>'),
  pan: I('<path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/>'),
  fit: I('<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>'),
  trash: I('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'),
  download: I('<path d="M12 4v12M6 10l6 6 6-6M4 20h16"/>'),
};
