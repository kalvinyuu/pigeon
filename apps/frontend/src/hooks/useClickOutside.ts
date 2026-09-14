import { useSignalEffect, type Signal } from "@preact/signals";

export function useClickOutside(
  ref: Signal<HTMLElement | null>,
  handler: () => void
) {
  useSignalEffect(() => {
    const node = ref.value;
    if (!node) return;

    const listener = (event: MouseEvent | TouchEvent) => {
      if (node.contains(event.target as Node)) {
        return;
      }
      handler();
    };

    document.addEventListener("mousedown", listener);
    document.addEventListener("touchstart", listener);

    return () => {
      document.removeEventListener("mousedown", listener);
      document.removeEventListener("touchstart", listener);
    };
  });
}
