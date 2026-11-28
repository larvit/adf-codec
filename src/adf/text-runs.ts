import type { AdfMark, AdfNode } from './document.ts'
import type { JsonValue } from '../json-value.ts'
import { sameCanonicalJson } from '../canonical-json.ts'

// No attrs, content or empty marks; a format may spell this node as text, and anything more rides a carry.
export function isSpellableText(node: AdfNode): boolean {
	return node.type === 'text' && node.attrs === undefined && node.content === undefined && node.marks?.length !== 0
}

export function isUnmarkedSpellableText(node: AdfNode): boolean {
	return isSpellableText(node) && node.marks === undefined
}

export function identicalMark(left: AdfMark, right: AdfMark): boolean {
	return sameCanonicalJson(markKey(left), markKey(right))
}

// A mark serializes only against another of its type, so a long `href` is not written once per text node.
export function identicalMarks(left: readonly AdfMark[], right: readonly AdfMark[]): boolean {
	return left.length === right.length && left.every((mark, at) => mark === right[at] || (mark.type === right[at]?.type && sameCanonicalJson(markKey(mark), markKey(right[at]))))
}

export function mergeAdjacentText(nodes: readonly AdfNode[], joins: (previous: AdfNode, node: AdfNode) => boolean): AdfNode[] {
	return mergedTextRuns(nodes, joins).map(({ node }) => node)
}

// `first`: the index of the first of the nodes merged into `node`.
export function mergedTextRuns(nodes: readonly AdfNode[], joins: (previous: AdfNode, node: AdfNode) => boolean): { first: number; node: AdfNode }[] {
	const merged: { first: number; node: AdfNode }[] = []
	for (const [index, node] of nodes.entries()) {
		const previous = merged[merged.length - 1]
		if (previous !== undefined && joins(previous.node, node)) {
			previous.node = { ...previous.node, text: `${previous.node.text ?? ''}${node.text ?? ''}` }
			continue
		}
		merged.push({ first: index, node })
	}
	return merged
}

function markKey(mark: AdfMark): JsonValue {
	return mark.attrs === undefined ? [mark.type] : [mark.type, mark.attrs]
}
