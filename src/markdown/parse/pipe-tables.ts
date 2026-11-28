import type { Block, ParagraphBlock } from './parsed-blocks.ts'
import type { Claims } from '../flavour.ts'
import type { SourceLine } from './lines.ts'
import type { SourcePosition } from '../../result.ts'
import { barePipeCells, isDelimiterRow, isPipeAlignment, malformedPipeTable, pipeCells } from '../pipe-table-syntax.ts'
import { isBlankLine, trimSpace } from '../commonmark/grammar.ts'
import { opensBlock } from './block-openers.ts'

export type OpenPipeTable = { kind: 'pipe-table'; position: SourcePosition; rows: [string[], ...string[][]] }

// GFM, Tables: a paragraph's last line heads a table where a delimiter row of its cell count follows. `above` is the paragraph's lines before that one.
export function gfmTable(claims: Claims, paragraph: readonly SourceLine[], opener: string): { above: SourceLine[]; table: OpenPipeTable } | undefined {
	if (claims.pipeTables !== 'gfm') return undefined
	const delimiter = pipeCells(opener) ?? barePipeCells(opener)
	const last = paragraph.at(-1)
	const header = last === undefined ? undefined : barePipeCells(last.text)
	if (last === undefined || delimiter === undefined || header?.length !== delimiter.length || !isDelimiterRow(delimiter)) return undefined
	return { above: paragraph.slice(0, -1), table: { kind: 'pipe-table', position: last.position, rows: [header, delimiter] } }
}

// GFM, Tables: a row without its leading `|` continues the table until a blank line or a line opening another block, and a line holding no `|` is one cell.
export function pipeTableRow(claims: Claims, line: string): string[] | undefined {
	const cells = pipeCells(line)
	if (cells !== undefined || claims.pipeTables !== 'gfm' || isBlankLine(line) || opensBlock(claims, line)) return cells
	return barePipeCells(line) ?? [trimSpace(line)]
}

export function pipeTableBlock(rows: readonly [string[], ...string[][]], position: SourcePosition, claims: Claims): Block {
	const [header, delimiter, ...body] = rows
	if (claims.pipeTables === 'flavour' && delimiter !== undefined && delimiter.some(isPipeAlignment)) {
		return faultedBlock('a pipe table carries no column alignment ADF could hold: this delimiter row holds an alignment colon', position)
	}
	if (delimiter === undefined || !isDelimiterRow(delimiter)) {
		return faultedBlock('a pipe table underlines its header with a row of `-` runs: this one has none; \\| at the start of every row keeps them literal text', position)
	}
	const padsShortRows = claims.pipeTables === 'gfm'
	const ragged = [delimiter, ...body].find((row) => (padsShortRows && row !== delimiter ? row.length > header.length : row.length !== header.length))
	if (ragged !== undefined) return faultedBlock(`a pipe table row holds ${cellCount(ragged.length)} where its header holds ${cellCount(header.length)}`, position)
	let held = header.length + delimiter.length
	let padding = 0
	for (const row of body) {
		held += row.length
		padding += header.length - row.length
	}
	if (padding > held) {
		return faultedBlock(`a pipe table's short rows would pad ${cellCount(padding)}, more than the ${cellCount(held)} it holds: write the empty cells out`, position)
	}
	const padded = body.map((row) => [...row, ...Array.from({ length: header.length - row.length }, () => '')])
	return { kind: 'table', position, rows: [header, ...padded] }
}

// spec/flavour.md, Tables: GFM's table without the leading pipes, which no line of it claims.
export function bareTableFault(paragraph: ParagraphBlock, claims: Claims): Block | undefined {
	if (claims.pipeTables !== 'flavour') return undefined
	let header: string[] | undefined
	for (const line of paragraph.text.split('\n')) {
		const cells = barePipeCells(line)
		if (header !== undefined && cells !== undefined && cells.length === header.length && isDelimiterRow(cells)) {
			return faultedBlock('a pipe table opens every row with `|`: this one does not; \\| keeps a pipe literal text', paragraph.position)
		}
		header = cells
	}
	return undefined
}

function cellCount(count: number): string {
	return `${count} cell${count === 1 ? '' : 's'}`
}

function faultedBlock(message: string, position: SourcePosition): Block {
	return { fault: malformedPipeTable(message), kind: 'fault', position }
}
