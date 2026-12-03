import type { FamType } from "../classes/fam";
import type { IndiType } from "../classes/indi";
import type { DateStamp } from "./certain-date";
import { earliestStamp, isStrictlyAfter, stampsFrom } from "./certain-date";

const divorceValue = (value: unknown) =>
	String(value ?? "")
		.trim()
		.toUpperCase();

/** A FAM DIV line. "N" / "NO" is an explicit negative and is ignored. */
const hasDivorce = (fam: FamType): boolean => {
	const div = fam.get("DIV");
	if (!div) {
		return false;
	}
	let present = false;
	div.toList().forEach((item) => {
		const value = divorceValue(item.toValue?.());
		if (value !== "N" && value !== "NO") {
			present = true;
		}
	});
	return present;
};

const partnerIds = (fam: FamType, personId: string): string[] => {
	const ids: string[] = [];
	fam.getParents().forEach((parent) => {
		if (parent.id && parent.id !== personId) {
			ids.push(parent.id);
		}
	});
	return ids;
};

/**
 * Another union of the same person with a different known partner.
 * A missing partner, or the same partner on a second family record, is not
 * proof of a later marriage.
 */
const isDifferentUnion = (
	family: FamType,
	other: FamType,
	personId: string
): boolean => {
	const here = partnerIds(family, personId);
	const there = partnerIds(other, personId);
	if (!here.length || !there.length) {
		return false;
	}
	return !here.some((id) => there.includes(id));
};

/**
 * Marriage date when one exists. Otherwise the earliest child birth,
 * which stands in for an undated union.
 */
const unionAnchor = (fam: FamType): DateStamp | undefined =>
	earliestStamp(stampsFrom(fam.get("MARR"))) ??
	earliestStamp(childBirths(fam));

const childBirths = (fam: FamType): DateStamp[] => {
	const stamps: DateStamp[] = [];
	fam.getChildren().forEach((child) => {
		stamps.push(...stampsFrom(child.get("BIRT")));
	});
	return stamps;
};

const laterUnionEndsThis = (
	family: FamType,
	person: IndiType,
	anchor: DateStamp
): boolean => {
	if (!person.id) {
		return false;
	}
	let ended = false;
	person.getFamilies("FAMS").forEach((other) => {
		if (ended || !other.id || other.id === family.id) {
			return;
		}
		if (!isDifferentUnion(family, other, person.id as string)) {
			return;
		}
		const wedding = earliestStamp(stampsFrom(other.get("MARR")));
		if (wedding) {
			if (isStrictlyAfter(wedding, anchor)) {
				ended = true;
			}
			return;
		}
		if (
			childBirths(other).some((birth) => isStrictlyAfter(birth, anchor))
		) {
			ended = true;
		}
	});
	return ended;
};

/**
 * The couple is divorced when the family has a DIV line, or when a later
 * union of either spouse can be ordered with certainty: a later concrete
 * marriage date, or, when that later union has no marriage date, a child
 * born after this union. An undated union is placed by its earliest child.
 * Approximate dates and an unknown partner leave the line unmarked.
 */
export const familyIsDivorced = (fam: FamType): boolean => {
	if (hasDivorce(fam)) {
		return true;
	}
	const anchor = unionAnchor(fam);
	if (!anchor) {
		return false;
	}
	let divorced = false;
	fam.getParents().forEach((parent) => {
		if (!divorced && laterUnionEndsThis(fam, parent, anchor)) {
			divorced = true;
		}
	});
	return divorced;
};
