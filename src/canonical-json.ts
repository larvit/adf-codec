import type { JsonValue } from './json-value.ts'
import type { Result } from './result.ts'
import { joinedWithin, longestOutput } from './length-bound.ts'

// 'five-level' is the block carry's (docs/decisions.md §The block carry indents five levels in two spaces and writes deeper values compact): indenting every level makes the length quadratic in the nesting.
export type JsonSpelling = 'compact' | 'five-level' | 'two-space'

const indentedLevels: Record<JsonSpelling, number> = { compact: 0, 'five-level': 5, 'two-space': Infinity }

type Member = { key: string | undefined; value: JsonValue }

type Pending = string | { depth: number; value: JsonValue }

export function serializeCanonicalJson(value: JsonValue, spelling: JsonSpelling): Result<string> {
	return joinedWithin(canonicalJsonPieces(value, spelling))
}

// Compares piece by piece and never builds the JSON, so it answers for values whose JSON passes the bound too.
export function sameCanonicalJson(one: JsonValue, other: JsonValue): boolean {
	const others = piecesWithin(other, 'compact', Infinity)
	for (const piece of piecesWithin(one, 'compact', Infinity)) {
		if (others.next().value !== piece) return false
	}
	// No JSON text is the start of a longer one, a number aside, which is one piece: `other` has ended too.
	return true
}

// Stops at the first piece, passed through `respell`, that does not match `text`: built whole, the 'two-space' spelling of a short compact text can pass the engine's longest string.
export function spellsCanonicalJson(value: JsonValue, spelling: JsonSpelling, text: string, respell = (canonical: string): string => canonical): boolean {
	let length = 0
	let offset = 0
	for (const canonical of canonicalJsonPieces(value, spelling)) {
		// An engine whose strings outgrow the bound can hold a text that matches the unspelled pieces of a string past it.
		length += canonical.length
		if (length > longestOutput) return false
		const piece = respell(canonical)
		if (!text.startsWith(piece, offset)) return false
		offset += piece.length
	}
	return offset === text.length
}

export function canonicalJsonPieces(value: JsonValue, spelling: JsonSpelling): Generator<string, void> {
	return piecesWithin(value, spelling, longestOutput)
}

function* piecesWithin(value: JsonValue, spelling: JsonSpelling, bound: number): Generator<string, void> {
	const levels = indentedLevels[spelling]
	const pending: Pending[] = [{ depth: 0, value }]
	let length = 0
	for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
		if (typeof next === 'string') {
			length += next.length
			yield next
			continue
		}
		const { depth, value: held } = next
		const indent = depth < levels ? '  ' : ''
		if (Array.isArray(held)) schedule(pending, '[', held.map((item) => ({ key: undefined, value: item })), ']', indent, depth)
		else if (held !== null && typeof held === 'object') schedule(pending, '{', objectMembers(held), '}', indent, depth)
		else if (typeof held === 'string' && length + held.length + 2 > bound) {
			// JSON.stringify can abort V8 on a string this long, past any try: yield it raw, then the two characters its quotes add, so the pieces' total passes the bound and the caller refuses.
			yield held
			yield '""'
			return
		} else {
			for (const spelled of spelledScalar(held)) {
				length += spelled.length
				yield spelled
			}
		}
	}
}

// JSON.stringify aborts V8, past any try, on a key of 2^28 characters, and on a string that long from its second call (Node 26.13.1), so a string past this length is spelled a slice at a time.
const longestSpelledWhole = 2 ** 20

function* spelledScalar(value: string | number | boolean | null): Generator<string> {
	if (typeof value !== 'string' || value.length <= longestSpelledWhole) {
		yield Object.is(value, -0) ? '-0' : JSON.stringify(value)
		return
	}
	yield '"'
	for (let start = 0; start < value.length; ) {
		// End a slice before a high surrogate, so JSON.stringify sees it beside its low surrogate: a pair split across two slices would spell as two `\u` escapes.
		const end = start + longestSpelledWhole - (isHighSurrogate(value.charCodeAt(start + longestSpelledWhole - 1)) ? 1 : 0)
		yield JSON.stringify(value.slice(start, end)).slice(1, -1)
		start = end
	}
	yield '"'
}

function isHighSurrogate(code: number): boolean {
	return code >= 0xd800 && code <= 0xdbff
}

function objectMembers(value: { [key: string]: JsonValue }): Member[] {
	return Object.keys(value)
		.sort()
		.map((key) => ({ key, value: value[key] ?? null }))
}

// A key is scheduled as a string value, so it is measured before it is spelled, as every string value is.
function schedule(pending: Pending[], open: string, members: readonly Member[], close: string, indent: string, depth: number): void {
	if (members.length === 0) {
		pending.push(`${open}${close}`)
		return
	}
	const colon = indent === '' ? ':' : ': '
	const inner = indent === '' ? '' : `\n${indent.repeat(depth + 1)}`
	const scheduled: Pending[] = []
	for (const [index, member] of members.entries()) {
		scheduled.push(`${index === 0 ? open : ','}${inner}`)
		if (member.key !== undefined) scheduled.push({ depth, value: member.key }, colon)
		scheduled.push({ depth: depth + 1, value: member.value })
	}
	scheduled.push(indent === '' ? close : `\n${indent.repeat(depth)}${close}`)
	for (const item of scheduled.reverse()) pending.push(item)
}
