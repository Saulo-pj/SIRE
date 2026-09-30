export default function Icon({ name, size = 20, ...props }) {
  const paths = {
    bus: 'M5 17V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v12M5 11h14M5 17h14M7 17v3m10-3v3M8 14h.01M16 14h.01',
    card: 'M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 10h18M7 15h3',
    grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    route: 'M6 3v12a3 3 0 0 0 6 0V9a3 3 0 0 1 6 0v12M3 6l3-3 3 3M15 18l3 3 3-3',
    shield: 'm12 3 8 3v6c0 5-8 9-8 9S4 17 4 12V6zM8 12l3 3 5-6',
    lock: 'M6 10h12v11H6zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
    arrow: 'M4 12h16M14 6l6 6-6 6',
    logout: 'M9 4H4v16h5M12 12h9M17 8l4 4-4 4',
    clock: 'M12 8v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
    check: 'm5 12 4 4L19 6',
    signal: 'M5 8a10 10 0 0 1 14 0M8 11a6 6 0 0 1 8 0M11 14a2 2 0 0 1 2 0M12 18h.01',
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}><path d={paths[name] || paths.grid} /></svg>;
}
