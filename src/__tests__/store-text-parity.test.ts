/**
 * Connected store hydration must match a plain text parse for the same file:
 * same persist object and same rewriting serializer output.
 *
 * Clean `toGedcom()` on a store session is intentionally byte-identical to the
 * imported file (source slices) — that is covered in store-roundtrip.test.ts.
 */

import { readFileSync } from "fs";
import { dirname, resolve } from "path";
import { fileURLToPath } from "url";

import GedcomTree from "../index";
import { resetSharedMemoryStore } from "../store/memory-store";

const __dirname = dirname(fileURLToPath(import.meta.url));

const fixture = (name: string) =>
	readFileSync(resolve(__dirname, "mocks/store", name), "utf8");

const fixtureBinary = (name: string) => {
	const buf = readFileSync(resolve(__dirname, "mocks/store", name));
	if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
		return "\uFEFF" + buf.slice(3).toString("utf8");
	}
	return buf.toString("utf8");
};

type Gedcom = NonNullable<ReturnType<typeof GedcomTree.parse>["gedcom"]>;

const persistObject = (gedcom: Gedcom) =>
	gedcom.toObject(undefined, { persist: true });

describe("GEDCOM store ↔ text parse parity", () => {
	beforeEach(() => {
		resetSharedMemoryStore();
	});

	const cases = [
		"roundtrip-551.ged",
		"roundtrip-crlf.ged",
		"roundtrip-bom.ged",
		"roundtrip-conc-cont.ged",
		"roundtrip-no-nl.ged",
		"roundtrip-custom.ged",
		"roundtrip-gedcom7.ged",
		"roundtrip-blanks.ged",
	];

	it.each(cases)(
		"toObject(persist) matches text parse after open (%s)",
		async (name) => {
			const imported = name.includes("bom")
				? fixtureBinary(name)
				: fixture(name);
			const { gedcom: fromText } = GedcomTree.parse(imported);
			expect(fromText).toBeTruthy();

			const connection = `memory://parity-${name}`;
			await GedcomTree.parse(imported, { connection });
			GedcomTree.close(connection);
			const { gedcom: fromStore } = await GedcomTree.open(connection);

			expect(persistObject(fromStore)).toEqual(persistObject(fromText!));
		}
	);

	it("indi / fam accessors match after open", async () => {
		const imported = fixture("roundtrip-551.ged");
		const { gedcom: fromText } = GedcomTree.parse(imported);
		const connection = "memory://parity-accessors";
		await GedcomTree.parse(imported, { connection });
		GedcomTree.close(connection);
		const { gedcom: fromStore } = await GedcomTree.open(connection);

		expect(fromStore.indis()?.length).toBe(fromText!.indis()?.length);
		expect(fromStore.fams()?.length).toBe(fromText!.fams()?.length);
		expect(fromStore.indi("@I1@")?.toName()).toBe(
			fromText!.indi("@I1@")?.toName()
		);
		expect(fromStore.fam("@F1@")?.getChildren()?.length).toBe(
			fromText!.fam("@F1@")?.getChildren()?.length
		);
	});

	it("DATE originalValue survives open (no 1→01 rewrite)", async () => {
		const imported = fixture("roundtrip-551.ged");
		const { gedcom: fromText } = GedcomTree.parse(imported);
		const textDate = fromText!.indi("@I1@")?.get("BIRT")?.get("DATE");
		expect(textDate?.originalValue).toBe("1 JAN 1900");

		const connection = "memory://parity-date";
		await GedcomTree.parse(imported, { connection });
		GedcomTree.close(connection);
		const { gedcom: fromStore } = await GedcomTree.open(connection);
		const storeDate = fromStore.indi("@I1@")?.get("BIRT")?.get("DATE");
		expect(storeDate?.originalValue).toBe(textDate?.originalValue);
	});
});
