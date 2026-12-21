<div align="center">

# Grok Bot Interactive

**Pure math, 120Hz springs, and eyes that actually watch you type.**

<p>
  <img src="https://img.shields.io/badge/dependencies-0-111111?style=flat-square" alt="Zero Dependencies" />
  <img src="https://img.shields.io/badge/physics-120Hz%20Springs-1084FE?style=flat-square" alt="120Hz Physics" />
  <img src="https://img.shields.io/badge/format-Single%20HTML%20File-FF6A00?style=flat-square" alt="Single HTML File" />
  <img src="https://img.shields.io/badge/license-MIT-00C972?style=flat-square" alt="MIT License" />
</p>

<br />

<img src="assets/demo-hero.gif" alt="Grok Bot Interactive Hero Demo" width="460" />

<br />

*No WebGL. No Lottie. No build step. Just one HTML file and a lot of obsessive spring math.*

</div>

---

## Why this hits different

Most mascot animations are pre-baked video loops or stiff CSS keyframes. This one is alive.

Every curve is solved on the fly from **96-point 2D Signed Distance Fields (SDFs)** smoothed into Catmull-Rom cubic Beziers, driven by a **120Hz fixed-timestep spring engine** with zero per-frame garbage collection. Move your cursor and the eyes track you with **spherical 3D foreshortening** while the body leans and drifts organically. Type in the input bar and it literally reads along with your caret from left to right.

- **16 area-normalized shapes** that morph seamlessly into each other without popping or shrinking
- **12 classic colors** with automatic eye-contrast handling and Light / Dark theme toggle
- **7 live states** (Idle, Wait, Work with 3D orbital rings, Response, Alert, Notify, Sleep)
- **Zero dependencies**, zero bundlers, ~82 KB total in a single `index.html`

---

## Live Showcase

<table>
  <tr>
    <td align="center" width="50%">
      <img src="assets/laugh.gif" alt="Tickle to laugh animation" width="380" />
      <br />
      <strong>Tickle to Laugh</strong>
      <br />
      <sub>Tap rapidly to trigger the 2-beat "ha... ha" up-left / up-right laugh with chunky rounded horseshoe eyes.</sub>
    </td>
    <td align="center" width="50%">
      <img src="assets/chat-thinking.gif" alt="Caret tracking and thinking animation" width="380" />
      <br />
      <strong>Caret-Tracking Chat &amp; Thinking</strong>
      <br />
      <sub>Eyes follow your typing caret left-to-right, then jump into Wait -> Work (3D orbits + morphs) -> Response.</sub>
    </td>
  </tr>
  <tr>
    <td align="center" colspan="2">
      <img src="assets/sleep-wake.gif" alt="Sleep and startled wake-up animation" width="380" />
      <br />
      <strong>Cozy Sleep &amp; Startled Wake-Up</strong>
      <br />
      <sub>Leave it idle (or hit Sleep) for resting closed eyelids, deep pillowy breathing, and floating z's. Poke it or whip your cursor to wake it up.</sub>
    </td>
  </tr>
</table>

---

## What's Inside

### 16 Morphable Shapes
`Circle` · `Cloud` · `Tilted Square` · `Sparkle` · `Clover` · `Pebble` · `Flower` · `Squircle` · `Drop` · `Dome` · `Pill` · `Capsule` · `Triangle` · `Pentagon` · `Hexagon` · `Burst` *(plus an `Egg` shape inside the Work thinking cycle)*

### 12 Colors
`Black` · `Blue` · `Purple` · `Red` · `Tangerine` · `Orange` · `Green` · `Teal` · `Pink` · `Brown` · `Gray` · `White`

### Smart Text Box Commands
Type anything to watch it read and react, or chain natural commands right in the bar:
- `"turn blue and spin"`
- `"orange drop"`
- `"be a purple cloud and bounce"`
- `"wink"` / `"sleep"` / `"alert"`

### Hidden Physical Touches
- **Eye tracking + body drift:** Eyes foreshorten across a virtual 3D sphere while the whole body leans gently toward your pointer.
- **Petting:** Rub gently back and forth over the mascot without clicking.
- **Tickling:** Rapid clicks trigger the 2-beat "ha... ha" hop and horseshoe laugh eyes.
- **Idle progression:** Leave it alone and it gets bored (10s), drowsy (18s), and falls asleep (25s).
- **3D Spin, Wink, Bounce:** Triggerable from the action pills or text commands.

---

## Quick Start

### Run Locally
Just clone or download and open `index.html` in any modern browser. That's it.

```bash
git clone https://github.com/GeorgeX99/grok-bot-interactive.git
cd grok-bot-interactive
open index.html
```

### Deploy to GitHub Pages (1-Click)
Because everything lives in a single zero-dependency `index.html`:
1. Push this repo to GitHub.
2. Go to **Settings -> Pages**.
3. Set Source to **Deploy from a branch** -> `main` -> `/ (root)` and hit **Save**.
4. Live in ~30 seconds.

---

## Use it in your app

The standalone `index.html` demo stays untouched for GitHub Pages. The same mascot engine is also available as a zero-dependency TypeScript library, a `<grok-bot>` Web Component, and a `<GrokBot />` React component.

```bash
npm install
npm run build
```

### React / TypeScript

```tsx
import { useRef } from 'react';
import { GrokBot, type GrokBotHandle } from 'grok-bot-interactive/react';

export function Demo() {
  const bot = useRef<GrokBotHandle>(null);

  return (
    <>
      <GrokBot ref={bot} shape="cloud" color="blue" size={240} theme="light" />
      <button type="button" onClick={() => bot.current?.laugh()}>Laugh</button>
    </>
  );
}
```

### Web Component

```html
<script type="module">
  import 'grok-bot-interactive/web-component';
</script>

<grok-bot shape="sparkle" color="purple" size="220" theme="dark"></grok-bot>

<script type="module">
  const bot = document.querySelector('grok-bot');
  bot?.addEventListener('laugh', () => console.log('laugh'));
  bot?.laugh();
</script>
```

### Vanilla TypeScript / JS

```ts
import { createGrokBot } from 'grok-bot-interactive';

const bot = createGrokBot(document.getElementById('bot')!, {
  shape: 'circle',
  color: '#1084FE',
  size: 240,
});

bot.lookAt(0.4, -0.2);
bot.spin();
```

## Repo Structure

```text
index.html              Standalone GitHub Pages demo (no build step)
src/engine.ts           Interactive mascot engine
src/web-component.ts    <grok-bot> custom element
src/react.tsx           <GrokBot /> React wrapper
src/types.ts            Shared shapes, colors, states, and controller types
src/index.ts            Public library exports
assets/                 README GIFs
```

---

## Disclaimer

This is an unofficial, fan-made interactive recreation built purely for fun, motion design experimentation, and educational showcase. Not affiliated with or endorsed by xAI.

## License

[MIT](LICENSE) (c) 2026 [@xMrGeo](https://x.com/xMrGeo)
