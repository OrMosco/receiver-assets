"use client";

/**
 * Basemap choices for the mock property map. Two entries look like the
 * segmented מפה/לוויין control. More entries stay on one row and scroll
 * sideways, which works in RTL and on a phone.
 */
export function MapLayerPicker({
  layers,
  value,
  onChange,
}: {
  layers: readonly { id: string; labelHe: string }[];
  value: string;
  onChange: (id: string) => void;
}) {
  if (layers.length < 2) return null;
  return (
    <div className="absolute inset-x-3 top-4 z-20 flex justify-center">
      <div
        role="group"
        aria-label="שכבת מפה"
        className="flex max-w-full overflow-x-auto scroll-touch no-scrollbar rounded-lg border border-border bg-card shadow"
      >
        {layers.map((layer) => {
          const pressed = value === layer.id;
          return (
            <button
              key={layer.id}
              type="button"
              aria-pressed={pressed}
              onClick={() => onChange(layer.id)}
              className={`inline-flex h-9 shrink-0 items-center whitespace-nowrap px-3 text-button transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                pressed
                  ? "bg-primary text-primary-foreground hover:bg-primary-hover"
                  : "text-muted hover:bg-tint hover:text-title"
              }`}
            >
              {layer.labelHe}
            </button>
          );
        })}
      </div>
    </div>
  );
}
