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

describe("divorce inference is only as sure as every fact", () => {
	type ChildSpec = string | { id: string; frel?: string };
	type PersonSpec = {
		id: string;
		sex: "M" | "F";
		fams?: string[];
		famc?: string[];
		birt?: string;
		deat?: string;
	};
	type FamilySpec = {
		id: string;
		husb?: string;
		wife?: string;
		chil?: ChildSpec[];
		marr?: string;
		/** True draws a bare DIV. A string is the DIV value or its DATE. */
		div?: true | string;
		lines?: string[];
	};

	const recordId: Record<string, string> = {
		H: "I1",
		W: "I2",
		O: "I3",
		P: "I4",
		S: "I5",
		A: "I6",
		B: "I7",
		C: "I8",
	};
	const xref = (id: string) => {
		const bare = id.replace(/^@|@$/g, "");
		return `@${recordId[bare] ?? bare}@`;
	};

	const personLines = (person: PersonSpec) => {
		const lines = [`0 ${xref(person.id)} INDI`, `1 SEX ${person.sex}`];
		person.fams?.forEach((id) => lines.push(`1 FAMS ${xref(id)}`));
		person.famc?.forEach((id) => lines.push(`1 FAMC ${xref(id)}`));
		if (person.birt) {
			lines.push("1 BIRT", `2 DATE ${person.birt}`);
		}
		if (person.deat && /\d/.test(person.deat)) {
			lines.push("1 DEAT", `2 DATE ${person.deat}`);
		} else if (person.deat) {
			lines.push(`1 DEAT ${person.deat}`);
		}
		return lines.join("\n");
	};

	const familyLines = (family: FamilySpec) => {
		const lines = [`0 ${xref(family.id)} FAM`];
		if (family.husb) {
			lines.push(`1 HUSB ${xref(family.husb)}`);
		}
		if (family.wife) {
			lines.push(`1 WIFE ${xref(family.wife)}`);
		}
		family.chil?.forEach((child) => {
			const id = typeof child === "string" ? child : child.id;
			lines.push(`1 CHIL ${xref(id)}`);
			if (typeof child !== "string" && child.frel) {
				lines.push(`2 _FREL ${child.frel}`);
			}
		});
		if (family.marr) {
			lines.push("1 MARR", `2 DATE ${family.marr}`);
		}
		if (family.div === true) {
			lines.push("1 DIV");
		} else if (family.div && /\d/.test(family.div)) {
			lines.push("1 DIV", `2 DATE ${family.div}`);
		} else if (family.div) {
			lines.push(`1 DIV ${family.div}`);
		}
		family.lines?.forEach((line) => lines.push(line));
		return lines.join("\n");
	};

	const divorced = (people: PersonSpec[], families: FamilySpec[], id = "F1") =>
		parse(
			[...people.map(personLines), ...families.map(familyLines)].join("\n")
		).fam(xref(id) as "@F1@")?.isDivorced();

	const husband = (
		extra: Partial<PersonSpec> = {}
	): PersonSpec => ({ id: "H", sex: "M", fams: ["F1"], ...extra });
	const wife = (extra: Partial<PersonSpec> = {}): PersonSpec => ({
		id: "W",
		sex: "F",
		fams: ["F1"],
		...extra,
	});
	const other = (extra: Partial<PersonSpec> = {}): PersonSpec => ({
		id: "O",
		sex: "F",
		fams: ["F2"],
		...extra,
	});

	it("keeps a bare DIV and ignores N, NO, DIVF, and ANUL", () => {
		expect(divorced([husband(), wife()], [{ id: "F1", husb: "H", wife: "W", div: true }])).toBe(true);
		expect(divorced([husband(), wife()], [{ id: "F1", husb: "H", wife: "W", div: "N" }])).toBe(false);
		expect(divorced([husband(), wife()], [{ id: "F1", husb: "H", wife: "W", div: "NO" }])).toBe(false);
		expect(
			divorced([husband(), wife()], [
				{ id: "F1", husb: "H", wife: "W", lines: ["1 DIVF", "2 DATE 1 JAN 2000"] },
			])
		).toBe(false);
		expect(
			divorced([husband(), wife()], [
				{ id: "F1", husb: "H", wife: "W", lines: ["1 ANUL", "2 DATE 1 JAN 2000"] },
			])
		).toBe(false);
	});

	it("does not let an explicit N erase a later concrete wedding", () => {
		expect(
			divorced(
				[husband({ fams: ["F1", "F2"] }), wife(), other()],
				[
					{ id: "F1", husb: "H", wife: "W", marr: "1 JAN 1990", div: "N" },
					{ id: "F2", husb: "H", wife: "O", marr: "1 JAN 2000" },
				]
			)
		).toBe(true);
	});

	it("marks the earlier marriage when the later wedding is only a later year", () => {
		expect(
			divorced(
				[husband({ fams: ["F1", "F2"] }), wife(), other()],
				[
					{ id: "F1", husb: "H", wife: "W", marr: "1 JAN 1990" },
					{ id: "F2", husb: "H", wife: "O", marr: "1991" },
				]
			)
		).toBe(true);
	});

	it("leaves the line unmarked when the later wedding is the same year", () => {
		expect(
			divorced(
				[husband({ fams: ["F1", "F2"] }), wife(), other()],
				[
					{ id: "F1", husb: "H", wife: "W", marr: "1 JUN 1990" },
					{ id: "F2", husb: "H", wife: "O", marr: "1990" },
				]
			)
		).toBe(false);
	});

	it("leaves an undated first union unmarked when its only date is approximate", () => {
		expect(
			divorced(
				[husband({ fams: ["F1", "F2"] }), wife(), other()],
				[
					{ id: "F1", husb: "H", wife: "W", marr: "ABT 1990" },
					{ id: "F2", husb: "H", wife: "O", marr: "1 JAN 2000" },
				]
			)
		).toBe(false);
	});

	it("does not let an earlier dated union's later child end this marriage", () => {
		expect(
			divorced(
				[
					husband({ fams: ["F1", "F2"] }),
					wife(),
					other(),
					{ id: "C", sex: "F", famc: ["F2"], birt: "1 JAN 1995" },
				],
				[
					{ id: "F1", husb: "H", wife: "W", marr: "1 JAN 1990" },
					{
						id: "F2",
						husb: "H",
						wife: "O",
						marr: "1 JAN 1980",
						chil: ["C"],
					},
				]
			)
		).toBe(false);
	});

	it("does not treat a wedding on the same day as a later marriage", () => {
		expect(
			divorced(
				[husband({ fams: ["F1", "F2"] }), wife(), other()],
				[
					{ id: "F1", husb: "H", wife: "W", marr: "1 JAN 1990" },
					{ id: "F2", husb: "H", wife: "O", marr: "1 JAN 1990" },
				]
			)
		).toBe(false);
	});

	it("does not treat a missing partner or a child with no concrete birth as a later union", () => {
		expect(
			divorced(
				[
					husband({ fams: ["F1", "F2"] }),
					wife(),
					{ id: "C", sex: "F", famc: ["F2"], birt: "1 JAN 2000" },
				],
				[
					{ id: "F1", husb: "H", wife: "W", marr: "1 JAN 1990" },
					{ id: "F2", husb: "H", chil: ["C"] },
				]
			)
		).toBe(false);
		expect(
			divorced(
				[
					husband({ fams: ["F1", "F2"] }),
					wife(),
					other(),
					{ id: "C", sex: "F", famc: ["F2"], birt: "ABT 2000" },
				],
				[
					{ id: "F1", husb: "H", wife: "W", marr: "1 JAN 1990" },
					{ id: "F2", husb: "H", wife: "O", chil: ["C"] },
				]
			)
		).toBe(false);
		expect(
			divorced(
				[
					husband({ fams: ["F1", "F2"] }),
					wife(),
					other(),
					{ id: "C", sex: "F", famc: ["F2"] },
				],
				[
					{ id: "F1", husb: "H", wife: "W", marr: "1 JAN 1990" },
					{ id: "F2", husb: "H", wife: "O", chil: ["C"] },
				]
			)
		).toBe(false);
	});

	it("marks a divorce for a later exclusive child, including when this marriage already had one", () => {
		const people: PersonSpec[] = [
			husband({ fams: ["F1", "F2"] }),
			wife(),
			other(),
			{ id: "A", sex: "M", famc: ["F1"], birt: "1 JAN 1991" },
			{ id: "B", sex: "F", famc: ["F2"], birt: "1 JAN 2000" },
		];
		expect(
			divorced(people, [
				{ id: "F1", husb: "H", wife: "W", marr: "1 JAN 1990", chil: ["A"] },
				{ id: "F2", husb: "H", wife: "O", chil: ["B"] },
			])
		).toBe(true);
		expect(
			divorced(
				[
					husband({ fams: ["F1", "F2"] }),
					wife(),
					other(),
					{ id: "A", sex: "M", famc: ["F1"] },
					{ id: "B", sex: "F", famc: ["F2"], birt: "1 JAN 2000" },
				],
				[
					{ id: "F1", husb: "H", wife: "W", marr: "1 JAN 1990", chil: ["A"] },
					{ id: "F2", husb: "H", wife: "O", chil: ["B"] },
				]
			)
		).toBe(true);
	});

	it("does not mark a divorce when a child of this marriage is born after the other union", () => {
		expect(
			divorced(
				[
					husband({ fams: ["F1", "F2"] }),
					wife(),
					other(),
					{ id: "A", sex: "M", famc: ["F1"], birt: "1 JAN 2005" },
					{ id: "B", sex: "F", famc: ["F2"], birt: "1 JAN 2000" },
				],
				[
					{ id: "F1", husb: "H", wife: "W", marr: "1 JAN 1990", chil: ["A"] },
					{ id: "F2", husb: "H", wife: "O", chil: ["B"] },
				]
			)
		).toBe(false);
		expect(
			divorced(
				[
					husband({ fams: ["F1", "F2"] }),
					wife(),
					other(),
					{ id: "A", sex: "M", famc: ["F1"], birt: "1 AUG 2000" },
				],
				[
					{ id: "F1", husb: "H", wife: "W", marr: "1 JAN 1990", chil: ["A"] },
					{ id: "F2", husb: "H", wife: "O", marr: "1 JUN 2000" },
				]
			)
		).toBe(false);
	});

	it("still marks a dated remarriage when this marriage's own child is earlier", () => {
		expect(
			divorced(
				[
					husband({ fams: ["F1", "F2"] }),
					wife(),
					other(),
					{ id: "A", sex: "M", famc: ["F1"], birt: "1 JAN 1991" },
				],
				[
					{ id: "F1", husb: "H", wife: "W", marr: "1 JAN 1990", chil: ["A"] },
					{ id: "F2", husb: "H", wife: "O", marr: "1 JAN 2000" },
				]
			)
		).toBe(true);
	});

	it("does not treat a child of both unions as the later union, even as a stepchild", () => {
		expect(
			divorced(
				[
					husband(),
					wife({ fams: ["F1", "F2"] }),
					{ id: "P", sex: "M", fams: ["F2"] },
					{ id: "A", sex: "F", famc: ["F1", "F2"], birt: "10 JUN 1959" },
				],
				[
					{
						id: "F1",
						husb: "H",
						wife: "W",
						marr: "11 JAN 1958",
						chil: [{ id: "A", frel: "step" }],
					},
					{ id: "F2", husb: "P", wife: "W", lines: ["1 _SREL partner"], chil: ["A"] },
				]
			)
		).toBe(false);
	});

	it("compares this marriage's own child with the exclusive later child, not the shared one", () => {
		const people: PersonSpec[] = [
			husband(),
			wife({ fams: ["F1", "F2"] }),
			{ id: "P", sex: "M", fams: ["F2"] },
			{ id: "A", sex: "F", famc: ["F1", "F2"], birt: "10 JUN 1959" },
			{ id: "C", sex: "M", famc: ["F2"], birt: "1 JAN 1970" },
		];
		const earlierOwn: PersonSpec = {
			id: "B",
			sex: "F",
			famc: ["F1"],
			birt: "30 SEP 1962",
		};
		const laterOwn: PersonSpec = {
			id: "B",
			sex: "F",
			famc: ["F1"],
			birt: "1 JAN 1972",
		};
		const families = (
			own: "B" | undefined
		): FamilySpec[] => [
			{
				id: "F1",
				husb: "H",
				wife: "W",
				marr: "11 JAN 1958",
				chil: own ? ["A", own] : ["A"],
			},
			{ id: "F2", husb: "P", wife: "W", chil: ["A", "C"] },
		];
		expect(divorced([...people, earlierOwn], families("B"))).toBe(true);
		expect(divorced([...people, laterOwn], families("B"))).toBe(false);
	});

	it("does not call widowhood a divorce", () => {
		expect(
			divorced(
				[
					husband({ fams: ["F1", "F2"], deat: "1 JAN 1995" }),
					wife(),
					other(),
				],
				[
					{ id: "F1", husb: "H", wife: "W", marr: "1 JAN 1990" },
					{ id: "F2", husb: "H", wife: "O", marr: "1 JAN 1996" },
				]
			)
		).toBe(false);
		expect(
			divorced(
				[husband({ fams: ["F1", "F2"], deat: "Y" }), wife(), other()],
				[
					{ id: "F1", husb: "H", wife: "W", marr: "1 JAN 1990" },
					{ id: "F2", husb: "H", wife: "O", marr: "1 JAN 1996" },
				]
			)
		).toBe(false);
		expect(
			divorced(
				[
					husband({ fams: ["F1", "F2"], deat: "ABT 1995" }),
					wife(),
					other(),
				],
				[
					{ id: "F1", husb: "H", wife: "W", marr: "1 JAN 1990" },
					{ id: "F2", husb: "H", wife: "O", marr: "1 JAN 1996" },
				]
			)
		).toBe(false);
	});

	it("still marks a divorce when the death is strictly after the later wedding", () => {
		expect(
			divorced(
				[
					husband({ fams: ["F1", "F2"], deat: "1 JAN 1999" }),
					wife(),
					other(),
				],
				[
					{ id: "F1", husb: "H", wife: "W", marr: "1 JAN 1990" },
					{ id: "F2", husb: "H", wife: "O", marr: "1 JAN 1996" },
				]
			)
		).toBe(true);
	});

	it("keeps an explicit DIV even when a spouse died first", () => {
		expect(
			divorced(
				[husband({ deat: "1 JAN 1995" }), wife()],
				[
					{
						id: "F1",
						husb: "H",
						wife: "W",
						marr: "1 JAN 1990",
						div: "1 JAN 1996",
					},
				]
			)
		).toBe(true);
	});

	it("does not let one spouse's affair hide the other's later marriage", () => {
		expect(
			divorced(
				[
					husband({ fams: ["F1", "F3"] }),
					wife({ fams: ["F1", "F2"] }),
					{ id: "P", sex: "M", fams: ["F2"] },
					{ id: "S", sex: "F", fams: ["F3"] },
					{ id: "A", sex: "F", famc: ["F1", "F2"], birt: "1 JAN 1991" },
				],
				[
					{ id: "F1", husb: "H", wife: "W", marr: "1 JAN 1990", chil: ["A"] },
					{ id: "F2", husb: "P", wife: "W", chil: ["A"] },
					{ id: "F3", husb: "H", wife: "S", marr: "1 JAN 1995" },
				]
			)
		).toBe(true);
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
