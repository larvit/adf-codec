import type { Flavour } from '../flavour.ts'
import type { Line, LineContext } from './lines.ts'
import type { ParsedBlocks } from './parsed-blocks.ts'
import type { SourcePosition } from '../../result.ts'
import { appendParagraph, closeLeaf, continuesLazily, type OpenLeaf, readBlockLine } from './leaves.ts'
import { closeContainersFrom, containerOpening, containerState, type ContainerState, matchContainers, openContainers } from './containers.ts'
import { flavourClaims } from '../flavour.ts'
import { lineText, sourceLines } from './lines.ts'

export function parseBlocks(markdown: string, flavour: Flavour): ParsedBlocks {
	const claims = flavourClaims[flavour]
	const state = containerState()
	let leaf: OpenLeaf | undefined
	let position: SourcePosition = { line: 1, offset: 0 }
	for (const line of sourceLines(markdown)) {
		position = line.position
		leaf = readLine(state, leaf, { column: 0, spaces: 0, text: line.text }, { claims, position })
	}
	closeContainers(state, leaf, 0, { claims, position })
	return state.parsed
}

// Returns the leaf open after this line.
function readLine(state: ContainerState, leaf: OpenLeaf | undefined, line: Line, at: LineContext): OpenLeaf | undefined {
	const matched = matchContainers(state, leaf !== undefined, line)
	const allMatched = matched.depth === state.open.depth()
	// CommonMark: no container opens inside an open code or HTML block.
	if (allMatched && swallowsLines(leaf)) return readBlockLine(state, leaf, matched.rest, at)
	const opening = containerOpening(state, matched.rest, allMatched && leaf?.kind === 'paragraph', matched.depth, at.position)
	if (opening !== undefined) {
		closeContainers(state, leaf, matched.depth, at)
		return readBlockLine(state, undefined, openContainers(state, opening, at), at)
	}
	if (allMatched) return readBlockLine(state, leaf, matched.rest, at)
	if (continuesLazily(leaf, matched.rest, at.claims)) return appendParagraph(leaf, lineText(matched.rest), at.position)
	return readBlockLine(state, closeContainers(state, leaf, matched.depth, at), matched.rest, at)
}

function swallowsLines(leaf: OpenLeaf | undefined): boolean {
	return leaf?.kind === 'fenced-code' || leaf?.kind === 'html'
}

function closeContainers(state: ContainerState, leaf: OpenLeaf | undefined, depth: number, at: LineContext): undefined {
	closeLeaf(state, leaf, at)
	closeContainersFrom(state, depth)
	return undefined
}
