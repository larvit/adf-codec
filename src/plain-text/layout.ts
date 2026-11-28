import type { AdfNode } from '../adf/document.ts'
import { blockNodeModel } from '../adf/block-nodes.ts'
import { cellTypes, isInline, itemTypes } from '../adf/nesting-level.ts'
import { nodeContent } from '../adf/document.ts'

// `lines`: the line feeds between a node's children; `cells`: they are bar-separated cells on one line.
export type Layout = { cells?: true; lines: number }

export const bulletLists = ['bulletList', 'decisionList', 'taskList']

// Children stand on one line where they are inline, a line feed apart in a list, an item and a table, a blank line apart between other blocks.
export function layoutOf(node: AdfNode): Layout {
	if (bulletLists.includes(node.type) || node.type === 'orderedList' || itemTypes.includes(node.type) || node.type === 'table') return { lines: 1 }
	if (node.type === 'tableRow') return { cells: true, lines: 0 }
	if (cellTypes.includes(node.type)) return { lines: 2 }
	const model = blockNodeModel(node.type)
	if (model !== undefined) return { lines: model.contentModel === 'block' ? 2 : 0 }
	return { lines: nodeContent(node).every(isInline) ? 0 : 2 }
}
