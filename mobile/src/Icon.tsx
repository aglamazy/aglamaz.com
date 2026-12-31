import Svg, { Path } from 'react-native-svg';

const circle = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
/** The line icons of the approved sample, on a field of 24 x 24. */
const PATHS = {
  blog: 'M12 7v14M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z',
  contact: 'M7.9 20A9 9 0 1 0 4 16.1L2 22z',
  photos: `M8 2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM18 22H4a2 2 0 0 1-2-2V6M22 13l-2-2a2 2 0 0 0-3 0l-6 7${circle(12, 8, 2)}`,
  links: 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7',
  calendar: 'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM8 2v4M16 2v4M3 10h18',
  home: 'M3 10a2 2 0 0 1 .7-1.5l7-6a2 2 0 0 1 2.6 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM9 21v-8h6v8',
  language: `${circle(12, 12, 10)}M2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20`,
  onward: 'm9 18 6-6-6-6',
  onwardRtl: 'm15 18-6-6 6-6',
} as const;
export type IconName = keyof typeof PATHS;

export function Icon({ name, color }: { name: IconName; color: string }) {
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24" aria-hidden>
      <Path d={PATHS[name]} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
