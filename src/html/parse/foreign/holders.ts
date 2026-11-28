import type { AdfAttributes, AdfNode } from '../../../adf/document.ts'
import type { Place } from '../source.ts'
import { isCell } from './elements.ts'

// What an open element holding content of its own reads as: `blocks`, `list`, `table`, `row` and `text` hold what their node holds, and `pre` gathers a code block's text.
export type Shape = { attrs: AdfAttributes; type: string } & (
	| { kind: 'blocks' | 'row' | 'table' }
	// `lastItem` is the content of the item last put in the list, where a block standing between two items goes.
	| { kind: 'list'; lastItem: AdfNode[] | undefined }
	| { code: string[]; kind: 'pre' }
	// `image` is the image a paragraph holds alone so far.
	| { image: AdfNode | undefined; kind: 'text' }
)

// An open element holding content of its own. `depth` is the level of the holder's children as `adfToHtml` counts it.
export type Holder = Shape & { content: AdfNode[]; depth: number; place: Place | undefined }

export function built({ attrs, type }: Holder, content: AdfNode[]): AdfNode {
	return { ...(Object.keys(attrs).length === 0 ? {} : { attrs }), ...(content.length === 0 ? {} : { content }), type }
}

// A line feed straight after `<pre>` is no text of its code (WHATWG HTML §4.4.3).
export function codeText(code: string[]): AdfNode[] {
	const text = code.join('')
	const shown = text.startsWith('\n') ? text.slice(1) : text
	return shown === '' ? [] : [{ text: shown, type: 'text' }]
}

// The level `put` adds where a table takes what is no row: the row it wraps that in.
export function impliedRow(holder: Holder, type: string): number {
	return holder.kind === 'table' && type !== 'tableRow' ? 1 : 0
}

// Puts a block where its holder takes it: a list takes items, so a block between two items joins the item before it, and a table takes rows of cells.
export function put(holder: Holder, node: AdfNode): void {
	if (holder.kind === 'list' && node.type !== 'listItem') {
		if (holder.lastItem === undefined) put(holder, { content: [node], type: 'listItem' })
		else holder.lastItem.push(node)
	} else if (holder.kind === 'table' && node.type !== 'tableRow') put(holder, { content: [isCell(node.type) ? node : { content: [node], type: 'tableCell' }], type: 'tableRow' })
	else if (holder.kind === 'row' && !isCell(node.type)) holder.content.push({ content: [node], type: 'tableCell' })
	else {
		holder.content.push(node)
		if (holder.kind === 'list') holder.lastItem = node.content
	}
}
