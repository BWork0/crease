/** A short vibration where supported (Android; iOS ignores it). Never throws. */
export const buzz = (pattern: number | number[]): void => {
  try {
    if ('vibrate' in navigator) navigator.vibrate(pattern);
  } catch {
    // Blocked in some embedded views; haptics are a bonus.
  }
};
