# Spendora Homepage: Interaction Design

| | |
|---|---|
| Screen | Marketing homepage, `frontend/index.html` |
| Platform | Web, desktop and phone |
| Main gesture | Swiping the cards inside the hero phone |
| Second interaction | Opening and closing the phone menu |
| Stack | Plain HTML, CSS and JavaScript. No library |
| Layout reference | Rocket Money homepage: structure only, no copied text, photos, logos or claims |

Everything below is built unless it is marked **Not built** or **[NEEDS INPUT]**.

## A. Feel Audit

Scores are our own judgment, from 1 (poor) to 5 (excellent).

| Quality | Before | After | Evidence |
|---|---|---|---|
| Response | 2 | 4 | Before: buttons changed only on hover. After: they shrink to 96% on press, over 60 ms |
| Directness | 1 | 5 | Before: nothing could be dragged. After: a 100 px drag moves the card exactly 100 px |
| Interruptibility | 1 | 5 | Before: cards floated in an endless loop, and the menu snapped. After: both can be stopped or reversed midway |
| Spring behavior | 1 | 4 | Before: CSS timing only. After: one spring in `motion.js` |
| Spatial consistency | 2 | 4 | Before: the menu appeared from nowhere. After: it grows from its button and returns the same way |
| Materials | 3 | 4 | Before: the header was 92% solid. After: 76% with blur, and solid for people who reduce transparency |
| Reduced motion | 4 | 4 | Before: animations were turned off. After: springs also jump straight to the end |

## B. Interaction Redesign: Swiping the Cards

**Happy path**

1. Press: the card stops if it was moving. Nothing else happens yet.
2. Move 10 px sideways: the drag starts. The 10 px is subtracted, so the card does not jump.
3. Keep moving: the card follows the finger 1:1, and the pointer stays captured outside the phone.
4. Release: the speed over the last 100 ms decides where the card would coast to. It goes to the
   nearest card, at most one card away.
5. The dot for the destination lights up immediately, before the card arrives.

**Interrupt and reverse**

- Pressing a moving card catches it at its exact position, with no 10 px wait.
- Choosing another dot midway changes the destination. Position and speed carry on.
- If the browser takes the gesture for vertical scrolling, the card settles at the nearest position.

**Edges**

Past the first or last card, movement shrinks like a rubber band. With `x` as the distance dragged,
in cards: `shown = 1 − 1 ÷ (0.55x + 1)`. One full card of dragging shows about 0.35 of a card. On
release it springs back.

**Reduced motion**

Dragging still follows the finger. On release, or from a dot, the card changes instantly.

**Without swiping**

Four labeled dots do the same job with a click, a tap or the keyboard.

## C. Motion Spec

| Element | Property | Motion |
|---|---|---|
| Cards, from a dot or a slow release | `transform` | Spring: damping 1.0, response 0.4 s |
| Cards, after a flick over 0.5 cards per second | `transform` | Spring: damping 0.8, response 0.4 s |
| Phone menu | `transform` 0.9 to 1, `opacity` 0 to 1 | Spring: damping 1.0, response 0.3 s |
| Button press | `scale` to 0.96 | CSS transition: 60 ms in, 160 ms out |
| Chosen goal tile | `scale` to 1.14 | CSS transition: 260 ms, no bounce |

- **Spring formula:** stiffness = (2π ÷ response)², friction = 4π × damping ÷ response.
- **Speed handoff:** the spring starts at the finger's speed, in cards per second.
- **Landing place:** position + speed × 0.5. This is close to a decay rate of 0.998 per millisecond.
- **When bounce is allowed:** only after a flick. Never for dots, the menu or buttons.
- **Must not use CSS keyframes:** the cards and the menu. Keyframes cannot start from the current
  position or keep a finger's speed.
- CSS transitions are fine for presses and tiles. They can be reversed and carry no finger speed.

## D. Materials and Hierarchy

| Surface | Material | Shadow |
|---|---|---|
| Header | Translucent, 76% page color, 18 px blur | None, a 1 px line |
| Phone menu | Solid. It opens from the glass header, so glass on glass would be hard to read | Large |
| Hero panel | Solid, a deeper cream | None |
| Phone | Solid | Large |
| Cards inside the phone | Solid | Small, 18 px blur |
| Story cards and Safe to Spend card | Solid | Large: 14 px down, 40 px blur |

**No dark overlay behind the menu.** It is small and the page stays usable. Tapping outside closes it.

## E. Implementation Checklist

- [x] `motion.js`: `makeSpring(value, draw)` with `moveTo`, `set`, `stop` and `getValue`
- [x] Pointer Events with `setPointerCapture`, `pointercancel` and the main pointer only
- [x] `touch-action: pan-y`, so the page still scrolls vertically over the cards
- [x] Only `transform` and `opacity` change during a drag or spring
- [x] `prefers-reduced-motion` and `prefers-reduced-transparency`
- [x] Escape closes the menu and returns focus to its button
- [ ] **[NEEDS INPUT]** Test on a real phone, and in Safari and Firefox
- [ ] **[NEEDS INPUT]** Real photos, if the team wants them instead of the drawings
- [x] The same springs for the dashboard's sidebar and pop-up forms (see below)
- [ ] **Not built:** vibration. No action here needs it

### The dashboard uses the same springs

| Element | Motion | Details |
|---|---|---|
| Sidebar on phones | Damping 1.0, response 0.3 s | Slides from the left edge. Drag it left to close it |
| Sidebar on tablets | Damping 1.0, response 0.3 s | The narrow column widens, so the icons stay in place |
| Pop-up forms, opening | Damping 1.0, response 0.3 s | Grow from 92%, from the direction of the button used |
| Pop-up forms, closing | Damping 1.0, response 0.25 s | The page is usable immediately, while the form fades |

- A drag must move 10 px before it starts, so links in the sidebar can still be tapped.
- The sidebar stops firmly at its open position. A rubber band there would show a gap at the screen edge.
- On wide windows the sidebar is a normal column and does not move.

## F. Do and Don't

**Do**

1. Keep "Sample figures" visible inside the phone.
2. Keep the four dots. Some people cannot swipe.
3. Let the edge of the next card show. It hints that the cards move.
4. Keep the goal tiles connected to the savings slider, so the arc does a real job.
5. Keep the three story buttons opening the matching dashboard page.

**Don't**

1. Don't add member counts, press logos or reviews unless they are real.
2. Don't autoplay the cards. They would move while someone is reading or reaching for them.
3. Don't bring back the endless floating cards. Motion should answer a person.
4. Don't ignore taps while a card is moving.
5. Don't let one flick skip several cards. There are only four, and each has a different message.
