export interface DeviceDef {
  id: string;
  name: string;
  group: 'Fit' | 'Desktop' | 'Tablet' | 'Mobile' | 'Custom';
  w: number;
  h: number;
}

/** Responsive presets. "fit" renders the iframe at the full workspace size. */
export const DEVICES: DeviceDef[] = [
  { id: 'fit', name: 'Responsive (fit workspace)', group: 'Fit', w: 0, h: 0 },
  { id: 'fhd', name: 'Full HD 1920 × 1080', group: 'Desktop', w: 1920, h: 1080 },
  { id: 'ldesk', name: 'Large desktop 1680 × 1050', group: 'Desktop', w: 1680, h: 1050 },
  { id: 'desk', name: 'Standard desktop 1440 × 900', group: 'Desktop', w: 1440, h: 900 },
  { id: 'laptop', name: 'Laptop 1366 × 768', group: 'Desktop', w: 1366, h: 768 },
  { id: 'slaptop', name: 'Small laptop 1280 × 720', group: 'Desktop', w: 1280, h: 720 },
  { id: 'cdesk', name: 'Compact desktop 1024 × 768', group: 'Desktop', w: 1024, h: 768 },
  { id: 'ltab', name: 'Large tablet 1024 × 1366', group: 'Tablet', w: 1024, h: 1366 },
  { id: 'mtab', name: 'Medium tablet 820 × 1180', group: 'Tablet', w: 820, h: 1180 },
  { id: 'stab', name: 'Standard tablet 768 × 1024', group: 'Tablet', w: 768, h: 1024 },
  { id: 'smtab', name: 'Small tablet 600 × 960', group: 'Tablet', w: 600, h: 960 },
  { id: 'smob', name: 'Small mobile 320 × 568', group: 'Mobile', w: 320, h: 568 },
  { id: 'andr', name: 'Android 360 × 800', group: 'Mobile', w: 360, h: 800 },
  { id: 'cphone', name: 'Compact phone 375 × 667', group: 'Mobile', w: 375, h: 667 },
  { id: 'sphone', name: 'Standard phone 390 × 844', group: 'Mobile', w: 390, h: 844 },
  { id: 'lphone', name: 'Large phone 412 × 915', group: 'Mobile', w: 412, h: 915 },
  { id: 'xphone', name: 'Extra-large phone 430 × 932', group: 'Mobile', w: 430, h: 932 },
];

export const DEVICE_MAP: Record<string, DeviceDef> = Object.fromEntries(DEVICES.map((d) => [d.id, d]));
