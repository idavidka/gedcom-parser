import GedcomTree from "..";
import type { IndiKey } from "../types/types";

const head = `0 HEAD
1 GEDC
2 VERS 5.5.1
1 CHAR UTF-8
`;

const parse = (body: string) =>
	GedcomTree.parse(`${head}${body}\n0 TRLR`).gedcom;

const ids = (people: {
	forEach: (fn: (indi: { id?: string }) => void) => void;
}) => {
	const found: string[] = [];
	people.forEach((indi) => {
		if (indi.id) {
			found.push(indi.id);
		}
	});
	return found.sort();
};

describe("divorce on a family", () => {
	it("marks a family that has a DIV line", () => {
		const gedcom = parse(`
0 @I1@ INDI
1 NAME John /A/
1 SEX M
1 FAMS @F1@
0 @I2@ INDI
1 NAME Mary /B/
1 SEX F
1 FAMS @F1@
0 @F1@ FAM
1 HUSB @I1@
1 WIFE @I2@
1 MARR
2 DATE 1 JAN 1990
1 DIV
2 DATE 1 JAN 2000
`);
		expect(gedcom.fam("@F1@")?.isDivorced()).toBe(true);
	});

	it("marks the earlier marriage when a later wedding has a concrete date", () => {
		const gedcom = parse(`
0 @I1@ INDI
1 SEX M
1 FAMS @F1@
1 FAMS @F2@
0 @I2@ INDI
1 SEX F
1 FAMS @F1@
0 @I3@ INDI
1 SEX F
1 FAMS @F2@
0 @F1@ FAM
1 HUSB @I1@
1 WIFE @I2@
1 MARR
2 DATE 1 JAN 1990
0 @F2@ FAM
1 HUSB @I1@
1 WIFE @I3@
1 MARR
2 DATE 1 JUN 1990
`);
		expect(gedcom.fam("@F1@")?.isDivorced()).toBe(true);
		expect(gedcom.fam("@F2@")?.isDivorced()).toBe(false);
	});

	it("uses a child's birth when the marriage itself has no date", () => {
		const gedcom = parse(`
0 @I1@ INDI
1 SEX M
1 FAMS @F1@
1 FAMS @F2@
0 @I2@ INDI
1 SEX F
1 FAMS @F1@
0 @I3@ INDI
1 SEX F
1 FAMS @F2@
0 @I4@ INDI
1 SEX M
1 FAMC @F1@
1 BIRT
2 DATE 1 JAN 1991
0 @F1@ FAM
1 HUSB @I1@
1 WIFE @I2@
1 CHIL @I4@
0 @F2@ FAM
1 HUSB @I1@
1 WIFE @I3@
1 MARR
2 DATE 1 JAN 2000
`);
		expect(gedcom.fam("@F1@")?.isDivorced()).toBe(true);
		expect(gedcom.fam("@F2@")?.isDivorced()).toBe(false);
	});

	it("marks a marriage when a later union has no wedding date but a later child", () => {
		const gedcom = parse(`
0 @I1@ INDI
1 SEX M
1 FAMS @F1@
1 FAMS @F2@
0 @I2@ INDI
1 SEX F
1 FAMS @F1@
0 @I3@ INDI
1 SEX F
1 FAMS @F2@
0 @I4@ INDI
1 SEX F
1 FAMC @F2@
1 BIRT
2 DATE 1 JAN 2000
0 @F1@ FAM
1 HUSB @I1@
1 WIFE @I2@
1 MARR
2 DATE 1 JAN 1990
0 @F2@ FAM
1 HUSB @I1@
1 WIFE @I3@
1 CHIL @I4@
`);
		expect(gedcom.fam("@F1@")?.isDivorced()).toBe(true);
	});

	it("leaves the line unmarked when the later date is not certain", () => {
		const gedcom = parse(`
0 @I1@ INDI
1 SEX M
1 FAMS @F1@
1 FAMS @F2@
0 @I2@ INDI
1 SEX F
1 FAMS @F1@
0 @I3@ INDI
1 SEX F
1 FAMS @F2@
0 @F1@ FAM
1 HUSB @I1@
1 WIFE @I2@
1 MARR
2 DATE 1990
0 @F2@ FAM
1 HUSB @I1@
1 WIFE @I3@
1 MARR
2 DATE ABT 1991
`);
		expect(gedcom.fam("@F1@")?.isDivorced()).toBe(false);
	});

	it("does not mark a divorce when this marriage has another child of its own", () => {
		const gedcom = parse(`
0 @I1@ INDI
1 NAME Jozsef /Szabo/
1 SEX M
1 FAMS @F1@
0 @I2@ INDI
1 NAME Hermina /Lang/
1 SEX F
1 FAMS @F1@
1 FAMS @F2@
0 @I3@ INDI
1 NAME Tamas /Agardy/
1 SEX M
1 FAMS @F2@
0 @I4@ INDI
1 NAME Edit /Szabo/
1 SEX F
1 FAMC @F1@
1 FAMC @F2@
1 BIRT
2 DATE 10 JUN 1959
0 @I5@ INDI
1 NAME Eniko /Szabo/
1 SEX F
1 FAMC @F1@
1 BIRT
2 DATE 30 SEP 1962
0 @F1@ FAM
1 HUSB @I1@
1 WIFE @I2@
1 CHIL @I4@
2 _FREL step
1 CHIL @I5@
1 MARR
2 DATE 11 JAN 1958
0 @F2@ FAM
1 _SREL partner
1 HUSB @I3@
1 WIFE @I2@
1 CHIL @I4@
`);
		expect(gedcom.fam("@F1@")?.isDivorced()).toBe(false);
		expect(gedcom.fam("@F2@")?.isDivorced()).toBe(false);
	});

	it("does not mark a divorce when the other spouse is also the child's parent", () => {
		const gedcom = parse(`
0 @I1@ INDI
1 SEX M
1 FAMS @F1@
0 @I2@ INDI
1 SEX F
1 FAMS @F1@
1 FAMS @F2@
0 @I3@ INDI
1 SEX M
1 FAMS @F2@
0 @I4@ INDI
1 SEX F
1 FAMC @F1@
1 FAMC @F2@
1 BIRT
2 DATE 10 JUN 1959
0 @F1@ FAM
1 HUSB @I1@
1 WIFE @I2@
1 CHIL @I4@
1 MARR
2 DATE 11 JAN 1958
0 @F2@ FAM
1 HUSB @I3@
1 WIFE @I2@
1 CHIL @I4@
`);
		expect(gedcom.fam("@F1@")?.isDivorced()).toBe(false);
	});

	it("does not treat a second record of the same couple as a divorce", () => {
		const gedcom = parse(`
0 @I1@ INDI
1 SEX M
1 FAMS @F1@
1 FAMS @F2@
0 @I2@ INDI
1 SEX F
1 FAMS @F1@
1 FAMS @F2@
0 @F1@ FAM
1 HUSB @I1@
1 WIFE @I2@
1 MARR
2 DATE 1 JAN 1990
0 @F2@ FAM
1 HUSB @I1@
1 WIFE @I2@
1 MARR
2 DATE 1 JAN 2000
`);
		expect(gedcom.fam("@F1@")?.isDivorced()).toBe(false);
	});
});

describe("identical twins", () => {
	const family = `
0 @P1@ INDI
1 SEX M
1 FAMS @F1@
0 @P2@ INDI
1 SEX F
1 FAMS @F1@
0 @I1@ INDI
1 NAME Adam /T/
1 SEX M
1 FAMC @F1@
1 BIRT
2 DATE 1 JAN 2000
2 TYPE Identical twin
1 ASSO @I2@
2 RELA Twin
0 @I2@ INDI
1 NAME Eve /T/
1 SEX F
1 FAMC @F1@
1 BIRT
2 DATE 1 JAN 2000
2 TYPE Identical twin
1 ASSO @I1@
2 RELA Twin
0 @I3@ INDI
1 NAME Noah /T/
1 SEX M
1 FAMC @F1@
1 BIRT
2 DATE 1 JAN 2000
2 TYPE Twin
0 @F1@ FAM
1 HUSB @P1@
1 WIFE @P2@
1 CHIL @I1@
1 CHIL @I2@
1 CHIL @I3@
`;

	it("returns only the identical twin, split by sex", () => {
		const gedcom = parse(family);
		const adam = gedcom.indi("@I1@" as IndiKey);
		const eve = gedcom.indi("@I2@" as IndiKey);
		const noah = gedcom.indi("@I3@" as IndiKey);

		expect(adam?.isTwin()).toBe(true);
		expect(eve?.isTwin()).toBe(true);
		expect(noah?.isTwin()).toBe(false);
		expect(ids(adam!.getTwinSiblings())).toEqual(["@I2@"]);
		expect(ids(adam!.getTwinSisters())).toEqual(["@I2@"]);
		expect(ids(adam!.getTwinBrothers())).toEqual([]);
		expect(ids(eve!.getTwinBrothers())).toEqual(["@I1@"]);
		expect(ids(eve!.getTwinSisters())).toEqual([]);
	});

	it("pairs one identical mark with a single same-day twin", () => {
		const gedcom = parse(`
0 @P1@ INDI
1 SEX M
1 FAMS @F1@
0 @P2@ INDI
1 SEX F
1 FAMS @F1@
0 @I1@ INDI
1 SEX M
1 FAMC @F1@
1 BIRT
2 DATE 2 FEB 2010
2 TYPE Identical
0 @I2@ INDI
1 SEX M
1 FAMC @F1@
1 BIRT
2 DATE 2 FEB 2010
2 TYPE Twin
0 @F1@ FAM
1 HUSB @P1@
1 WIFE @P2@
1 CHIL @I1@
1 CHIL @I2@
`);
		const first = gedcom.indi("@I1@" as IndiKey);
		expect(first?.isTwin()).toBe(true);
		expect(ids(first!.getTwinBrothers())).toEqual(["@I2@"]);
	});

	it("does not guess when two same-day siblings could be the twin", () => {
		const gedcom = parse(`
0 @P1@ INDI
1 SEX M
1 FAMS @F1@
0 @P2@ INDI
1 SEX F
1 FAMS @F1@
0 @I1@ INDI
1 SEX F
1 FAMC @F1@
1 BIRT
2 DATE 3 MAR 2011
2 TYPE Identical twin
0 @I2@ INDI
1 SEX M
1 FAMC @F1@
1 BIRT
2 DATE 3 MAR 2011
2 TYPE Twin
0 @I3@ INDI
1 SEX M
1 FAMC @F1@
1 BIRT
2 DATE 3 MAR 2011
2 TYPE Twin
0 @F1@ FAM
1 HUSB @P1@
1 WIFE @P2@
1 CHIL @I1@
1 CHIL @I2@
1 CHIL @I3@
`);
		const first = gedcom.indi("@I1@" as IndiKey);
		expect(first?.isTwin()).toBe(true);
		expect(ids(first!.getTwinSiblings())).toEqual([]);
	});

	it("pairs siblings who share a concrete birth day and no twin mark", () => {
		const gedcom = parse(`
0 @P1@ INDI
1 SEX M
1 FAMS @F1@
0 @I1@ INDI
1 NAME Eva /K/
1 SEX F
1 FAMC @F1@
1 BIRT
2 DATE 09 Aug 1954
0 @I2@ INDI
1 NAME Ilona /K/
1 SEX F
1 FAMC @F1@
1 BIRT
2 DATE 09 Aug 1954
0 @I3@ INDI
1 NAME Jozsef /K/
1 SEX M
1 FAMC @F1@
1 BIRT
2 DATE 1944
0 @F1@ FAM
1 HUSB @P1@
1 CHIL @I1@
1 CHIL @I2@
1 CHIL @I3@
`);
		const eva = gedcom.indi("@I1@" as IndiKey);
		const ilona = gedcom.indi("@I2@" as IndiKey);
		const jozsef = gedcom.indi("@I3@" as IndiKey);
		expect(eva?.isTwin()).toBe(true);
		expect(ilona?.isTwin()).toBe(true);
		expect(jozsef?.isTwin()).toBe(false);
		expect(ids(eva!.getTwinSisters())).toEqual(["@I2@"]);
		expect(ids(ilona!.getTwinSisters())).toEqual(["@I1@"]);
	});

	it("does not pair a same-day sibling marked fraternal", () => {
		const gedcom = parse(`
0 @P1@ INDI
1 SEX M
1 FAMS @F1@
0 @I1@ INDI
1 SEX F
1 FAMC @F1@
1 BIRT
2 DATE 09 Aug 1954
0 @I2@ INDI
1 SEX F
1 FAMC @F1@
1 BIRT
2 DATE 09 Aug 1954
2 TYPE Fraternal twin
0 @F1@ FAM
1 HUSB @P1@
1 CHIL @I1@
1 CHIL @I2@
`);
		const first = gedcom.indi("@I1@" as IndiKey);
		expect(first?.isTwin()).toBe(false);
		expect(ids(first!.getTwinSiblings())).toEqual([]);
	});
});
