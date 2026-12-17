import type { CSSProperties, ElementType, ReactNode } from "react";
import { useInView } from "../hooks/useInView";

type Props = {
  as?: ElementType;
  delay?: number;
  className?: string;
  children: ReactNode;
};

/** Fades and lifts its children in the first time they scroll into view. */
export function Reveal({ as: Tag = "div", delay = 0, className = "", children }: Props) {
  const [ref, seen] = useInView<HTMLElement>();
  return (
    <Tag ref={ref} data-in={seen} style={{ "--i": delay } as CSSProperties} className={`rv ${className}`}>
      {children}
    </Tag>
  );
}
