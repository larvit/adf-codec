import type { AdfAttributes, AdfDocument } from '../../../adf/document.ts'
import type { Attributes, Tag } from './tags.ts'
import type { Holder, Shape } from './holders.ts'
import type { OpenElements } from './open-elements.ts'
import type { ParseError, Result } from '../../../result.ts'
import type { Place, ReadNode } from '../source.ts'
import { after, afterRawText, claimsDialect, decoded, languageOf, readEndTag, readTag, whitespace } from './tags.ts'
import { cellTypes, containerTypes, endsParagraph, hiddenElements, isBlock, isCell, rawTextElements, voidElements } from './elements.ts'
import { closeImplied, closeNamed, closeThrough, endHidden, endParagraph, flush, hiding, holderOf, inlineFrame, nearest, openElements, push, topOf, unwrapping } from './open-elements.ts'
import { foundAt, refused } from '../source.ts'
import { headingLevel, readListStart } from '../../block-elements.ts'
import { impliedRow, put } from './holders.ts'
import { largestNesting } from '../../../nesting.ts'
import { lineText, readImage, textNode } from './lines.ts'
import { readInlineElement } from '../inline.ts'
import { success } from '../../../result.ts'

// The dialect's block at `index`, read as the dialect alone; `undefined` where the element named there is no block of the dialect.
export type DialectBlockReader = (html: string, index: number, place: Place, depth: number) => ReadNode | undefined

type Reading = { elements: OpenElements; html: string; readBlock: DialectBlockReader }

// Reads any HTML best effort (docs/decisions.md, Foreign HTML reads best effort and is never refused), handing each element that claims the dialect to `readBlock` or `readInlineElement`. It refuses only such an element that they refuse, and nesting past `largestNesting`.
export function readForeignHtml(html: string, readBlock: DialectBlockReader): Result<AdfDocument, ParseError> {
	const reading: Reading = { elements: openElements(), html, readBlock }
	let index = 0
	while (index < html.length) {
		const next = html.startsWith('<', index) ? readMarkup(reading, index) : success(readText(reading, index))
		if (!next.ok) return next
		index = next.value
	}
	closeThrough(reading.elements, 1)
	flush(reading.elements)
	return success({ content: reading.elements.root.content, type: 'doc', version: 1 })
}

// Where reading goes on after the markup at `index`; a `<` opening no markup is text.
function readMarkup(reading: Reading, index: number): Result<number, ParseError> {
	const { elements, html } = reading
	if (html.startsWith('<!--', index)) return success(after(html, '-->', index + 2))
	if (html.startsWith('<!', index) || html.startsWith('<?', index)) return success(after(html, '>', index + 2))
	const ended = readEndTag(html, index)
	if (ended !== undefined) {
		closeNamed(elements, ended.name)
		return success(ended.end)
	}
	const tag = readTag(html, index)
	if (tag === undefined) return success(readText(reading, index))
	return tag.end < 0 ? success(html.length) : readElement(reading, index, tag)
}

// The text from `index` to the next `<` after it.
function readText({ elements, html }: Reading, index: number): number {
	const top = topOf(elements)
	const next = html.indexOf('<', index + 1)
	const end = next < 0 ? html.length : next
	const text = decoded(html.slice(index, end))
	if (top.kind === 'pre') top.code.push(text)
	else if (top.kind !== 'hidden') elements.line.push(lineText(textNode(text.replace(whitespace, ' '), top.marks)))
	return end
}

function readElement(reading: Reading, index: number, tag: Tag): Result<number, ParseError> {
	const { elements, html } = reading
	const { attributes, name } = tag
	if (rawTextElements.has(name)) return success(afterRawText(html, name, tag.end))
	endHidden(elements, name)
	const top = topOf(elements)
	if (top.kind === 'pre') return success(readInPre(top, tag))
	const claimed = claimsDialect(attributes)
	if (top.kind === 'hidden' || hiddenElements.has(name) || (attributes.has('hidden') && !claimed)) {
		if (!voidElements.has(name)) push(elements, hiding(elements, name))
		return success(tag.end)
	}
	if (claimed) return readDialect(reading, index, name)
	return opened(reading, tag)
}

// A code block's text is its element's text: only a `<br>` and the language class of a `<code>` read from the start tags inside it, and the end tag of a block around it ends it.
function readInPre(pre: Holder & { kind: 'pre' }, { attributes, end, name }: Tag): number {
	if (name === 'br') pre.code.push('\n')
	const language = name === 'code' ? languageOf(attributes) : undefined
	if (language !== undefined && pre.attrs['language'] === undefined) pre.attrs = { language }
	return end
}

// An element claiming the dialect reads as the dialect alone, and is refused where that reading fails (docs/decisions.md, `htmlToAdf` reads any HTML, with no option and no second call).
function readDialect(reading: Reading, index: number, name: string): Result<number, ParseError> {
	const { elements, html } = reading
	const inline = inlinePlace(elements)
	const element = readInlineElement(html, index, inline)
	if (element?.ok === true) elements.line.push(lineText(element.value.node))
	if (element !== undefined) return element.ok ? success(element.value.end) : element
	endParagraph(elements)
	const holder = holderOf(elements)
	const block = reading.readBlock(html, index, { index: holder.content.length, parent: holder.place }, holder.depth + impliedRow(holder, ''))
	if (block === undefined) return refused('unmappable-html', `<${name}> holds data-adf or an adf- class, which mark an element adfToHtml writes, and adfToHtml writes no <${name}> that opens like this one: ${foundAt(html, index)}`, html, index, inline)
	if (block.ok) put(holder, block.value.node)
	return block.ok ? success(block.value.end) : block
}

function inlinePlace(elements: OpenElements): Place {
	const holder = holderOf(elements)
	const parent = holder.kind === 'text' ? holder.place : { index: holder.content.length, parent: holder.place }
	return { index: elements.line.length, parent }
}

function opened(reading: Reading, { attributes, end, name }: Tag): Result<number, ParseError> {
	const { elements } = reading
	const top = topOf(elements)
	if (name === 'br') elements.line.push(lineText({ type: 'hardBreak' }))
	else if (name === 'img') readImage(elements.line, attributes, top.marks, top.link)
	else if (name === 'hr') {
		endParagraph(elements)
		put(holderOf(elements), { type: 'rule' })
	} else if (voidElements.has(name)) return success(end)
	else if (isBlock(name)) return openBlock(reading, name, attributes, end)
	else push(elements, inlineFrame(top, name, attributes))
	return success(end)
}

function openBlock({ elements, html }: Reading, name: string, attributes: Attributes, end: number): Result<number, ParseError> {
	closeImplied(elements, name)
	if (endsParagraph(name)) endParagraph(elements)
	else flush(elements)
	const top = topOf(elements)
	const holder = holderOf(elements)
	const mapped = mappedNode(elements, name, attributes)
	if (mapped === undefined) {
		push(elements, unwrapping(name, top))
		return success(end)
	}
	const { deeper, shape } = mapped
	const inRow = isCell(shape.type) && holder.kind === 'table'
	const depth = holder.depth + deeper + impliedRow(holder, shape.type)
	const place = { index: holder.content.length, parent: holder.place }
	// A table needs a level for its rows: all it holds stands in one.
	if (depth + (shape.kind === 'table' ? 1 : 0) > largestNesting) return refused('unsupported-nesting-depth', `blocks nest deeper than ${largestNesting} levels`, html, end, place)
	const marked = isCell(shape.type) ? { link: undefined, marks: [] } : { link: top.link, marks: top.marks }
	if (inRow) push(elements, { ...marked, attrs: {}, content: [], depth, kind: 'row', name: 'tr', place, type: 'tableRow' })
	push(elements, { ...marked, ...shape, content: [], depth, name, place: inRow ? { index: 0, parent: place } : place })
	return success(end)
}

// The node a block element opens where it stands, `deeper` the levels it adds to its holder's; `undefined` where it unwraps to its children: an item outside a list, a row outside a table, a cell outside both, and a `<summary>` not titling its `<details>`.
function mappedNode(elements: OpenElements, name: string, attributes: Attributes): { deeper: number; shape: Shape } | undefined {
	const top = topOf(elements)
	const holder = holderOf(elements)
	const level = headingLevel(name)
	const container = containerTypes[name]
	const cell = cellTypes[name]
	if (name === 'p') return { deeper: 0, shape: { attrs: {}, image: undefined, kind: 'text', type: 'paragraph' } }
	if (level > 0) return { deeper: 0, shape: { attrs: { level }, image: undefined, kind: 'text', type: 'heading' } }
	if (name === 'pre') return { deeper: 0, shape: { attrs: {}, code: [], kind: 'pre', type: 'codeBlock' } }
	if (name === 'blockquote') return { deeper: 1, shape: { attrs: {}, kind: 'blocks', type: 'blockquote' } }
	if (container !== undefined) return { deeper: 1, shape: { attrs: orderOf(name, attributes), kind: 'list', lastItem: undefined, type: container } }
	if (name === 'table') return { deeper: 1, shape: { attrs: {}, kind: 'table', type: 'table' } }
	if (name === 'details') return { deeper: 1, shape: { attrs: {}, kind: 'blocks', type: nearest(elements, 'details') < 0 ? 'expand' : 'nestedExpand' } }
	if (name === 'summary') return top.name === 'details' && holder.attrs['title'] === undefined ? { deeper: 0, shape: { attrs: {}, image: undefined, kind: 'text', type: 'summary' } } : undefined
	if (name === 'li') return holder.kind === 'list' ? { deeper: 0, shape: { attrs: {}, kind: 'blocks', type: 'listItem' } } : undefined
	if (name === 'tr') return holder.kind === 'table' ? { deeper: 1, shape: { attrs: {}, kind: 'row', type: 'tableRow' } } : undefined
	return cell !== undefined && (holder.kind === 'row' || holder.kind === 'table') ? { deeper: 0, shape: { attrs: {}, kind: 'blocks', type: cell } } : undefined
}

function orderOf(name: string, attributes: Attributes): AdfAttributes {
	const order = name === 'ol' ? readListStart(attributes.get('start') ?? '') : undefined
	return order === undefined ? {} : { order }
}
