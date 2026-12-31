import Svg, { Circle, Path } from 'react-native-svg';
import { TREE_SHAPES } from './tree';

/** Decoration beside the site's name: a screen reader passes over it. */
export function TreeLogo({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" aria-hidden>
      {TREE_SHAPES.map((shape, i) => (shape.kind === 'circle'
        ? <Circle key={i} cx={shape.cx} cy={shape.cy} r={shape.r} fill={shape.fill} />
        : <Path key={i} d={shape.d} fill={shape.fill ?? 'none'} stroke={shape.stroke} strokeWidth={shape.strokeWidth} strokeLinecap="round" />))}
    </Svg>
  );
}
