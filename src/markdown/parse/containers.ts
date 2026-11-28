import type { Block, DirectiveBlock, ListBlock, ParsedBlocks } from './parsed-blocks.ts'
import type { ContainerStack, EdgeContainer, OpenContainer, OpenDirective } from './container-stack.ts'
import type { ConvertFault, SourcePosition } from '../../result.ts'
import type { DirectiveLine } from '../directive/syntax.ts'
import type { LabelledLinkDefinition } from '../commonmark/link-reference-definitions.ts'
import type { Line, LineContext } from './lines.ts'
import { blockDirectiveForm } from '../directive/block.ts'
import { containerStack } from './container-stack.ts'
import { directiveEscape, malformedDirective, spellDirectiveCloser } from '../directive/syntax.ts'
import { holdsThematicBreak, isBlankLine, listMarker, markerInterruptsParagraph, thematicBreakTail, type ThematicBreakTail } from '../commonmark/grammar.ts'
import { indentedCodeColumns, largestOpenerIndentation, leadingColumns, lineText, removeColumns } from './lines.ts'
import { readItemMarker } from '../directive/id-marker.ts'

type ContainerStart = { kind: 'blockquote'; rest: Line } | { fresh: boolean; indentation: number; kind: 'item'; list: ListBlock; rest: Line }

type LeafOpener = { index: number; position: SourcePosition }

// The tree read so far and the containers open in it.
export type ContainerState = {
	endedLists: Set<ListBlock>
	// A leaf directive's opener, by the blocks holding it and its name, until a closer faults it.
	leafOpeners: Map<Block[], Map<string, LeafOpener>>
	open: ContainerStack
	parsed: ParsedBlocks
}

// The first container a line opens, with the thematic break its line may hold, which every later opener on the line checks.
export type ContainerOpening = { start: ContainerStart; tail: ThematicBreakTail | undefined }

export function containerState(): ContainerState {
	return { endedLists: new Set(), leafOpeners: new Map(), open: containerStack(), parsed: { blocks: [], definitions: new Map() } }
}

// The blocks of the innermost open container.
function currentBlocks(state: ContainerState): Block[] {
	return state.open.at(state.open.depth() - 1)?.blocks ?? state.parsed.blocks
}

export function appendBlock(state: ContainerState, block: Block): void {
	currentBlocks(state).push(block)
}

export function lastBlock(state: ContainerState): Block | undefined {
	return currentBlocks(state).at(-1)
}

// A paragraph holding only link reference definitions leaves no block, yet ends the list before it as any block does.
export function endList(state: ContainerState): void {
	const previous = lastBlock(state)
	if (isList(previous)) state.endedLists.add(previous)
}

// CommonMark: the first definition of a label is the one a reference takes.
export function defineLinks(state: ContainerState, definitions: readonly LabelledLinkDefinition[]): void {
	for (const { definition, label } of definitions) {
		if (!state.parsed.definitions.has(label)) state.parsed.definitions.set(label, definition)
	}
}

// A directive among the containers closed is unclosed, so a fault takes its place.
export function closeContainersFrom(state: ContainerState, depth: number): void {
	for (const container of state.open.drop(depth)) {
		if (container.kind === 'directive') container.parent[container.index] = unclosedDirective(container)
	}
}

function unclosedDirective(container: OpenDirective): Block {
	const fault = malformedDirective(`the ${container.name} container is unclosed: no ${spellDirectiveCloser(container.name)} follows inside the block holding it; ${directiveEscape}`)
	return { fault, kind: 'fault', position: container.position }
}

// A directive container has no continuation marker, so every line continues it.
export function matchContainers(state: ContainerState, leafOpen: boolean, line: Line): { depth: number; rest: Line } {
	if (isBlankLine(line.text)) return matchBlankLine(state, leafOpen, line, 0, 0)
	let quotesPassed = 0
	let rest = line
	for (const [index, { container, depth }] of state.open.edges().entries()) {
		const next = continuesContainer(container, rest)
		if (next === undefined) return { depth, rest }
		rest = next
		if (container.kind !== 'blockquote') continue
		quotesPassed += 1
		if (isBlankLine(rest.text)) return matchBlankLine(state, leafOpen, rest, index + 1, quotesPassed)
	}
	return { depth: state.open.depth(), rest }
}

// A blank line continues every list item up to the next blockquote, so it is matched in one step rather than one per item.
// A list item begins with at most one blank line: an empty one gives the second up.
function matchBlankLine(state: ContainerState, leafOpen: boolean, line: Line, from: number, quotesPassed: number): { depth: number; rest: Line } {
	const edges = state.open.edges()
	const nextQuote = state.open.quoteEdge(quotesPassed) ?? edges.length
	const stop = holdsEmptyItem(state, leafOpen) ? Math.min(nextQuote, edges.length - 1) : nextQuote
	return { depth: edges[stop]?.depth ?? state.open.depth(), rest: stop === from ? line : { column: line.column, spaces: 0, text: '' } }
}

// Only the innermost item is empty: opening a container inside an item gives it a block.
function holdsEmptyItem(state: ContainerState, leafOpen: boolean): boolean {
	const innermost = state.open.edges().at(-1)?.container
	return innermost?.kind === 'item' && innermost.blocks.length === 0 && !leafOpen
}

function continuesContainer(container: EdgeContainer, line: Line): Line | undefined {
	if (container.kind === 'blockquote') return blockquoteRest(removeColumns(line, largestOpenerIndentation))
	return leadingColumns(line, container.indentation) < container.indentation ? undefined : removeColumns(line, container.indentation)
}

function blockquoteRest(opener: Line): Line | undefined {
	if (opener.spaces > 0 || !opener.text.startsWith('>')) return undefined
	return removeColumns({ column: opener.column + 1, spaces: 0, text: opener.text.slice(1) }, 1)
}

// Reads without changing `state`: the caller closes the open leaf and the containers from `depth` before `openContainers`.
export function containerOpening(state: ContainerState, line: Line, paragraphOpen: boolean, depth: number, position: SourcePosition): ContainerOpening | undefined {
	if (leadingColumns(line) >= indentedCodeColumns) return undefined
	const tail = thematicBreakTail(lineText(line))
	const start = containerStart(line, tail, paragraphOpen, state.open.at(depth), position)
	return start === undefined ? undefined : { start, tail }
}

// Opens the line's containers, outermost first, and returns the line after the last one's marker.
export function openContainers(state: ContainerState, opening: ContainerOpening, { claims, position }: LineContext): Line {
	let rest = opening.start.rest
	let start: ContainerStart | undefined = opening.start
	while (start !== undefined) {
		openContainer(state, start, position)
		rest = start.kind === 'item' && claims.directives ? afterItemMarker(state, start.rest, position) : start.rest
		start = leadingColumns(rest) < indentedCodeColumns ? containerStart(rest, opening.tail, false, undefined, position) : undefined
	}
	return rest
}

function containerStart(
	line: Line,
	tail: ThematicBreakTail | undefined,
	paragraphOpen: boolean,
	enclosing: OpenContainer | undefined,
	position: SourcePosition,
): ContainerStart | undefined {
	const opener = removeColumns(line, largestOpenerIndentation)
	const blockquote = blockquoteRest(opener)
	if (blockquote !== undefined) return { kind: 'blockquote', rest: blockquote }
	if (holdsThematicBreak(tail, opener.text)) return undefined
	return itemStart(line, opener, paragraphOpen, enclosing, position)
}

function itemStart(line: Line, opener: Line, paragraphOpen: boolean, enclosing: OpenContainer | undefined, position: SourcePosition): ContainerStart | undefined {
	const marker = listMarker(opener.text)
	if (marker === undefined) return undefined
	const after: Line = { column: opener.column + marker.width, spaces: 0, text: opener.text.slice(marker.width) }
	const blank = isBlankLine(after.text)
	if (paragraphOpen && !markerInterruptsParagraph(marker.start, blank)) return undefined
	const spaces = leadingColumns(after)
	const padding = blank || spaces > indentedCodeColumns ? 1 : spaces
	const list = openList(marker.delimiter, marker.start, position)
	const continued = enclosing?.kind === 'item' && continuesList(enclosing.list, list)
	return {
		fresh: !continued,
		indentation: leadingColumns(line) + marker.width + padding,
		kind: 'item',
		list: continued ? enclosing.list : list,
		rest: blank ? after : removeColumns(after, padding),
	}
}

function openList(delimiter: string, start: number | undefined, position: SourcePosition): ListBlock {
	return start === undefined ? { delimiter, items: [], kind: 'bulletList', position } : { delimiter, items: [], kind: 'orderedList', position, start }
}

function openContainer(state: ContainerState, start: ContainerStart, position: SourcePosition): void {
	const held = currentBlocks(state)
	if (start.kind === 'blockquote') {
		const blockquote: EdgeContainer = { blocks: [], kind: 'blockquote', position }
		held.push(blockquote)
		return state.open.push(blockquote)
	}
	const list = start.fresh ? (continuedList(held.at(-1), start.list, state.endedLists) ?? start.list) : start.list
	if (start.fresh && list === start.list) held.push(list)
	const item: Block[] = []
	list.items.push(item)
	state.open.push({ blocks: item, indentation: start.indentation, kind: 'item', list })
}

// An empty item closes at the blank line after it, yet the next item continues its list unless that list ended.
function continuedList(previous: Block | undefined, list: ListBlock, ended: ReadonlySet<ListBlock>): ListBlock | undefined {
	return isList(previous) && !ended.has(previous) && continuesList(previous, list) ? previous : undefined
}

function continuesList(list: ListBlock, next: ListBlock): boolean {
	return list.kind === next.kind && list.delimiter === next.delimiter
}

function isList(block: Block | undefined): block is ListBlock {
	return block?.kind === 'bulletList' || block?.kind === 'orderedList'
}

function afterItemMarker(state: ContainerState, line: Line, position: SourcePosition): Line {
	const marker = line.spaces === 0 ? readItemMarker(line.text) : undefined
	if (marker === undefined) return line
	appendBlock(state, { attributes: marker.attributes, kind: 'marker', placement: 'item', position })
	return { column: line.column + marker.rest, spaces: 0, text: line.text.slice(marker.rest) }
}

export function applyDirectiveLine(state: ContainerState, directive: DirectiveLine, position: SourcePosition): void {
	if (directive.kind === 'closer') closeDirective(state, directive.name, position)
	else if (directive.kind === 'marker') appendBlock(state, { attributes: directive.attributes, kind: 'marker', placement: 'line', position })
	else {
		const { name } = directive
		openDirective(state, { argument: directive.argument, attributes: directive.attributes, blocks: blockDirectiveForm(name) === 'container' ? [] : undefined, kind: 'directive', name, position })
	}
}

function openDirective(state: ContainerState, block: DirectiveBlock): void {
	const parent = currentBlocks(state)
	const index = parent.push(block) - 1
	if (block.blocks === undefined) {
		const openers = state.leafOpeners.get(parent) ?? new Map<string, LeafOpener>()
		state.leafOpeners.set(parent, openers.set(block.name, { index, position: block.position }))
	} else state.open.push({ blocks: block.blocks, index, kind: 'directive', name: block.name, parent, position: block.position })
}

function closeDirective(state: ContainerState, name: string, position: SourcePosition): void {
	const closer = spellDirectiveCloser(name)
	if (blockDirectiveForm(name) === 'leaf') {
		faultLeafOpener(state, name, malformedDirective(`${name} takes no body, so no ${closer} closes it; ${directiveEscape}`), position)
		return
	}
	const depth = openDirectiveDepth(state, name)
	if (depth === undefined) {
		appendBlock(state, { fault: malformedDirective(`the closer ${closer} closes no ${name} container open where it stands; ${directiveEscape}`), kind: 'fault', position })
		return
	}
	closeContainersFrom(state, depth + 1)
	state.open.drop(depth)
}

function faultLeafOpener(state: ContainerState, name: string, fault: ConvertFault, position: SourcePosition): void {
	const held = currentBlocks(state)
	const openers = state.leafOpeners.get(held)
	const opener = openers?.get(name)
	openers?.delete(name)
	if (opener === undefined) held.push({ fault, kind: 'fault', position })
	else held[opener.index] = { fault, kind: 'fault', position: opener.position }
}

// A closer crosses no list item or blockquote edge.
function openDirectiveDepth(state: ContainerState, name: string): number | undefined {
	const depth = state.open.directiveDepth(name)
	return depth === undefined || depth < (state.open.edges().at(-1)?.depth ?? -1) ? undefined : depth
}
