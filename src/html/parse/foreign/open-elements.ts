import type { AdfMark, AdfNode } from '../../../adf/document.ts'
import type { Attributes } from './tags.ts'
import type { Holder, Shape } from './holders.ts'
import type { Line, Link } from './lines.ts'
import type { Place } from '../source.ts'
import { built, childFor, codeText } from './holders.ts'
import { cellTypes, headContent, isBlock, isCell, markElements, tableParts } from './elements.ts'
import { endedLine, imageItem, lineText, textNode } from './lines.ts'
import { linkMarkFrom } from '../../../adf/mark-attributes.ts'
import { titled, whitespace } from './tags.ts'

type HolderFrame = Holder & Marked

// An open element with no content of its own: `unwrap` and `inline` hand theirs to the holder under them, and `hidden` drops it. `opens` is the link an `<a>` starts.
// `root` is the frame of the outermost hidden element around this one, itself included.
type Passing = Marked & { holder: HolderFrame } & ({ kind: 'hidden'; root: number } | { kind: 'unwrap' } | { kind: 'inline'; opens: Link | undefined })

type Frame = HolderFrame | Passing

// `link` is the nearest open `<a>` marking its text as a link; `marks` holds the marks of every element open here, each type once, the outermost first.
// `barrier` is where the nearest open table or cell stands in `frames`, this element included and 0 where none is open: an end tag inside it closes no element around it.
type Marked = { barrier: number; link: Link | undefined; marks: AdfMark[]; name: string }

// The reader's state, written by this file's functions alone.
export type OpenElements = {
	frames: Frame[]
	line: Line
	// Where the open elements of each name stand in `frames`, so no tag walks them all to find one; `push` and `pop` alone write it and `frames`.
	open: Map<string, number[]>
	root: HolderFrame
}

// `endedBy` tells the start tags that end a hidden element whose end tag is missing (WHATWG HTML §13.1.2.4); one of `unlessInside` open inside it takes the tag instead.
type HiddenEnd = { endedBy: (name: string) => boolean; unlessInside: readonly string[] }

const cellEnd: HiddenEnd = { endedBy: (name) => name === 'tr' || Object.hasOwn(cellTypes, name), unlessInside: ['table'] }
// The start tags ending each hidden element, by the hidden element's name; no start tag ends any other.
const hiddenEnds: ReadonlyMap<string, HiddenEnd> = new Map([
	['head', { endedBy: (name) => !headContent.has(name), unlessInside: [] }],
	['li', { endedBy: (name) => name === 'li', unlessInside: ['ol', 'ul'] }],
	['p', { endedBy: (name) => name === 'hr' || isBlock(name), unlessInside: [] }],
	['td', cellEnd],
	['th', cellEnd],
	['tr', { endedBy: (name) => name === 'tr', unlessInside: ['table'] }],
])

export function openElements(): OpenElements {
	const root: HolderFrame = { attrs: {}, barrier: 0, content: [], depth: 0, kind: 'blocks', link: undefined, marks: [], name: '', place: undefined, type: 'doc' }
	return { frames: [root], line: [], open: new Map(), root }
}

export function topOf(elements: OpenElements): Frame {
	return elements.frames.at(-1) ?? elements.root
}

export function holderOf(elements: OpenElements): HolderFrame {
	return holding(topOf(elements))
}

function holding(frame: Frame): HolderFrame {
	return isPassing(frame) ? frame.holder : frame
}

function isPassing(frame: Frame): frame is Passing {
	return frame.kind === 'hidden' || frame.kind === 'inline' || frame.kind === 'unwrap'
}

function push({ frames, open }: OpenElements, opened: Frame): void {
	const named = open.get(opened.name)
	if (named === undefined) open.set(opened.name, [frames.length])
	else named.push(frames.length)
	frames.push(opened)
}

function pop({ frames, open }: OpenElements): void {
	open.get(frames.pop()?.name ?? '')?.pop()
}

// The node type a frame's element reads as, '' where it has no node of its own.
function typeOf(frame: Frame | undefined): string {
	return frame === undefined || isPassing(frame) ? '' : frame.type
}

// Where the nearest open element of this name stands in `frames`, -1 where none is open.
export function nearest(elements: OpenElements, name: string): number {
	return elements.open.get(name)?.at(-1) ?? -1
}

// Opens an element a browser shows nothing of, with all it holds.
export function openHidden(elements: OpenElements, name: string): void {
	const top = topOf(elements)
	push(elements, { barrier: top.barrier, holder: holding(top), kind: 'hidden', link: top.link, marks: top.marks, name, root: top.kind === 'hidden' ? top.root : elements.frames.length })
}

// Opens an element handing its content to the holder around it.
export function openUnwrapped(elements: OpenElements, name: string): void {
	const top = topOf(elements)
	push(elements, { barrier: top.barrier, holder: holding(top), kind: 'unwrap', link: top.link, marks: top.marks, name })
}

export function openInline(elements: OpenElements, name: string, attributes: Attributes): void {
	const top = topOf(elements)
	const href = name === 'a' ? attributes.get('href') : undefined
	const mark = href === undefined ? markElements.get(name) : linkMarkFrom(titled(href, attributes))
	const marked = mark !== undefined && top.marks.every(({ type }) => type !== mark.type)
	const opens = marked && mark.type === 'link' ? { asides: [] } : undefined
	push(elements, { barrier: top.barrier, holder: holding(top), kind: 'inline', link: opens ?? top.link, marks: marked ? [...top.marks, mark] : top.marks, name, opens })
}

// Opens an element holding content of its own, `depth` and `place` those of its node; a cell straight in a table opens the row around it first.
export function openHolder(elements: OpenElements, name: string, shape: Shape, depth: number, place: Place): void {
	const top = topOf(elements)
	const inRow = isCell(shape.type) && holding(top).kind === 'table'
	const marked = isCell(shape.type) ? { link: undefined, marks: [] } : { link: top.link, marks: top.marks }
	if (inRow) push(elements, { ...marked, attrs: {}, barrier: top.barrier, content: [], depth, kind: 'row', name: 'tr', place, type: 'tableRow' })
	const barrier = shape.kind === 'table' || isCell(shape.type) ? elements.frames.length : top.barrier
	push(elements, { ...marked, ...shape, barrier, content: [], depth, name, place: inRow ? { index: 0, parent: place } : place })
}

// Text where it stands: code in a `<pre>`, nothing in a hidden element, and anywhere else the line's text, each run of white space one space.
export function addText(elements: OpenElements, text: string): void {
	const top = topOf(elements)
	if (top.kind === 'pre') top.code.push(text)
	else if (top.kind !== 'hidden') elements.line.push(lineText(textNode(text.replace(whitespace, ' '), top.marks)))
}

export function setCodeLanguage(elements: OpenElements, language: string): void {
	const top = topOf(elements)
	if (top.kind === 'pre' && top.attrs['language'] === undefined) top.attrs = { language }
}

export function addInline(elements: OpenElements, node: AdfNode): void {
	elements.line.push(lineText(node))
}

export function addImage(elements: OpenElements, attributes: Attributes): void {
	const top = topOf(elements)
	const item = imageItem(attributes, top.marks, top.link)
	if (item?.image?.aside !== undefined) top.link?.asides.push(item.image.aside)
	if (item !== undefined) elements.line.push(item)
}

export function putBlock(elements: OpenElements, node: AdfNode): void {
	put(holderOf(elements), node)
}

// Puts a block where its holder takes it: a block between two items of a list joins the item before it.
function put(holder: HolderFrame, node: AdfNode): void {
	if (holder.kind === 'list' && node.type !== 'listItem' && holder.lastItem !== undefined) {
		holder.lastItem.push(node)
		return
	}
	const child = childFor(holder, node)
	holder.content.push(child)
	if (holder.kind === 'list') holder.lastItem = child.content
}

// Ends the hidden element around a start tag where HTML's parser ends it for a missing end tag, so what follows is read.
export function endHidden(elements: OpenElements, name: string): void {
	const top = topOf(elements)
	if (top.kind !== 'hidden') return
	const end = hiddenEnds.get(elements.frames[top.root]?.name ?? '')
	if (end?.endedBy(name) === true && end.unlessInside.every((inner) => nearest(elements, inner) < top.root)) closeThrough(elements, top.root)
}

// Ends the line at a block boundary: it is a paragraph of its holder, or the next line of the paragraph, heading or summary it stands in.
export function flush(elements: OpenElements): void {
	const holder = holderOf(elements)
	const { alone, nodes } = endedLine(elements.line.splice(0))
	if (nodes.length === 0) return
	if (alone?.link?.asides.at(-1) === alone?.aside) alone?.link?.asides.pop()
	if (holder.kind !== 'text') {
		put(holder, alone === undefined ? { content: nodes, type: 'paragraph' } : alone.media)
		return
	}
	holder.image = holder.content.length === 0 && holder.type === 'paragraph' ? alone?.media : undefined
	if (holder.content.length > 0) holder.content.push({ type: 'hardBreak' })
	for (const node of nodes) holder.content.push(node)
}

// A block ends the paragraph, heading or summary it starts in, as a `<p>` ends at the next block's start tag (WHATWG HTML §13.1.2.4).
export function endParagraph(elements: OpenElements): void {
	const holder = holderOf(elements)
	if (holder.kind === 'text') closeThrough(elements, elements.frames.lastIndexOf(holder))
	flush(elements)
}

export function closeThrough(elements: OpenElements, index: number): void {
	while (elements.frames.length > index) close(elements)
}

// Closes the nearest open element of this name. An end tag never closes through a table opened inside that element, and one naming no part of a table never through a cell either.
export function closeNamed(elements: OpenElements, name: string): void {
	const found = nearest(elements, name)
	const floor = tableParts.has(name) ? nearest(elements, 'table') : topOf(elements).barrier
	if (topOf(elements).kind === 'pre' && !isBlock(name)) return
	if (found >= Math.max(floor, 1)) closeThrough(elements, found)
}

// An item, row or cell ends at the next one's start tag (WHATWG HTML §13.1.2.4), unless a list or table opened inside it.
export function closeImplied(elements: OpenElements, name: string): void {
	const item = name === 'li' ? nearest(elements, 'li') : -1
	const row = name === 'tr' ? nearest(elements, 'tr') : -1
	const cell = Object.hasOwn(cellTypes, name) ? Math.max(nearest(elements, 'td'), nearest(elements, 'th')) : -1
	const table = nearest(elements, 'table')
	if (item > Math.max(nearest(elements, 'ol'), nearest(elements, 'ul')) && typeOf(elements.frames[item]) === 'listItem') closeThrough(elements, item)
	if (row > table && elements.frames[row]?.kind === 'row') closeThrough(elements, row)
	if (cell > Math.max(table, nearest(elements, 'tr')) && isCell(typeOf(elements.frames[cell]))) closeThrough(elements, cell)
}

function close(elements: OpenElements): void {
	const closing = topOf(elements)
	if (closing.kind !== 'inline' && closing.kind !== 'hidden') flush(elements)
	pop(elements)
	if (closing.kind === 'inline') for (const aside of closing.opens?.asides ?? []) for (const node of aside) elements.line.push({ aside: true, image: undefined, node })
	if (isPassing(closing)) return
	const holder = holderOf(elements)
	if (closing.type === 'summary') holder.attrs = { ...holder.attrs, title: closing.content.map((node) => (node.type === 'text' ? (node.text ?? '') : ' ')).join('') }
	else if (closing.kind === 'text' && closing.image !== undefined) put(holder, closing.image)
	else if (closing.kind === 'pre') put(holder, built(closing, codeText(closing.code)))
	else if (closing.kind === 'blocks' && closing.type !== 'blockquote') put(holder, built(closing, closing.content.length === 0 ? [{ type: 'paragraph' }] : closing.content))
	else if (closing.content.length > 0) put(holder, built(closing, closing.content))
}
