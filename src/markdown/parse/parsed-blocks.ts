import type { ConvertFault, Read, SourcePosition } from '../../result.ts'
import type { DirectiveAttributes } from '../directive/syntax.ts'
import type { LinkDefinition } from '../commonmark/link-syntax.ts'

export type Block = { position: SourcePosition } & (
	| { argument: string | undefined; attributes: DirectiveAttributes; blocks: Block[] | undefined; kind: 'directive'; name: string }
	| { blocks: Block[]; kind: 'blockquote' }
	| { construct: string; kind: 'html' }
	| { fault: ConvertFault; kind: 'fault' }
	| { delimiter: string; items: Block[][]; kind: 'bulletList' }
	| { delimiter: string; items: Block[][]; kind: 'orderedList'; start: number }
	| { kind: 'code'; language: string; text: string }
	| { kind: 'heading'; level: number; text: string; trailing?: Read<DirectiveAttributes> }
	// item: right after a list item's marker; line: alone on the line above its block.
	| { attributes: DirectiveAttributes; kind: 'marker'; placement: 'item' | 'line' }
	| { kind: 'paragraph'; text: string; trailing?: Read<DirectiveAttributes> }
	| { kind: 'rule' }
	| { kind: 'table'; rows: string[][] }
)

export type ParsedBlocks = { blocks: Block[]; definitions: Map<string, LinkDefinition> }

export type DirectiveBlock = Extract<Block, { kind: 'directive' }>

export type ListBlock = Extract<Block, { items: Block[][] }>

export type MarkerBlock = Extract<Block, { kind: 'marker' }>

export type ParagraphBlock = Extract<Block, { kind: 'paragraph' }>
