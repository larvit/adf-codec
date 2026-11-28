import type { Claims } from '../flavour.ts'
import type { SourcePosition } from '../../result.ts'
import { replaceNullCharacters } from '../commonmark/grammar.ts'

// A cut through a tab leaves its columns as blank `spaces` before `text`; a marker check reads `spaces` first unless a code-indent guard precedes.
export type Line = { column: number; spaces: number; text: string }

export type LineContext = { claims: Claims; position: SourcePosition }

export type SourceLine = { position: SourcePosition; text: string }

export const indentedCodeColumns = 4
export const largestOpenerIndentation = 3
const tabStop = 4

export function* sourceLines(markdown: string): Generator<SourceLine> {
	let line = 1
	let start = 0
	for (let index = 0; index < markdown.length; index += 1) {
		const character = markdown.charAt(index)
		if (character !== '\n' && character !== '\r') continue
		yield sourceLine(markdown, line, start, index)
		if (character === '\r' && markdown.charAt(index + 1) === '\n') index += 1
		line += 1
		start = index + 1
	}
	if (start < markdown.length) yield sourceLine(markdown, line, start, markdown.length)
}

function sourceLine(markdown: string, line: number, start: number, end: number): SourceLine {
	return { position: { line, offset: start }, text: replaceNullCharacters(markdown.slice(start, end)) }
}

// `upTo` caps the cost: checking a line against an item's width reads at most that width.
export function leadingColumns(line: Line, upTo = Infinity): number {
	let columns = line.spaces
	for (const character of line.text) {
		if (columns >= upTo) break
		if (character === ' ') columns += 1
		else if (character === '\t') columns += tabStop - ((line.column + columns) % tabStop)
		else break
	}
	return columns
}

// CommonMark's tab stops.
export function removeColumns(line: Line, columns: number): Line {
	const target = line.column + columns
	if (line.spaces >= columns) return { column: target, spaces: line.spaces - columns, text: line.text }
	let column = line.column + line.spaces
	let index = 0
	while (column < target && index < line.text.length) {
		const character = line.text.charAt(index)
		if (character !== ' ' && character !== '\t') break
		const width = character === ' ' ? 1 : tabStop - (column % tabStop)
		index += 1
		if (column + width > target) return { column: target, spaces: column + width - target, text: line.text.slice(index) }
		column += width
	}
	return { column, spaces: 0, text: line.text.slice(index) }
}

export function lineText(line: Line): string {
	return line.spaces === 0 ? line.text : ' '.repeat(line.spaces) + line.text
}

// The line as an opener reads it: past the indentation a block opener may take.
export function openerText(line: Line): string {
	return lineText(removeColumns(line, largestOpenerIndentation))
}
