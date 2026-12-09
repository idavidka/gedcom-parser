import GedcomTree from "..";
import { getLivingYears } from "../factories/living-years";
import { type IndiKey } from "../types/types";
import { Indi, type IndiType } from "../classes";
import { textFileLoader, createPersonIdGetter } from "./test-utils";

const mock = textFileLoader("src/__tests__/mocks/mock.ged");

const persons = {
	JI2: "@I200015401409",
	NB1: "@I200015400760",
	DI1: "@I38561572439",
	ESz1: "@I38561572440",
	HL1: "@I38561572453",
	HM1: "@I38561572549",
	RN1: "@I38561572572",
	AN1: "@I38561572578",
	CN1: "@I38561572582",
	GB1: "@I200015402448",
	GB2: "@I200015402368",
	EV1: "@I202500670319",

	VP1: "@I38561572634@",
	ISz1: "@I38561572877@",
	ESz2: "@I38561572548@",
	LI1: "@I38561572441@",
	ASz1: "@I38561573009@",
	AB1: "@I202523035548@",
	MN1: "@I202524394832@",
	ZsE1: "@I38561572455@",
	JSz1: "@I38561572452@",
};

type Person = keyof typeof persons;
const getPersonId = createPersonIdGetter(persons);

describe("Individual (INDI) Class Functionality", () => {
	describe("Individual Object Creation", () => {
		it("should return with a new Common", () => {
			const { gedcom: testGedcom } = GedcomTree.parse(mock);

			expect(testGedcom.indi(1)).toBeInstanceOf(Indi);
		});
	});

	describe("Kinship Relationships", () => {
		const { gedcom: g } = GedcomTree.parse(mock);

		const indis = Object.keys(persons).reduce<
			Partial<Record<Person, IndiType>>
		>((acc, id) => {
			acc[id as Person] = g.indi(getPersonId(id as Person));

			return acc;
		}, {});

		describe("DI1", () => {
			it("should be JI2's father", () => {
				expect(indis.DI1?.kinship(indis.JI2)).toEqual("daughter");
				expect(indis.JI2?.kinship(indis.DI1)).toEqual("father");
			});

			it("should be ESz1's son", () => {
				expect(indis.DI1?.kinship(indis.ESz1)).toEqual("mother");
				expect(indis.ESz1?.kinship(indis.DI1)).toEqual("son");
			});

			it("should be HL1's grandson", () => {
				expect(indis.DI1?.kinship(indis.HL1)).toEqual("grandmother");
				expect(indis.HL1?.kinship(indis.DI1)).toEqual("grandson");
			});

			it("should be GB2's son-in-law", () => {
				expect(indis.DI1?.kinship(indis.GB2)).toEqual("father-in-law");
				expect(indis.GB2?.kinship(indis.DI1)).toEqual("son-in-law");
			});

			it("should be NB1's husband", () => {
				expect(indis.DI1?.kinship(indis.NB1, false)).toEqual("wife");
				expect(indis.DI1?.kinship(indis.NB1, true)).toEqual(
					"D L's wife"
				);
				expect(indis.DI1?.kinship(indis.NB1, false, "hu")).toEqual(
					"feleség"
				);
				expect(indis.DI1?.kinship(indis.NB1, true, "hu")).toEqual(
					"D L felesége"
				);

				expect(indis.NB1?.kinship(indis.DI1)).toEqual("husband");
			});

			it("should be GB1's brother-in-law", () => {
				expect(indis.DI1?.kinship(indis.GB1)).toEqual("brother-in-law");
				expect(indis.GB1?.kinship(indis.DI1)).toEqual("brother-in-law");
			});

			it("should be husband of EV1's great-granddaughter", () => {
				expect(indis.DI1?.kinship(indis.EV1)).toEqual(
					"great-grandmother of wife"
				);
				expect(indis.EV1?.kinship(indis.DI1)).toEqual(
					"husband of great-granddaughter"
				);
			});

			it("should be husband of VP1's 3rd cousin", () => {
				expect(indis.DI1?.kinship(indis.VP1)).toEqual("3rd cousin");
				expect(indis.VP1?.kinship(indis.DI1)).toEqual("3rd cousin");
			});

			it("should be Illés Szabós's grandnephew", () => {
				expect(indis.DI1?.kinship(indis.ISz1)).toEqual("great-uncle");

				expect(indis.ISz1?.kinship(indis.DI1)).toEqual("grandnephew");
			});

			it("should be ZsE1' half-brother", () => {
				expect(indis.DI1?.kinship(indis.ZsE1)).toEqual("half-brother");

				expect(indis.ZsE1?.kinship(indis.DI1)).toEqual("half-brother");
			});

			it("should be MN1's 7th cousin 1x removed", () => {
				expect(indis.DI1?.kinship(indis.MN1)).toEqual(
					"half 7th cousin 1x removed"
				);

				expect(indis.MN1?.kinship(indis.DI1)).toEqual(
					"half 7th cousin 1x removed"
				);
			});

			it("should be Mark MN1's 1st cousin 2x removed", () => {
				expect(indis.DI1?.kinship(indis.ASz1)).toEqual(
					"1st cousin 2x removed"
				);

				expect(indis.ASz1?.kinship(indis.DI1)).toEqual(
					"1st cousin 2x removed"
				);
			});

			it("should be ESz2's nephew", () => {
				expect(indis.DI1?.kinship(indis.ESz2)).toEqual("aunt");

				expect(indis.ESz2?.kinship(indis.DI1)).toEqual("nephew");
			});

			it("should be JSz1's grandson", () => {
				expect(indis.DI1?.kinship(indis.JSz1)).toEqual("grandfather");

				expect(indis.JSz1?.kinship(indis.DI1)).toEqual("grandson");
			});
		});

		describe("NB1", () => {
			it("should be GB1's sister", () => {
				expect(indis.NB1?.kinship(indis.GB1)).toEqual("brother");

				expect(indis.GB1?.kinship(indis.NB1)).toEqual("sister");
			});

			it("should be ESz1's daughter-in-law", () => {
				expect(indis.NB1?.kinship(indis.ESz1)).toEqual("mother-in-law");

				expect(indis.ESz1?.kinship(indis.NB1)).toEqual(
					"daughter-in-law"
				);
			});

			it("should be wife of Illés Szabós's grandnephew", () => {
				expect(indis.NB1?.kinship(indis.ISz1)).toEqual(
					"great-uncle of husband"
				);

				expect(indis.ISz1?.kinship(indis.NB1)).toEqual(
					"wife of grandnephew"
				);
			});

			it("should be ZsE1' sister-in-law", () => {
				expect(indis.NB1?.kinship(indis.ZsE1)).toEqual(
					"brother-in-law"
				);

				expect(indis.ZsE1?.kinship(indis.NB1)).toEqual("sister-in-law");
			});

			it("should be wife of AB1' great-grandson", () => {
				expect(indis.NB1?.kinship(indis.AB1)).toEqual(
					"3rd great-grandmother of husband"
				);

				expect(indis.AB1?.kinship(indis.NB1)).toEqual(
					"wife of 3rd great-grandson"
				);
			});
		});
	});

	describe("isLiving", () => {
		it("ignores a birth date that has no year", () => {
			const raw = `0 HEAD
1 GEDC
2 VERS 5.5.1
0 @I1@ INDI
1 NAME Felix /Nideggen/
1 SEX M
1 FAMS @F1@
0 @I2@ INDI
1 NAME Mathias /Nideggen/
1 FAMC @F1@
1 BIRT
2 DATE 11 Oct
0 @I3@ INDI
1 NAME Anna /Nideggen/
1 FAMC @F1@
1 BIRT
2 DATE 24 May
0 @I4@ INDI
1 NAME Elisabeth /Nideggen/
1 FAMC @F1@
1 BIRT
2 DATE 7 Jan 1800
0 @F1@ FAM
1 HUSB @I1@
1 CHIL @I2@
1 CHIL @I3@
1 CHIL @I4@
0 TRLR
`;
			const { gedcom } = GedcomTree.parse(raw);
			expect(gedcom.indi("@I1@" as IndiKey)?.isLiving()).toBe(false);
		});

		it("treats a parent as dead when a child married outside the limit", () => {
			const raw = `0 HEAD
1 GEDC
2 VERS 5.5.1
0 @I1@ INDI
1 NAME Nicolas /Reichstätter/
1 SEX M
1 FAMS @F1@
0 @I2@ INDI
1 NAME Franz /Reichstätter/
1 SEX M
1 FAMC @F1@
1 FAMS @F2@
1 BIRT
2 PLAC Landskron
0 @F1@ FAM
1 HUSB @I1@
1 CHIL @I2@
0 @F2@ FAM
1 HUSB @I2@
1 MARR
2 DATE Jan 1763
0 TRLR
`;
			const { gedcom } = GedcomTree.parse(raw);
			expect(gedcom.indi("@I1@" as IndiKey)?.isLiving()).toBe(false);
			expect(gedcom.indi("@I2@" as IndiKey)?.isLiving()).toBe(false);
		});

		it("treats a parent as dead when a child died outside the limit", () => {
			const raw = `0 HEAD
1 GEDC
2 VERS 5.5.1
0 @I1@ INDI
1 NAME Nicolas /Reichstätter/
1 SEX M
1 FAMS @F1@
0 @I2@ INDI
1 NAME Franz /Reichstätter/
1 SEX M
1 FAMC @F1@
1 DEAT
2 DATE 12 Mar 1800
0 @F1@ FAM
1 HUSB @I1@
1 CHIL @I2@
0 TRLR
`;
			const { gedcom } = GedcomTree.parse(raw);
			expect(gedcom.indi("@I1@" as IndiKey)?.isLiving()).toBe(false);
			expect(gedcom.indi("@I2@" as IndiKey)?.isLiving()).toBe(false);
		});

		it("uses the years argument and leaves the parser default", () => {
			const year = new Date().getFullYear() - 10;
			const raw = `0 HEAD
1 GEDC
2 VERS 5.5.1
0 @I1@ INDI
1 NAME Ada /Lovelace/
1 BIRT
2 DATE 1 JAN ${year}
0 TRLR
`;
			const { gedcom } = GedcomTree.parse(raw);
			const previous = getLivingYears();
			const indi = gedcom.indi("@I1@" as IndiKey);
			expect(indi?.isLiving(5)).toBe(false);
			expect(indi?.isLiving(20)).toBe(true);
			expect(getLivingYears()).toBe(previous);
		});
	});
});
