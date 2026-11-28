import type { Block, ParagraphBlock } from './parsed-blocks.ts'
import type { Claims } from '../flavour.ts'
import type { ContainerState } from './containers.ts'
import type { DirectiveAttributes } from '../directive/syntax.ts'
import type { Line, LineContext, SourceLine } from './lines.ts'
import type { Read, SourcePosition } from '../../result.ts'
import { appendBlock, applyDirectiveLine, defineLinks, endList, lastBlock } from './containers.ts'
import { atxHeading, closingCodeFence, decodeTextEscapes, isBlankLine, isThematicBreak, openingCodeFence, openingHtmlBlock, setextHeadingLevel } from '../commonmark/grammar.ts'
import { bareTableFault, gfmTable, type OpenPipeTable, pipeTableBlock, pipeTableRow } from './pipe-tables.ts'
import { directiveEscape, malformedDirective, markerOpener, readDirectiveLine } from '../directive/syntax.ts'
import { indentedCodeColumns, leadingColumns, lineText, openerText, removeColumns } from './lines.ts'
import { opensBlock } from './block-openers.ts'
import { pipeCells } from '../pipe-table-syntax.ts'
import { readLinkDefinitions } from '../commonmark/link-reference-definitions.ts'
import { readTrailingMarker, type TrailingMarker } from '../directive/id-marker.ts'

export type OpenLeaf =
	| OpenPipeTable
	| ({ position: SourcePosition } & (
			| { closer: RegExp | undefined; construct: string; kind: 'html' }
			| { held: string[]; kind: 'indented-code'; lines: string[] }
			| { indentation: number; info: string; kind: 'fenced-code'; lines: string[]; marker: string }
			| { kind: 'paragraph'; lines: [SourceLine, ...SourceLine[]] }
	  ))

type OpenParagraph = Extract<OpenLeaf, { kind: 'paragraph' }>

// A claimed line ends the lazy continuation CommonMark would fold it into (spec/flavour.md).
export function continuesLazily(leaf: OpenLeaf | undefined, line: Line, claims: Claims): boolean {
	if (leaf?.kind !== 'paragraph' || isBlankLine(line.text)) return false
	if (leadingColumns(line) >= indentedCodeColumns) return true
	return !opensBlock(claims, openerText(line))
}

// Returns the leaf open after this line, which every open container continues.
export function readBlockLine(state: ContainerState, leaf: OpenLeaf | undefined, line: Line, at: LineContext): OpenLeaf | undefined {
	if (leaf?.kind === 'fenced-code') {
		if (closingCodeFence(openerText(line), leaf.marker)) return closeLeaf(state, leaf, at)
		leaf.lines.push(lineText(removeColumns(line, leaf.indentation)))
		return leaf
	}
	if (leaf?.kind === 'html') return (leaf.closer === undefined ? isBlankLine(line.text) : leaf.closer.test(lineText(line))) ? closeLeaf(state, leaf, at) : leaf
	if (leaf?.kind === 'pipe-table') {
		const cells = leadingColumns(line) < indentedCodeColumns ? pipeTableRow(at.claims, openerText(line)) : undefined
		if (cells !== undefined) {
			leaf.rows.push(cells)
			return leaf
		}
	}
	if (leaf?.kind === 'indented-code' && readIndentedCodeLine(leaf, line)) return leaf
	const open = leaf?.kind === 'paragraph' ? leaf : closeLeaf(state, leaf, at)
	if (isBlankLine(line.text)) return closeLeaf(state, open, at)
	if (open === undefined && leadingColumns(line) >= indentedCodeColumns) {
		return { held: [], kind: 'indented-code', lines: [lineText(removeColumns(line, indentedCodeColumns))], position: at.position }
	}
	return openLeaf(state, open, line, at)
}

function readIndentedCodeLine(leaf: Extract<OpenLeaf, { kind: 'indented-code' }>, line: Line): boolean {
	if (isBlankLine(line.text)) {
		leaf.held.push(lineText(removeColumns(line, indentedCodeColumns)))
		return true
	}
	if (leadingColumns(line) < indentedCodeColumns) return false
	for (const held of leaf.held) leaf.lines.push(held)
	leaf.lines.push(lineText(removeColumns(line, indentedCodeColumns)))
	leaf.held.length = 0
	return true
}

function openLeaf(state: ContainerState, leaf: OpenParagraph | undefined, line: Line, at: LineContext): OpenLeaf | undefined {
	const { claims, position } = at
	const opener = openerText(line)
	const directive = claims.directives ? readDirectiveLine(opener) : undefined
	if (directive !== undefined) {
		closeLeaf(state, leaf, at)
		if (directive.fault === undefined) applyDirectiveLine(state, directive.value, position)
		else appendBlock(state, { fault: directive.fault, kind: 'fault', position })
		return undefined
	}
	const table = leadingColumns(line) < indentedCodeColumns ? openGfmTable(state, leaf, opener, at) : undefined
	if (table !== undefined) return table
	const cells = claims.pipeTables === false ? undefined : pipeCells(opener)
	if (cells !== undefined) {
		closeLeaf(state, leaf, at)
		return { kind: 'pipe-table', position, rows: [cells] }
	}
	const underline = readSetextUnderline(state, leaf, opener, claims)
	if (underline.read || readLineBlock(state, underline.leaf, opener, at)) return undefined
	const fence = openingCodeFence(opener)
	if (fence !== undefined) {
		closeLeaf(state, underline.leaf, at)
		return { indentation: leadingColumns(line), info: fence.info, kind: 'fenced-code', lines: [], marker: fence.marker, position }
	}
	const html = openingHtmlBlock(opener, underline.leaf !== undefined)
	if (html === undefined) return appendParagraph(underline.leaf, lineText(line), position)
	closeLeaf(state, underline.leaf, at)
	const block: OpenLeaf = { closer: html.closer, construct: html.construct, kind: 'html', position }
	return html.closer?.test(lineText(line)) === true ? closeLeaf(state, block, at) : block
}

// The paragraph's lines above the table's header close as a paragraph of their own.
function openGfmTable(state: ContainerState, paragraph: OpenParagraph | undefined, opener: string, at: LineContext): OpenLeaf | undefined {
	const opened = paragraph === undefined ? undefined : gfmTable(at.claims, paragraph.lines, opener)
	if (paragraph === undefined || opened === undefined) return undefined
	const [first, ...later] = opened.above
	closeLeaf(state, first === undefined ? undefined : { ...paragraph, lines: [first, ...later] }, at)
	return opened.table
}

// A setext underline over a paragraph the definitions emptied is no heading: it opens the next block.
function readSetextUnderline(state: ContainerState, leaf: OpenParagraph | undefined, opener: string, claims: Claims): { leaf: OpenParagraph | undefined; read: boolean } {
	if (leaf === undefined) return { leaf, read: false }
	const level = setextHeadingLevel(opener)
	if (level === undefined) return { leaf, read: false }
	const paragraph = takeParagraph(state, leaf, claims)
	if (paragraph === undefined) return { leaf: undefined, read: false }
	appendBlock(state, paragraph.kind === 'fault' ? paragraph : (bareTableFault(paragraph, claims) ?? { ...paragraph, kind: 'heading', level }))
	return { leaf: undefined, read: true }
}

function readLineBlock(state: ContainerState, leaf: OpenParagraph | undefined, opener: string, at: LineContext): boolean {
	const { claims, position } = at
	if (isThematicBreak(opener)) {
		closeLeaf(state, leaf, at)
		appendBlock(state, { kind: 'rule', position })
		return true
	}
	const heading = atxHeading(opener)
	if (heading === undefined) return false
	closeLeaf(state, leaf, at)
	const trailed = claims.directives ? readTrailingMarker(heading.text, claims) : undefined
	appendBlock(state, { kind: 'heading', level: heading.level, position, ...trailedText(trailed?.text ?? heading.text, trailed) })
	return true
}

export function appendParagraph(leaf: OpenLeaf | undefined, line: string, position: SourcePosition): OpenLeaf {
	const text = line.replace(/^[ \t]+/, '')
	if (leaf?.kind !== 'paragraph') return { kind: 'paragraph', lines: [{ position, text }], position }
	leaf.lines.push({ position, text })
	return leaf
}

export function closeLeaf(state: ContainerState, leaf: OpenLeaf | undefined, { claims }: LineContext): undefined {
	if (leaf === undefined) return undefined
	const { position } = leaf
	if (leaf.kind === 'paragraph') {
		const paragraph = takeParagraph(state, leaf, claims)
		if (paragraph === undefined) endList(state)
		else appendBlock(state, paragraph.kind === 'fault' ? paragraph : (bareTableFault(paragraph, claims) ?? paragraph))
	} else if (leaf.kind === 'html') appendBlock(state, { construct: leaf.construct, kind: 'html', position })
	else if (leaf.kind === 'pipe-table') appendBlock(state, pipeTableBlock(leaf.rows, position, claims))
	else appendBlock(state, { kind: 'code', language: leaf.kind === 'fenced-code' ? decodeTextEscapes(leaf.info) : '', position, text: leaf.lines.join('\n') })
	return undefined
}

// The definitions a paragraph gives up are whole lines, so what is left starts at one this held. A trailing marker is read first: its id is no definition's destination.
function takeParagraph(state: ContainerState, leaf: OpenParagraph, claims: Claims): Extract<Block, { kind: 'fault' }> | ParagraphBlock | undefined {
	const lines = leaf.lines.map((line) => line.text).join('\n')
	const trailed = claims.directives ? readTrailingMarker(lines, claims) : undefined
	const { definitions, rest: text } = readLinkDefinitions(trailed?.text ?? lines)
	defineLinks(state, definitions)
	if (text === '' && trailed !== undefined) return { fault: malformedDirective(`an ${markerOpener}…} marker ends a paragraph holding no text once its link reference definitions are read; ${directiveEscape}`), kind: 'fault', position: leaf.position }
	if (text === '') return partMarker(state)
	const kept = leaf.lines[leaf.lines.length - text.split('\n').length]
	return { kind: 'paragraph', position: kept?.position ?? leaf.position, ...trailedText(text, trailed) }
}

// Definitions between a marker line and its block are no blank line: the fault stands after the marker, which reads it first.
function partMarker(state: ContainerState): undefined {
	const previous = lastBlock(state)
	if (previous?.kind !== 'marker' || previous.placement !== 'line') return undefined
	const fault = malformedDirective(`only a blank line, never a link reference definition, parts an ${markerOpener}…} marker from the rule or list below it, and no line parts it from any other block; ${directiveEscape}`)
	appendBlock(state, { fault, kind: 'fault', position: previous.position })
	return undefined
}

// A block holding no marker has no `trailing` key.
function trailedText(text: string, trailed: TrailingMarker | undefined): { text: string; trailing?: Read<DirectiveAttributes> } {
	return trailed === undefined ? { text } : { text, trailing: trailed.attributes }
}
