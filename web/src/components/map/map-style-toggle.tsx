"use client";

export type Basemap = "map" | "satellite";

const options = [
  { id: "map", label: "מפה" },
  { id: "satellite", label: "לוויין" },
] as const;

export function MapStyleToggle({
  value,
  onChange,
}: {
  value: Basemap;
  onChange: (value: Basemap) => void;
}) {
  return (
    <div
      className="absolute top-4 left-1/2 z-20 flex -translate-x-1/2 overflow-hidden rounded-lg border border-border bg-card shadow"
      role="group"
      aria-label="סוג מפה"
    >
      {options.map((option) => {
        const pressed = value === option.id;
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={pressed}
            onClick={() => onChange(option.id)}
            className={`inline-flex h-9 items-center px-3 text-button transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              pressed
                ? "bg-primary text-primary-foreground hover:bg-primary-hover"
                : "text-muted hover:bg-tint hover:text-title"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
