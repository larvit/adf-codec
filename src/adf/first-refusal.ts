import type { ConvertErrorPath } from '../result.ts'

// The first node in document order that `refusal` names, with the path to it; the walk keeps its own stack, so no depth overflows it.
export function firstRefusal<Node>(
	content: readonly Node[],
	childrenOf: (node: Node) => readonly Node[],
	refusal: (node: Node) => string | undefined,
): { message: string; path: ConvertErrorPath } | undefined {
	type Step = { index: number; node: Node; parent: Step | undefined }
	const pending: Step[] = content.map((node, index) => ({ index, node, parent: undefined })).reverse()
	for (let step = pending.pop(); step !== undefined; step = pending.pop()) {
		const message = refusal(step.node)
		if (message !== undefined) {
			const path: (number | string)[] = []
			for (let up: Step | undefined = step; up !== undefined; up = up.parent) path.push(up.index, 'content')
			return { message, path: path.reverse() }
		}
		for (const child of childrenOf(step.node).map((node, index) => ({ index, node, parent: step })).reverse()) pending.push(child)
	}
	return undefined
}
