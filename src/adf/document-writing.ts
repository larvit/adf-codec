import type { AdfDocument, AdfNode } from './document.ts'
import { blockNodeModel } from './block-nodes.ts'
import { failure, success, type ConvertError, type Result } from '../result.ts'
import { firstRefusal } from './first-refusal.ts'
import { inlineNodeModel } from './inline-nodes.ts'
import { nestingFault } from './nesting-level.ts'
import { nodeContent, nodeMarks } from './document.ts'
import { readAdfDocument } from './document-reading.ts'
import { withinEngineLimits, withinLongest } from '../length-bound.ts'

// How every writer opens: the plain copy, then the checks, and `write` takes what passed both, `content` as `writableContent` returns it.
export function writeAdf<T>(document: unknown, write: (document: AdfDocument, content: readonly AdfNode[] | undefined) => Result<T>): Result<T> {
	return withinEngineLimits(() => {
		const read = readAdfDocument(document)
		if (!read.ok) return read
		const content = writableContent(read.value)
		return content.ok ? write(read.value, content.value) : content
	})
}

// `undefined` where the document holds no `content` key, which each format spells its own way.
export function writableContent(document: AdfDocument): Result<readonly AdfNode[] | undefined> {
	const overNested = nestingFault(document.content ?? [])
	if (overNested !== undefined) return { error: overNested, ok: false }
	if (document.version !== 1) return failure('unsupported-document-version', `no format this library writes carries ADF version ${document.version}`, [])
	if (document.content === undefined) return success(undefined)
	const refused = refusedShape(document.content)
	if (refused !== undefined) return { error: refused, ok: false }
	// Text alone past the bound is refused before anything is written (docs/decisions.md §Output past V8's longest string is refused on every engine).
	return withinLongest(heldTextLength(document.content), document.content)
}

// Walks every node, carried or of an unknown type, so a shape is refused wherever it stands (docs/decisions.md §Schema refusals are made in the first step alone).
export function refusedShape(content: readonly AdfNode[]): ConvertError | undefined {
	const refused = firstRefusal(content, nodeContent, shapeRefusal)
	return refused === undefined ? undefined : { code: 'unsupported-node-shape', message: refused.message, path: refused.path }
}

function shapeRefusal(node: AdfNode): string | undefined {
	if (node.type === 'inlineCard' && nodeMarks(node).some(({ type }) => type === 'link')) return 'an inlineCard takes no link mark: this one holds one'
	const holdsContent = nodeContent(node).length > 0
	if (inlineNodeModel(node.type) !== undefined) {
		if (holdsContent) return `a node of type ${node.type} holds neither content nor text: this one holds content`
		return node.text === undefined ? undefined : `a node of type ${node.type} holds neither content nor text: this one holds text`
	}
	const model = blockNodeModel(node.type)
	if (model === undefined) return undefined
	if (node.text !== undefined) return `a node of type ${node.type} holds no text key: this one holds one`
	return model.contentModel === 'none' && holdsContent ? `a node of type ${node.type} holds no content: this one holds some` : undefined
}

// The length of the text the nodes hold, the nodes below them included.
function heldTextLength(nodes: readonly AdfNode[]): number {
	let length = 0
	const pending = [...nodes]
	for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
		length += node.text?.length ?? 0
		for (const child of nodeContent(node)) pending.push(child)
	}
	return length
}
