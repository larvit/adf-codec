import type { AdfMark } from '../../../adf/document.ts'
import type { Attributes } from './tags.ts'
import type { Holder } from './holders.ts'
import type { Line, Link } from './lines.ts'
import { built, codeText, put } from './holders.ts'
import { cellTypes, headContent, isBlock, isCell, markElements, tableParts } from './elements.ts'
import { flushLine } from './lines.ts'
import { linkMarkFrom } from '../../../adf/mark-attributes.ts'
import { titled } from './tags.ts'

type HolderFrame = Holder & Marked

// An open element with no content of its own: `unwrap` and `inline` hand theirs to the holder under them, and `hidden` drops it. `opens` is the link an `<a>` starts.
// `root` is the frame of the outermost hidden element around this one, itself included.
type Passing = Marked & { holder: HolderFrame } & ({ kind: 'hidden'; root: number } | { kind: 'unwrap' } | { kind: 'inline'; opens: Link | undefined })

type Frame = HolderFrame | Passing

// `link` is the nearest open `<a>` marking its text as a link; `marks` holds the marks of every element open here, each type once, the outermost first.
type Marked = { link: Link | undefined; marks: AdfMark[]; name: string }

export type OpenElements = {
	// Where each open table and cell stands in `frames`: an end tag inside the last closes no element around it.
	barriers: number[]
	frames: Frame[]
	line: Line
	// Where the open elements of each name stand in `frames`, so no tag walks them all to find one.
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
	const root: HolderFrame = { attrs: {}, content: [], depth: 0, kind: 'blocks', link: undefined, marks: [], name: '', place: undefined, type: 'doc' }
	return { barriers: [], frames: [root], line: [], open: new Map(), root }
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

export function push(elements: OpenElements, opened: Frame): void {
	const { barriers, frames, open } = elements
	const named = open.get(opened.name)
	if (named === undefined) open.set(opened.name, [frames.length])
	else named.push(frames.length)
	if (isBarrier(opened)) barriers.push(frames.length)
	frames.push(opened)
}

function isBarrier(frame: Frame): boolean {
	return frame.kind === 'table' || isCell(typeOf(frame))
}

// The node type a frame's element reads as, '' where it has no node of its own.
function typeOf(frame: Frame | undefined): string {
	return frame === undefined || isPassing(frame) ? '' : frame.type
}

// Where the nearest open element of this name stands in `frames`, -1 where none is open.
export function nearest(elements: OpenElements, name: string): number {
	return elements.open.get(name)?.at(-1) ?? -1
}

// An element a browser shows nothing of, with all it holds.
export function hiding(elements: OpenElements, name: string): Passing {
	const top = topOf(elements)
	return { holder: holding(top), kind: 'hidden', link: top.link, marks: top.marks, name, root: top.kind === 'hidden' ? top.root : elements.frames.length }
}

// An element handing its content to the holder around it.
export function unwrapping(name: string, top: Frame): Passing {
	return { holder: holding(top), kind: 'unwrap', link: top.link, marks: top.marks, name }
}

export function inlineFrame(top: Frame, name: string, attributes: Attributes): Passing {
	const href = name === 'a' ? attributes.get('href') : undefined
	const mark = href === undefined ? markElements.get(name) : linkMarkFrom(titled(href, attributes))
	const marked = mark !== undefined && top.marks.every(({ type }) => type !== mark.type)
	const opens = marked && mark.type === 'link' ? { asides: [] } : undefined
	return { holder: holding(top), kind: 'inline', link: opens ?? top.link, marks: marked ? [...top.marks, mark] : top.marks, name, opens }
}

// Ends the hidden element around a start tag where HTML's parser ends it for a missing end tag, so what follows is read.
export function endHidden(elements: OpenElements, name: string): void {
	const top = topOf(elements)
	if (top.kind !== 'hidden') return
	const end = hiddenEnds.get(elements.frames[top.root]?.name ?? '')
	if (end?.endedBy(name) === true && end.unlessInside.every((inner) => nearest(elements, inner) < top.root)) closeThrough(elements, top.root)
}

export function flush(elements: OpenElements): void {
	flushLine(elements.line, holderOf(elements))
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
	const floor = tableParts.has(name) ? nearest(elements, 'table') : (elements.barriers.at(-1) ?? 1)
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
	const { barriers, frames, line, open } = elements
	const closing = topOf(elements)
	if (closing.kind !== 'inline' && closing.kind !== 'hidden') flush(elements)
	frames.pop()
	open.get(closing.name)?.pop()
	if (isBarrier(closing)) barriers.pop()
	if (closing.kind === 'inline') for (const aside of closing.opens?.asides ?? []) for (const node of aside) line.push({ aside: true, image: undefined, node })
	if (isPassing(closing)) return
	const holder = holderOf(elements)
	if (closing.type === 'summary') holder.attrs = { ...holder.attrs, title: closing.content.map((node) => (node.type === 'text' ? (node.text ?? '') : ' ')).join('') }
	else if (closing.kind === 'text' && closing.image !== undefined) put(holder, closing.image)
	else if (closing.kind === 'pre') put(holder, built(closing, codeText(closing.code)))
	else if (closing.kind === 'blocks' && closing.type !== 'blockquote') put(holder, built(closing, closing.content.length === 0 ? [{ type: 'paragraph' }] : closing.content))
	else if (closing.content.length > 0) put(holder, built(closing, closing.content))
}
