// The part of spin-wheel the public draw uses (spin-wheel.js has no types of its own)
export interface WheelProps {
  items: { label: string }[];
  itemBackgroundColors?: string[];
  itemLabelColors?: string[];
  itemLabelFont?: string;
  itemLabelFontSizeMax?: number;
  itemLabelRadius?: number;
  itemLabelRadiusMax?: number;
  itemLabelAlign?: "left" | "center" | "right";
  lineColor?: string;
  lineWidth?: number;
  borderColor?: string;
  borderWidth?: number;
  radius?: number;
  isInteractive?: boolean;
  pixelRatio?: number;
  pointerAngle?: number;
  onCurrentIndexChange?: (event: { currentIndex: number }) => void;
  onRest?: (event: { currentIndex: number; rotation: number }) => void;
  onSpin?: (event: { targetRotation?: number }) => void;
}
export class Wheel {
  constructor(container: HTMLElement, props?: WheelProps);
  rotation: number;
  readonly items: { backgroundColor: string | null; labelColor: string | null }[];
  spinToItem(index: number, duration?: number, spinToCenter?: boolean, revolutions?: number, direction?: 1 | -1, easing?: ((n: number) => number) | null): void;
  stop(): void;
  remove(): void;
  getCurrentIndex(): number;
}
