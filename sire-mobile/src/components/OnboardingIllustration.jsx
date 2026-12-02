import Svg, { Circle, Path, Rect } from 'react-native-svg';

export default function OnboardingIllustration({ kind = 'identity' }) {
  return (
    <Svg width="100%" height="178" viewBox="0 0 300 178" accessibilityElementsHidden>
      <Circle cx="150" cy="90" r="76" fill="#E8F8EC" />
      <Circle cx="218" cy="43" r="16" fill="#FFD600" opacity=".8" />
      <Rect x="63" y="117" width="174" height="16" rx="8" fill="#CDEFD5" />
      <Path d="M104 116c3-25 16-39 39-39s36 14 39 39" fill="#009900" />
      <Circle cx="143" cy="53" r="21" fill="#F2B991" />
      <Path d="M123 51c2-20 38-25 43 0-9-5-27-7-43 0Z" fill="#263D35" />
      <Path d="M130 57h3m22 0h3m-21 11c5 4 10 4 15 0" stroke="#573B2B" strokeWidth="2" strokeLinecap="round" />
      {kind === 'identity' ? (
        <GCard />
      ) : (
        <>
          <Circle cx="204" cy="105" r="18" fill="#fff" />
          <Path d="m197 105 5 5 10-12" fill="none" stroke="#009900" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
    </Svg>
  );
}

function GCard() {
  return (
    <>
      <Rect x="172" y="80" width="69" height="47" rx="8" fill="#fff" stroke="#D3E5D6" strokeWidth="2" transform="rotate(-8 172 80)" />
      <Circle cx="186" cy="98" r="7" fill="#F2B991" />
      <Path d="M180 110c1-7 11-7 13 0m7-12h25m-25 8h19" stroke="#A3B5A5" strokeWidth="3" strokeLinecap="round" />
    </>
  );
}
