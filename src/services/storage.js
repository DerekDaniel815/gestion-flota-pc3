import { createDemoData } from '../data/demo-data.js';

const KEY = 'flota-operativa-pc3-v1';

export function loadStore() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) {
      const demo = createDemoData();
      saveStore(demo);
      return demo;
    }
    return JSON.parse(raw);
  } catch {
    const demo = createDemoData();
    saveStore(demo);
    return demo;
  }
}

export function saveStore(data) {
  localStorage.setItem(KEY, JSON.stringify(data));
}

export function resetDemo() {
  const demo = createDemoData();
  saveStore(demo);
  return demo;
}

export function updateStore(mutator) {
  const data = loadStore();
  const next = mutator(data) || data;
  saveStore(next);
  return next;
}

export function uid(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
