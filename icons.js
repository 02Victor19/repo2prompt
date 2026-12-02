(() => {
  'use strict';
  const paths = {
    layers: '<path d="m3 7.2 9-4.7 9 4.7-9 4.8zM3 12l9 4.8 9-4.8M3 17l9 4.8 9-4.8"/>',
    panels: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M8 4v16m8-16v16"/>',
    keyboard: '<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M6 9h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M6 12.5h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M8 16h8"/>',
    sun: '<circle cx="12" cy="12" r="3.7"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
    moon: '<path d="M20.8 14A8.5 8.5 0 0 1 10 3.2 9 9 0 1 0 20.8 14Z"/>',
    folder: '<path d="M3 7V5.5A1.5 1.5 0 0 1 4.5 4h5l2.5 3h7.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/>',
    'folder-open': '<path d="M3 17V6a2 2 0 0 1 2-2h4l2.3 2.5h7A1.7 1.7 0 0 1 20 8v1M3.2 17.4l2.3-7A1.7 1.7 0 0 1 7 9.3h13a1.4 1.4 0 0 1 1.4 1.9l-2.2 6.5a2 2 0 0 1-1.9 1.3h-12a2 2 0 0 1-2.1-1.6Z"/>',
    'folder-plus': '<path d="M3 8V6a2 2 0 0 1 2-2h4l2.3 2.6H19a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM12 10v6m-3-3h6"/>',
    tree: '<rect x="3" y="3" width="5" height="5" rx="1"/><path d="M5.5 8v10a1 1 0 0 0 1 1H11m-5.5-7H11"/><rect x="12" y="9.5" width="8" height="5" rx="1"/><rect x="12" y="16.5" width="8" height="5" rx="1"/>',
    'eye-off': '<path d="m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.6 5.5a11 11 0 0 1 2.4-.3c5 0 8.5 4.7 9.3 6a1.4 1.4 0 0 1 0 1.6c-.5.8-1.5 2-2.6 3.1M6.6 6.6a17 17 0 0 0-4 4.6 1.4 1.4 0 0 0 0 1.6c.8 1.3 4.4 6 9.4 6a12 12 0 0 0 4.8-1.2"/>',
    eye: '<path d="M2 12s3.4-7 10-7 10 7 10 7-3.4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/>',
    'chevron-down': '<path d="m6 9 6 6 6-6"/>', 'chevron-right': '<path d="m9 6 6 6-6 6"/>',
    file: '<path d="M13 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9zM13 3v6h6"/>',
    'text-file': '<path d="M13 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9zM13 3v6h6m-11 4h8m-8 4h6"/>',
    terminal: '<path d="m4 6 6 6-6 6m9 0h6"/>', code: '<path d="m8 6-6 6 6 6m8-12 6 6-6 6m-3-14-2 16"/>',
    expand: '<path d="M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6"/>',
    shrink: '<path d="M3 9h6V3m12 6h-6V3M9 21v-6H3m12 6v-6h6"/>',
    sliders: '<path d="M3 6h8m5 0h5M3 12h3m5 0h10M3 18h11m5 0h2"/><circle cx="13.5" cy="6" r="2.3"/><circle cx="8.5" cy="12" r="2.3"/><circle cx="16.5" cy="18" r="2.3"/>',
    sparkles: '<path d="m13 3 1.8 5.5L20 10.3l-5.2 1.8L13 18l-1.9-5.9-5.4-1.8 5.4-1.8ZM5 15l.8 2.4L8 18l-2.2.7L5 21l-.7-2.3L2 18l2.3-.6Z"/>',
    layout: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 8h18m-11 0v13"/>',
    markdown: '<rect x="1.5" y="5" width="21" height="14" rx="2"/><path d="M5 15V9l3 3.5L11 9v6m6-6v6m-2-2 2 2 2-2"/>',
    zap: '<path d="m13.5 2-9 12H11l-.5 8 9-13H13z"/>',
    filter: '<path d="M3 5h18l-7 8v6l-4 2v-8z"/>',
    link: '<path d="m9 15 6-6M8 13l-2 2a3.5 3.5 0 0 0 5 5l4-4a3.5 3.5 0 0 0 0-5m1 0 2-2a3.5 3.5 0 0 0-5-5L9 8a3.5 3.5 0 0 0 0 5"/>',
    gauge: '<path d="M3.5 19a9.5 9.5 0 1 1 17 0zM12 15l4-6"/>',
    copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h3"/>',
    download: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
    shield: '<path d="m12 2 8 3.5v5.2c0 5.1-4 9.1-8 11-4-1.9-8-5.9-8-11V5.5z"/><path d="m8.5 11.6 2.4 2.4 4.5-5"/>',
    check: '<path d="m4 12 5 5L20 6"/>', x: '<path d="m6 6 12 12M18 6 6 18"/>',
    warning: '<path d="m12 3 10 17H2zM12 9v5m0 3h.01"/>'
  };
  window.RPicon = (name, size = 18) => '<svg aria-hidden="true" focusable="false" width="' + Number(size) + '" height="' + Number(size) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">' + (Object.hasOwn(paths, name) ? paths[name] : paths.file) + '</svg>';
})();
