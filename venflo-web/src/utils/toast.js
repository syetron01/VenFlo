import { useSyncExternalStore } from 'react';

const MAX_TOASTS = 4;
const DEFAULT_DURATIONS = {
  success: 3600,
  info: 3600,
  warning: 4800,
  error: 5500,
};

let nextId = 1;
let toasts = [];
const listeners = new Set();

function emit() {
  for (const listener of listeners) {
    listener();
  }
}

function normalizeOptions(messageOrOptions, extraOptions = {}) {
  if (typeof messageOrOptions === 'string') {
    return { message: messageOrOptions, ...extraOptions };
  }
  return { ...(messageOrOptions || {}), ...extraOptions };
}

export const toast = {
  show(messageOrOptions, extraOptions) {
    const opts = normalizeOptions(messageOrOptions, extraOptions);
    const message = opts.message ? String(opts.message) : '';
    if (!message && !opts.title) return null;

    const variant = opts.variant && DEFAULT_DURATIONS[opts.variant] ? opts.variant : 'info';
    const duration = opts.duration !== undefined ? opts.duration : DEFAULT_DURATIONS[variant];
    const id = opts.id ?? `venflo-toast-${nextId++}`;

    const entry = {
      id,
      title: opts.title ? String(opts.title) : '',
      message,
      variant,
      duration,
      action: opts.action || null,
      createdAt: Date.now(),
    };

    const existingIdx = toasts.findIndex((t) => t.id === id);
    if (existingIdx !== -1) {
      toasts = [
        ...toasts.slice(0, existingIdx),
        entry,
        ...toasts.slice(existingIdx + 1),
      ];
    } else {
      toasts = [...toasts, entry].slice(-MAX_TOASTS);
    }

    emit();
    return id;
  },

  success(message, options) {
    return toast.show(message, { ...options, variant: 'success' });
  },

  error(message, options) {
    return toast.show(message, { ...options, variant: 'error' });
  },

  warning(message, options) {
    return toast.show(message, { ...options, variant: 'warning' });
  },

  info(message, options) {
    return toast.show(message, { ...options, variant: 'info' });
  },

  dismiss(id) {
    if (!id) return;
    const next = toasts.filter((t) => t.id !== id);
    if (next.length !== toasts.length) {
      toasts = next;
      emit();
    }
  },

  clear() {
    if (toasts.length === 0) return;
    toasts = [];
    emit();
  },
};

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot() {
  return toasts;
}

export function useToasts() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
