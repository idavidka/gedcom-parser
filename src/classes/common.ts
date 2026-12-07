import { get, set, uniqBy, unset } from "lodash-es";

import { ID_GETTER_REG, ID_REG, ORIG_HEAD_TAG } from "../constants/constants";
import type { ConvertOptions } from "../interfaces/common";
import type ICommon from "../interfaces/common";
import type IObje from "../interfaces/obje";
import type { Tag, IdType, MultiTag, ObjeKey, ListTag } from "../types/types";
import { isGedcomTrailerTag } from "../utils/gedcom-trailer";
import {
	ANCESTRY_TREE_MEDIA_NAMESPACE,
	ancestryMediaFileUrl,
	isAncestryOriginObje,
	parseAncestryNamespaceFromUrl,
} from "../utils/media-utils";

import type { GedComType } from "./gedcom";
import { List } from "./list";

// import GedcomTree from "../../../utils/parser";

/**
 * Connected store sessions register a dirty callback keyed by the root GedCom.
 * Nested set/assign/remove walk `_gedcom` so kinship stays sync and IDB is not
 * touched from the trap.
 */
const storeDirtyByGedcom = new WeakMap<object, (node: Common) => void>();
const storeDeleteByGedcom = new WeakMap<object, (id: string) => void>();

/** Level-0 record tags that live in `@@INDI` / `@@FAM` / … lists. */
const LEVEL0_RECORD_TYPES = new Set([
	"INDI",
	"FAM",
	"OBJE",
	"SOUR",
	"REPO",
	"SUBM",
	"NOTE",
	"SNOTE",
]);

export const registerStoreDirtyHandler = (
	gedcom: object,
	handler: ((node: Common) => void) | undefined
) => {
	if (handler) {
		storeDirtyByGedcom.set(gedcom, handler);
	} else {
		storeDirtyByGedcom.delete(gedcom);
	}
};

/**
 * Connected store sessions register a delete callback for top-level list
 * removals (`indis().removeItem`, `fams().removeItem`, …).
 */
export const registerStoreDeleteHandler = (
	gedcom: object,
	handler: ((id: string) => void) | undefined
) => {
	if (handler) {
		storeDeleteByGedcom.set(gedcom, handler);
	} else {
		storeDeleteByGedcom.delete(gedcom);
	}
};

const notifyStoreDirty = (node: Common) => {
	const gedcom = node.getGedcom?.() ?? (node as unknown as object);
	const handler = storeDirtyByGedcom.get(gedcom as object);
	handler?.(node);
};

/** Notify the store that a level-0 record was removed from its list. */
export const notifyStoreDeleted = (node: Common) => {
	const type = node.type;
	const id = node.id;
	if (!id || !type || !LEVEL0_RECORD_TYPES.has(type)) {
		return;
	}
	const gedcom = node.getGedcom?.();
	if (!gedcom) {
		return;
	}
	const handler = storeDeleteByGedcom.get(gedcom as object);
	handler?.(String(id).replace(/@/g, ""));
};

export class Common<T = string, I extends IdType = IdType> implements ICommon<
	T,
	I
> {
	protected _gedcom?: GedComType;
	protected _value?: T;
	protected _id?: I;
	protected _main?: Common;
	protected _parent?: Common;
	protected _uniqueId?: string | undefined;
	protected _type?: MultiTag;
	protected _refs?: List;

	isListable = true;
	refType?: MultiTag;
	cloneOf?: string;
	clonedBy?: string;

	constructor(gedcom?: GedComType, id?: I, main?: Common, parent?: Common) {
		this._gedcom = gedcom;
		this._main = main;
		this._parent = parent;

		this.initUniqueId();

		if (id) {
			this._id = id;
		} else {
			delete this._id;
		}
	}

	set type(type: MultiTag | undefined) {
		if (type) {
			this.uniqueId = this.uniqueId?.replace(/^[^:]+/, `~${type}`);
		}
		this._type = type;
	}

	get type(): MultiTag | undefined {
		return this._type;
	}

	initUniqueId() {
		if (this._gedcom) {
			this.uniqueId = `~Common:${this._gedcom.refcount++}`;
		}
	}

	set uniqueId(id: string | undefined) {
		const currentId = this._uniqueId;
		if (this._gedcom?.reflist && id) {
			this._uniqueId = id;
			if (currentId && this._gedcom.reflist[currentId]) {
				delete this._gedcom.reflist[currentId];
			}
			this._gedcom.reflist[id] = this as Common;
		}
	}

	get uniqueId(): string | undefined {
		return this._uniqueId;
	}

	set id(id: I | undefined) {
		this._id = idGetter(id);
	}

	get id() {
		return idGetter(this._id);
	}

	set value(value: T | undefined) {
		this._value = value;
	}

	get value() {
		return this._value;
	}

	/**
	 * Set the gedcom reference for this object
	 * @param gedcom - The GedComType to set as the gedcom reference
	 */
	setGedcom(gedcom: GedComType): void {
		this._gedcom = gedcom;
	}

	// avoid to override
	get originalValue() {
		return this._value;
	}

	get ref(): Common<T, I> | undefined {
		if (
			typeof this.value === "string" &&
			isId(this.value) &&
			this.refType
		) {
			return this._gedcom?.[getListTag(this.refType!)]?.item(
				// eslint-disable-next-line @typescript-eslint/no-explicit-any
				this.value as any
			) as Common<T, I> | undefined;
		}

		return this as Common<T, I>;
	}

	get main() {
		return this._main;
	}

	get parent() {
		return this._parent;
	}

	addRef(refNode: Common) {
		if (
			typeof refNode.value === "string" &&
			isId(refNode.value) &&
			refNode.refType
		) {
			if (!this._refs) {
				this._refs = new List();
			}

			this._refs.item(refNode.value, refNode);
		}
	}

	getRefs() {
		return this._refs;
	}

	exportValue() {
		return this.value;
	}

	removeValue() {
		delete this._value;
	}

	set<T extends Common | List = Common>(name: MultiTag, value: T | string) {
		if (isGedcomTrailerTag(name)) {
			return undefined;
		}

		if (typeof value === "string") {
			const usedValue = createCommon(this._gedcom, undefined, this.main);
			usedValue.value = value as string;

			set(this, name, usedValue);
		} else {
			set(this, name, value);
		}
		notifyStoreDirty(this);
		return get(this, name) as T | undefined;
	}

	assign<T extends Common | List = Common>(
		name: MultiTag,
		value: T,
		unique = false
	) {
		if (isGedcomTrailerTag(name)) {
			return undefined;
		}
		let curValue = this.get<List>(name);
		if (curValue?.isListable) {
			if (curValue instanceof Common) {
				curValue = new List().concat({ ...[curValue] });

				this.set(name, curValue);
			}

			const values = [
				...curValue.values(),
				...(value instanceof List ? value.values() : [value]),
			];

			curValue.concat({
				...(!unique
					? values
					: uniqBy(values, (value) =>
							value instanceof Common ? value?.value : undefined
						)),
			});
		} else {
			this.set(name, value);
		}
		notifyStoreDirty(this);
		return get(this, name) as T | undefined;
	}

	get<T extends Common | List = Common>(name: MultiTag) {
		if (!name.includes(".")) {
			return get(this, name) as T | undefined;
		}

		const nameParts = name.split(".") as Tag[];
		// eslint-disable-next-line @typescript-eslint/no-this-alias
		let last: T | List | undefined = this as unknown as T;

		for (const part of nameParts) {
			const indexPart = Number(part);
			const itemIndex = part.match(/items\[(?<itemIndex>\d+)\]/)?.groups
				?.itemIndex;
			const itemId = part.match(/items\[(?<itemId>@[A-Z]+\d+@)\]/)?.groups
				?.itemId;
			const usedPart = itemId || itemIndex;
			if (last instanceof List) {
				if (!isNaN(indexPart)) {
					last = last.index(indexPart) as T | List | undefined;
				} else {
					if (usedPart) {
						last = last.item(usedPart as IdType) as
							T | List | undefined;
					} else {
						last = last?.index(0)?.get(part) as
							T | List | undefined;
					}
				}
			} else {
				const usedIndex = Number(itemIndex ?? indexPart);
				if (!isNaN(usedIndex)) {
					last = last?.toList().index(usedIndex) as
						T | List | undefined;
				} else {
					last = last?.get((itemId ?? part) as MultiTag) as
						T | List | undefined;
				}
			}

			if (!last) {
				break;
			}
		}

		return last as T;
	}

	remove(name: MultiTag) {
		unset(this, name);
		notifyStoreDirty(this);
	}

	getGedcom() {
		return this._gedcom;
	}

	getIf<T extends Common | List = Common>(
		name: MultiTag,
		condition: string,
		name2: MultiTag
	) {
		const nameParts = name.split(".");
		const name2Parts = name2.split(".");

		if (nameParts.length !== name2Parts.length) {
			throw new Error("Tag pathes must be of the same depth");
		}

		if (nameParts.length > 1 && nameParts[0] !== name2Parts[0]) {
			throw new Error("Final tags must be siblings");
		}

		const valueCommon = this.get<T>(name);

		if (valueCommon instanceof Common) {
			return valueCommon?.toValue() !== condition
				? undefined
				: this.get<T>(name2);
		}

		const valueCommon2 = this.get<T>(name2)?.toList();
		const ifList = new List();

		valueCommon?.forEach((item, key) => {
			const pair = valueCommon2?.item(key);

			ifList.item(key, item?.toValue() !== condition ? undefined : pair);
		});

		return ifList as T;
	}

	toString() {
		return this.value?.toString() || "";
	}

	toValue() {
		return this.value;
	}

	toProp(tag: MultiTag) {
		const prop = this.get(tag);

		return prop as Common<T, I> | undefined;
	}

	toList() {
		return new List().concat(
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			this.id ? { [this.id]: this } : ({ ...[this] } as any)
		);
	}

	index(i: number) {
		return this.toList()?.index(i);
	}

	toValueList() {
		return new List().concat(
			this.value
				? { [this.value as IdType]: this }
				: // eslint-disable-next-line @typescript-eslint/no-explicit-any
					({ ...[this] } as any)
		);
	}

	private standardizeObject(tag?: MultiTag, options?: ConvertOptions) {
		if (
			tag === "OBJE" &&
			options?.obje?.standardize &&
			"standardizeMedia" in this
		) {
			const standardize = this.standardizeMedia as (
				n?: string | number,
				o?: boolean,
				urlGetter?: (
					namespace?: string | number,
					imgId?: string
				) => string | undefined,
				gedcomVersion?: string
			) => Common<string, ObjeKey> & IObje;
			return standardize.call(
				this,
				options.obje.namespace,
				options.obje.override,
				this.isAncestry() ? ancestryMediaFileUrl : undefined,
				options.gedcomVersion
			);
		}
	}

	toJson(tag?: MultiTag, options?: ConvertOptions) {
		const json = this.toObject(tag, options);

		return JSON.stringify(json);
	}

	toObject(tag?: MultiTag, options?: ConvertOptions) {
		this.standardizeObject(tag, options);
		const validKeys = getValidKeys(this);
		let json: Record<
			string,
			| string
			| undefined
			| ({ value?: string } & Record<string, unknown>)
			| Array<
					| string
					| undefined
					| ({ value?: string } & Record<string, unknown>)
			  >
		> = {};

		validKeys.forEach((key) => {
			if (
				options?.persist &&
				(key === "DAY" || key === "MONTH" || key === "YEAR")
			) {
				return;
			}
			if (key === "id" && this.id !== undefined) {
				json.id = this.id as string;
			} else if (key === "_id" && this._id !== undefined) {
				json.id = this._id as string;
			} else if (key === "value" && this.value !== undefined) {
				json.value = this.value as string;
			} else if (key === "_value" && this._value !== undefined) {
				json.value = this._value as string;
			} else {
				const validKey = key as MultiTag;
				const prop = this.get<Common | List>(validKey);
				if (typeof prop?.toObject === "function") {
					if (prop instanceof Common) {
						json[validKey] = prop.toObject(validKey, options);
					} else if (prop instanceof List) {
						json = {
							...json,
							...prop.toObject(validKey, options),
						};
					}
				}
			}
		});

		return json;
	}

	merge(other: Common<T, I>, override = false, avoidKeys: MultiTag[] = []) {
		if (!other) {
			return this;
		}

		const validKeys = getValidKeys(other);

		validKeys.forEach((validKey) => {
			if (avoidKeys.includes(validKey as MultiTag)) {
				return;
			}

			const current = this.get<Common | List>(validKey as MultiTag);
			const mergeValue = other.get<Common | List>(validKey as MultiTag);
			if (mergeValue) {
				if (current instanceof Common && !current.isListable) {
					if (override) {
						this.set(validKey as MultiTag, mergeValue);
					}
				} else if (
					current instanceof Common ||
					current instanceof List
				) {
					this.assign(validKey as MultiTag, mergeValue, true);
				} else if (
					!current ||
					(override && validKey !== "id" && validKey !== "_id")
				) {
					this.set(validKey as MultiTag, mergeValue);
				}
			}
		});

		return this;
	}

	clone(newId = false, avoidKeys: MultiTag[] = []) {
		const ctor = this.constructor as {
			new (
				gedcom?: GedComType,
				id?: I,
				main?: Common,
				parent?: Common
			): Common<T, I>;
		};
		const instance = new ctor(
			this._gedcom,
			this._id,
			this._main,
			this._parent
		);

		if (newId && this._id) {
			instance.id = `IFT${this._id.replace(/[^0-9]/g, "")}` as I;
		}

		const cloned = createProxy(instance);
		cloned.merge(this, true, avoidKeys);

		return cloned;
	}

	// fromGedcom<T = typeof this>(value: string) {
	fromGedcom(_value: string) {
		// Object.assign(this, GedcomTree.parse(value) as T);
	}

	toGedcom(tag?: MultiTag, level = 0, options?: ConvertOptions) {
		const gedcom = this.toGedcomLines(tag, level, options);

		return gedcom.join("\n");
	}

	toGedcomLines(tag?: MultiTag, level = 0, options?: ConvertOptions) {
		if (!enterGedcomExport(this)) {
			return skippedGedcomExportLines(this, level);
		}
		try {
			this.standardizeObject(tag, options);
			const validKeys = getValidKeys(this);
			const gedcom: string[] = [];
			const isGedcom7Export = options?.gedcomVersion === "7.0";

			validKeys.forEach((key) => {
				const validKey = key as MultiTag;
				// GEDCOM 7 dropped CONC; payloads must already be folded / use CONT.
				if (isGedcom7Export && validKey === "CONC") {
					return;
				}
				const prop = this.get<Common | List>(validKey);
				if (typeof prop?.toGedcomLines === "function") {
					if (prop instanceof Common) {
						const value = prop.exportValue() as string | undefined;
						gedcom.push(
							`${level} ${validKey}${value ? ` ${value}` : ""}`
						);
						appendGedcomLines(
							gedcom,
							prop.toGedcomLines(validKey, level + 1, options)
						);
					} else if (prop instanceof List) {
						appendGedcomLines(
							gedcom,
							prop.toGedcomLines(validKey, level, options)
						);
					}
				}
			});

			return gedcom;
		} finally {
			leaveGedcomExport(this);
		}
	}

	getHeadRecord() {
		return (get(this, "HEAD") || get(this.getGedcom(), "HEAD")) as
			Common | undefined;
	}

	private unwrapHeadRecord(node: unknown): Common | undefined {
		if (!node) {
			return undefined;
		}

		const common =
			node instanceof List
				? (node.index(0) as Common | undefined)
				: (node as Common);
		if (!common || typeof common.get !== "function") {
			return undefined;
		}

		const nested = common.get("HEAD");
		if (nested instanceof List) {
			return (nested.index(0) as Common | undefined) ?? common;
		}
		if (nested instanceof Common) {
			return nested;
		}

		return common;
	}

	getOriginalHeadRecord() {
		return (
			this.unwrapHeadRecord(get(this, ORIG_HEAD_TAG)) ||
			this.unwrapHeadRecord(get(this.getGedcom(), ORIG_HEAD_TAG)) ||
			this.unwrapHeadRecord(get(this.getHeadRecord(), ORIG_HEAD_TAG))
		);
	}

	getSourceHeads() {
		const heads = [this.getOriginalHeadRecord(), this.getHeadRecord()];
		return heads.filter((head, index): head is Common => {
			return Boolean(head && heads.indexOf(head) === index);
		});
	}

	private sourceHeadField(head: Common, path: string): unknown {
		const normalized = path.endsWith(".value")
			? path.slice(0, -".value".length)
			: path;
		const node = head.get(normalized as MultiTag);
		if (!node) {
			return undefined;
		}
		if (node instanceof List) {
			return node.index(0)?.toValue();
		}
		if (typeof node.toValue === "function") {
			return node.toValue();
		}
		return undefined;
	}

	getFromSourceHeads<T = unknown>(path: string): T | undefined {
		for (const head of this.getSourceHeads()) {
			const value = this.sourceHeadField(head, path) as T | undefined;
			if (value !== undefined && value !== null && value !== "") {
				return value;
			}
		}
		return undefined;
	}

	private sourStartsWith(prefix: string) {
		return this.getSourceHeads().some((head) => {
			const sour = this.sourceHeadField(head, "SOUR");
			return (
				typeof sour === "string" &&
				sour.toLowerCase().startsWith(prefix)
			);
		});
	}

	isGenoPro() {
		return this.sourStartsWith("genopro");
	}

	isAhnenblatt() {
		return this.sourStartsWith("ahnenblatt");
	}

	isGeni() {
		return this.sourStartsWith("geni.com");
	}

	isAncestry() {
		return this.sourStartsWith("ancestry");
	}

	isMyHeritage() {
		return this.sourStartsWith("myheritage");
	}

	/**
	 * GEDCOM root for Ancestry media helpers.
	 * `this._gedcom` when called on a child record; `this` when called on the file root.
	 *
	 * Cannot use `instanceof GedCom`: `GedComType` is a type alias (erased at runtime),
	 * and importing the `GedCom` class here would cycle (`GedCom extends Common`).
	 * The root is the only Common with an `objes()` method.
	 */
	private hostGedcom(): GedComType | undefined {
		const linked = this.getGedcom();
		if (linked) {
			return linked;
		}
		if (
			"objes" in this &&
			typeof (this as unknown as GedComType).objes === "function"
		) {
			return this as unknown as GedComType;
		}
		return undefined;
	}

	/** True when the file still has Ancestry tree media (`_ORIG acom`, `_OID`, retrieval URL). */
	hasAncestryOriginMedia() {
		const objes = this.hostGedcom()?.objes?.();
		return (
			objes?.values().some((obje) => isAncestryOriginObje(obje)) ?? false
		);
	}

	/**
	 * Namespace for Ancestry tree photos. Prefer a `namespaces/{id}` FILE URL
	 * (TreeViz GEDCOM 7 / GEDZIP export), otherwise 1093 for member-tree media.
	 */
	getAncestryMediaNamespace(): number | undefined {
		const objes = this.hostGedcom()?.objes?.();
		if (objes) {
			for (const obje of objes.values()) {
				const file = obje?.get("FILE")?.toValue();
				const fromUrl = parseAncestryNamespaceFromUrl(
					typeof file === "string" ? file : undefined
				);
				if (fromUrl) {
					return fromUrl;
				}
			}
		}
		if (this.isAncestry() || this.hasAncestryOriginMedia()) {
			return ANCESTRY_TREE_MEDIA_NAMESPACE;
		}
		return undefined;
	}

	/**
	 * Get the source type as a string (for prefixing tree IDs and names)
	 * Returns the detected source type or undefined if unknown
	 */
	getSourceType(): string | undefined {
		if (this.isAncestry()) return "Ancestry";
		if (this.isMyHeritage()) return "MyHeritage";
		if (this.isFamilySearch()) return "FamilySearch";
		if (this.isGNO2GED()) return "GNO2GED";
		if (this.isGenoPro()) return "GenoPro";
		if (this.isAhnenblatt()) return "Ahnenblatt";
		if (this.isGeni()) return "Geni";
		return undefined;
	}

	isFamilySearch() {
		return this.getSourceHeads().some((head) => {
			const sourName = this.sourceHeadField(head, "SOUR.NAME");
			return sourName === "FamilySearch API";
		});
	}

	isGNO2GED() {
		return this.getSourceHeads().some((head) => {
			const sour = this.sourceHeadField(head, "SOUR");
			return sour === "GNO2GED";
		});
	}

	getAncestryTreeId() {
		return (
			this.getFromSourceHeads<string>("SOUR._TREE.RIN.value") ||
			((get(this, "HEAD.SOUR._TREE.RIN.value") ||
				get(this.getGedcom(), "HEAD.SOUR._TREE.RIN.value")) as
				string | undefined)
		);
	}

	getMyHeritageTreeId() {
		return (
			this.getFromSourceHeads<string>("_EXPORTED_FROM_SITE_ID.value") ||
			((get(this, "HEAD._EXPORTED_FROM_SITE_ID.value") ||
				get(this.getGedcom(), "HEAD._EXPORTED_FROM_SITE_ID.value")) as
				string | undefined)
		);
	}

	getTreeId() {
		if (this?.isAncestry()) {
			const id = this.getAncestryTreeId();
			if (id !== undefined) return id;
		}

		if (this?.isMyHeritage()) {
			const id = this.getMyHeritageTreeId();
			if (id !== undefined) return id;
		}

		if (this?.isFamilySearch()) {
			const id = this.getFamilySearchTreeId();
			if (id !== undefined) return id;
		}

		if (this?.isGNO2GED()) {
			const id = this.getGNO2GEDTreeId();
			if (id !== undefined) return id;
		}

		if (this?.isAhnenblatt()) {
			const id = this.getAhnenblattTreeId();
			if (id !== undefined) return id;
		}

		if (this?.isGeni()) {
			const id = this.getGeniTreeId();
			if (id !== undefined) return id;
		}

		if (this?.isGenoPro()) {
			const id = this.getGenoProTreeId();
			if (id !== undefined) return id;
		}

		// Fallback: universal tree ID extraction
		return this.getUniversalTreeId();
	}

	getAncestryTreeName() {
		return (
			this.getFromSourceHeads<string>("SOUR._TREE.value") ||
			((get(this, "HEAD.SOUR._TREE.value") ||
				get(this.getGedcom(), "HEAD.SOUR._TREE.value")) as
				string | undefined)
		);
	}

	getMyHeritageTreeName() {
		const treeDetails =
			this.getFromSourceHeads<string>("FILE.value") ||
			((get(this, "HEAD.FILE.value") ||
				get(this.getGedcom(), "HEAD.FILE.value")) as
				string | undefined);

		return treeDetails?.match(
			/Exported by MyHeritage.com from (?<tree>.+) in.+$/
		)?.groups?.tree;
	}

	getFamilySearchTreeId() {
		// Try to get RIN from _TREE (similar to Ancestry format)
		const rin = (this.getFromSourceHeads<string>("SOUR._TREE.RIN.value") ||
			get(this, "HEAD.SOUR._TREE.RIN.value") ||
			get(this.getGedcom(), "HEAD.SOUR._TREE.RIN.value")) as
			string | undefined;

		if (rin) {
			return rin;
		}

		// Fallback: use "familysearch" as identifier
		return "familysearch";
	}

	getFamilySearchTreeName() {
		// Try _TREE first (custom FamilySearch field)
		const treeName = (this.getFromSourceHeads<string>("SOUR._TREE.value") ||
			get(this, "HEAD.SOUR._TREE.value") ||
			get(this.getGedcom(), "HEAD.SOUR._TREE.value")) as
			string | undefined;

		if (treeName) {
			return treeName;
		}

		// Fallback to FILE from the original or live HEAD
		const fileName = (this.getFromSourceHeads<string>("FILE.value") ||
			get(this, "HEAD.FILE.value") ||
			get(this.getGedcom(), "HEAD.FILE.value")) as string | undefined;

		return fileName || "FamilySearch Import";
	}

	getAhnenblattTreeId() {
		// TODO: Implement based on sample GEDCOM from Ahnenblatt
		// Placeholder: extract from HEAD.FILE or other location
		const fileName = (get(this, "HEAD.FILE.value") ||
			get(this.getGedcom(), "HEAD.FILE.value")) as string | undefined;
		if (fileName) {
			const idMatch = fileName.match(/_(\d+)/);
			if (idMatch) {
				return idMatch[1];
			}
		}
		return undefined;
	}

	getAhnenblattTreeName() {
		// TODO: Implement based on sample GEDCOM from Ahnenblatt
		// Placeholder: use HEAD.FILE
		const fileName = (get(this, "HEAD.FILE.value") ||
			get(this.getGedcom(), "HEAD.FILE.value")) as string | undefined;
		return fileName?.replace(/\.ged$/i, "").replace(/_/g, " ");
	}

	getGeniTreeId() {
		// TODO: Implement based on sample GEDCOM from Geni
		// Placeholder: extract from HEAD.FILE or other location
		const fileName = (get(this, "HEAD.FILE.value") ||
			get(this.getGedcom(), "HEAD.FILE.value")) as string | undefined;
		if (fileName) {
			const idMatch = fileName.match(/_(\d+)/);
			if (idMatch) {
				return idMatch[1];
			}
		}
		return undefined;
	}

	getGeniTreeName() {
		// TODO: Implement based on sample GEDCOM from Geni
		// Placeholder: use HEAD.FILE
		const fileName = (get(this, "HEAD.FILE.value") ||
			get(this.getGedcom(), "HEAD.FILE.value")) as string | undefined;
		return fileName?.replace(/\.ged$/i, "").replace(/_/g, " ");
	}

	getGenoProTreeId() {
		// TODO: Implement based on sample GEDCOM from GenoPro
		// Placeholder: extract from HEAD.FILE or other location
		const fileName = (get(this, "HEAD.FILE.value") ||
			get(this.getGedcom(), "HEAD.FILE.value")) as string | undefined;
		if (fileName) {
			const idMatch = fileName.match(/_(\d+)/);
			if (idMatch) {
				return idMatch[1];
			}
		}
		return undefined;
	}

	getGenoProTreeName() {
		// TODO: Implement based on sample GEDCOM from GenoPro
		// Placeholder: use HEAD.FILE
		const fileName = (get(this, "HEAD.FILE.value") ||
			get(this.getGedcom(), "HEAD.FILE.value")) as string | undefined;
		return fileName?.replace(/\.ged$/i, "").replace(/_/g, " ");
	}

	getGNO2GEDTreeId() {
		// GNO2GED uses _TREE.RIN format (similar to Ancestry/FamilySearch)
		const rin = (get(this, "HEAD._TREE.RIN.value") ||
			get(this.getGedcom(), "HEAD._TREE.RIN.value")) as
			string | undefined;

		if (rin) {
			return rin;
		}

		// Fallback: use refcount
		return `gno_${this._gedcom?.refcount || "unknown"}`;
	}

	getGNO2GEDTreeName() {
		// Try _TREE first (custom GNO2GED field)
		const treeName = (get(this, "HEAD._TREE.value") ||
			get(this.getGedcom(), "HEAD._TREE.value")) as string | undefined;

		if (treeName) {
			return treeName;
		}

		// Fallback to HEAD.FILE
		const fileName = (get(this, "HEAD.FILE.value") ||
			get(this.getGedcom(), "HEAD.FILE.value")) as string | undefined;

		return fileName || "GNO2GED Export";
	}

	/**
	 * Universal tree ID getter for unknown/unrecognized GEDCOM sources
	 * Tries to extract an ID from various common locations
	 */
	getUniversalTreeId() {
		// Detect source type for prefix
		const sourceType = this.getSourceType();
		const prefix = sourceType ? sourceType.toLowerCase() : "tree";

		// Try HEAD.FILE first (might contain ID in filename)
		const fileName = (get(this, "HEAD.FILE.value") ||
			get(this.getGedcom(), "HEAD.FILE.value")) as string | undefined;

		if (fileName) {
			// Try to extract numeric ID from filename (e.g., "tree_12345.ged" -> "12345")
			const idMatch = fileName.match(/_(\d+)/);
			if (idMatch) {
				return `${prefix}_${idMatch[1]}`;
			}
		}

		// Fallback: use refcount as unique identifier with source type prefix
		return `${prefix}_${this._gedcom?.refcount || "unknown"}`;
	}

	/**
	 * Universal tree name getter for unknown/unrecognized GEDCOM sources
	 * Tries to extract a name from various common locations
	 */
	getUniversalTreeName() {
		// Detect source type for prefix
		const sourceType = this.getSourceType();
		const prefix = sourceType ? `${sourceType}-` : "";

		// Try HEAD.FILE first (most common location for tree name)
		const fileName = (get(this, "HEAD.FILE.value") ||
			get(this.getGedcom(), "HEAD.FILE.value")) as string | undefined;

		if (fileName) {
			// Remove .ged extension and clean up
			const cleanName = fileName
				.replace(/\.ged$/i, "")
				.replace(/_/g, " ");
			return `${prefix}${cleanName}`;
		}

		// Fallback to SOUR.NAME or SOUR value
		const sourName = (this.getFromSourceHeads<string>("SOUR.NAME.value") ||
			get(this, "HEAD.SOUR.NAME.value") ||
			get(this.getGedcom(), "HEAD.SOUR.NAME.value")) as
			string | undefined;

		if (sourName) {
			return `${prefix}${sourName}`;
		}

		const sourValue = (this.getFromSourceHeads<string>("SOUR.value") ||
			get(this, "HEAD.SOUR.value") ||
			get(this.getGedcom(), "HEAD.SOUR.value")) as string | undefined;

		if (sourValue) {
			return `${prefix}${sourValue}`;
		}

		// Last resort: "Unknown Tree"
		return `${prefix}Unknown Tree`;
	}

	getTreeName() {
		if (this?.isAncestry()) {
			const name = this.getAncestryTreeName();
			if (name) return name;
		}

		if (this?.isMyHeritage()) {
			const name = this.getMyHeritageTreeName();
			if (name) return name;
		}

		if (this?.isFamilySearch()) {
			const name = this.getFamilySearchTreeName();
			if (name) return name;
		}

		if (this?.isGNO2GED()) {
			const name = this.getGNO2GEDTreeName();
			if (name) return name;
		}

		if (this?.isAhnenblatt()) {
			const name = this.getAhnenblattTreeName();
			if (name) return name;
		}

		if (this?.isGeni()) {
			const name = this.getGeniTreeName();
			if (name) return name;
		}

		if (this?.isGenoPro()) {
			const name = this.getGenoProTreeName();
			if (name) return name;
		}

		// Fallback: universal tree name extraction
		return this.getUniversalTreeName();
	}
}

export type ProxyOriginal<T extends Common> = T & { unwrapped: T };

/** Optional store link for connected proxies (IndexedDB / memory store). */
export type CommonStoreLink = {
	dirty: Set<string>;
	deleted: Set<string>;
	cleanExport: boolean;
	isFork?: boolean;
	/** Mark owning level-0 record dirty. Injected by the store session. */
	markDirty?: (node: Common) => void;
};

const MUTATION_METHODS = new Set([
	"set",
	"assign",
	"remove",
	"removeValue",
	"addRef",
]);

export const createProxy = <T extends Common>(
	target: T,
	store?: CommonStoreLink
): T => {
	const mark = (node: Common) => {
		store?.markDirty?.(node);
	};

	return new Proxy<T>(target, {
		get(t, prop: string | symbol, receiver) {
			if (prop === "unwrapped") {
				return target;
			}

			if (prop in t) {
				const value = Reflect.get(t, prop, receiver);
				if (
					store &&
					typeof prop === "string" &&
					MUTATION_METHODS.has(prop) &&
					typeof value === "function"
				) {
					return (...args: unknown[]) => {
						const result = (
							value as (...a: unknown[]) => unknown
						).apply(receiver, args);
						mark(receiver as Common);
						return result;
					};
				}
				return value;
			}
			if (!isOnlyMainProp(prop)) {
				const ref = t.ref as T;
				if (ref && prop in ref) {
					return Reflect.get(ref, prop, receiver);
				}
			}
		},
		set(t, prop, value, receiver) {
			const ok = Reflect.set(t, prop, value, receiver);
			if (store && typeof prop === "string") {
				mark(receiver as Common);
			}
			return ok;
		},
		deleteProperty(t, prop) {
			const ok = Reflect.deleteProperty(t, prop);
			if (store) {
				mark(t);
			}
			return ok;
		},
	});
};

export const createCommon = (
	gedcom?: GedComType,
	id?: IdType,
	main?: Common,
	parent?: Common
): ProxyOriginal<Common> => {
	return createProxy(
		new Common(gedcom, id, main, parent)
	) as unknown as ProxyOriginal<Common>;
};

export const isOnlyMainProp = (
	key: string | symbol
): key is MultiTag | "_value" | "value" => {
	return (
		key === "_gedcom" ||
		key === "_main" ||
		key === "_parent" ||
		key === "_uniqueId" ||
		key === "_type" ||
		key === "_refs" ||
		key === "id" ||
		key === "_id"
	);
};

export const isValidKey = <T>(
	common: Common<T>,
	key: string | symbol
): key is MultiTag | "_value" | "value" | "id" | "_id" => {
	const prop = get(common, key);
	return (
		key !== "_gedcom" &&
		key !== "_main" &&
		key !== "_parent" &&
		key !== "_uniqueId" &&
		key !== "_refs" &&
		key !== "_type" &&
		!(typeof key === "string" && isGedcomTrailerTag(key)) &&
		(key === "id" ||
			key === "_id" ||
			key === "value" ||
			key === "_value" ||
			prop instanceof Common ||
			prop instanceof List)
	);
};

export const getValidKeys = <T>(common: Common<T>) => {
	return Object.keys(common).filter((key) => {
		return isValidKey(common, key);
	}) as Array<MultiTag | "_value" | "value" | "id" | "_id">;
};

export const getValidTag = (tag: string) => {
	return tag.replace(/^@@/, "");
};

/** `push(...lines)` throws RangeError once a record list is large enough. */
export const appendGedcomLines = (target: string[], lines: string[]): void => {
	for (let i = 0; i < lines.length; i++) {
		target.push(lines[i]);
	}
};

export const getListTag = (tag: string) => {
	return `@@${tag}` as ListTag;
};

/** Records already on the current export stack. Cuts FAM/INDI cycles. */
const gedcomExportStack = new WeakSet<object>();
let gedcomExportCircularLinks = 0;
let gedcomExportCircularRecords: string[] = [];
let lastGedcomExportCircularLinks = 0;
let lastGedcomExportCircularRecords: string[] = [];

const gedcomExportRecordId = (node: object): string | undefined => {
	const id = (node as { id?: unknown }).id;
	return typeof id === "string" && id ? id : undefined;
};

export const beginGedcomExportTracking = (): void => {
	gedcomExportCircularLinks = 0;
	gedcomExportCircularRecords = [];
	lastGedcomExportCircularLinks = 0;
	lastGedcomExportCircularRecords = [];
};

export const finishGedcomExportTracking = (): void => {
	lastGedcomExportCircularLinks = gedcomExportCircularLinks;
	lastGedcomExportCircularRecords = gedcomExportCircularRecords;
	gedcomExportCircularLinks = 0;
	gedcomExportCircularRecords = [];
};

/** How many repeated records the last export skipped, and which ones. */
export const takeGedcomExportCircularLinks = (): {
	count: number;
	records: string[];
} => {
	const count = lastGedcomExportCircularLinks;
	const records = lastGedcomExportCircularRecords;
	lastGedcomExportCircularLinks = 0;
	lastGedcomExportCircularRecords = [];
	return { count, records };
};

/** Line left where a record already on the export stack was not walked again. */
export const skippedGedcomExportLines = (
	node: object,
	level: number
): string[] => {
	const id = gedcomExportRecordId(node);
	return [id ? `${level} _CIRC ${id}` : `${level} _CIRC`];
};

export const enterGedcomExport = (node: object): boolean => {
	if (gedcomExportStack.has(node)) {
		gedcomExportCircularLinks += 1;
		const id = gedcomExportRecordId(node);
		if (id) {
			gedcomExportCircularRecords.push(id);
		}
		return false;
	}
	gedcomExportStack.add(node);
	return true;
};

export const leaveGedcomExport = (node: object): void => {
	gedcomExportStack.delete(node);
};

export const getValidKey = (tag: string, id: string) => {
	return `${id} ${getValidTag(tag)}`;
};

export const isId = (string: string): string is IdType => {
	return ID_REG.test(string);
};

export const idGetter = <T extends IdType>(id?: T) => {
	if (id === undefined) {
		return undefined;
	}
	let newId = `${id}` as T;

	const parts = newId?.match(ID_GETTER_REG)?.groups as {
		at?: string;
		letter?: string;
	} | null;
	if (!parts?.at && !parts?.letter) {
		newId = `@U${newId}` as T;
	} else if (!parts.at) {
		newId = `@${newId}` as T;
	} else if (!parts.letter) {
		newId = newId.replace(/^@/, "@U") as T;
	}
	if (!newId.endsWith("@")) {
		newId = `${newId}@` as T;
	}
	return newId;
};
