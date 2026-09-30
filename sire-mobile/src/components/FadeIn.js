import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated } from 'react-native';
export default function FadeIn({ children, delay = 0, style }) {
  const value = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let active = true, animation;
    AccessibilityInfo.isReduceMotionEnabled().then(reduce => { if (!active) return; if (reduce) value.setValue(1); else { animation = Animated.timing(value, { toValue: 1, duration: 420, delay, useNativeDriver: true }); animation.start(); } }).catch(() => { if (active) value.setValue(1); });
    return () => { active = false; animation?.stop(); };
  }, []);
  return <Animated.View style={[style, { opacity: value, transform: [{ translateY: value.interpolate({ inputRange: [0,1], outputRange: [12,0] }) }] }]}>{children}</Animated.View>;
}
