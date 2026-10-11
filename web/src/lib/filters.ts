import type { PropertyFilters } from "@/lib/query";
import { isPropertyType } from "@/lib/types";
import { isUuid } from "@/lib/validate";

export function filtersFromSearchParams(
  searchParams: Record<string, string | string[] | undefined>,
): PropertyFilters {
  const area = firstString(searchParams.area);
  const type = firstString(searchParams.type);
  return {
    areaId: area && isUuid(area) ? area : null,
    propertyType: isPropertyType(type) ? type : null,
  };
}

function firstString(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}
