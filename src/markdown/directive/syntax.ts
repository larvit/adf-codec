import type { AttributeKind, VocabularyPair, VocabularyValue } from '../../adf/attribute-vocabulary.ts'
import type { CodeSpanCloser } from '../commonmark/backtick-runs.ts'
import type { ConvertFault, Read, Result } from '../../result.ts'
import type { InlineSource } from '../inline/tokens.ts'
import type { JsonValue } from '../../json-value.ts'
import { backslashEscape, holdsLoneSurrogate, holdsNullCharacter } from '../commonmark/grammar.ts'
import { backtickRun } from '../commonmark/backtick-runs.ts'
import { isNumberList } from '../../adf/attribute-vocabulary.ts'
import { largestNesting } from '../../nesting.ts'
import { overNested } from '../../json-value.ts'
import { parseJsonText } from '../../json-text.ts'
import { serializeCanonicalJson } from '../../canonical-json.ts'
import { success } from '../../result.ts'

export type AttributeReading = { refusal: 'kind' | 'nesting'; value?: undefined } | { refusal?: undefined; value: VocabularyValue }

export type Attributes = { attributes: DirectiveAttributes; end: number }

// Proof that `!adf:` stands at `index`; only `claimDirectivePrefix` builds one.
export type ClaimedPrefix = { readonly [claimedPrefix]: true; readonly index: number }

export type DirectiveValue = { decoded: string; spelling: string }

export type DirectiveAttributes = ReadonlyMap<string, DirectiveValue>

export type DirectiveLine =
	| { argument: string | undefined; attributes: DirectiveAttributes; kind: 'opener'; name: string }
	| { attributes: DirectiveAttributes; kind: 'marker' }
	| { kind: 'closer'; name: string }

// spans keys index content, so the two travel together: separate them and every offset is wrong.
export type DirectiveSpan = { attributes: DirectiveAttributes; content: string | undefined; length: number; name: string; spans: NestedSpans }

export type NestedSpans = ReadonlyMap<number, DirectiveSpan>

type AttributePair = { end: number; key: string; value: DirectiveValue }

type Content = { content: string | undefined; end: number; spans: NestedSpans }

type DirectiveContent = { end: number; spans: NestedSpans }

export const directivePrefix = '!adf:'

// spec/flavour.md, The CommonMark blocks: the nameless attribute block carrying an id beside a CommonMark spelling.
export const markerOpener = `${directivePrefix}{`

const claimedPrefix: unique symbol = Symbol('claimed prefix')
const bareTokenSource = '[A-Za-z0-9_-]+'
const bareRun = new RegExp(bareTokenSource, 'y')
const bareToken = new RegExp(`^${bareTokenSource}$`)
const directiveName = /[a-z][A-Za-z0-9]*/y
const inlineDirectiveOpener = new RegExp(`${directivePrefix}[a-z][A-Za-z0-9]*[[{]`, 'y')
export const lineEnd = /^[ \t]*$/
// A quoted value spells these as \uXXXX: CommonMark binds a code span, entity, HTML tag or pipe cell before a directive.
const reservedSource = '[&<`|]'
const quotedEscapes = new RegExp(reservedSource, 'g')
const rawReserved = new RegExp(reservedSource)
const noAttributes: DirectiveAttributes = new Map()

export const noSpans: NestedSpans = new Map()

export const attributePairCause = 'an attribute reads key=value, the value bare or double-quoted: this one does not'

export const directiveEscape = `\\${directivePrefix} keeps the prefix literal`

const closerFault = `a closer carries nothing after its name: this one does; ${directiveEscape}`
const emptyFault = 'an empty {attrs} is omitted unless the { itself claims the directive: this one spells {}'
const openerFault = `a directive opener reads a name, one bare argument and {attrs}, one space apart: this one does not; ${directiveEscape}`
const markerFault = `an ${markerOpener}…} marker stands on a line of its own, right after a list item's marker, or at the end of a paragraph's or heading's last line: this one does none of these; ${directiveEscape}`
const orderFault = 'the {attrs} keys read in alphabetical order'
export const pairFault = `${attributePairCause}; ${directiveEscape}`
const prefixFault = `an unescaped ${directivePrefix} completes no directive; ${directiveEscape}`

export function attributeValue(text: string, kind: AttributeKind): AttributeReading {
	if (kind === 'string') return { value: { kind, value: text } }
	if (kind === 'boolean') return text === 'true' || text === 'false' ? { value: { kind, value: text === 'true' } } : { refusal: 'kind' }
	// A JSON array reads only so the respelling check names the comma list to write.
	if (kind === 'numbers') {
		const values = text.startsWith('[') ? parseJsonText(text).value : text.split(',').map((part) => parseJsonText(part).value)
		return isNumberList(values) ? { value: { kind, value: values } } : { refusal: 'kind' }
	}
	const parsed = parseJsonText(text).value
	if (parsed === undefined) return { refusal: 'kind' }
	if (kind === 'number') return typeof parsed === 'number' ? { value: { kind, value: parsed } } : { refusal: 'kind' }
	return overNested(parsed) ? { refusal: 'nesting' } : { value: { kind, value: parsed } }
}

export function claimDirectivePrefix(text: string, index: number): ClaimedPrefix | undefined {
	return claimsDirectivePrefix(text, index) ? { [claimedPrefix]: true, index } : undefined
}

// Where a span's [content] starts, counted from its `!adf:`.
export function contentOffset(span: DirectiveSpan): number {
	return directivePrefix.length + span.name.length + 1
}

export function holdsDirectivePrefix(text: string): boolean {
	return text.includes(directivePrefix)
}

export function isBareToken(text: string): boolean {
	return bareToken.test(text)
}

export function malformedDirective(message: string): ConvertFault {
	return { code: 'malformed-directive', message }
}

export function readDirectiveLine(line: string): Read<DirectiveLine> | undefined {
	if (!claimsDirectivePrefix(line, 0)) return undefined
	const form = line.charAt(directivePrefix.length)
	if (form === '{') return readMarkerLine(line)
	return form === '/' ? readCloserLine(line) : readOpenerLine(line)
}

export function readInlineDirective(inline: InlineSource, prefix: ClaimedPrefix): Read<DirectiveSpan> {
	return readClaimedDirective(inline.text, prefix.index, 1, inline.codeSpanCloser)
}

export function readSoleStringAttribute(span: DirectiveSpan, key: string): Read<string> {
	if (span.content !== undefined) return { fault: unsupportedNodeShape(`${span.name} takes no content: this one holds some`) }
	const spelled = span.attributes.get(key)
	if (spelled === undefined || span.attributes.size !== 1) return { fault: unsupportedNodeShape(`${span.name} holds one ${key} attribute alone: this one does not`) }
	const spelling = spellStringAttribute(spelled.decoded)
	if (spelling !== spelled.spelling) return { fault: unsupportedNodeShape(`${span.name} spells its ${key} attribute as ${key}=${spelling}`) }
	return { value: spelled.decoded }
}

// The emitter carries a node whose slot this refuses.
export function slotFault(type: string, text: string): ConvertFault | undefined {
	if (/[\n\r]/.test(text)) return unsupportedNodeShape(`the ${type} content slot holds a line ending, and an inline directive never spans lines: replace it with a space, or write the node as !adf:carry`)
	if (holdsNullCharacter(text)) return unsupportedNodeShape(`the ${type} content slot holds a null character: write the node as !adf:carry`)
	return holdsLoneSurrogate(text) ? unsupportedNodeShape(`the ${type} content slot holds a lone surrogate: write the node as !adf:carry`) : undefined
}

export function spellAttributes(pairs: readonly (readonly [string, string])[]): string {
	if (pairs.length === 0) return ''
	const spelled = [...pairs].sort(([left], [right]) => keyOrder(left, right)).map(([key, value]) => `${key}=${value}`)
	return `{${spelled.join(' ')}}`
}

export function spellDirectiveCloser(name: string): string {
	return `${directivePrefix}/${name}`
}

export function spellDirectiveOpener(name: string, argument: string | undefined, attributes: string): string {
	return `${directivePrefix}${name}${argument === undefined ? '' : ` ${argument}`}${attributes === '' ? '' : ` ${attributes}`}`
}

export function spellJsonAttribute(value: JsonValue): Result<string> {
	const json = serializeCanonicalJson(value, 'compact')
	return json.ok ? success(quote(json.value)) : json
}

export function spellInlineDirectiveOpener(name: string): string {
	return `${directivePrefix}${name}[`
}

export function spellInlineLeafDirective(name: string, attributes: string): string {
	return `${directivePrefix}${name}${attributes === '' ? '{}' : attributes}`
}

export function spellStringAttribute(text: string): string {
	return isBareToken(text) ? text : quote(text)
}

export function spellAttributeValue(value: VocabularyValue): Result<string> {
	if (value.kind === 'boolean') return success(`${value.value}`)
	if (value.kind === 'json') return spellJsonAttribute(value.value)
	if (value.kind === 'string') return success(spellStringAttribute(value.value))
	const json = serializeCanonicalJson(value.value, 'compact')
	if (!json.ok) return json
	return success(spellStringAttribute(value.kind === 'number' ? json.value : json.value.slice(1, -1)))
}

export function spellVocabulary(pairs: readonly VocabularyPair[]): Result<[string, string][]> {
	const spelled: [string, string][] = []
	for (const pair of pairs) {
		const value = spellAttributeValue(pair)
		if (!value.ok) return value
		spelled.push([pair.key, value.value])
	}
	return success(spelled)
}

export function unknownDirectiveFault(name: string): ConvertFault {
	return { code: 'unknown-directive-name', message: `the directive name ${name} reads back to no node; ${directiveEscape}` }
}

export function unsupportedNodeShape(message: string): ConvertFault {
	return { code: 'unsupported-node-shape', message }
}

function claimsDirectivePrefix(text: string, index: number): boolean {
	return text.startsWith(directivePrefix, index)
}

function keyOrder(left: string, right: string): number {
	if (left < right) return -1
	return left > right ? 1 : 0
}

function quote(text: string): string {
	return JSON.stringify(text).replace(quotedEscapes, (character) => `\\u${escapeDigits(character)}`)
}

function escapeDigits(character: string): string {
	return character.charCodeAt(0).toString(16).padStart(4, '0')
}

function inlineDirectiveName(text: string, index: number): string | undefined {
	inlineDirectiveOpener.lastIndex = index
	const opened = inlineDirectiveOpener.exec(text)?.[0]
	return opened === undefined ? undefined : opened.slice(directivePrefix.length, -1)
}

function readCloserLine(line: string): Read<DirectiveLine> | undefined {
	const start = directivePrefix.length + 1
	const name = readDirectiveName(line, start)
	if (name === undefined) return undefined
	return lineEnd.test(line.slice(start + name.length)) ? { value: { kind: 'closer', name } } : { fault: malformedDirective(closerFault) }
}

function readMarkerLine(line: string): Read<DirectiveLine> {
	const read = readAttributes(line, directivePrefix.length, pairFault)
	if (read.fault !== undefined) return read
	return lineEnd.test(line.slice(read.value.end)) ? { value: { attributes: read.value.attributes, kind: 'marker' } } : { fault: malformedDirective(markerFault) }
}

function readOpenerLine(line: string): Read<DirectiveLine> | undefined {
	const name = readDirectiveName(line, directivePrefix.length)
	if (name === undefined) return undefined
	const rest = line.slice(directivePrefix.length + name.length)
	if (!rest.startsWith(' ') && !lineEnd.test(rest)) return undefined
	const opener = readOpenerRest(rest)
	if (opener.fault !== undefined) return { fault: opener.fault }
	return { value: { argument: opener.value.argument, attributes: opener.value.attributes, kind: 'opener', name } }
}

export function readDirectiveName(text: string, index: number): string | undefined {
	directiveName.lastIndex = index
	return directiveName.exec(text)?.[0]
}

function readOpenerRest(rest: string): Read<{ argument: string | undefined; attributes: DirectiveAttributes }> {
	bareRun.lastIndex = 1
	const argument = bareRun.exec(rest)?.[0]
	const attributes = readOpenerAttributes(rest, argument === undefined ? 0 : 1 + argument.length)
	if (attributes.fault !== undefined) return { fault: attributes.fault }
	if (!lineEnd.test(rest.slice(attributes.value.end))) return { fault: malformedDirective(openerFault) }
	return { value: { argument, attributes: attributes.value.attributes } }
}

function readOpenerAttributes(rest: string, index: number): Read<Attributes> {
	return rest.charAt(index) === ' ' ? readAttributesAt(rest, index + 1, false) : { value: { attributes: noAttributes, end: index } }
}

function readNestedDirective(text: string, index: number, depth: number, codeSpanCloser: CodeSpanCloser): Read<DirectiveSpan> | undefined {
	return claimsDirectivePrefix(text, index) ? readClaimedDirective(text, index, depth, codeSpanCloser) : undefined
}

function readClaimedDirective(text: string, index: number, depth: number, codeSpanCloser: CodeSpanCloser): Read<DirectiveSpan> {
	const name = inlineDirectiveName(text, index)
	if (name === undefined) return { fault: malformedDirective(text.startsWith(markerOpener, index) ? markerFault : prefixFault) }
	if (depth > largestNesting) {
		return { fault: { code: 'unsupported-nesting-depth', message: `the input nests inline directives deeper than the ${largestNesting} levels the parser carries` } }
	}
	const slot = readContentSlot(text, index + directivePrefix.length + name.length, depth, codeSpanCloser)
	if (slot.fault !== undefined) return { fault: slot.fault }
	const attributes = readAttributesAt(text, slot.value.end, slot.value.content === undefined)
	if (attributes.fault !== undefined) return { fault: attributes.fault }
	return { value: { attributes: attributes.value.attributes, content: slot.value.content, length: attributes.value.end - index, name, spans: slot.value.spans } }
}

function readContentSlot(text: string, index: number, depth: number, codeSpanCloser: CodeSpanCloser): Read<Content> {
	if (text.charAt(index) !== '[') return { value: { content: undefined, end: index, spans: noSpans } }
	const close = readDirectiveContent(text, index + 1, depth, codeSpanCloser)
	if (close.fault !== undefined) return { fault: close.fault }
	return { value: { content: text.slice(index + 1, close.value.end), end: close.value.end + 1, spans: close.value.spans } }
}

function readAttributesAt(text: string, index: number, braceClaims: boolean): Read<Attributes> {
	if (text.charAt(index) !== '{') return { value: { attributes: noAttributes, end: index } }
	const read = readAttributes(text, index, pairFault)
	if (read.fault !== undefined || braceClaims || read.value.attributes.size > 0) return read
	return { fault: malformedDirective(emptyFault) }
}

// A code span, an escape and a nested directive each bind before the content's own closing bracket.
function readDirectiveContent(text: string, start: number, depth: number, codeSpanCloser: CodeSpanCloser): Read<DirectiveContent> {
	const spans = new Map<number, DirectiveSpan>()
	let brackets = 0
	let cursor = start
	while (cursor < text.length && text.charAt(cursor) !== '\n') {
		const character = text.charAt(cursor)
		if (character === '\\') {
			cursor += backslashEscape(text, cursor) === undefined ? 1 : 2
			continue
		}
		if (character === '`') {
			const span = readCodeSpanEnd(text, cursor, codeSpanCloser)
			if (span === undefined) break
			cursor = span
			continue
		}
		const nested = readNestedDirective(text, cursor, depth + 1, codeSpanCloser)
		if (nested?.fault !== undefined) return { fault: nested.fault }
		if (nested !== undefined) {
			spans.set(cursor - start, nested.value)
			cursor += nested.value.length
			continue
		}
		if (character === ']' && brackets === 0) return { value: { end: cursor, spans } }
		if (character === '[') brackets += 1
		if (character === ']') brackets -= 1
		cursor += 1
	}
	return { fault: malformedDirective(`an inline directive [content] is unclosed; ${directiveEscape}`) }
}

// `undefined` where the span crosses the line ending an inline directive may not cross.
function readCodeSpanEnd(text: string, index: number, codeSpanCloser: CodeSpanCloser): number | undefined {
	const opener = backtickRun(text, index)
	const closer = codeSpanCloser(index + opener, opener)
	if (closer === undefined) return index + opener
	return text.slice(index, closer + opener).includes('\n') ? undefined : closer + opener
}

export function readAttributes(text: string, index: number, pairMessage: string): Read<Attributes> {
	const attributes = new Map<string, DirectiveValue>()
	let cursor = index + 1
	let previous = ''
	while (cursor < text.length && text.charAt(cursor) !== '}') {
		if (attributes.size > 0) {
			if (text.charAt(cursor) !== ' ') return { fault: malformedDirective(pairMessage) }
			cursor += 1
		}
		const pair = readAttributePair(text, cursor, pairMessage)
		if (pair.fault !== undefined) return { fault: pair.fault }
		const key = pair.value.key
		if (attributes.has(key)) return { fault: malformedDirective(`the attribute key ${key} is spelled twice`) }
		if (keyOrder(previous, key) > 0) return { fault: malformedDirective(`${orderFault}: ${key} before ${previous}`) }
		previous = key
		attributes.set(key, pair.value.value)
		cursor = pair.value.end
	}
	if (text.charAt(cursor) !== '}') return { fault: malformedDirective('the {attrs} closing brace is missing') }
	return { value: { attributes, end: cursor + 1 } }
}

function readAttributePair(text: string, index: number, pairMessage: string): Read<AttributePair> {
	bareRun.lastIndex = index
	const key = bareRun.exec(text)?.[0]
	if (key === undefined || text.charAt(index + key.length) !== '=') return { fault: malformedDirective(pairMessage) }
	const start = index + key.length + 1
	if (text.charAt(start) === '"') {
		const quoted = readQuotedValue(text, start)
		if (quoted.fault !== undefined) return { fault: quoted.fault }
		return { value: { end: quoted.value.end, key, value: quoted.value.value } }
	}
	bareRun.lastIndex = start
	const bare = bareRun.exec(text)?.[0]
	if (bare === undefined) return { fault: malformedDirective(pairMessage) }
	return { value: { end: start + bare.length, key, value: { decoded: bare, spelling: bare } } }
}

function readQuotedValue(text: string, index: number): Read<{ end: number; value: DirectiveValue }> {
	let cursor = index + 1
	while (cursor < text.length && text.charAt(cursor) !== '"') cursor += text.charAt(cursor) === '\\' ? 2 : 1
	if (text.charAt(cursor) !== '"') return { fault: malformedDirective('the {attrs} quoted value is unclosed') }
	const spelling = text.slice(index, cursor + 1)
	const character = rawReserved.exec(spelling)?.[0]
	if (character !== undefined) {
		return { fault: malformedDirective(`a raw ${character} inside {attrs} breaks the directive: spell it \\u${escapeDigits(character)}`) }
	}
	const parsed = parseJsonText(spelling).value
	if (typeof parsed !== 'string') return { fault: malformedDirective('the {attrs} quoted value is not a JSON string') }
	return { value: { end: cursor + 1, value: { decoded: parsed, spelling } } }
}

