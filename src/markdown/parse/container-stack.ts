import type { Block, ListBlock } from './parsed-blocks.ts'
import type { SourcePosition } from '../../result.ts'

export type OpenDirective = { blocks: Block[]; index: number; kind: 'directive'; name: string; parent: Block[]; position: SourcePosition }

export type EdgeContainer = Extract<Block, { kind: 'blockquote' }> | { blocks: Block[]; indentation: number; kind: 'item'; list: ListBlock }

export type OpenContainer = EdgeContainer | OpenDirective

// A blockquote or list item with its depth among the open containers, a directive container being no edge.
export type Edge = { container: EdgeContainer; depth: number }

export type ContainerStack = {
	at: (depth: number) => OpenContainer | undefined
	depth: () => number
	// The depth of the innermost open directive of this name.
	directiveDepth: (name: string) => number | undefined
	// Closes the containers from `depth` inwards and returns them, outermost first.
	drop: (depth: number) => OpenContainer[]
	edges: () => readonly Edge[]
	push: (container: OpenContainer) => void
	// The index in `edges` of the blockquote inside this many others.
	quoteEdge: (quotes: number) => number | undefined
}

// `edges`, `quoteEdges` and `directiveDepths` index `open`, so a line is matched without a step per open container.
export function containerStack(): ContainerStack {
	const directiveDepths = new Map<string, number[]>()
	const edges: Edge[] = []
	const open: OpenContainer[] = []
	const quoteEdges: number[] = []
	return {
		at: (depth) => open[depth],
		depth: () => open.length,
		directiveDepth: (name) => directiveDepths.get(name)?.at(-1),
		drop: (depth) => {
			const dropped = open.splice(depth)
			for (const container of dropped) {
				if (container.kind === 'directive') directiveDepths.get(container.name)?.pop()
				else {
					edges.pop()
					if (container.kind === 'blockquote') quoteEdges.pop()
				}
			}
			return dropped
		},
		edges: () => edges,
		push: (container) => {
			const depth = open.push(container) - 1
			if (container.kind === 'directive') {
				const depths = directiveDepths.get(container.name)
				if (depths === undefined) directiveDepths.set(container.name, [depth])
				else depths.push(depth)
			} else {
				if (container.kind === 'blockquote') quoteEdges.push(edges.length)
				edges.push({ container, depth })
			}
		},
		quoteEdge: (quotes) => quoteEdges[quotes],
	}
}
