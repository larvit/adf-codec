import type { AdfAttributes, AdfMark, AdfNode } from './document.ts'
import type { ConvertError } from '../result.ts'
import { blockNodeModel } from './block-nodes.ts'
import { firstRefusal } from './first-refusal.ts'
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

export function nestingFault(nodes: readonly AdfNode[]): ConvertError | undefined {
	const refused = firstRefusal(nodes, nodeContent, (node) => attributesRefusal(nodeAttrs(node), node.type) ?? marksRefusal(nodeMarks(node)))
	return refused === undefined ? undefined : { code: 'unsupported-nesting-depth', message: refused.message, path: refused.path }
}

function marksRefusal(marks: readonly AdfMark[]): string | undefined {
	for (const mark of marks) {
		const fault = attributesRefusal(nodeAttrs(mark), mark.type)
		if (fault !== undefined) return fault
	}
	return undefined
}

function attributesRefusal(attrs: AdfAttributes, type: string): string | undefined {
	for (const [key, value] of Object.entries(attrs)) {
		if (overNested(value)) return attributeNestingMessage(key, type)
	}
	return undefined
}
