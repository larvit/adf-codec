import type { AdfNode } from './document.ts'
import { blockNodeModel } from './block-nodes.ts'
import { inlineNodeModel } from './inline-nodes.ts'
import { nodeContent } from './document.ts'

export const cellTypes = ['tableCell', 'tableHeader']
export const itemTypes = ['blockTaskItem', 'listItem']

// Text or an inline node: it stands in a line.
export function isInline(node: AdfNode): boolean {
	return node.type === 'text' || inlineNodeModel(node.type) !== undefined
}

// The levels `adfToPlainText` and the lossy wiki writer count towards `largestNesting`, the lossy writer recursing once per level: a list, a table, a row and a block holding blocks nest their children one level deeper, and an item, a cell and a block of inline content keep them at their own.
export function levelsBelow(node: AdfNode): number {
	if (cellTypes.includes(node.type) || itemTypes.includes(node.type)) return 0
	const model = blockNodeModel(node.type)
	if (model !== undefined) return model.contentModel === 'block' ? 1 : 0
	return nodeContent(node).every(isInline) ? 0 : 1
}
