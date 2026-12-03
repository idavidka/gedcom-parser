/**
 * A date that can be ordered without a qualifier (ABT, BEF, AFT, ranges).
 * Missing month or day means the stamp is only as precise as the parts present.
 */
export type DateStamp = {
	y: number;
	m?: number;
	d?: number;
};

const MONTHS: Record<string, number> = {
	jan: 1,
	feb: 2,
	mar: 3,
	apr: 4,
	may: 5,
	jun: 6,
	jul: 7,
	aug: 8,
	sep: 9,
	oct: 10,
	nov: 11,
	dec: 12,
};

const UNCERTAIN =
	/\b(ABT|ABOUT|BEF|BEFORE|AFT|AFTER|BET|FROM|TO|EST|CAL|INT|AND)\b/i;

type DateLike = {
	sourceYear?: () => number | undefined;
	toNote?: (short?: boolean) => string | undefined;
	toValue?: (format?: string) => string | undefined;
	MONTH?: { value?: unknown };
	DAY?: { value?: unknown };
	get?: (
		tag: string
	) => { toValue?: () => unknown; value?: unknown } | undefined;
};

type ListLike = {
	toList?: () => { forEach: (fn: (item: unknown) => void) => void };
	get?: (tag: string) => unknown;
};

const monthNumber = (value: unknown): number | undefined => {
	if (typeof value === "number" && value >= 1 && value <= 12) {
		return value;
	}
	if (typeof value !== "string") {
		return undefined;
	}
	return MONTHS[value.trim().slice(0, 3).toLowerCase()];
};

/** GEDCOM date phrase such as "1 JAN 1990", "JAN 1990", or "1990". */
const parseGedcomDateText = (text: string): DateStamp | undefined => {
	const cleaned = text.trim();
	if (!cleaned || UNCERTAIN.test(cleaned)) {
		return undefined;
	}
	const full = cleaned.match(/^(\d{1,2})\s+([A-Za-z]{3,})\s+(\d{3,4})$/);
	if (full) {
		const month = monthNumber(full[2]);
		const day = Number(full[1]);
		const year = Number(full[3]);
		if (month && day >= 1 && day <= 31) {
			return { y: year, m: month, d: day };
		}
	}
	const monthYear = cleaned.match(/^([A-Za-z]{3,})\s+(\d{3,4})$/);
	if (monthYear) {
		const month = monthNumber(monthYear[1]);
		const year = Number(monthYear[2]);
		if (month) {
			return { y: year, m: month };
		}
	}
	const yearOnly = cleaned.match(/^(\d{3,4})$/);
	if (yearOnly) {
		return { y: Number(yearOnly[1]) };
	}
	return undefined;
};

/**
 * A concrete date, or undefined when the value is missing, approximate,
 * or a range. Approximate dates are not ordered: a later ABT year is not
 * proof that one event followed another.
 */
export const concreteDateStamp = (node: unknown): DateStamp | undefined => {
	if (!node || typeof node !== "object") {
		return undefined;
	}
	const date = node as DateLike;
	if (typeof date.sourceYear !== "function") {
		return undefined;
	}
	if (date.toNote?.()) {
		return undefined;
	}
	const text = date.toValue?.() ?? "";
	if (typeof text === "string" && UNCERTAIN.test(text)) {
		return undefined;
	}
	const year = date.sourceYear();
	if (!year) {
		return undefined;
	}
	const monthRaw =
		date.MONTH?.value ??
		date.get?.("MONTH")?.toValue?.() ??
		date.get?.("MONTH")?.value;
	const dayRaw =
		date.DAY?.value ??
		date.get?.("DAY")?.toValue?.() ??
		date.get?.("DAY")?.value;
	const month = monthNumber(monthRaw);
	const dayNum = Number(dayRaw);
	const day =
		month && Number.isFinite(dayNum) && dayNum >= 1 && dayNum <= 31
			? dayNum
			: undefined;
	if (!month && typeof text === "string") {
		const parsed = parseGedcomDateText(text);
		if (parsed && parsed.y === year) {
			return parsed;
		}
	}
	return { y: year, m: month, d: day };
};

/** True when `later` is after `earlier` at the precision both dates share. */
export const isStrictlyAfter = (
	later: DateStamp,
	earlier: DateStamp
): boolean => {
	if (later.y !== earlier.y) {
		return later.y > earlier.y;
	}
	if (later.m === undefined || earlier.m === undefined) {
		return false;
	}
	if (later.m !== earlier.m) {
		return later.m > earlier.m;
	}
	if (later.d === undefined || earlier.d === undefined) {
		return false;
	}
	return later.d > earlier.d;
};

export const isSameDay = (a: DateStamp, b: DateStamp): boolean =>
	a.y === b.y &&
	a.m !== undefined &&
	a.m === b.m &&
	a.d !== undefined &&
	a.d === b.d;

export const earliestStamp = (stamps: DateStamp[]): DateStamp | undefined =>
	stamps.reduce<DateStamp | undefined>((best, stamp) => {
		if (!best || isStrictlyAfter(best, stamp)) {
			return stamp;
		}
		return best;
	}, undefined);

/** Concrete dates on an event, a list of events, or a DATE node. */
export const stampsFrom = (node: unknown): DateStamp[] => {
	if (!node || typeof node !== "object") {
		return [];
	}
	const out: DateStamp[] = [];
	const visit = (item: unknown) => {
		if (!item || typeof item !== "object") {
			return;
		}
		const direct = concreteDateStamp(item);
		if (direct) {
			out.push(direct);
			return;
		}
		const date = (item as ListLike).get?.("DATE");
		if (!date || date === item) {
			return;
		}
		const stamp = concreteDateStamp(date);
		if (stamp) {
			out.push(stamp);
		}
	};
	const list = node as ListLike;
	if (typeof list.toList === "function") {
		list.toList().forEach(visit);
		return out;
	}
	visit(node);
	return out;
};
