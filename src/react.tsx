import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  type CSSProperties,
} from 'react';
import { createGrokBot } from './engine.js';
import type {
  BotColorInput,
  BotShape,
  BotState,
  BotTheme,
  GrokBotController,
  GrokBotOptions,
} from './types.js';

export interface GrokBotProps {
  shape?: BotShape;
  color?: BotColorInput;
  state?: BotState;
  size?: number | string;
  theme?: BotTheme;
  interactive?: boolean;
  className?: string;
  style?: CSSProperties;
  onLaugh?: () => void;
  onWake?: () => void;
}

export type GrokBotHandle = Omit<GrokBotController, 'destroy'>;

export const GrokBot = forwardRef<GrokBotHandle, GrokBotProps>(function GrokBot(props, ref) {
  const {
    shape = 'circle',
    color = 'black',
    state = 'idle',
    size = 240,
    theme = 'light',
    interactive = true,
    className,
    style,
    onLaugh,
    onWake,
  } = props;

  const hostRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<GrokBotController | null>(null);
  const onLaughRef = useRef(onLaugh);
  const onWakeRef = useRef(onWake);
  onLaughRef.current = onLaugh;
  onWakeRef.current = onWake;

  useImperativeHandle(ref, () => ({
    setShape: (next) => controllerRef.current?.setShape(next),
    setColor: (next) => controllerRef.current?.setColor(next),
    setState: (next) => controllerRef.current?.setState(next),
    laugh: () => controllerRef.current?.laugh(),
    sleep: () => controllerRef.current?.sleep(),
    wake: () => controllerRef.current?.wake(),
    spin: () => controllerRef.current?.spin(),
    bounce: () => controllerRef.current?.bounce(),
    wink: () => controllerRef.current?.wink(),
    lookAt: (x, y, holdSec) => controllerRef.current?.lookAt(x, y, holdSec),
    setTheme: (next) => controllerRef.current?.setTheme(next),
  }));

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const options: GrokBotOptions = {
      shape,
      color,
      state,
      size,
      theme,
      interactive,
      onLaugh: () => onLaughRef.current?.(),
      onWake: () => onWakeRef.current?.(),
    };
    const controller = createGrokBot(host, options);
    controllerRef.current = controller;

    return () => {
      controller.destroy();
      controllerRef.current = null;
    };
    // Recreate only when interactivity changes; other props sync below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interactive]);

  useEffect(() => {
    controllerRef.current?.setShape(shape);
  }, [shape]);

  useEffect(() => {
    controllerRef.current?.setColor(color);
  }, [color]);

  useEffect(() => {
    controllerRef.current?.setState(state);
  }, [state]);

  useEffect(() => {
    controllerRef.current?.setTheme(theme);
  }, [theme]);

  const cssSize = typeof size === 'number' ? `${size}px` : size;

  return (
    <div
      ref={hostRef}
      className={className}
      style={{
        width: cssSize,
        height: cssSize,
        display: 'inline-block',
        ...style,
      }}
    />
  );
});

export default GrokBot;
