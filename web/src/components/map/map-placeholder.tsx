const copy = {
  loading: {
    title: "טוען את המפה",
    body: "המפה תיפתח בעוד רגע.",
  },
  "missing-token": {
    title: "המפה לא זמינה כרגע",
    body: "לא הוגדר מפתח Mapbox, אז המפה לא נטענת. שאר האתר ממשיך לעבוד.",
  },
  unavailable: {
    title: "המפה לא זמינה כרגע",
    body: "לא הצלחנו להציג את המפה. אפשר לרענן ולנסות שוב.",
  },
} as const;

export type MapPlaceholderReason = keyof typeof copy;

export function MapPlaceholder({
  layout = "page",
  reason,
}: {
  layout?: "page" | "mini";
  reason: MapPlaceholderReason;
}) {
  const frame = layout === "page" ? "h-page w-full" : "h-48 w-full sm:h-64";
  const text = copy[reason];
  return (
    <div role="status" className={`flex items-center justify-center bg-tint px-6 text-center ${frame}`}>
      <div className="max-w-sm">
        <p className="text-h3 text-title">{text.title}</p>
        <p className="mt-2 text-body text-muted">{text.body}</p>
      </div>
    </div>
  );
}
