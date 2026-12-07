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

const childIds = (fam: FamType): Set<string> => {
	const ids = new Set<string>();
	fam.getChildren().forEach((child) => {
		if (child.id) {
			ids.add(child.id);
		}
	});
	return ids;
};

/**
 * Date of the fact that would put `other` strictly after this union.
 * A marriage date orders the union by itself: an earlier wedding is not
 * overturned by a child born later. With no marriage date, only a child
 * who is not also a child of this marriage counts. A child of both unions
 * has the other spouse as a parent, so the birth happened while this
 * marriage stood.
 * A missing child id cannot be matched to a spouse and stays evidence.
 */
const laterUnionEvidence = (
	family: FamType,
	other: FamType,
	anchor: DateStamp
): DateStamp | undefined => {
	const wedding = earliestStamp(stampsFrom(other.get("MARR")));
	if (wedding) {
		return isStrictlyAfter(wedding, anchor) ? wedding : undefined;
	}
	const here = childIds(family);
	const births: DateStamp[] = [];
	other.getChildren().forEach((child) => {
		const birth = earliestStamp(stampsFrom(child.get("BIRT")));
		if (!birth || !isStrictlyAfter(birth, anchor)) {
			return;
		}
		if (child.id && here.has(child.id)) {
			return;
		}
		births.push(birth);
	});
	return earliestStamp(births);
};

/**
 * A child of this marriage who is not a child of the other union, born
 * strictly after the fact that seemed to end it. Checked first: the couple
 * went on to have their own child, so that fact is not a divorce.
 */
const ownChildBornAfter = (
	family: FamType,
	other: FamType,
	evidence: DateStamp
): boolean => {
	const theirs = childIds(other);
	let found = false;
	family.getChildren().forEach((child) => {
		if (found || !child.id || theirs.has(child.id)) {
			return;
		}
		const birth = earliestStamp(stampsFrom(child.get("BIRT")));
		if (birth && isStrictlyAfter(birth, evidence)) {
			found = true;
		}
	});
	return found;
};

/**
 * Inferred divorce requires both spouses to be alive at the later union.
 * No death event leaves the inference alone. A death event blocks it
 * unless that death is strictly after the evidence: a missing, approximate,
 * or earlier death is widowhood or uncertainty, not a divorce.
 */
const deathContradictsDivorce = (
	family: FamType,
	evidence: DateStamp
): boolean => {
	let contradicts = false;
	family.getParents().forEach((parent) => {
		if (contradicts || !parent.get("DEAT")) {
			return;
		}
		const death = earliestStamp(stampsFrom(parent.get("DEAT")));
		if (!death || !isStrictlyAfter(death, evidence)) {
			contradicts = true;
		}
	});
	return contradicts;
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
		const evidence = laterUnionEvidence(family, other, anchor);
		if (!evidence) {
			return;
		}
		if (ownChildBornAfter(family, other, evidence)) {
			return;
		}
		if (deathContradictsDivorce(family, evidence)) {
			return;
		}
		ended = true;
	});
	return ended;
};

/**
 * A DIV line other than N/NO is divorce.
 * Otherwise a later union of either spouse ends this one only when every
 * concrete fact agrees:
 * 1. The other union has a different known partner and sits strictly after
 *    this one: a marriage date, or, when it has none, a child who is not
 *    also a child of this marriage.
 * 2. This marriage has no child of its own born after that later fact.
 * 3. Neither spouse has a death that is missing, approximate, or not
 *    strictly after that later fact.
 * A child of both unions is an affair while the marriage stood, not a
 * divorce. Approximate dates and an unknown partner leave the line unmarked.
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
