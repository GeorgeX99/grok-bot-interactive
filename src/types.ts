export const BOT_SHAPES = [
  'circle',
  'cloud',
  'diamond',
  'sparkle',
  'clover',
  'pebble',
  'flower',
  'squircle',
  'drop',
  'dome',
  'pill',
  'capsule',
  'triangle',
  'pentagon',
  'hexagon',
  'burst',
] as const;

export type BotShape = (typeof BOT_SHAPES)[number];

export const BOT_COLORS = [
  'black',
  'blue',
  'purple',
  'red',
  'tangerine',
  'orange',
  'green',
  'teal',
  'pink',
  'brown',
  'gray',
  'white',
] as const;

export type BotColor = (typeof BOT_COLORS)[number];

export const BOT_STATES = [
  'idle',
  'wait',
  'work',
  'response',
  'alert',
  'notify',
  'sleep',
] as const;

export type BotState = (typeof BOT_STATES)[number];

export type BotTheme = 'light' | 'dark';

export type BotColorInput = BotColor | (string & {});

export interface GrokBotOptions {
  shape?: BotShape;
  color?: BotColorInput;
  state?: BotState;
  size?: number | string;
  theme?: BotTheme;
  interactive?: boolean;
  onLaugh?: () => void;
  onWake?: () => void;
}

export interface GrokBotController {
  setShape(shape: BotShape): void;
  setColor(color: BotColorInput): void;
  setState(state: BotState): void;
  laugh(): void;
  sleep(): void;
  wake(): void;
  spin(): void;
  bounce(): void;
  wink(): void;
  lookAt(x: number, y: number, holdSec?: number): void;
  setTheme(theme: BotTheme): void;
  destroy(): void;
}
