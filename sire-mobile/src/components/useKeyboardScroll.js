import {useEffect, useRef} from 'react';
import {Keyboard, TextInput} from 'react-native';

export default function useKeyboardScroll(enabled = true) {
  const ref = useRef(null);
  const frame = useRef(null);
  function revealFocusedField() {
    if (!enabled) return;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const field = TextInput.State.currentlyFocusedInput();
      if (field) ref.current?.scrollResponderScrollNativeHandleToKeyboard(field, 22, true);
    });
  }
  useEffect(() => {
    if (!enabled) return;
    const subscription = Keyboard.addListener('keyboardDidShow', revealFocusedField);
    return () => {subscription.remove();cancelAnimationFrame(frame.current);};
  }, [enabled]);
  const revealWhileTyping = () => {
    if (Keyboard.isVisible()) revealFocusedField();
  };
  return {ref,onFocus:revealWhileTyping,onLayout:revealWhileTyping};
}
