import type { ReactNode } from 'react';
import { useSize } from '../fit';

/**
 * Fills its parent (which must be positioned) and centers `children` in it.
 * When they are bigger than the space, they are scaled down to fit. Only for
 * content without pointer maths (not the Board, which measures in px).
 */
export const FitBox = ({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) => {
  const [outerRef, outer] = useSize();
  const [innerRef, inner] = useSize();
  const scale =
    outer && inner && inner.h > 0 && inner.w > 0
      ? Math.min(1, outer.h / inner.h, outer.w / inner.w)
      : 1;
  return (
    <div
      ref={outerRef}
      className={`absolute inset-0 flex items-center justify-center overflow-hidden ${className}`}
    >
      <div
        ref={innerRef}
        className="w-full flex flex-col items-center"
        style={scale < 1 ? { transform: `scale(${scale})` } : undefined}
      >
        {children}
      </div>
    </div>
  );
};
