import type { AdfAttributes, AdfMark, AdfNode } from './document.ts'
import type { ConvertFault } from '../result.ts'
import { blockNodeModel } from './block-nodes.ts'
import { inlineNodeModel } from './inline-nodes.ts'
import { largestNesting } from '../nesting.ts'
import { nodeAttrs, nodeContent, nodeMarks } from './document.ts'
import { overNested } from '../json-value.ts'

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

export function attributeNestingMessage(key: string, type: string): string {
	return `the ${key} attribute of ${type} nests deeper than the ${largestNesting} levels an attribute carries`
}

export function nestingFault(nodes: readonly AdfNode[]): ConvertFault | undefined {
	const pending: AdfNode[] = [...nodes]
	for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
		const fault = attributesFault(nodeAttrs(node), node.type) ?? marksFault(nodeMarks(node))
		if (fault !== undefined) return fault
		for (const child of nodeContent(node)) pending.push(child)
	}
	return undefined
}

function marksFault(marks: readonly AdfMark[]): ConvertFault | undefined {
	for (const mark of marks) {
		const fault = attributesFault(nodeAttrs(mark), mark.type)
		if (fault !== undefined) return fault
	}
	return undefined
}

function attributesFault(attrs: AdfAttributes, type: string): ConvertFault | undefined {
	for (const [key, value] of Object.entries(attrs)) {
		if (overNested(value)) return { code: 'unsupported-nesting-depth', message: attributeNestingMessage(key, type) }
	}
	return undefined
}
