import type { IndiType } from "../classes/indi";
import { Individuals } from "../classes/indis";
import { isSameDay, stampsFrom } from "./certain-date";

const IDENTICAL =
	/identical|monozygotic|mono[\s-]?zygotic|egypet[eé]j[uű]|eineiig|monozygote|monocig[oó]t|однояйц|一卵|identisch/i;

const FRATERNAL =
	/fraternal|dizygot|di[\s-]?zygot|k[eé]tpet[eé]j[uű]|zweieiig|zweiei|dizygote|dicig[oó]t|двуяйц|二卵/i;

const TWIN = new RegExp(
	[
		"\\btwins?\\b",
		"jumeaux?",
		"jumelle",
		"jumeau",
		"ikrek",
		"iker(?:testv[eé]r)?",
		"zwillinge?",
		"gemelos?",
		"gemelas?",
		"близнец",
		"близнецы",
		"双子",
		"双胞胎",
	].join("|"),
	"i"
);

type GedNode = {
	toValue?: () => unknown;
	get?: (tag: string) => GedNode | undefined;
	toList?: () => { forEach: (fn: (item: GedNode) => void) => void };
};

const TEXT_TAGS = ["TYPE", "NOTE", "RELA", "ROLE", "PHRASE"] as const;

const bare = (id: string) => id.replace(/^@+|@+$/g, "");

const samePointer = (a?: string, b?: string) => {
	if (!a || !b) {
		return false;
	}
	return a === b || bare(a) === bare(b);
};

const texts = (node: GedNode | undefined, depth = 0): string[] => {
	if (!node || depth > 3) {
		return [];
	}
	const out: string[] = [];
	const own = node.toValue?.();
	if (typeof own === "string") {
		const trimmed = own.trim();
		if (trimmed && !trimmed.startsWith("@") && trimmed !== "Y") {
			out.push(trimmed);
		}
	}
	for (const tag of TEXT_TAGS) {
		node.get?.(tag)
			?.toList?.()
			.forEach((child) => {
				out.push(...texts(child, depth + 1));
			});
	}
	return out;
};

const isIdenticalTwinPhrase = (text: string) => IDENTICAL.test(text);
const isFraternalPhrase = (text: string) => FRATERNAL.test(text);
const isTwinPhrase = (text: string) =>
	TWIN.test(text) || isIdenticalTwinPhrase(text);

const eventPhrases = (indi: IndiType): string[] => {
	const out: string[] = [];
	for (const tag of ["BIRT", "EVEN", "FACT"] as const) {
		indi.get(tag)
			?.toList()
			.forEach((event) => {
				out.push(...texts(event as GedNode));
			});
	}
	return out;
};

type TwinLink = {
	id: string;
	identical: boolean;
};

/**
 * ASSO (GEDCOM 5.5 RELA, or GEDCOM 7 ROLE / PHRASE) that names a twin.
 * A fraternal link is not an identical twin. A plain "twin" link counts
 * only when this person is already marked identical.
 */
const twinAssociations = (
	indi: IndiType,
	selfIdentical: boolean
): TwinLink[] => {
	const links: TwinLink[] = [];
	indi.get("ASSO")
		?.toList()
		.forEach((asso) => {
			const id = String((asso as GedNode).toValue?.() ?? "").trim();
			if (!id || id === "Y") {
				return;
			}
			const phrases = texts(asso as GedNode);
			if (phrases.some(isFraternalPhrase)) {
				return;
			}
			const identical = phrases.some(isIdenticalTwinPhrase);
			const twin = phrases.some(isTwinPhrase);
			if (!twin || (!identical && !selfIdentical)) {
				return;
			}
			links.push({ id, identical });
		});
	return links;
};

const hasIdenticalTwinMark = (indi: IndiType) =>
	eventPhrases(indi).some(isIdenticalTwinPhrase) ||
	twinAssociations(indi, false).some((link) => link.identical);

const hasFraternalMark = (indi: IndiType) =>
	eventPhrases(indi).some(isFraternalPhrase);

const hasGenericTwinMark = (indi: IndiType) =>
	eventPhrases(indi).some(
		(phrase) => isTwinPhrase(phrase) && !isFraternalPhrase(phrase)
	);

const birthDay = (indi: IndiType) =>
	stampsFrom(indi.get("BIRT")).find(
		(stamp) => stamp.m !== undefined && stamp.d !== undefined
	);

const sameBirthDay = (a: IndiType, b: IndiType) => {
	const left = birthDay(a);
	const right = birthDay(b);
	return !!left && !!right && isSameDay(left, right);
};

const siblingCandidates = (indi: IndiType): IndiType[] => {
	const map = new Map<string, IndiType>();
	const add = (other?: IndiType) => {
		if (!other?.id || other.id === indi.id) {
			return;
		}
		map.set(bare(other.id), other);
	};
	indi.getSiblings().forEach((sibling) => add(sibling));
	indi.getFamilies("FAMC").forEach((family) => {
		family.getChildren().forEach((child) => add(child));
	});
	return [...map.values()];
};

/**
 * Twin siblings. A person counts when:
 * - an association either way says identical twin, or says twin and at least
 *   one of the pair is marked identical, or
 * - both are marked identical, or
 * - exactly one same-day sibling is marked twin while this person is marked
 *   identical (or the reverse), or
 * - no explicit pair was found, and siblings share a concrete birth day
 *   without a fraternal mark.
 * A fraternal mark is not a twin bar. An identical mark with several
 * same-day candidates is not guessed.
 */
export const identicalTwinSiblings = (indi: IndiType): Individuals => {
	const found = new Individuals();
	const seen = new Set<string>();
	const add = (other: IndiType) => {
		if (!other.id || other.id === indi.id || seen.has(bare(other.id))) {
			return;
		}
		seen.add(bare(other.id));
		found.item(other.id, other);
	};

	const selfIdentical = hasIdenticalTwinMark(indi);
	const selfFraternal = hasFraternalMark(indi);
	const selfLinks = twinAssociations(indi, selfIdentical);
	const birthday: IndiType[] = [];

	siblingCandidates(indi).forEach((sibling) => {
		if (!sibling.id || selfFraternal || hasFraternalMark(sibling)) {
			return;
		}
		const siblingIdentical = hasIdenticalTwinMark(sibling);
		const siblingLinks = twinAssociations(sibling, siblingIdentical);
		const linked =
			selfLinks.some((link) => samePointer(link.id, sibling.id)) ||
			siblingLinks.some((link) => samePointer(link.id, indi.id));
		const explicit =
			selfLinks.some(
				(link) => samePointer(link.id, sibling.id) && link.identical
			) ||
			siblingLinks.some(
				(link) => samePointer(link.id, indi.id) && link.identical
			);
		if (linked && (explicit || selfIdentical || siblingIdentical)) {
			add(sibling);
			return;
		}
		if (selfIdentical && siblingIdentical) {
			add(sibling);
			return;
		}
		if (
			sameBirthDay(indi, sibling) &&
			((selfIdentical &&
				!siblingIdentical &&
				hasGenericTwinMark(sibling)) ||
				(siblingIdentical &&
					!selfIdentical &&
					hasGenericTwinMark(indi)))
		) {
			birthday.push(sibling);
		}
	});

	if (birthday.length === 1 && !found.length) {
		add(birthday[0]);
	}
	// No zygosity in the file: siblings born on the same concrete day are
	// the twin group. An explicit identical pair above is left as it is.
	if (!found.length && !selfIdentical && !selfFraternal) {
		siblingCandidates(indi).forEach((sibling) => {
			if (
				!sibling.id ||
				hasFraternalMark(sibling) ||
				hasIdenticalTwinMark(sibling) ||
				!sameBirthDay(indi, sibling)
			) {
				return;
			}
			add(sibling);
		});
	}
	return found;
};

/** True for a twin, including a marked person whose pair is missing. */
export const isIdenticalTwin = (indi: IndiType): boolean => {
	if (hasFraternalMark(indi) && !hasIdenticalTwinMark(indi)) {
		return false;
	}
	return hasIdenticalTwinMark(indi) || identicalTwinSiblings(indi).length > 0;
};
