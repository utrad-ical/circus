import { useLayoutEffect, useRef, type UIEvent } from 'react';

/** Follow new output only while the reader is at the bottom. */
export default function useLogScroll<T extends HTMLElement>(
  lines: readonly unknown[],
  live = true
) {
  const ref = useRef<T>(null);
  const atBottom = useRef(true);

  useLayoutEffect(() => {
    const element = ref.current;
    if (live && element && atBottom.current)
      element.scrollTop = element.scrollHeight;
  }, [lines, live]);

  const onScroll = (event: UIEvent<T>) => {
    const { scrollTop, clientHeight, scrollHeight } = event.currentTarget;
    atBottom.current = scrollTop + clientHeight >= scrollHeight - 2;
  };

  return { ref, onScroll };
}
