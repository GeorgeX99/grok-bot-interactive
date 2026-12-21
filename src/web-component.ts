import { createGrokBot } from './engine.js';
import type { BotColorInput, BotShape, BotState, GrokBotController } from './types.js';
import { BOT_SHAPES, BOT_STATES } from './types.js';

const OBSERVED = ['shape', 'color', 'state', 'size', 'theme'] as const;

function isShape(value: string | null): value is BotShape {
  return value != null && (BOT_SHAPES as readonly string[]).includes(value);
}

function isState(value: string | null): value is BotState {
  return value != null && (BOT_STATES as readonly string[]).includes(value);
}

function parseSize(value: string | null): number | string | undefined {
  if (value == null || value === '') return undefined;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : value;
}

export class GrokBotElement extends HTMLElement {
  static get observedAttributes(): string[] {
    return [...OBSERVED];
  }

  private controller: GrokBotController | null = null;
  private mount: HTMLDivElement | null = null;

  connectedCallback(): void {
    if (!this.shadowRoot) {
      const shadow = this.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = `
        :host {
          display: inline-block;
          width: var(--grok-bot-size, 240px);
          height: var(--grok-bot-size, 240px);
          line-height: 0;
        }
        .mount {
          width: 100%;
          height: 100%;
        }
      `;
      this.mount = document.createElement('div');
      this.mount.className = 'mount';
      shadow.append(style, this.mount);
    }
    this.mountBot();
    this.applySize();
  }

  disconnectedCallback(): void {
    this.controller?.destroy();
    this.controller = null;
  }

  attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    if (oldValue === newValue || !this.controller) return;
    if (name === 'shape' && isShape(newValue)) this.controller.setShape(newValue);
    else if (name === 'color' && newValue) this.controller.setColor(newValue as BotColorInput);
    else if (name === 'state' && isState(newValue)) this.controller.setState(newValue);
    else if (name === 'theme') this.controller.setTheme(newValue === 'dark' ? 'dark' : 'light');
    else if (name === 'size') this.applySize();
  }

  laugh(): void {
    this.controller?.laugh();
  }

  sleep(): void {
    this.controller?.sleep();
  }

  wake(): void {
    this.controller?.wake();
  }

  spin(): void {
    this.controller?.spin();
  }

  bounce(): void {
    this.controller?.bounce();
  }

  wink(): void {
    this.controller?.wink();
  }

  lookAt(x: number, y: number, holdSec?: number): void {
    this.controller?.lookAt(x, y, holdSec);
  }

  private mountBot(): void {
    if (!this.mount) return;
    this.controller?.destroy();
    const shape = this.getAttribute('shape');
    const state = this.getAttribute('state');
    const theme = this.getAttribute('theme');
    this.controller = createGrokBot(this.mount, {
      shape: isShape(shape) ? shape : 'circle',
      color: (this.getAttribute('color') as BotColorInput | null) ?? 'black',
      state: isState(state) ? state : 'idle',
      theme: theme === 'dark' ? 'dark' : 'light',
      onLaugh: () => {
        this.dispatchEvent(new CustomEvent('laugh', { bubbles: true, composed: true }));
      },
      onWake: () => {
        this.dispatchEvent(new CustomEvent('wake', { bubbles: true, composed: true }));
      },
    });
  }

  private applySize(): void {
    const size = parseSize(this.getAttribute('size'));
    if (size == null) {
      this.style.removeProperty('--grok-bot-size');
      return;
    }
    const css = typeof size === 'number' ? `${size}px` : size;
    this.style.setProperty('--grok-bot-size', css);
  }
}

export function registerGrokBot(tagName = 'grok-bot'): void {
  if (typeof customElements === 'undefined') return;
  if (!customElements.get(tagName)) {
    customElements.define(tagName, GrokBotElement);
  }
}

if (typeof customElements !== 'undefined') {
  registerGrokBot();
}

declare global {
  interface HTMLElementTagNameMap {
    'grok-bot': GrokBotElement;
  }
}
