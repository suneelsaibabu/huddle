/** Which of `count` items a finger at `x` points to, across a strip `width` wide, each item an equal slice. */
export function itemAt(x: number, width: number, count: number): number {
  if (count < 1 || !(width > 0)) return 0;
  return Math.min(count - 1, Math.max(0, Math.floor((x / width) * count)));
}
