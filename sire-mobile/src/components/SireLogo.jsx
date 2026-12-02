import Svg, { Circle, Rect, Text as SvgText } from 'react-native-svg';

export default function SireLogo({ width = 112, height = 40, color = '#009900' }) {
  return (
    <Svg width={width} height={height} viewBox="0 0 112 40" accessibilityLabel="SiRE">
      <SvgText x="2" y="31" fill={color} fontSize="31" fontWeight="800" letterSpacing="-1.7" fontFamily="Arial">
        S
      </SvgText>
      <Rect x="24" y="13" width="4.3" height="18" rx="2.1" fill={color} />
      <Circle cx="31" cy="8.5" r="3.2" fill="#FFD600" />
      <SvgText x="34" y="31" fill={color} fontSize="31" fontWeight="800" letterSpacing="-1.7" fontFamily="Arial">
        RE
      </SvgText>
    </Svg>
  );
}
