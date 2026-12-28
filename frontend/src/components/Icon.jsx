const PATHS = {
  home:     'M4 11.5 12 5l8 6.5M6 10v9h12v-9M10 19v-5h4v5',
  people:   'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm-6 8c0-3.3 2.7-5 6-5s6 1.7 6 5M16 5.5a3 3 0 0 1 0 5.4M18 14.6c1.9.7 3 2.2 3 4.4',
  badge:    'M12 14a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm-3-.900L8 21l4-2.300L16 21l-1-7.9',
  book:     'M12 7c-2-1.5-5-2-8-1.500v12c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.500v-12c-3-.5-6 0-8 1.500Zm0 0v12',
  calendar: 'M5 6h14v13H5zM5 10h14M9 4v4M15 4v4',
  link:     'M4 7h9M4 12h6M4 17h6M14 15l2.5 2.500L21 13',
  away:     'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM8.5 12h7',
  spark:    'M12 4v5M12 15v5M4 12h5M15 12h5M7 7l2 2M15 15l2 2M17 7l-2 2M9 15l-2 2',
  chart:    'M6 19v-7M12 19V5M18 19v-10',
  key:      'M8 15a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm4-4h9v4M17 11v3',
  search:   'M11 17a6 6 0 1 0 0-12 6 6 0 0 0 0 12Zm4.500-1.500L20 20',
  clock:    'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM12 8v4l3 2',
  more:     'M8 10l4-4 4 4M8 14l4 4 4-4',
  menu:     'M4 7h16M4 12h16M4 17h16',
  close:    'M6 6l12 12M18 6 6 18',
  left:     'M14 6l-6 6 6 6',
  right:    'M10 6l6 6-6 6',
  alert:    'M12 5 3.5 19h17L12 5Zm0 5v4M12 16.500v.1',
  check:    'M5 12.5 10 17l9-10',
  sunrise:  'M4 18h16M7 18a5 5 0 0 1 10 0M12 9V5M5.5 11.5 4 10M18.5 11.5 20 10M10 7l2-2 2 2',
  sun:      'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.400M18.4 5.6 17 7M7 17l-1.4 1.4',
  moon:     'M19 14.500A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.500Z',
};

export default function Icon({ name, size = 20 }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]}/>
    </svg>
  );
}

/** Une croix faite de cinq cases de planning. */
export function Logo({ size = 32 }) {
  return (
    <svg className="logo" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8"/>
      <path d="M13 6h6v6h-6zM6 13h6v6H6zM13 13h6v6h-6zM20 13h6v6h-6zM13 20h6v6h-6z"/>
    </svg>
  );
}
