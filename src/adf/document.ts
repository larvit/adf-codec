import type { JsonValue } from '../json-value.ts'

export type AdfAttributes = { [key: string]: JsonValue }

export type AdfMark = {
	attrs?: AdfAttributes
	type: string
}

export type AdfNode = {
	attrs?: AdfAttributes
	content?: AdfNode[]
	marks?: AdfMark[]
	text?: string
	type: string
}

export type EmptyKey = 'attrs' | 'content' | 'marks'

export type AdfDocument = {
	content?: AdfNode[]
	type: 'doc'
	version: number
}

export function holdsOnlyAttributes(node: AdfNode, attributes: readonly string[]): boolean {
	if (nodeMarks(node).length > 0 || emptyKeys(node).length > 0) return false
	return Object.keys(nodeAttrs(node)).every((key) => attributes.includes(key))
}

export function emptyKeys(held: { attrs?: AdfAttributes; content?: AdfNode[]; marks?: AdfMark[] }): EmptyKey[] {
	const keys: EmptyKey[] = []
	if (held.attrs !== undefined && Object.keys(held.attrs).length === 0) keys.push('attrs')
	if (held.content?.length === 0) keys.push('content')
	if (held.marks?.length === 0) keys.push('marks')
	return keys
}

export function nodeAttrs(node: { attrs?: AdfAttributes }): Readonly<AdfAttributes> {
	return node.attrs ?? {}
}

export function nodeContent(node: { content?: AdfNode[] }): readonly AdfNode[] {
	return node.content ?? []
}

export function nodeMarks(node: { marks?: AdfMark[] }): readonly AdfMark[] {
	return node.marks ?? []
}
