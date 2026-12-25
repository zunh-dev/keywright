import { ARROWS, nearestKey } from "../../app/ui/src/features/keyboard-canvas/navigation.ts";
import { sofleKeymap } from "../../app/ui/src/test/sofle.ts";
import { get } from "./get.ts";
import { demoLabel } from "./platform.ts";

const layers = sofleKeymap.layers;
const keyboard = sofleKeymap.keys;
const actions = [
  { label: "Copy", cap: "⌘C" },
  { label: "Paste", cap: "⌘V" },
  { label: "Screenshot", cap: "⇧⌘3" },
  { label: "Spotlight", cap: "⌘␣" },
  { label: "Escape", cap: "Esc" },
];

type Action = (typeof actions)[number];
interface Edit {
  readonly layer: number;
  readonly position: number;
  readonly before: Action | undefined;
}

const initial = 32; // K, the key in the illustration.
let position = initial;
let layer = 0;
const edits = layers.map(() => new Map<number, Action>());
const history: Edit[] = [];
const undo = get("#undo-edit", HTMLButtonElement);
const keys = get("#keys");
const status = get("#status");
const left = get("#left");
const right = get("#right");

function makeButton(group: HTMLElement, label: string, handler: () => void): HTMLButtonElement {
  const button = document.createElement("button");
  button.textContent = label;
  button.addEventListener("click", handler);
  group.append(button);
  return button;
}

function select(index: number, current = layer): void {
  position = index;
  layer = current;
  render();
}

const tabs = layers.map(({ name, reach }, index) => {
  const tab = makeButton(get("#layers"), name, () => select(position, index));
  const subtitle = document.createElement("small");
  subtitle.textContent = index === 3 ? "Hold lower + raise" : (reach[0]?.text ?? "");
  tab.append(subtitle);
  return tab;
});

// All measurements in the Sofle fixture use hundredths of a key unit.
const percent = (part: number, total: number) => `${(100 * part) / total}%`;
const keyButtons = keyboard.map((key, index) => {
  const button = makeButton(keys, "", () => select(index));
  button.dataset.half = key.x < 800 ? "left" : "right";
  button.style.left = percent(key.x, 1500);
  button.style.top = percent(key.y, 550);
  button.style.width = percent(key.width, 1500);
  button.style.height = percent(key.height, 550);
  if (key.rotation) {
    button.style.transformOrigin = `${percent(key.rotationX - key.x, key.width)} ${percent(key.rotationY - key.y, key.height)}`;
    button.style.transform = `rotate(${key.rotation / 100}deg)`;
  }
  if (sofleKeymap.knobs.some((knob) => knob.position === index)) button.className = "knob";
  const cap = document.createElement("span");
  button.append(cap);
  return { button, cap };
});

function assign(action: Action): void {
  const changes = edits[layer];
  if (!changes || changes.get(position) === action) return;
  history.push({ layer, position, before: changes.get(position) });
  changes.set(position, action);
  render();
}

const choices = actions.map((action) => {
  const choice = makeButton(get("#assign"), action.label, () => assign(action));
  const code = document.createElement("kbd");
  code.textContent = action.cap;
  choice.append(code);
  return choice;
});

function render(): void {
  const current = layers[layer];
  if (!current) return;
  const isRight = (keyboard[position]?.x ?? 0) >= 800;
  keys.classList.toggle("show-right", isRight);
  left.ariaPressed = String(!isRight);
  right.ariaPressed = String(isRight);
  undo.disabled = history.length === 0;
  for (const [index, tab] of tabs.entries()) {
    tab.ariaPressed = String(index === layer);
    tab.classList.toggle("edited", Boolean(edits[index]?.size));
  }
  for (const [index, { button, cap }] of keyButtons.entries()) {
    const key = current.keys[index];
    if (!key) continue;
    const assigned = edits[layer]?.get(index);
    // Faded keys inherit changes from the first non-transparent layer below.
    let change = assigned;
    for (let i = layer; !change && i > 0 && layers[i]?.keys[index]?.inherited === true; i--) {
      change = edits[i - 1]?.get(index);
    }
    const base = key.keycap;
    const legend = base.kind === "label" ? base.text : base.kind === "layer" ? base.name : "—";
    const text = change?.cap ?? legend;
    const selected = index === position;
    const sentence = change?.label ?? key.spoken;
    cap.textContent = text;
    cap.classList.toggle("small", text.length > 2);
    cap.classList.toggle("tiny", text.length > 5);
    button.classList.toggle("edited", Boolean(assigned));
    button.classList.toggle("faded", !assigned && key.inherited);
    button.ariaLabel = `${text}, ${keyboard[index]?.place}, ${sentence}`;
    button.title = button.ariaLabel;
    button.tabIndex = selected ? 0 : -1;
    button.ariaPressed = String(selected);
    if (selected) {
      get("#cap").textContent = text;
      get("#assignment").textContent = sentence;
    }
  }
  for (const [index, choice] of choices.entries()) {
    choice.ariaPressed = String(edits[layer]?.get(position) === actions[index]);
  }
}

keys.addEventListener("keydown", (event) => {
  const direction = ARROWS[event.key];
  if (!direction) return;
  event.preventDefault();
  const next = nearestKey(keyboard, position, direction);
  if (next === null) return;
  select(next);
  keyButtons[next]?.button.focus({ preventScroll: true });
});
left.addEventListener("click", () => {
  if (left.ariaPressed !== "true") select(27);
});
right.addEventListener("click", () => {
  if (right.ariaPressed !== "true") select(initial);
});
undo.addEventListener("click", () => {
  const edit = history.pop();
  if (!edit) return;
  const changes = edits[edit.layer];
  if (edit.before) changes?.set(edit.position, edit.before);
  else changes?.delete(edit.position);
  select(edit.position, edit.layer);
  status.textContent = "Last edit undone.";
});
get("#reset").addEventListener("click", () => {
  history.length = 0;
  for (const changes of edits) changes.clear();
  select(initial, 0);
  status.textContent = "Demo reset to the original keymap.";
});

render();
get(".demo").hidden = false;
get(".fallback").hidden = true;
get("#local").textContent = "Edits stay in this preview";

// Only offer the playground once the interactive keyboard is ready.
const label = demoLabel(navigator.userAgent, navigator.maxTouchPoints);
if (label !== null) {
  get("#try-demo span").textContent = label;
  get("#mac-download").hidden = true;
  get("#try-demo").hidden = false;
}

const shot = get("#shot", HTMLImageElement);
const capture = get(".features .capture", HTMLAnchorElement);
const topics = document.querySelectorAll<HTMLDetailsElement>(".tour-list details");
for (const topic of topics) {
  topic.addEventListener("toggle", () => {
    if (!topic.open || topic.dataset.image === undefined) return;
    for (const other of topics) if (other !== topic) other.open = false;
    shot.src = topic.dataset.image;
    capture.href = shot.src;
    shot.alt = topic.dataset.alt ?? "";
  });
}
