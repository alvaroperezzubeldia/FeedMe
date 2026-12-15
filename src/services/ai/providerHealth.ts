export type AIHealthState = 'idle' | 'ok' | 'fallback' | 'saturated' | 'error';

export interface AIHealthSnapshot {
  state: AIHealthState;
  model: string;
  message: string;
  updatedAt: number | null;
}

let currentSnapshot: AIHealthSnapshot = {
  state: 'idle',
  model: '',
  message: 'Listo para analizar',
  updatedAt: null,
};

const listeners = new Set<(snapshot: AIHealthSnapshot) => void>();

export function getAIHealthSnapshot(): AIHealthSnapshot {
  return currentSnapshot;
}

export function updateAIHealth(next: Omit<AIHealthSnapshot, 'updatedAt'>): void {
  currentSnapshot = {
    ...next,
    updatedAt: Date.now(),
  };
  for (const listener of listeners) {
    listener(currentSnapshot);
  }
}

export function resetAIHealth(): void {
  currentSnapshot = {
    state: 'idle',
    model: '',
    message: 'Listo para analizar',
    updatedAt: null,
  };
  for (const listener of listeners) {
    listener(currentSnapshot);
  }
}

export function subscribeAIHealth(listener: (snapshot: AIHealthSnapshot) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
