const paths = {
  mic:<><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2m-7 9v3m-4 0h8"/></>,
  bill:<><path d="M5 3h14v18l-3-2-4 2-4-2-3 2zm3 5h8m-8 4h8m-8 4h4"/></>,
  inventory:<><path d="m12 2 9 5v10l-9 5-9-5V7zm0 10 9-5m-9 5L3 7m9 5v10m-4-17 9 5"/></>,
  people:<><circle cx="9" cy="7" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3m3-17a3 3 0 0 1 0 6m3 11v-3a6 6 0 0 0-3-5"/></>,
  chart:<path d="M3 3v18h18M8 16v-4m5 4V6m5 10v-7"/>,
  history:<><path d="M3 11a9 9 0 1 1 3 8M3 5v6h6m3-4v5l3 2"/></>,
  gear:<><circle cx="12" cy="12" r="3"/><path d="m5 4 2 2 3-1 1-3h2l1 3 3 1 2-2 2 2-2 2 1 3 3 1v2l-3 1-1 3 2 2-2 2-2-2-3 1-1 3h-2l-1-3-3-1-2 2-2-2 2-2-1-3-3-1v-2l3-1 1-3-2-2z" transform="translate(1 1) scale(.86)"/></>,
  arrow:<path d="M3 12h17m-6-6 6 6-6 6"/>,
  keyboard:<><rect x="2" y="5" width="20" height="14" rx="3"/><path d="M6 9h1m4 0h1m4 0h1m-11 4h1m4 0h1m4 0h1M8 16h8"/></>,
  check:<path d="m4 12 5 5L20 6"/>,
  plus:<path d="M12 4v16M4 12h16"/>,
  qr:<path d="M3 3h6v6H3zm12 0h6v6h-6zM3 15h6v6H3zm12 0h3v3h3v3m-6 0v-3m6-3v-2"/>,
};

export function Icon({name,size=20}:{name:keyof typeof paths;size?:number}) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}
