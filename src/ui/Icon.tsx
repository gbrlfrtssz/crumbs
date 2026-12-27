const PATHS = {home:'M4 11l8-7 8 7v9h-5v-6H9v6H4z',recipes:'M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3zM5 17a3 3 0 013-3h11M9 8h6',starters:'M7 3h10M8 3v3l-2 3v10a2 2 0 002 2h8a2 2 0 002-2V9l-2-3V3M6 13h12M10 17h.01M14 16h.01',planner:'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',activity:'M12 7v5l3 2M12 3a9 9 0 100 18 9 9 0 000-18',about:'M12 11v6M12 7h.01M12 3a9 9 0 100 18 9 9 0 000-18',bell:'M6 17V11a6 6 0 0112 0v6l1.500 2h-15zM10 21h4',plus:'M12 5v14M5 12h14',x:'M6 6l12 12M18 6L6 18',back:'M15 5l-7 7 7 7',filter:'M4 7h16M7 12h10M10 17h4',fold:'M4 5h16v14H4zM9 5v14',edit:'M4 20l1-4L16 5l3 3L8 19z',text:'M5 6h14M5 10h14M5 14h9M5 18h6',photo:'M4 7h4l2-3h4l2 3h4v12H4zM12 10a3.500 3.500 0 100 7 3.500 3.500 0 000-7',pdf:'M7 3h7l4 4v14H7zM14 3v4h4M10 13h5M10 17h5',spark:'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z',lock:'M6 11h12v9H6zM8 11V8a4 4 0 018 0v3',unlock:'M6 11h12v9H6zM8 11V7a4 4 0 017.500-2',scale:'M12 5v15M7 20h10M4 8h16M4 8l-2 6h5zM20 8l-3 6h5z',star:'M12 4l2.4 5 5.6.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.6-.8z'} as const

export type IconName = keyof typeof PATHS

export const Icon = ({ name }: { name: IconName }) => (
  <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name]} /></svg>
)
